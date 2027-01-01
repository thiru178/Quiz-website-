import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  CheckCircle2,
  Clock,
  History as HistoryIcon,
  Loader2,
  Lock,
  Radio,
  Star,
  Trophy,
  XCircle,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { Navbar } from '../components/Navbar';
import { CodeBlock } from '../components/CodeBlock';
import { Leaderboard } from '../components/Leaderboard';
import { History } from '../components/History';
import { submitQuizAnswer, syncUserProfileTotals } from '../services/quizService';
import type { Classroom, ClassroomMember, Question, QuizResponse } from '../types/quiz';
import {
  buildResponseId,
  calculateTotalStars,
  computeRemainingSeconds,
  computeTimerProgress,
  formatCountdown,
  isQuestionLocked,
  OPTION_LABELS,
  SCORE_PER_AUTO_STAR,
} from '../utils/quizLogic';

type StudentTab = 'quiz' | 'leaderboard' | 'history';

export function StudentRoom() {
  const { roomId } = useParams<{ roomId: string }>();
  const { authReady, firebaseUser, profile } = useAuth();
  const uid = firebaseUser?.uid;

  const [tab, setTab] = useState<StudentTab>('quiz');
  const [classroom, setClassroom] = useState<Classroom | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [members, setMembers] = useState<ClassroomMember[]>([]);
  const [myResponses, setMyResponses] = useState<QuizResponse[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const lastBonusRef = useRef<number | null>(null);
  const [bonusToast, setBonusToast] = useState<string | null>(null);

  // Live classroom state (updates immediately when teacher pushes/reopens a question)
  useEffect(() => {
    if (!authReady || !uid || !roomId) return;
    const unsubscribe = onSnapshot(
      doc(db, 'classrooms', roomId),
      (snap) => {
        if (snap.exists()) {
          setClassroom(snap.data() as Classroom);
        } else {
          setClassroom(null);
        }
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.GET, `classrooms/${roomId}`);
      },
    );
    return unsubscribe;
  }, [authReady, uid, roomId]);

  // Live questions listener
  useEffect(() => {
    if (!authReady || !uid || !roomId) return;
    const q = query(collection(db, 'classrooms', roomId, 'questions'), limit(100));
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        setQuestions(snap.docs.map((d) => d.data() as Question));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, `classrooms/${roomId}/questions`),
    );
    return unsubscribe;
  }, [authReady, uid, roomId]);

  // Live members listener for instant leaderboard & bonus star updates
  useEffect(() => {
    if (!authReady || !uid || !roomId) return;
    const q = query(collection(db, 'classrooms', roomId, 'members'), limit(200));
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        setMembers(snap.docs.map((d) => d.data() as ClassroomMember));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, `classrooms/${roomId}/members`),
    );
    return unsubscribe;
  }, [authReady, uid, roomId]);

  // Scoped listener strictly for this student's own responses (rule-enforced privacy)
  useEffect(() => {
    if (!authReady || !uid || !roomId) return;
    const q = query(
      collection(db, 'classrooms', roomId, 'responses'),
      where('userId', '==', uid),
      limit(200),
    );
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        setMyResponses(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<QuizResponse, 'id'>),
          })),
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, `classrooms/${roomId}/responses`),
    );
    return unsubscribe;
  }, [authReady, uid, roomId]);

  const myMember = useMemo(
    () => members.find((m) => m.userId === uid) ?? null,
    [members, uid],
  );

  // Notify student immediately when the teacher awards a +1 Bonus Star
  useEffect(() => {
    if (!myMember) return;
    if (lastBonusRef.current !== null && myMember.bonusStars > lastBonusRef.current) {
      setBonusToast('Your teacher just awarded you +1 Bonus Star!');
      window.setTimeout(() => setBonusToast(null), 3500);
    }
    lastBonusRef.current = myMember.bonusStars;
  }, [myMember]);

  const activeQuestion = useMemo(() => {
    if (!classroom?.activeQuestionId) return null;
    return questions.find((q) => q.id === classroom.activeQuestionId) ?? null;
  }, [classroom?.activeQuestionId, questions]);

  // Reset selected option automatically when a new question or reopen round arrives
  const activeKey = activeQuestion ? `${activeQuestion.id}_${activeQuestion.reopenCount}` : '';
  useEffect(() => {
    setSelectedOption(null);
    setSubmitError(null);
    setNowMs(Date.now());
  }, [activeKey]);

  // Live countdown ticker synced to Firestore question `endTime`
  useEffect(() => {
    if (!activeQuestion || activeQuestion.status !== 'open' || !activeQuestion.endTime) return;
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(interval);
  }, [activeQuestion]);

  const currentRoundResponse = useMemo(() => {
    if (!activeQuestion || !uid) return null;
    const targetId = buildResponseId(activeQuestion.id, activeQuestion.reopenCount, uid);
    return myResponses.find((r) => r.id === targetId) ?? null;
  }, [activeQuestion, myResponses, uid]);

  const activeEndMs = activeQuestion?.endTime?.toMillis() ?? null;
  const remainingSeconds =
    activeQuestion?.status === 'open' ? computeRemainingSeconds(activeEndMs, nowMs) : 0;
  const timerProgress = activeQuestion
    ? computeTimerProgress(remainingSeconds, activeQuestion.timerSeconds)
    : 0;
  const locked = activeQuestion
    ? isQuestionLocked(activeQuestion.status, activeEndMs, nowMs)
    : true;
  const alreadySubmittedThisRound = Boolean(currentRoundResponse);
  const canSubmit = Boolean(activeQuestion && !locked && !alreadySubmittedThisRound && selectedOption !== null && !submitting);

  const missedCount = useMemo(() => {
    const respondedIds = new Set(myResponses.map((r) => r.questionId));
    return questions.filter((q) => q.status !== 'draft' && !respondedIds.has(q.id)).length;
  }, [questions, myResponses]);

  async function handleSubmit() {
    if (!roomId || !activeQuestion || !uid || !profile || !myMember || selectedOption === null) {
      return;
    }
    setSubmitError(null);
    setSubmitting(true);
    try {
      const result = await submitQuizAnswer({
        roomId,
        question: activeQuestion,
        userId: uid,
        userName: profile.name,
        selectedOption,
        currentScore: myMember.score,
      });

      if (result.scoreEarned > 0) {
        const nextScore = myMember.score + result.scoreEarned;
        const nextAutoStars = Math.floor(nextScore / SCORE_PER_AUTO_STAR);
        void syncUserProfileTotals(
          uid,
          Math.max(profile.totalScore, nextScore),
          Math.max(profile.stars, nextAutoStars),
          Math.max(profile.bonusStars, myMember.bonusStars),
        );
      }
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message.includes('permission')
            ? 'This question just closed or you already submitted for this round.'
            : err.message
          : 'Could not submit your answer.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <Navbar backTo="/dashboard" backLabel="Dashboard" />
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
        </div>
      </div>
    );
  }

  if (!classroom || !myMember) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <Navbar backTo="/dashboard" backLabel="Dashboard" />
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-md">
            <h1 className="text-lg font-bold text-slate-900">Classroom access required</h1>
            <p className="text-sm text-slate-600 mt-1">
              Join this classroom from your dashboard using its 6-character room code first.
            </p>
          </div>
        </main>
      </div>
    );
  }

  const totalStars = calculateTotalStars(myMember);
  const pointsToNextStar = SCORE_PER_AUTO_STAR - (myMember.score % SCORE_PER_AUTO_STAR);

  const tabs: { id: StudentTab; label: string; icon: typeof Radio }[] = [
    { id: 'quiz', label: 'Live Quiz', icon: Radio },
    { id: 'leaderboard', label: 'Leaderboard', icon: Trophy },
    { id: 'history', label: missedCount > 0 ? `History (${missedCount})` : 'History', icon: HistoryIcon },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col pb-20 md:pb-8">
      <Navbar backTo="/dashboard" backLabel="Dashboard" />

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-7 space-y-6">
        {/* Student Classroom Header & Live Stats */}
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="font-mono font-semibold text-slate-700">{classroom.roomCode}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{classroom.teacherName}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 truncate">
              {classroom.name}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-sm tabular-nums shrink-0">
            <div>
              <span className="block text-[11px] text-slate-500">Score</span>
              <span className="font-mono text-lg font-bold text-slate-900">{myMember.score}</span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500">Auto stars</span>
              <span className="inline-flex items-center gap-1 font-mono text-lg font-bold text-slate-900">
                <Star className="w-4 h-4 fill-blue-500 text-blue-600" />
                {myMember.autoStars}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500">Bonus stars</span>
              <span className="inline-flex items-center gap-1 font-mono text-lg font-bold text-amber-700">
                <Star
                  className={`w-4 h-4 fill-amber-400 text-amber-500 ${
                    myMember.bonusStars > 0 ? 'animate-star-pop' : ''
                  }`}
                />
                {myMember.bonusStars}
              </span>
            </div>
          </div>
        </section>

        {bonusToast && (
          <div
            role="status"
            className="rounded-xl border border-amber-300 bg-amber-50 text-amber-900 px-4 py-3 text-sm font-semibold flex items-center gap-2 animate-star-pop"
          >
            <Star className="w-4 h-4 fill-amber-400 text-amber-500 shrink-0" />
            <span>{bonusToast}</span>
          </div>
        )}

        {/* Desktop Segmented Navigation */}
        <div className="hidden md:flex items-center justify-between gap-4">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
            {tabs.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
          <p className="text-xs text-slate-500 tabular-nums">
            {totalStars} total stars · {pointsToNextStar} pts to next auto star
          </p>
        </div>

        {/* Live Quiz Tab */}
        {tab === 'quiz' && (
          <section className="space-y-4">
            {!activeQuestion ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-2">
                <Clock className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <h2 className="text-lg font-bold text-slate-900">Waiting for the next question</h2>
                <p className="text-sm text-slate-500 max-w-sm mx-auto">
                  Stay on this screen — as soon as your teacher pushes a question live, it will appear here automatically.
                </p>
              </div>
            ) : (
              <article className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-7 space-y-5">
                {/* Live status & timer bar */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span
                      className={`inline-flex items-center gap-1.5 font-semibold ${
                        !locked ? 'text-emerald-700' : 'text-slate-600'
                      }`}
                    >
                      {!locked ? (
                        <Radio className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Lock className="w-4 h-4 text-slate-500" />
                      )}
                      {!locked ? 'Live now' : 'Question closed'}
                      {activeQuestion.reopenCount > 0 ? ` · Reopened round ${activeQuestion.reopenCount + 1}` : ''}
                    </span>

                    <div className="flex items-center gap-3 tabular-nums">
                      <span className="text-slate-500">{activeQuestion.points} pts</span>
                      <span
                        className={`inline-flex items-center gap-1 font-mono text-sm font-bold ${
                          !locked && remainingSeconds <= 5
                            ? 'text-rose-600'
                            : !locked
                              ? 'text-slate-900'
                              : 'text-slate-400'
                        }`}
                      >
                        <Clock className="w-4 h-4" />
                        {!locked ? formatCountdown(remainingSeconds) : '0:00'}
                      </span>
                    </div>
                  </div>

                  <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full origin-left transition-transform duration-200 ${
                        !locked && remainingSeconds <= 5
                          ? 'bg-rose-500'
                          : !locked
                            ? 'bg-blue-600'
                            : 'bg-slate-300'
                      }`}
                      style={{ transform: `scaleX(${!locked ? timerProgress / 100 : 0})` }}
                    />
                  </div>
                </div>

                <h2 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
                  {activeQuestion.text}
                </h2>

                {activeQuestion.codeSnippet && <CodeBlock code={activeQuestion.codeSnippet} />}

                {submitError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
                  >
                    {submitError}
                  </div>
                )}

                {/* Answer feedback banner when student submitted */}
                {currentRoundResponse && (
                  <div
                    role="status"
                    className={`rounded-xl border px-4 py-3.5 flex items-center justify-between gap-3 ${
                      currentRoundResponse.isCorrect
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-rose-200 bg-rose-50 text-rose-900'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 text-sm font-semibold">
                      {currentRoundResponse.isCorrect ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      ) : (
                        <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
                      )}
                      <span>
                        {currentRoundResponse.isCorrect
                          ? `Correct! You earned +${currentRoundResponse.scoreEarned} points.`
                          : `Incorrect. Correct answer: Option ${OPTION_LABELS[activeQuestion.correctOption]}.`}
                      </span>
                    </div>
                  </div>
                )}

                {!currentRoundResponse && locked && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700 flex items-center gap-2">
                    <Lock className="w-4 h-4 text-slate-500 shrink-0" />
                    <span>
                      Options are locked. If your teacher reopens this question, selection will unlock automatically.
                    </span>
                  </div>
                )}

                {/* MCQ Options */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activeQuestion.options.map((option, idx) => {
                    const isSelected =
                      currentRoundResponse?.selectedOption === idx ||
                      (!currentRoundResponse && selectedOption === idx);
                    const showReveal = Boolean(currentRoundResponse || locked);
                    const isCorrectOpt = idx === activeQuestion.correctOption;

                    let cardClass =
                      'border-slate-200 bg-white text-slate-900 hover:border-blue-400 hover:bg-blue-50/30';
                    if (showReveal && isCorrectOpt) {
                      cardClass = 'border-emerald-400 bg-emerald-50 text-emerald-950';
                    } else if (currentRoundResponse && isSelected && !currentRoundResponse.isCorrect) {
                      cardClass = 'border-rose-400 bg-rose-50 text-rose-950';
                    } else if (!showReveal && isSelected) {
                      cardClass = 'border-blue-600 bg-blue-50 text-slate-950 ring-1 ring-blue-600';
                    } else if (locked || alreadySubmittedThisRound) {
                      cardClass = 'border-slate-200 bg-slate-50 text-slate-500';
                    }

                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={locked || alreadySubmittedThisRound || submitting}
                        onClick={() => setSelectedOption(idx)}
                        aria-pressed={isSelected}
                        className={`p-4 rounded-xl border text-left transition-colors flex items-start gap-3 min-h-[60px] ${
                          locked || alreadySubmittedThisRound ? 'cursor-not-allowed' : 'cursor-pointer'
                        } ${cardClass}`}
                      >
                        <span
                          className={`w-7 h-7 rounded-lg font-mono text-xs font-bold flex items-center justify-center shrink-0 ${
                            showReveal && isCorrectOpt
                              ? 'bg-emerald-600 text-white'
                              : isSelected && !showReveal
                                ? 'bg-blue-600 text-white'
                                : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {OPTION_LABELS[idx]}
                        </span>
                        <span className="text-sm font-medium leading-snug pt-0.5 break-words">
                          {option}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {!alreadySubmittedThisRound && (
                  <button
                    type="button"
                    disabled={!canSubmit}
                    onClick={handleSubmit}
                    className="w-full h-12 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
                  >
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>
                      {submitting
                        ? 'Submitting…'
                        : locked
                          ? 'Submissions locked'
                          : selectedOption === null
                            ? 'Select an option to submit'
                            : `Submit Option ${OPTION_LABELS[selectedOption]}`}
                    </span>
                  </button>
                )}
              </article>
            )}
          </section>
        )}

        {/* Leaderboard Tab */}
        {tab === 'leaderboard' && <Leaderboard members={members} currentUserId={uid} />}

        {/* Missed / Past Questions Tab */}
        {tab === 'history' && uid && (
          <History questions={questions} responses={myResponses} userId={uid} />
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Student room navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-3 items-center"
      >
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                active ? 'text-blue-600' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-medium leading-none">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
