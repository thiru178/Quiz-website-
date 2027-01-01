import React, { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { collection, doc, limit, onSnapshot, query } from 'firebase/firestore';
import {
  Check,
  Clock,
  Copy,
  History as HistoryIcon,
  Loader2,
  Lock,
  Play,
  Radio,
  RotateCcw,
  Star,
  Trophy,
  Users,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { Navbar } from '../components/Navbar';
import { CodeBlock } from '../components/CodeBlock';
import { Leaderboard } from '../components/Leaderboard';
import { History } from '../components/History';
import {
  awardBonusStar,
  closeQuestion,
  createQuestion,
  launchQuestion,
  reopenQuestion,
} from '../services/quizService';
import type { Classroom, ClassroomMember, Question, QuestionDraft, QuizResponse } from '../types/quiz';
import {
  calculateTotalStars,
  computeRemainingSeconds,
  computeTimerProgress,
  FIELD_LIMITS,
  formatCountdown,
  OPTION_LABELS,
  SAMPLE_DSA_PRESETS,
  validateQuestionDraft,
} from '../utils/quizLogic';

type TeacherTab = 'remote' | 'students' | 'leaderboard' | 'history';

const EMPTY_DRAFT: QuestionDraft = {
  text: '',
  codeSnippet: '',
  options: ['', '', '', ''],
  correctOption: 0,
  points: 20,
  timerSeconds: 30,
};

export function TeacherRoom() {
  const { roomId } = useParams<{ roomId: string }>();
  const { authReady, firebaseUser } = useAuth();
  const uid = firebaseUser?.uid;

  const [tab, setTab] = useState<TeacherTab>('remote');
  const [classroom, setClassroom] = useState<Classroom | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [members, setMembers] = useState<ClassroomMember[]>([]);
  const [responses, setResponses] = useState<QuizResponse[]>([]);
  const [loading, setLoading] = useState(true);

  const [draft, setDraft] = useState<QuestionDraft>(EMPTY_DRAFT);
  const [formError, setFormError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [awardingId, setAwardingId] = useState<string | null>(null);
  const [reopenDuration, setReopenDuration] = useState<number>(30);
  const [copiedCode, setCopiedCode] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Live classroom document listener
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
        const list = snap.docs
          .map((d) => d.data() as Question)
          .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
        setQuestions(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, `classrooms/${roomId}/questions`),
    );
    return unsubscribe;
  }, [authReady, uid, roomId]);

  // Live students/members listener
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

  // Live responses listener (teacher sees all submissions for live progress counts)
  useEffect(() => {
    if (!authReady || !uid || !roomId) return;
    const q = query(collection(db, 'classrooms', roomId, 'responses'), limit(500));
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        setResponses(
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

  const activeQuestion = useMemo(() => {
    if (!classroom?.activeQuestionId) return null;
    return questions.find((q) => q.id === classroom.activeQuestionId) ?? null;
  }, [classroom?.activeQuestionId, questions]);

  const draftQuestions = useMemo(
    () => questions.filter((q) => q.status === 'draft'),
    [questions],
  );

  // Local countdown tick derived strictly from Firestore `endTime`
  useEffect(() => {
    if (!activeQuestion || activeQuestion.status !== 'open' || !activeQuestion.endTime) return;
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(interval);
  }, [activeQuestion]);

  const activeEndMs = activeQuestion?.endTime?.toMillis() ?? null;
  const remainingSeconds =
    activeQuestion?.status === 'open' ? computeRemainingSeconds(activeEndMs, nowMs) : 0;
  const timerProgress = activeQuestion
    ? computeTimerProgress(remainingSeconds, activeQuestion.timerSeconds)
    : 0;
  const isActivelyOpen = Boolean(activeQuestion && activeQuestion.status === 'open' && remainingSeconds > 0);

  const activeRoundResponses = useMemo(() => {
    if (!activeQuestion) return [];
    return responses.filter(
      (r) => r.questionId === activeQuestion.id && r.attemptRound === activeQuestion.reopenCount,
    );
  }, [responses, activeQuestion]);

  const sortedStudents = useMemo(
    () => [...members].sort((a, b) => a.name.localeCompare(b.name)),
    [members],
  );

  function showToast(message: string) {
    setToast(message);
    window.setTimeout(() => {
      setToast((current) => (current === message ? null : current));
    }, 2600);
  }

  async function handleCopyRoomCode() {
    if (!classroom) return;
    try {
      await navigator.clipboard.writeText(classroom.roomCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      // Clipboard unavailable
    }
  }

  function updateOption(index: number, value: string) {
    setDraft((prev) => {
      const next: [string, string, string, string] = [...prev.options] as [
        string,
        string,
        string,
        string,
      ];
      next[index] = value;
      return { ...prev, options: next };
    });
  }

  async function handleSaveQuestion(pushImmediately: boolean) {
    if (!roomId) return;
    setFormError(null);
    const validationError = validateQuestionDraft(draft);
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setBusyAction(pushImmediately ? 'push' : 'draft');
    try {
      await createQuestion(roomId, draft, pushImmediately);
      setDraft(EMPTY_DRAFT);
      showToast(
        pushImmediately
          ? 'Question pushed live to all connected students.'
          : 'Question saved as a draft.',
      );
      if (pushImmediately) {
        setNowMs(Date.now());
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save question.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleLaunchDraft(question: Question) {
    if (!roomId) return;
    setBusyAction(`launch-${question.id}`);
    try {
      await launchQuestion(roomId, question);
      setNowMs(Date.now());
      showToast('Draft question launched live.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to launch draft question.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCloseActive() {
    if (!roomId || !activeQuestion) return;
    setBusyAction('close');
    try {
      await closeQuestion(roomId, activeQuestion.id);
      showToast('Question locked. Student options are disabled.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to lock question.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleReopenActive() {
    if (!roomId || !activeQuestion) return;
    setBusyAction('reopen');
    try {
      await reopenQuestion(roomId, activeQuestion, reopenDuration);
      setNowMs(Date.now());
      showToast(`Question reopened for ${reopenDuration}s (round ${activeQuestion.reopenCount + 2}).`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to reopen question.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleAwardStar(studentId: string) {
    if (!roomId) return;
    setAwardingId(studentId);
    try {
      await awardBonusStar(roomId, studentId);
      const student = members.find((m) => m.userId === studentId);
      showToast(`Awarded +1 Bonus Star to ${student?.name ?? 'student'}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to award bonus star.');
    } finally {
      setAwardingId(null);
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

  if (!classroom) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <Navbar backTo="/dashboard" backLabel="Dashboard" />
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-md">
            <h1 className="text-lg font-bold text-slate-900">Classroom not found</h1>
            <p className="text-sm text-slate-600 mt-1">
              This classroom may have been deleted or you do not have teacher access to it.
            </p>
          </div>
        </main>
      </div>
    );
  }

  const tabs: { id: TeacherTab; label: string; icon: typeof Radio }[] = [
    { id: 'remote', label: 'Remote', icon: Radio },
    { id: 'students', label: 'Students', icon: Users },
    { id: 'leaderboard', label: 'Leaderboard', icon: Trophy },
    { id: 'history', label: 'History', icon: HistoryIcon },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col pb-20 md:pb-8">
      <Navbar backTo="/dashboard" backLabel="Dashboard" />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-7 space-y-6">
        {/* Room Header */}
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{isActivelyOpen ? 'Live question open' : activeQuestion ? 'Question locked' : 'Standby'}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{members.length} students joined</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 truncate">
              {classroom.name}
            </h1>
          </div>

          <button
            type="button"
            onClick={handleCopyRoomCode}
            aria-label={`Copy room code ${classroom.roomCode}`}
            className="inline-flex items-center justify-between gap-4 px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:border-blue-400 transition-colors cursor-pointer shrink-0 min-h-[48px]"
          >
            <span className="text-left">
              <span className="block text-[11px] font-medium text-slate-500">Room code</span>
              <span className="block font-mono text-lg font-bold tracking-widest text-slate-900 leading-tight">
                {classroom.roomCode}
              </span>
            </span>
            {copiedCode ? (
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <Copy className="w-4 h-4 text-slate-400 shrink-0" />
            )}
          </button>
        </section>

        {toast && (
          <div
            role="status"
            className="rounded-xl bg-slate-900 text-white px-4 py-2.5 text-sm font-medium"
          >
            {toast}
          </div>
        )}

        {/* Desktop Segmented Navigation */}
        <div className="hidden md:flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl w-fit">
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

        {/* Remote Tab */}
        {tab === 'remote' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Active Question Controller + Quick Bonus Stars */}
            <div className="lg:col-span-5 space-y-6 order-1">
              <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-slate-900">Live control deck</h2>
                  {activeQuestion && (
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                        isActivelyOpen ? 'text-emerald-700' : 'text-slate-600'
                      }`}
                    >
                      {isActivelyOpen ? (
                        <Radio className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-slate-500" />
                      )}
                      {isActivelyOpen ? 'Live' : 'Locked'}
                    </span>
                  )}
                </div>

                {activeQuestion ? (
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
                        <span className="inline-flex items-center gap-1 font-medium">
                          <Clock className="w-3.5 h-3.5" />
                          {isActivelyOpen ? formatCountdown(remainingSeconds) : '0:00'}
                        </span>
                        <span>
                          {activeRoundResponses.length} / {members.length} answered ·{' '}
                          {activeRoundResponses.filter((r) => r.isCorrect).length} correct
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full origin-left transition-transform duration-200 ${
                            remainingSeconds <= 5 && isActivelyOpen
                              ? 'bg-rose-500'
                              : isActivelyOpen
                                ? 'bg-emerald-500'
                                : 'bg-slate-300'
                          }`}
                          style={{ transform: `scaleX(${isActivelyOpen ? timerProgress / 100 : 0})` }}
                        />
                      </div>
                    </div>

                    <p className="text-sm font-semibold text-slate-900 leading-snug">
                      {activeQuestion.text}
                    </p>
                    {activeQuestion.codeSnippet && (
                      <CodeBlock code={activeQuestion.codeSnippet} compact />
                    )}

                    <div className="grid grid-cols-1 gap-2">
                      {activeQuestion.options.map((opt, idx) => (
                        <div
                          key={idx}
                          className={`px-3.5 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                            idx === activeQuestion.correctOption
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-900 font-semibold'
                              : 'border-slate-200 bg-slate-50 text-slate-700'
                          }`}
                        >
                          <span className="truncate">
                            <span className="font-mono mr-2">{OPTION_LABELS[idx]}.</span>
                            {opt}
                          </span>
                          {idx === activeQuestion.correctOption && (
                            <span className="text-[11px] shrink-0">Correct</span>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Primary thumb-sized live controls */}
                    <div className="pt-2 space-y-3">
                      {activeQuestion.status === 'open' ? (
                        <button
                          type="button"
                          disabled={busyAction === 'close'}
                          onClick={handleCloseActive}
                          className="w-full h-12 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                        >
                          {busyAction === 'close' ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Lock className="w-4 h-4" />
                          )}
                          <span>Close / Lock Question</span>
                        </button>
                      ) : null}

                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs text-slate-600">
                          <span>Reopen timer</span>
                          <div className="inline-flex items-center gap-1">
                            {[15, 30, 60].map((sec) => (
                              <button
                                key={sec}
                                type="button"
                                onClick={() => setReopenDuration(sec)}
                                className={`px-2.5 py-1 rounded-lg font-mono text-xs cursor-pointer transition-colors min-h-[32px] ${
                                  reopenDuration === sec
                                    ? 'bg-slate-900 text-white'
                                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                }`}
                              >
                                {sec}s
                              </button>
                            ))}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={busyAction === 'reopen'}
                          onClick={handleReopenActive}
                          className="w-full h-12 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                        >
                          {busyAction === 'reopen' ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <RotateCcw className="w-4 h-4" />
                          )}
                          <span>Reopen Question ({reopenDuration}s)</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="py-6 text-center space-y-1">
                    <p className="text-sm font-semibold text-slate-900">No active question</p>
                    <p className="text-xs text-slate-500">
                      Create and push a question to appear immediately on students&apos; screens.
                    </p>
                  </div>
                )}
              </section>

              {/* Saved Drafts */}
              {draftQuestions.length > 0 && (
                <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                  <h2 className="text-sm font-bold text-slate-900">
                    Saved drafts ({draftQuestions.length})
                  </h2>
                  <div className="divide-y divide-slate-100">
                    {draftQuestions.map((dq) => (
                      <div key={dq.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">{dq.text}</p>
                          <p className="text-xs text-slate-500 tabular-nums">
                            {dq.points} pts · {dq.timerSeconds}s
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busyAction === `launch-${dq.id}`}
                          onClick={() => handleLaunchDraft(dq)}
                          className="h-10 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Launch
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Quick Student Bonus Stars list */}
              <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-slate-900">
                    Quick bonus stars ({sortedStudents.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => setTab('students')}
                    className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                  >
                    View all
                  </button>
                </div>
                {sortedStudents.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3">
                    Students appear here as soon as they join with code{' '}
                    <span className="font-mono font-semibold text-slate-800">{classroom.roomCode}</span>.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                    {sortedStudents.slice(0, 6).map((student) => (
                      <div
                        key={student.userId}
                        className="py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {student.name}
                          </p>
                          <p className="text-xs text-slate-500 tabular-nums">
                            {student.score} pts · {calculateTotalStars(student)} stars
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={awardingId === student.userId}
                          onClick={() => handleAwardStar(student.userId)}
                          className="h-10 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                          +1 Star
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Right Column: Compose & Push Live Question Form */}
            <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5 order-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Create & push question</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Supports optional code snippets, custom points, and synced timers.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-500 mr-1">Templates:</span>
                  {['Binary Search', 'BFS Queue', 'Recursion'].map((label, idx) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => setDraft(SAMPLE_DSA_PRESETS[idx])}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[32px]"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
                >
                  {formError}
                </div>
              )}

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="q-text" className="block text-sm font-medium text-slate-700">
                    Question prompt
                  </label>
                  <textarea
                    id="q-text"
                    rows={3}
                    maxLength={FIELD_LIMITS.QUESTION_TEXT_MAX}
                    value={draft.text}
                    onChange={(e) => setDraft((prev) => ({ ...prev, text: e.target.value }))}
                    placeholder="What is the worst-case time complexity of inserting into a balanced BST?"
                    className="w-full p-3.5 rounded-xl bg-white border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="q-code" className="block text-sm font-medium text-slate-700">
                    Code snippet <span className="text-slate-400 font-normal">(optional)</span>
                  </label>
                  <textarea
                    id="q-code"
                    rows={4}
                    maxLength={FIELD_LIMITS.CODE_SNIPPET_MAX}
                    value={draft.codeSnippet}
                    onChange={(e) => setDraft((prev) => ({ ...prev, codeSnippet: e.target.value }))}
                    placeholder="function solve(nums) { ... }"
                    className="w-full p-3.5 rounded-xl bg-slate-900 border border-slate-800 font-mono text-xs leading-relaxed text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>

                <div className="space-y-2.5">
                  <span className="block text-sm font-medium text-slate-700">
                    Answer options <span className="text-xs text-slate-500 font-normal">(select the correct answer)</span>
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {OPTION_LABELS.map((label, idx) => {
                      const isCorrect = draft.correctOption === idx;
                      return (
                        <div
                          key={label}
                          className={`rounded-xl border p-2.5 flex items-center gap-2 transition-colors ${
                            isCorrect ? 'border-emerald-400 bg-emerald-50/50' : 'border-slate-300 bg-white'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setDraft((prev) => ({ ...prev, correctOption: idx }))}
                            aria-label={`Mark option ${label} as correct`}
                            aria-pressed={isCorrect}
                            className={`w-8 h-8 rounded-lg font-mono text-xs font-bold shrink-0 transition-colors cursor-pointer ${
                              isCorrect
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {label}
                          </button>
                          <input
                            type="text"
                            aria-label={`Option ${label}`}
                            maxLength={FIELD_LIMITS.OPTION_MAX}
                            value={draft.options[idx]}
                            onChange={(e) => updateOption(idx, e.target.value)}
                            placeholder={`Option ${label}`}
                            className="flex-1 min-w-0 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div className="space-y-1.5">
                    <label htmlFor="q-points" className="block text-sm font-medium text-slate-700">
                      Points
                    </label>
                    <div className="flex items-center gap-2">
                      {[10, 20, 50].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setDraft((prev) => ({ ...prev, points: val }))}
                          className={`px-3 h-10 rounded-xl text-xs font-mono font-semibold cursor-pointer transition-colors ${
                            draft.points === val
                              ? 'bg-slate-900 text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {val}
                        </button>
                      ))}
                      <input
                        id="q-points"
                        type="number"
                        min={FIELD_LIMITS.POINTS_MIN}
                        max={FIELD_LIMITS.POINTS_MAX}
                        value={draft.points}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            points: Number(e.target.value) || 0,
                          }))
                        }
                        className="w-20 h-10 px-3 rounded-xl border border-slate-300 font-mono text-sm text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="q-timer" className="block text-sm font-medium text-slate-700">
                      Timer (seconds)
                    </label>
                    <div className="flex items-center gap-2">
                      {[15, 30, 60].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setDraft((prev) => ({ ...prev, timerSeconds: val }))}
                          className={`px-3 h-10 rounded-xl text-xs font-mono font-semibold cursor-pointer transition-colors ${
                            draft.timerSeconds === val
                              ? 'bg-slate-900 text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {val}s
                        </button>
                      ))}
                      <input
                        id="q-timer"
                        type="number"
                        min={FIELD_LIMITS.TIMER_MIN}
                        max={FIELD_LIMITS.TIMER_MAX}
                        value={draft.timerSeconds}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            timerSeconds: Number(e.target.value) || 0,
                          }))
                        }
                        className="w-20 h-10 px-3 rounded-xl border border-slate-300 font-mono text-sm text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => handleSaveQuestion(true)}
                    className="flex-1 h-12 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {busyAction === 'push' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Play className="w-4 h-4" />
                    )}
                    <span>Push / Launch Question</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => handleSaveQuestion(false)}
                    className="sm:w-44 h-12 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-sm font-medium transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {busyAction === 'draft' ? 'Saving…' : 'Save as draft'}
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* Students Tab */}
        {tab === 'students' && (
          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                Classroom roster ({sortedStudents.length})
              </h2>
              <span className="text-xs text-slate-500">
                Tap +1 Bonus Star to reward participation
              </span>
            </div>
            {sortedStudents.length === 0 ? (
              <div className="p-10 text-center">
                <Users className="w-8 h-8 text-slate-300 mx-auto mb-3" />
                <p className="text-sm font-semibold text-slate-900">Waiting for students to join</p>
                <p className="text-xs text-slate-500 mt-1">
                  Share room code{' '}
                  <span className="font-mono font-semibold text-slate-800">{classroom.roomCode}</span>{' '}
                  with your session.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {sortedStudents.map((student) => (
                  <div
                    key={student.userId}
                    className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors min-h-[64px]"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{student.name}</p>
                      <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                        {student.score} pts · {student.autoStars} auto · {student.bonusStars} bonus stars
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={awardingId === student.userId}
                      onClick={() => handleAwardStar(student.userId)}
                      className="h-11 px-4 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <Star className="w-4 h-4 fill-amber-400 text-amber-500" />
                      <span>{awardingId === student.userId ? 'Adding…' : '+1 Bonus Star'}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Leaderboard Tab */}
        {tab === 'leaderboard' && (
          <Leaderboard
            members={members}
            onAwardStar={handleAwardStar}
            awardingId={awardingId}
          />
        )}

        {/* History Tab */}
        {tab === 'history' && uid && (
          <History questions={questions} responses={responses} userId={uid} isTeacher />
        )}
      </main>

      {/* Mobile-First Thumb Zone Bottom Navigation */}
      <nav
        aria-label="Teacher room navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-4 items-center"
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
