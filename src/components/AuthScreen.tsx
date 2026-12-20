import React, { useState } from 'react';
import { Bell, CalendarCheck2, Lock, Mail, Moon, ShieldCheck, Sun, TrendingUp, Trophy, User } from 'lucide-react';
import { auth, firebaseProjectId, isFirebaseConfigured } from '../lib/firebase.ts';
import { formatReadableFirebaseError } from '../lib/firebaseErrors.ts';
import { loginWithEmail, registerWithEmail, sendPasswordReset } from '../services/authService.ts';
import type { PublicUser, UserSettings } from '../lib/types.ts';

interface AuthScreenProps {
  onAuthenticated: (user: PublicUser, settings: UserSettings) => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

type AuthMode = 'login' | 'register' | 'forgot';

export function AuthScreen({ onAuthenticated, isDark, onToggleTheme }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('register');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);

    try {
      if (mode === 'register') {
        const res = await registerWithEmail({
          name,
          email,
          password,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Karachi',
        });
        setMessage('Account created! A verification email has been sent to your inbox.');
        onAuthenticated(res.profile, res.settings);
      } else if (mode === 'login') {
        const res = await loginWithEmail({ email, password });
        onAuthenticated(res.profile, res.settings);
      } else if (mode === 'forgot') {
        await sendPasswordReset(email);
        setMessage('Password reset email sent. Check your inbox and spam folder to choose a new password.');
      }
    } catch (err) {
      const msg = formatReadableFirebaseError(err);
      if (auth.currentUser && msg.toLowerCase().includes('permission denied')) {
        // Firebase Auth succeeded; App.tsx onAuthStateChanged transitions to the verification/rules screen
        return;
      }
      setError(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#eef2fc] dark:bg-[#0b0f1f] text-slate-900 dark:text-slate-100">
      {/* Left Brand Showcase */}
      <div className="lg:w-1/2 xl:w-[52%] bg-gradient-to-br from-[#131738] via-[#211c59] to-[#3b1d78] text-white p-8 lg:p-14 flex flex-col justify-between relative overflow-hidden">
        <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-violet-500/20 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-80 h-80 rounded-full bg-blue-500/20 blur-3xl pointer-events-none" />

        <div className="relative flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src="/icon.svg" alt="Mera Reminder logo" className="w-11 h-11 rounded-xl shadow-lg" />
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight leading-none">Mera Reminder</h1>
              <p className="text-xs text-violet-200 mt-1">Plan • Track • Achieve</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 transition cursor-pointer"
            aria-label="Toggle theme"
          >
            {isDark ? <Sun className="w-5 h-5 text-amber-300" /> : <Moon className="w-5 h-5 text-violet-200" />}
          </button>
        </div>

        <div className="relative my-10 lg:my-0">
          <h2 className="text-3xl sm:text-4xl xl:text-5xl font-extrabold leading-tight max-w-lg [text-wrap:balance]">
            Your complete personal life management system.
          </h2>
          <p className="mt-4 text-violet-100/85 text-base max-w-lg leading-relaxed">
            Plan your hourly day, keep track of the five daily prayers and Islamic habits, finish 7-day and 21-day challenges, manage receivables, payables, income, expenses, and savings goals in one focused workspace.
          </p>

          <div className="mt-8 grid grid-cols-2 gap-4 max-w-lg">
            <div className="rounded-2xl bg-white/10 backdrop-blur-sm border border-white/15 p-4">
              <CalendarCheck2 className="w-5 h-5 text-emerald-300 mb-2" />
              <div className="font-semibold text-sm">Hourly Planner & Targets</div>
              <div className="text-xs text-violet-200/80 mt-0.5">12 AM to 11 PM schedule with overlap alerts</div>
            </div>
            <div className="rounded-2xl bg-white/10 backdrop-blur-sm border border-white/15 p-4">
              <Trophy className="w-5 h-5 text-amber-300 mb-2" />
              <div className="font-semibold text-sm">Habits & Challenges</div>
              <div className="text-xs text-violet-200/80 mt-0.5">5 prayers, Sadqa, Quran, 7 & 21-day streaks</div>
            </div>
            <div className="rounded-2xl bg-white/10 backdrop-blur-sm border border-white/15 p-4">
              <TrendingUp className="w-5 h-5 text-sky-300 mb-2" />
              <div className="font-semibold text-sm">Money & Savings Ledger</div>
              <div className="text-xs text-violet-200/80 mt-0.5">Partial payments, income, expenses & goals</div>
            </div>
            <div className="rounded-2xl bg-white/10 backdrop-blur-sm border border-white/15 p-4">
              <Bell className="w-5 h-5 text-pink-300 mb-2" />
              <div className="font-semibold text-sm">Smart Push Reminders</div>
              <div className="text-xs text-violet-200/80 mt-0.5">PWA ready with quiet hours & FCM hooks</div>
            </div>
          </div>
        </div>

        <div className="relative flex flex-wrap items-center gap-3 text-xs text-violet-200/80">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-300" />
            Firebase Authentication & isolated Cloud Firestore records
          </span>
        </div>
      </div>

      {/* Right Auth Form */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xl p-7 sm:p-9">
          <div className="flex items-center gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 mb-6">
            <button
              type="button"
              onClick={() => { setMode('login'); setError(''); setMessage(''); }}
              className={`flex-1 py-2 text-sm font-semibold rounded-lg transition cursor-pointer ${
                mode === 'login' ? 'bg-white dark:bg-slate-900 text-violet-700 dark:text-violet-300 shadow-sm' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => { setMode('register'); setError(''); setMessage(''); }}
              className={`flex-1 py-2 text-sm font-semibold rounded-lg transition cursor-pointer ${
                mode === 'register' ? 'bg-white dark:bg-slate-900 text-violet-700 dark:text-violet-300 shadow-sm' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Create Account
            </button>
          </div>

          <h3 className="text-2xl font-bold text-slate-900 dark:text-white">
            {mode === 'login' && 'Welcome back'}
            {mode === 'register' && 'Start planning today'}
            {mode === 'forgot' && 'Reset your password'}
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {mode === 'login' && 'Sign in to access your synced personal workspace.'}
            {mode === 'register' && 'Create your Mera Reminder account backed by Firebase.'}
            {mode === 'forgot' && 'Enter your email to receive a Firebase password reset link.'}
          </p>

          {!isFirebaseConfigured && (
            <div className="mt-4 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-200">
              Firebase environment variables (`VITE_FIREBASE_*`) are missing. Check your `.env` file and restart the dev server.
            </div>
          )}

          {isFirebaseConfigured && (
            <div className="mt-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 px-3.5 py-2 text-xs text-emerald-800 dark:text-emerald-200">
              Connected to Firebase project: <span className="font-semibold font-mono">{firebaseProjectId}</span>
            </div>
          )}

          {error && (
            <div className="mt-4 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-sm text-rose-700 dark:text-rose-200">
              {error}
            </div>
          )}

          {message && (
            <div className="mt-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-3.5 py-2.5 text-sm text-emerald-700 dark:text-emerald-200">
              {message}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Full name</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Email address</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                />
              </div>
            </div>

            {(mode === 'login' || mode === 'register') && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={mode === 'register' ? 6 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'register' ? 'At least 6 characters' : 'Enter password'}
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={busy || !isFirebaseConfigured}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white font-semibold text-sm shadow-lg shadow-violet-600/20 hover:opacity-95 disabled:opacity-60 transition cursor-pointer"
            >
              {busy ? 'Please wait...' : mode === 'login' ? 'Sign In' : mode === 'register' ? 'Create Account' : 'Send Reset Email'}
            </button>
          </form>

          {mode === 'login' && (
            <button
              type="button"
              onClick={() => { setMode('forgot'); setError(''); setMessage(''); }}
              className="mt-4 w-full text-center text-xs font-semibold text-violet-600 dark:text-violet-400 hover:underline cursor-pointer"
            >
              Forgot password?
            </button>
          )}
          {mode === 'forgot' && (
            <button
              type="button"
              onClick={() => { setMode('login'); setError(''); setMessage(''); }}
              className="mt-4 w-full text-center text-xs font-semibold text-slate-600 dark:text-slate-400 hover:underline cursor-pointer"
            >
              Back to Sign In
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
