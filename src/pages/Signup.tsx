import React, { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, GraduationCap, Loader2, Presentation } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { UserRole } from '../types/quiz';
import { FIELD_LIMITS, formatFirebaseAuthError } from '../utils/quizLogic';

const HERO_IMAGE_SRC = '/src/assets/images/dsa_classroom_hero_1798801365009.jpg';

export function Signup() {
  const {
    signupWithEmail,
    loginWithGoogle,
    completeGoogleProfile,
    firebaseUser,
    profile,
    authReady,
    needsRoleSelection,
    logout,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isCompletingGoogle = Boolean(
    needsRoleSelection || (location.state as { completeGoogle?: boolean } | null)?.completeGoogle,
  );

  const [role, setRole] = useState<UserRole>('student');
  const [name, setName] = useState(firebaseUser?.displayName || '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [imageError, setImageError] = useState(false);

  if (authReady && firebaseUser && profile) {
    return <Navigate to="/dashboard" replace />;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (isCompletingGoogle && firebaseUser) {
      if (!name.trim()) {
        setError('Enter your display name to finish setting up your account.');
        return;
      }
      setSubmitting(true);
      try {
        await completeGoogleProfile(role, name.trim());
        navigate('/dashboard');
      } catch (err) {
        setError(formatFirebaseAuthError(err));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!name.trim()) {
      setError('Enter your full name.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Choose a password with at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      await signupWithEmail(name, email, password, role);
      navigate('/dashboard');
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleSignup() {
    setError(null);
    setGoogleLoading(true);
    try {
      await loginWithGoogle(role);
      navigate('/dashboard');
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 grid grid-cols-1 lg:grid-cols-12 items-stretch">
      <section className="relative hidden lg:flex lg:col-span-6 xl:col-span-7 bg-slate-900 overflow-hidden flex-col justify-between p-10">
        {!imageError ? (
          <img
            src={HERO_IMAGE_SRC}
            alt="Isometric illustration of binary trees, graph nodes, and sorted array bars"
            referrerPolicy="no-referrer"
            onError={() => setImageError(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-90"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-slate-800 to-blue-950" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-900/35 to-slate-950/30" />

        <div className="relative z-10">
          <span className="text-xl font-bold tracking-tight text-white">AlgoRoom</span>
        </div>

        <div className="relative z-10 max-w-lg space-y-3">
          <h1 className="text-3xl xl:text-4xl font-bold tracking-tight text-white leading-tight [text-wrap:balance]">
            Interactive DSA sessions built for real-time speed
          </h1>
          <p className="text-base text-slate-200 leading-relaxed">
            Teachers control live questions, locks, reopens, and bonus stars. Students answer with
            instant feedback, climb the leaderboard, and revise missed questions.
          </p>
        </div>
      </section>

      <main className="lg:col-span-6 xl:col-span-5 bg-white flex items-center justify-center p-5 sm:p-10">
        <div className="w-full max-w-md space-y-5 sm:space-y-6">
          <div className="lg:hidden">
            <span className="text-xl font-bold tracking-tight text-slate-900">AlgoRoom</span>
          </div>

          <div className="space-y-1.5">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
              {isCompletingGoogle ? 'Choose your role' : 'Create your account'}
            </h2>
            <p className="text-sm text-slate-600">
              {isCompletingGoogle
                ? 'Select how you will use AlgoRoom. Your role cannot be changed later.'
                : 'Pick your role to launch classrooms or join live DSA quizzes.'}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-slate-700">Account role</legend>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setRole('student')}
                  aria-pressed={role === 'student'}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer min-h-[68px] ${
                    role === 'student'
                      ? 'border-blue-600 bg-blue-50/70 text-slate-900 ring-1 ring-blue-600'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <GraduationCap
                    className={`w-4 h-4 mb-1.5 ${
                      role === 'student' ? 'text-blue-600' : 'text-slate-400'
                    }`}
                  />
                  <span className="block text-sm font-semibold leading-tight">Student</span>
                  <span className="block text-xs text-slate-500 mt-0.5">Join live quizzes</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRole('teacher')}
                  aria-pressed={role === 'teacher'}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer min-h-[68px] ${
                    role === 'teacher'
                      ? 'border-blue-600 bg-blue-50/70 text-slate-900 ring-1 ring-blue-600'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <Presentation
                    className={`w-4 h-4 mb-1.5 ${
                      role === 'teacher' ? 'text-blue-600' : 'text-slate-400'
                    }`}
                  />
                  <span className="block text-sm font-semibold leading-tight">Teacher (Admin)</span>
                  <span className="block text-xs text-slate-500 mt-0.5">Host & control rooms</span>
                </button>
              </div>
            </fieldset>

            <div className="space-y-1">
              <label htmlFor="signup-name" className="block text-sm font-medium text-slate-700">
                Full name
              </label>
              <input
                id="signup-name"
                type="text"
                autoComplete="name"
                required
                maxLength={FIELD_LIMITS.NAME_MAX}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={role === 'teacher' ? 'Dr. Priya Nair' : 'Arjun Kumar'}
                className="w-full h-11 px-3.5 rounded-xl bg-slate-50/70 border border-slate-300 text-slate-900 text-sm placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-colors"
              />
            </div>

            {!isCompletingGoogle && (
              <>
                <div className="space-y-1">
                  <label htmlFor="signup-email" className="block text-sm font-medium text-slate-700">
                    Email address
                  </label>
                  <input
                    id="signup-email"
                    type="email"
                    autoComplete="email"
                    required
                    maxLength={FIELD_LIMITS.EMAIL_MAX}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@university.edu"
                    className="w-full h-11 px-3.5 rounded-xl bg-slate-50/70 border border-slate-300 text-slate-900 text-sm placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-colors"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="signup-password"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="signup-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 6 characters"
                      className="w-full h-11 pl-3.5 pr-11 rounded-xl bg-slate-50/70 border border-slate-300 text-slate-900 text-sm placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-0 top-0 h-11 w-11 flex items-center justify-center text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={submitting || googleLoading}
              className="w-full h-11 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {submitting
                  ? 'Saving account…'
                  : isCompletingGoogle
                    ? `Continue as ${role === 'teacher' ? 'Teacher' : 'Student'}`
                    : `Create ${role === 'teacher' ? 'Teacher' : 'Student'} account`}
              </span>
            </button>
          </form>

          {!isCompletingGoogle ? (
            <>
              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200" />
                </div>
                <div className="relative flex justify-center text-xs text-slate-500">
                  <span className="bg-white px-3">or continue with</span>
                </div>
              </div>

              <button
                type="button"
                disabled={googleLoading || submitting}
                onClick={handleGoogleSignup}
                className="w-full h-11 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-sm font-medium transition-colors flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60"
              >
                {googleLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                  </svg>
                )}
                <span>Sign up with Google as {role === 'teacher' ? 'Teacher' : 'Student'}</span>
              </button>

              <p className="text-center text-sm text-slate-600">
                Already have an account?{' '}
                <Link to="/login" className="font-semibold text-blue-600 hover:text-blue-700">
                  Sign in
                </Link>
              </p>
            </>
          ) : (
            <button
              type="button"
              onClick={logout}
              className="w-full text-center text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Sign out and use another account
            </button>
          )}
        </div>
      </main>
    </div>
  );
}
