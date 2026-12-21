import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CalendarCheck2,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  MoonStar,
  PiggyBank,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { formatApiError } from '../lib/api.ts';
import type { PublicUser } from '../lib/types.ts';
import {
  confirmPasswordReset,
  loginAccount,
  registerAccount,
  requestPasswordReset,
} from '../services/authService.ts';

export type AuthMode = 'login' | 'signup' | 'forgot' | 'reset';

interface AuthViewProps {
  initialMode: AuthMode;
  resetToken: string;
  dbConnected: boolean;
  dbConfigured: boolean;
  onModeChange: (mode: AuthMode, token?: string) => void;
  onAuthenticated: (user: PublicUser) => void;
  onRetryConnection: () => void;
  retryBusy?: boolean;
}

const FEATURES = [
  { icon: CalendarCheck2, title: 'Daily Planner & Targets', desc: 'Organize tasks, time blocks, and top priorities with clarity.' },
  { icon: MoonStar, title: 'Islamic Habits & Challenges', desc: 'Stay consistent with prayers, Quran, dhikr, and 7/21-day streaks.' },
  { icon: PiggyBank, title: 'Private Money & Savings', desc: 'Track income, expenses, loans, and savings goals privately.' },
];

export function AuthView({
  initialMode,
  resetToken,
  dbConnected,
  dbConfigured,
  onModeChange,
  onAuthenticated,
  onRetryConnection,
  retryBusy = false,
}: AuthViewProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [previewResetUrl, setPreviewResetUrl] = useState('');

  useEffect(() => {
    setMode(initialMode);
    setError('');
    setSuccess('');
    if (initialMode !== 'forgot') {
      setPreviewResetUrl('');
    }
  }, [initialMode]);

  const switchMode = (next: AuthMode, token?: string) => {
    setMode(next);
    setError('');
    setSuccess('');
    setPreviewResetUrl('');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirm(false);
    onModeChange(next, token);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }
    setBusy(true);
    try {
      const res = await loginAccount({ email: trimmedEmail, password, rememberMe });
      onAuthenticated(res.user);
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();
    if (trimmedName.length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await registerAccount({
        name: trimmedName,
        email: trimmedEmail,
        password,
        confirmPassword,
      });
      onAuthenticated(res.user);
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setPreviewResetUrl('');
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Please enter the email address linked to your account.');
      return;
    }
    setBusy(true);
    try {
      const res = await requestPasswordReset(trimmedEmail);
      setSuccess(res.message);
      if (res.previewResetUrl) {
        setPreviewResetUrl(res.previewResetUrl);
      }
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!resetToken) {
      setError('Reset link is missing or invalid. Please request a new password reset.');
      return;
    }
    if (password.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await confirmPasswordReset({ token: resetToken, password, confirmPassword });
      setSuccess(res.message || 'Password updated successfully. You can now sign in.');
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const openPreviewResetLink = () => {
    if (!previewResetUrl) return;
    try {
      const parsed = new URL(previewResetUrl, window.location.origin);
      const token = parsed.searchParams.get('token') || '';
      if (token) {
        switchMode('reset', token);
      }
    } catch {
      const idx = previewResetUrl.indexOf('token=');
      if (idx >= 0) {
        const token = decodeURIComponent(previewResetUrl.slice(idx + 6).split('&')[0]);
        if (token) switchMode('reset', token);
      }
    }
  };

  return (
    <div className="min-h-screen w-full relative overflow-hidden bg-[#0b0e26] text-white flex items-center justify-center p-4 sm:p-6">
      {/* Subtle animated ambient background */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <motion.div
          animate={{ x: [0, 30, -15, 0], y: [0, -25, 20, 0] }}
          transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute -top-32 -left-32 w-96 h-96 rounded-full bg-violet-600/25 blur-3xl"
        />
        <motion.div
          animate={{ x: [0, -25, 20, 0], y: [0, 30, -15, 0] }}
          transition={{ duration: 22, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute -bottom-32 -right-32 w-[28rem] h-[28rem] rounded-full bg-indigo-500/20 blur-3xl"
        />
        <div className="absolute top-1/3 right-1/4 w-64 h-64 rounded-full bg-amber-400/10 blur-3xl" />
      </div>

      <div className="relative z-10 w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 rounded-3xl overflow-hidden border border-white/10 bg-[#13173a]/75 backdrop-blur-xl shadow-2xl shadow-black/40">
        {/* Left Brand Showcase Panel */}
        <div className="lg:col-span-5 hidden lg:flex flex-col justify-between p-9 bg-gradient-to-br from-indigo-950/90 via-[#151a44] to-[#0f1330] border-r border-white/10">
          <div className="space-y-8">
            <div className="flex items-center gap-3.5">
              <img src="/icon.svg" alt="Mera Reminder" className="w-12 h-12 rounded-2xl shadow-lg shadow-violet-900/40" />
              <div>
                <div className="text-xl font-extrabold text-amber-300 tracking-tight">Mera Reminder</div>
                <div className="text-xs text-indigo-200/80 font-medium">Plan · Track · Achieve</div>
              </div>
            </div>

            <div className="space-y-3">
              <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-white">
                Your personal life, faith &amp; finances in one calm workspace.
              </h1>
              <p className="text-sm text-indigo-100/75 leading-relaxed">
                Every account is completely private and isolated. Sign in to pick up right where you left off across all your devices.
              </p>
            </div>

            <div className="space-y-4 pt-2">
              {FEATURES.map((feat, idx) => {
                const Icon = feat.icon;
                return (
                  <motion.div
                    key={feat.title}
                    initial={{ opacity: 0, x: -12 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.1 + idx * 0.08 }}
                    className="flex items-start gap-3.5"
                  >
                    <div className="w-9 h-9 rounded-xl bg-violet-500/20 border border-violet-400/25 text-amber-300 flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-white">{feat.title}</div>
                      <div className="text-xs text-indigo-200/75 leading-relaxed">{feat.desc}</div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </div>

          <div className="pt-8 border-t border-white/10 flex items-center gap-2.5 text-xs text-indigo-200/80">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Private account isolation with encrypted sessions &amp; hashed passwords.</span>
          </div>
        </div>

        {/* Right Auth Form Panel */}
        <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center bg-white dark:bg-[#111533] text-slate-900 dark:text-white">
          {/* Mobile Brand Header */}
          <div className="lg:hidden flex items-center gap-3 mb-6">
            <img src="/icon.svg" alt="Mera Reminder" className="w-10 h-10 rounded-xl shadow-md" />
            <div>
              <div className="text-base font-extrabold text-indigo-900 dark:text-amber-300">Mera Reminder</div>
              <div className="text-[11px] text-slate-500 dark:text-indigo-200/75">Plan · Track · Achieve</div>
            </div>
          </div>

          {/* Database Warning (honest if unconfigured/unreachable) */}
          {!dbConnected && (
            <div className="mb-5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 px-4 py-3 flex items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
              <div className="flex items-start gap-2">
                <Database className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <span>
                  {dbConfigured
                    ? 'Connecting to database was blocked. Check Atlas Network Access and retry.'
                    : 'Database not connected yet. Set MONGODB_URI on the server to sign in.'}
                </span>
              </div>
              <button
                type="button"
                onClick={onRetryConnection}
                disabled={retryBusy}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold shrink-0 cursor-pointer disabled:opacity-60"
              >
                {retryBusy ? 'Checking…' : 'Retry'}
              </button>
            </div>
          )}

          <AnimatePresence mode="wait">
            <motion.div
              key={mode}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
              className="space-y-5"
            >
              {/* Heading */}
              <div className="space-y-1.5">
                {mode === 'login' && (
                  <>
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-violet-600 dark:text-amber-300">
                      <Sparkles className="w-3.5 h-3.5" /> Welcome back
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Sign in to your account</h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400">Access your private tasks, habits, reminders, and finances.</p>
                  </>
                )}
                {mode === 'signup' && (
                  <>
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-violet-600 dark:text-amber-300">
                      <Sparkles className="w-3.5 h-3.5" /> Get started
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Create your account</h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400">Start organizing your personal routine in seconds with private storage.</p>
                  </>
                )}
                {mode === 'forgot' && (
                  <>
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-600 dark:text-amber-300 hover:underline cursor-pointer mb-1"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
                    </button>
                    <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Forgot your password?</h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400">Enter your email address and we will prepare a secure password reset link.</p>
                  </>
                )}
                {mode === 'reset' && (
                  <>
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-600 dark:text-amber-300 hover:underline cursor-pointer mb-1"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
                    </button>
                    <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Set a new password</h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400">Choose a strong password (at least 8 characters) to secure your account.</p>
                  </>
                )}
              </div>

              {/* Alerts */}
              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-4 py-3 text-xs sm:text-sm text-rose-700 dark:text-rose-200 flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </motion.div>
              )}
              {success && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-4 py-3 text-xs sm:text-sm text-emerald-800 dark:text-emerald-200 space-y-2.5"
                >
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{success}</span>
                  </div>
                  {previewResetUrl && (
                    <button
                      type="button"
                      onClick={openPreviewResetLink}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" /> Open Reset Link
                    </button>
                  )}
                  {mode === 'reset' && (
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                    >
                      Continue to Sign In <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </motion.div>
              )}

              {/* LOGIN FORM */}
              {mode === 'login' && (
                <form onSubmit={handleLogin} className="space-y-4">
                  <div className="space-y-1.5">
                    <label htmlFor="login-email" className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="login-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 transition"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="login-password" className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full pl-10 pr-11 py-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 transition"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs">
                    <label className="inline-flex items-center gap-2 cursor-pointer select-none text-slate-600 dark:text-slate-300 font-medium">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 text-violet-600 focus:ring-violet-500 accent-violet-600"
                      />
                      Remember me for 30 days
                    </label>
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="font-bold text-violet-600 dark:text-amber-300 hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={busy || !dbConnected}
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white text-sm font-bold shadow-lg shadow-violet-600/25 flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
                  >
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                    {busy ? 'Signing in…' : 'Sign In'}
                    {!busy && <ArrowRight className="w-4 h-4" />}
                  </button>

                  <p className="text-center text-xs sm:text-sm text-slate-500 dark:text-slate-400 pt-2">
                    Don&apos;t have an account?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('signup')}
                      className="font-bold text-violet-600 dark:text-amber-300 hover:underline cursor-pointer"
                    >
                      Create account
                    </button>
                  </p>
                </form>
              )}

              {/* SIGNUP FORM */}
              {mode === 'signup' && (
                <form onSubmit={handleSignup} className="space-y-3.5">
                  <div className="space-y-1">
                    <label htmlFor="signup-name" className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                      Full Name
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="signup-name"
                        type="text"
                        autoComplete="name"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Your full name"
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 transition"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="signup-email" className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="signup-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 transition"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label htmlFor="signup-password" className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                        Password
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="signup-password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          required
                          minLength={8}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Min. 8 chars"
                          className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 transition"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="signup-confirm" className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                        Confirm Password
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="signup-confirm"
                          type={showConfirm ? 'text' : 'password'}
                          autoComplete="new-password"
                          required
                          minLength={8}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Repeat password"
                          className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 transition"
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirm((v) => !v)}
                          aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                        >
                          {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy || !dbConnected}
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white text-sm font-bold shadow-lg shadow-violet-600/25 flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60 mt-1"
                  >
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                    {busy ? 'Creating account…' : 'Create Account'}
                    {!busy && <ArrowRight className="w-4 h-4" />}
                  </button>

                  <p className="text-center text-xs sm:text-sm text-slate-500 dark:text-slate-400 pt-1">
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="font-bold text-violet-600 dark:text-amber-300 hover:underline cursor-pointer"
                    >
                      Sign in
                    </button>
                  </p>
                </form>
              )}

              {/* FORGOT PASSWORD FORM */}
              {mode === 'forgot' && (
                <form onSubmit={handleForgot} className="space-y-4">
                  <div className="space-y-1.5">
                    <label htmlFor="forgot-email" className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                      Registered Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="forgot-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 transition"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy || !dbConnected}
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white text-sm font-bold shadow-lg shadow-violet-600/25 flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
                  >
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                    {busy ? 'Generating link…' : 'Send Reset Link'}
                  </button>
                </form>
              )}

              {/* RESET PASSWORD FORM */}
              {mode === 'reset' && (
                <form onSubmit={handleReset} className="space-y-4">
                  <div className="space-y-1.5">
                    <label htmlFor="reset-password" className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                      New Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="reset-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="At least 8 characters"
                        className="w-full pl-10 pr-11 py-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 transition"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="reset-confirm" className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                      Confirm New Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="reset-confirm"
                        type={showConfirm ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        minLength={8}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repeat new password"
                        className="w-full pl-10 pr-11 py-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 transition"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirm((v) => !v)}
                        aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      >
                        {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy || !dbConnected}
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white text-sm font-bold shadow-lg shadow-violet-600/25 flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
                  >
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                    {busy ? 'Updating password…' : 'Update Password'}
                  </button>
                </form>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
