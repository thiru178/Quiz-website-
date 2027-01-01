import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { ArrowRight, Check, Copy, Loader2, Plus, Star, Trophy } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { Navbar } from '../components/Navbar';
import { createClassroom, joinClassroomByCode } from '../services/quizService';
import type { Classroom, Enrollment } from '../types/quiz';
import { FIELD_LIMITS, normalizeRoomCode } from '../utils/quizLogic';

export function Dashboard() {
  const { profile, authReady, firebaseUser } = useAuth();
  const navigate = useNavigate();

  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [loadingList, setLoadingList] = useState(true);

  const [newRoomName, setNewRoomName] = useState('');
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const isTeacher = profile?.role === 'teacher';
  const uid = firebaseUser?.uid;

  useEffect(() => {
    if (!authReady || !uid || !profile) return;

    setLoadingList(true);

    if (profile.role === 'teacher') {
      // Teacher dashboard: scoped query on classrooms owned by this teacher
      const q = query(
        collection(db, 'classrooms'),
        where('teacherId', '==', uid),
        limit(50),
      );
      const unsubscribe = onSnapshot(
        q,
        (snap) => {
          const rows = snap.docs
            .map((d) => d.data() as Classroom)
            .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
          setClassrooms(rows);
          setLoadingList(false);
        },
        (error) => {
          setLoadingList(false);
          handleFirestoreError(error, OperationType.LIST, 'classrooms');
        },
      );
      return unsubscribe;
    }

    // Student dashboard: scoped listener on user's enrollments index
    const q = query(collection(db, 'users', uid, 'enrollments'), limit(50));
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs
          .map((d) => d.data() as Enrollment)
          .sort((a, b) => (b.joinedAt?.toMillis() ?? 0) - (a.joinedAt?.toMillis() ?? 0));
        setEnrollments(rows);
        setLoadingList(false);
      },
      (error) => {
        setLoadingList(false);
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/enrollments`);
      },
    );
    return unsubscribe;
  }, [authReady, uid, profile]);

  async function handleCreateClassroom(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setFormError(null);
    setFormSuccess(null);

    const trimmed = newRoomName.trim();
    if (!trimmed) {
      setFormError('Enter a classroom name (for example, "DSA Batch A — Morning").');
      return;
    }

    setSubmitting(true);
    try {
      const result = await createClassroom(profile, trimmed);
      setNewRoomName('');
      setFormSuccess(`Created "${trimmed}" with room code ${result.roomCode}.`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to create classroom.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleJoinClassroom(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setFormError(null);
    setFormSuccess(null);

    setSubmitting(true);
    try {
      const joined = await joinClassroomByCode(profile, roomCodeInput);
      setRoomCodeInput('');
      navigate(`/student/room/${joined.roomId}`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to join classroom.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      window.setTimeout(() => setCopiedCode(null), 1600);
    } catch {
      // Clipboard unavailable
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-6">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              {isTeacher ? 'Your classrooms' : 'Joined classrooms'}
            </h1>
            <p className="text-sm text-slate-600">
              {isTeacher
                ? 'Create a session to generate a 6-character room code and launch live DSA quizzes.'
                : 'Enter the 6-character room code shared by your teacher to join live quizzes.'}
            </p>
          </div>
          {!isTeacher && profile && (
            <div className="flex items-center gap-5 text-sm tabular-nums shrink-0">
              <div className="flex items-center gap-1.5 text-slate-700">
                <Trophy className="w-4 h-4 text-blue-600" />
                <span className="font-mono font-semibold text-slate-900">{profile.totalScore}</span>
                <span className="text-slate-500">pts</span>
              </div>
              <div className="flex items-center gap-1.5 text-slate-700">
                <Star className="w-4 h-4 fill-amber-400 text-amber-500" />
                <span className="font-mono font-semibold text-slate-900">
                  {profile.stars + profile.bonusStars}
                </span>
                <span className="text-slate-500">stars</span>
              </div>
            </div>
          )}
        </div>

        <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
          {isTeacher ? (
            <form onSubmit={handleCreateClassroom} className="space-y-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Create a new classroom</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  A unique 6-character room code is generated automatically.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <label htmlFor="classroom-name" className="sr-only">
                  Classroom name
                </label>
                <input
                  id="classroom-name"
                  type="text"
                  maxLength={FIELD_LIMITS.CLASSROOM_NAME_MAX}
                  value={newRoomName}
                  onChange={(e) => setNewRoomName(e.target.value)}
                  placeholder="e.g., DSA Cohort — Graphs & DP"
                  className="flex-1 h-11 px-4 rounded-xl bg-white border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="h-11 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                  <span>Create classroom</span>
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleJoinClassroom} className="space-y-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Join with room code</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ask your instructor for the 6-character code displayed on their screen.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <label htmlFor="join-room-code" className="sr-only">
                  Room code
                </label>
                <input
                  id="join-room-code"
                  type="text"
                  maxLength={6}
                  value={roomCodeInput}
                  onChange={(e) => setRoomCodeInput(normalizeRoomCode(e.target.value))}
                  placeholder="DSA101"
                  className="flex-1 sm:max-w-xs h-11 px-4 rounded-xl bg-white border border-slate-300 font-mono text-base tracking-widest uppercase text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="h-11 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  <span>Join classroom</span>
                  {!submitting && <ArrowRight className="w-4 h-4" />}
                </button>
              </div>
            </form>
          )}

          {formError && (
            <p role="alert" className="mt-3 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-4 py-2.5">
              {formError}
            </p>
          )}
          {formSuccess && (
            <p role="status" className="mt-3 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5">
              {formSuccess}
            </p>
          )}
        </section>

        <section className="space-y-4">
          {loadingList ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-36 rounded-2xl border border-slate-200 bg-white animate-pulse p-5"
                />
              ))}
            </div>
          ) : isTeacher ? (
            classrooms.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
                <h3 className="text-base font-semibold text-slate-900">No classrooms yet</h3>
                <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">
                  Create your first DSA classroom above to open the mobile-first live teacher remote.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {classrooms.map((room) => (
                  <article
                    key={room.id}
                    className="bg-white border border-slate-200 hover:border-slate-300 rounded-2xl p-5 flex flex-col justify-between gap-5 transition-colors"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span>{room.activeQuestionId ? 'Question live' : 'Ready to launch'}</span>
                        <button
                          type="button"
                          onClick={() => handleCopyCode(room.roomCode)}
                          aria-label={`Copy room code ${room.roomCode}`}
                          className="inline-flex items-center gap-1 font-mono font-semibold text-slate-800 hover:text-blue-600 cursor-pointer"
                        >
                          {copiedCode === room.roomCode ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 text-slate-400" />
                          )}
                          {room.roomCode}
                        </button>
                      </div>
                      <h3 className="text-lg font-bold text-slate-900 leading-snug line-clamp-2">
                        {room.name}
                      </h3>
                    </div>

                    <Link
                      to={`/teacher/room/${room.id}`}
                      className="inline-flex items-center justify-between px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium transition-colors"
                    >
                      <span>Open live remote</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </article>
                ))}
              </div>
            )
          ) : enrollments.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
              <h3 className="text-base font-semibold text-slate-900">No joined classrooms</h3>
              <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">
                Enter your instructor&apos;s 6-character room code above to access live quizzes and track your stars.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {enrollments.map((enrollment) => (
                <article
                  key={enrollment.roomId}
                  className="bg-white border border-slate-200 hover:border-slate-300 rounded-2xl p-5 flex flex-col justify-between gap-5 transition-colors"
                >
                  <div className="space-y-2">
                    <div className="text-xs text-slate-500 flex items-center gap-2">
                      <span className="font-mono font-semibold text-slate-700">
                        {enrollment.roomCode}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{enrollment.teacherName}</span>
                    </div>
                    <h3 className="text-lg font-bold text-slate-900 leading-snug line-clamp-2">
                      {enrollment.name}
                    </h3>
                  </div>

                  <Link
                    to={`/student/room/${enrollment.roomId}`}
                    className="inline-flex items-center justify-between px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium transition-colors"
                  >
                    <span>Enter classroom</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
