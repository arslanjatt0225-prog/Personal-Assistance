import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  BarChart3,
  Bell,
  BellRing,
  CalendarDays,
  Crown,
  Home,
  LogOut,
  MailWarning,
  Menu,
  Moon,
  MoonStar,
  MoreHorizontal,
  PiggyBank,
  Search,
  Settings,
  Share2,
  Sun,
  Target,
  Trophy,
  Wallet,
  X,
} from 'lucide-react';
import { localTodayIso } from './lib/api.ts';
import { auth, firebaseProjectId, testFirestoreConnection } from './lib/firebase.ts';
import { formatReadableFirebaseError } from './lib/firebaseErrors.ts';
import type { DashboardData, NavModule, PublicUser, ThemeMode, UserSettings } from './lib/types.ts';
import {
  buildFallbackUserDocuments,
  ensureUserDocuments,
  logoutFirebase,
  refreshEmailVerification,
  resendVerificationEmail,
  subscribeToAuth,
} from './services/authService.ts';
import { globalSearch, loadDashboardData } from './services/dashboardService.ts';
import { DEFAULT_EXPENSE_CATEGORIES, DEFAULT_INCOME_CATEGORIES, DEFAULT_TASK_CATEGORIES } from './services/firestoreHelpers.ts';
import { logHabitEntry } from './services/habitService.ts';
import { subscribeForegroundMessages } from './services/notificationService.ts';
import { getUserSettingsWithCategories, updateUserSettingsDoc } from './services/settingsService.ts';
import { subscribeTasks, updateTask } from './services/taskService.ts';
import { AuthScreen } from './components/AuthScreen.tsx';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton.tsx';
import { DashboardView } from './modules/DashboardView.tsx';
import { DailyPlannerView } from './modules/DailyPlannerView.tsx';
import { DailyTargetsView } from './modules/DailyTargetsView.tsx';
import { IslamicHabitsView } from './modules/IslamicHabitsView.tsx';
import { ChallengesView } from './modules/ChallengesView.tsx';
import { SocialMediaView } from './modules/SocialMediaView.tsx';
import { MoneyManagementView } from './modules/MoneyManagementView.tsx';
import { IncomeExpenseView } from './modules/IncomeExpenseView.tsx';
import { SavingsTrackerView } from './modules/SavingsTrackerView.tsx';
import { RemindersView } from './modules/RemindersView.tsx';
import { ReportsView } from './modules/ReportsView.tsx';
import { NotificationsView } from './modules/NotificationsView.tsx';
import { SettingsView } from './modules/SettingsView.tsx';

const NAV_ITEMS: Array<{ id: NavModule; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: Home },
  { id: 'planner', label: 'Daily Planner', shortLabel: 'Planner', icon: CalendarDays },
  { id: 'targets', label: 'Daily Targets', shortLabel: 'Targets', icon: Target },
  { id: 'challenges', label: '7 & 21 Days Challenges', shortLabel: 'Challenges', icon: Trophy },
  { id: 'habits', label: 'Islamic Habits', shortLabel: 'Habits', icon: MoonStar },
  { id: 'social', label: 'Social Media', shortLabel: 'Social', icon: Share2 },
  { id: 'money', label: 'Money Management', shortLabel: 'Money', icon: Wallet },
  { id: 'finance', label: 'Income & Expense', shortLabel: 'Finance', icon: Banknote },
  { id: 'savings', label: 'Savings Tracker', shortLabel: 'Savings', icon: PiggyBank },
  { id: 'reminders', label: 'Custom Reminders', shortLabel: 'Reminders', icon: BellRing },
  { id: 'reports', label: 'Reports & Analytics', shortLabel: 'Reports', icon: BarChart3 },
  { id: 'notifications', label: 'Notification Settings', shortLabel: 'Alerts', icon: Bell },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
];

function greetingForNow(timezone: string): string {
  try {
    const h = Number(
      new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: timezone }).format(new Date())
    );
    if (h < 12) return 'Good Morning';
    if (h < 17) return 'Good Afternoon';
    return 'Good Evening';
  } catch {
    return 'Welcome back';
  }
}

function formattedDateBanner(timezone: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: timezone,
    }).format(new Date());
  } catch {
    return new Date().toDateString();
  }
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [emailVerified, setEmailVerified] = useState(true);
  const [verifyMsg, setVerifyMsg] = useState('');
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [activeModule, setActiveModule] = useState<NavModule>('dashboard');
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [firestoreBlocked, setFirestoreBlocked] = useState(false);
  const [appError, setAppError] = useState('');
  const [fcmToast, setFcmToast] = useState<{ title: string; body: string } | null>(null);

  const [themeMode, setThemeMode] = useState<ThemeMode>('light');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [categories, setCategories] = useState({
    income: DEFAULT_INCOME_CATEGORIES,
    expense: DEFAULT_EXPENSE_CATEGORIES,
    task: DEFAULT_TASK_CATEGORIES,
  });

  // Global search
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Awaited<ReturnType<typeof globalSearch>> | null>(null);

  // Verify Firestore connectivity on boot & subscribe to Firebase Auth state
  useEffect(() => {
    testFirestoreConnection().catch(() => undefined);

    const unsubscribe = subscribeToAuth(async (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setSettings(null);
        setDashboard(null);
        setEmailVerified(true);
        setFirestoreBlocked(false);
        setAppError('');
        setAuthReady(true);
        return;
      }

      setEmailVerified(fbUser.emailVerified);
      try {
        const ensured = await ensureUserDocuments(fbUser);
        setUser(ensured.profile);
        setSettings(ensured.settings);
        setThemeMode(ensured.settings.theme || 'light');
        setFirestoreBlocked(false);
        setAppError('');
      } catch (err) {
        // Keep the authenticated user in-session so they can verify email or retry after deploying firestore.rules
        const fallback = buildFallbackUserDocuments(fbUser);
        setUser(fallback.profile);
        setSettings(fallback.settings);
        setFirestoreBlocked(true);
        setAppError(formatReadableFirebaseError(err));
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsubscribe();
  }, []);

  // Foreground FCM push listener
  useEffect(() => {
    let cleanup = () => {};
    let active = true;
    subscribeForegroundMessages((payload) => {
      if (!active) return;
      setFcmToast({ title: payload.title, body: payload.body });
      setTimeout(() => setFcmToast(null), 6000);
    }).then((unsub) => {
      cleanup = unsub;
    }).catch(() => undefined);

    return () => {
      active = false;
      cleanup();
    };
  }, []);

  // Apply light/dark/system theme class on documentElement
  const isDark = useMemo(() => {
    if (themeMode === 'dark') return true;
    if (themeMode === 'light') return false;
    return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }, [themeMode]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  // Keyboard shortcut Cmd/Ctrl+K for global search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const loadDashboardAndMeta = useCallback(async () => {
    if (!user || !emailVerified || firestoreBlocked) return;
    setDashboardLoading(true);
    try {
      const settRes = await getUserSettingsWithCategories(user.id);
      const tz = settRes.settings.timezone || 'Asia/Karachi';
      const today = localTodayIso(tz);
      const dash = await loadDashboardData(user.id, today, tz, settRes.settings.currency || 'Rs.');
      setSettings(settRes.settings);
      setCategories(settRes.categories);
      setDashboard(dash);
      setAppError('');
    } catch (err) {
      setAppError(formatReadableFirebaseError(err));
    } finally {
      setDashboardLoading(false);
    }
  }, [user?.id, emailVerified, firestoreBlocked]);

  // Initial load + live Firestore real-time task subscription (only after email is verified & Firestore reachable)
  useEffect(() => {
    if (!user || !emailVerified || firestoreBlocked) return;
    loadDashboardAndMeta();
    const unsubTasks = subscribeTasks(user.id, () => {
      loadDashboardAndMeta();
    });
    return () => unsubTasks();
  }, [user?.id, emailVerified, firestoreBlocked, loadDashboardAndMeta]);

  // Search query debounced effect
  useEffect(() => {
    if (!searchOpen || !user || !searchQuery.trim()) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(() => {
      globalSearch(user.id, searchQuery.trim())
        .then(setSearchResults)
        .catch(() => undefined);
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQuery, searchOpen, user]);

  const handleToggleTheme = async () => {
    const next: ThemeMode = isDark ? 'light' : 'dark';
    setThemeMode(next);
    if (user && !firestoreBlocked) {
      try {
        const updated = await updateUserSettingsDoc({ theme: next });
        setSettings(updated);
      } catch {
        // Keep UI responsive
      }
    }
  };

  const handleLogout = async () => {
    try {
      await logoutFirebase();
    } catch {
      // Clear local state regardless
    }
    setUser(null);
    setSettings(null);
    setDashboard(null);
    setEmailVerified(true);
    setFirestoreBlocked(false);
    setAppError('');
    setActiveModule('dashboard');
  };

  const handleResendVerification = async () => {
    setVerifyMsg('');
    setVerifyBusy(true);
    try {
      await resendVerificationEmail();
      setVerifyMsg('Verification email sent. Check your inbox and spam folder.');
    } catch (err) {
      setVerifyMsg(formatReadableFirebaseError(err));
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleRefreshVerification = async () => {
    setVerifyMsg('');
    setVerifyBusy(true);
    try {
      const verified = await refreshEmailVerification();
      if (!verified) {
        setVerifyMsg('Email is not verified yet. Open the link in your inbox, then click Refresh again.');
        return;
      }
      if (auth.currentUser) {
        const ensured = await ensureUserDocuments(auth.currentUser);
        setUser(ensured.profile);
        setSettings(ensured.settings);
        setThemeMode(ensured.settings.theme || 'light');
        setFirestoreBlocked(false);
      }
      setEmailVerified(true);
      setAppError('');
    } catch (err) {
      setAppError(formatReadableFirebaseError(err));
      setVerifyMsg('Email verified, but Firestore still blocked access. Deploy firestore.rules to personal-assistance-f3959 and retry.');
      setFirestoreBlocked(true);
      setEmailVerified(true);
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleRetryFirestore = async () => {
    if (!auth.currentUser) return;
    setVerifyBusy(true);
    setAppError('');
    try {
      const ensured = await ensureUserDocuments(auth.currentUser);
      setUser(ensured.profile);
      setSettings(ensured.settings);
      setThemeMode(ensured.settings.theme || 'light');
      setFirestoreBlocked(false);
    } catch (err) {
      setFirestoreBlocked(true);
      setAppError(formatReadableFirebaseError(err));
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleQuickToggleHabit = async (habitId: string, completed: boolean) => {
    if (!user) return;
    const tz = settings?.timezone || 'Asia/Karachi';
    await logHabitEntry(habitId, localTodayIso(tz), completed);
    await loadDashboardAndMeta();
  };

  const handleQuickToggleTask = async (taskId: string, completed: boolean) => {
    await updateTask(taskId, { status: completed ? 'completed' : 'pending' });
    await loadDashboardAndMeta();
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#eef2fc] dark:bg-[#0b0f1f] text-slate-800 dark:text-slate-100 gap-4">
        <img src="/icon.svg" alt="Mera Reminder" className="w-14 h-14 rounded-2xl shadow-lg animate-pulse" />
        <div className="text-sm font-semibold text-slate-600 dark:text-slate-300">Connecting to Mera Reminder ({firebaseProjectId})…</div>
      </div>
    );
  }

  if (!user || !settings) {
    return (
      <>
        <AuthScreen
          isDark={isDark}
          onToggleTheme={handleToggleTheme}
          onAuthenticated={(u, s) => {
            setEmailVerified(Boolean(auth.currentUser?.emailVerified));
            setUser(u);
            setSettings(s);
            setThemeMode(s.theme || 'light');
          }}
        />
        <OfflineIndicator />
      </>
    );
  }

  if (!emailVerified) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#eef2fc] dark:bg-[#0b0f1f] text-slate-900 dark:text-slate-100 p-4">
        <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-6 sm:p-8 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <img src="/icon.svg" alt="Mera Reminder" className="w-10 h-10 rounded-xl shadow-md" />
              <div>
                <div className="text-lg font-extrabold tracking-tight leading-none">Mera Reminder</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Email Verification Required</div>
              </div>
            </div>
            <button
              onClick={handleToggleTheme}
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              aria-label="Toggle theme"
            >
              {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-600" />}
            </button>
          </div>

          <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 p-4 flex items-start gap-3">
            <MailWarning className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm text-amber-900 dark:text-amber-200 leading-relaxed">
              For your security, sensitive tasks, habits, and financial records are locked until you verify{' '}
              <span className="font-semibold break-all">{user.email}</span>. Open the verification link sent to your inbox, then tap refresh below.
            </div>
          </div>

          {verifyMsg && (
            <div className="rounded-xl bg-slate-100 dark:bg-slate-800 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-200">
              {verifyMsg}
            </div>
          )}

          {appError && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200">
              {appError}
            </div>
          )}

          <div className="space-y-2.5">
            <button
              onClick={handleRefreshVerification}
              disabled={verifyBusy}
              className="w-full py-3 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white text-sm font-bold transition cursor-pointer"
            >
              {verifyBusy ? 'Checking…' : "I've Verified — Refresh"}
            </button>
            <button
              onClick={handleResendVerification}
              disabled={verifyBusy}
              className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-white text-xs font-bold transition cursor-pointer"
            >
              Resend Verification Email
            </button>
            <button
              onClick={handleLogout}
              className="w-full py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  if (firestoreBlocked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#eef2fc] dark:bg-[#0b0f1f] text-slate-900 dark:text-slate-100 p-4">
        <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-6 sm:p-8 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <img src="/icon.svg" alt="Mera Reminder" className="w-10 h-10 rounded-xl shadow-md" />
              <div>
                <div className="text-lg font-extrabold tracking-tight leading-none">Mera Reminder</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Firestore Rules Required</div>
              </div>
            </div>
            <button
              onClick={handleToggleTheme}
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              aria-label="Toggle theme"
            >
              {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-600" />}
            </button>
          </div>

          <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-4 text-xs sm:text-sm text-rose-900 dark:text-rose-200 leading-relaxed">
            You are signed in as <span className="font-semibold break-all">{user.email}</span>, but Cloud Firestore in{' '}
            <span className="font-semibold">{firebaseProjectId}</span> rejected access.
            {appError && <div className="mt-2 text-xs opacity-90">{appError}</div>}
          </div>

          <div className="rounded-2xl bg-slate-100 dark:bg-slate-800/80 p-4 text-xs text-slate-700 dark:text-slate-200 space-y-2">
            <div className="font-semibold">Deploy the project rules from your terminal or paste them in Firebase Console:</div>
            <code className="block rounded-lg bg-slate-900 text-emerald-300 px-3 py-2 text-[11px] overflow-x-auto whitespace-nowrap">
              firebase deploy --only firestore:rules,firestore:indexes,storage
            </code>
          </div>

          <div className="space-y-2.5">
            <button
              onClick={handleRetryFirestore}
              disabled={verifyBusy}
              className="w-full py-3 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white text-sm font-bold transition cursor-pointer"
            >
              {verifyBusy ? 'Retrying…' : 'Retry Connection'}
            </button>
            <button
              onClick={handleLogout}
              className="w-full py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  const activeNavObj = NAV_ITEMS.find((n) => n.id === activeModule) || NAV_ITEMS[0];
  const tz = settings.timezone || 'Asia/Karachi';
  const currency = settings.currency || 'Rs.';

  return (
    <div className="min-h-screen flex bg-[#eef2fc] dark:bg-[#0b0f1f] text-slate-900 dark:text-slate-100">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 xl:w-68 bg-gradient-to-b from-[#13173a] via-[#101330] to-[#0b0e26] text-white shrink-0 sticky top-0 h-screen border-r border-white/10">
        <div className="p-5 flex items-center gap-3">
          <img src="/icon.svg" alt="Mera Reminder" className="w-10 h-10 rounded-xl shadow-md shrink-0" />
          <div className="min-w-0">
            <div className="text-lg font-extrabold tracking-tight leading-none text-amber-300">Mera Reminder</div>
            <div className="text-[11px] text-indigo-200/80 mt-1">Plan • Track • Achieve</div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 space-y-1 pb-4">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveModule(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-md shadow-violet-700/30 font-semibold'
                    : 'text-indigo-100/75 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 space-y-3 border-t border-white/10">
          <PWAInstallButton compact />

          <div className="rounded-2xl bg-gradient-to-br from-indigo-900/90 to-violet-900/80 border border-white/10 p-3.5 text-center">
            <Crown className="w-6 h-6 text-amber-400 mx-auto mb-1" />
            <div className="text-xs font-bold leading-snug">Be the Best Version of Yourself</div>
            <button
              onClick={() => setActiveModule('challenges')}
              className="mt-2.5 w-full rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-900 py-1.5 text-xs font-extrabold transition cursor-pointer"
            >
              Keep Going!
            </button>
          </div>

          <div className="flex items-center gap-2.5 pt-1">
            {user.avatarUrl ? (
              <img src={user.avatarUrl} alt={user.name} referrerPolicy="no-referrer" className="w-9 h-9 rounded-full object-cover border border-white/20" />
            ) : (
              <div className="w-9 h-9 rounded-full bg-violet-600 flex items-center justify-center text-sm font-bold shrink-0">
                {user.name.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold truncate">{user.name}</div>
              <div className="text-[11px] text-indigo-200/70 truncate">{user.email}</div>
            </div>
            <button
              onClick={handleLogout}
              className="p-2 rounded-lg text-indigo-200 hover:bg-white/10 hover:text-white transition cursor-pointer"
              title="Logout"
              aria-label="Logout"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-14 sm:h-16 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-extrabold tracking-tight text-slate-900 dark:text-white truncate">
                {activeModule === 'dashboard' ? `${greetingForNow(tz)}, ${user.name.split(' ')[0]}!` : activeNavObj.label}
              </h1>
              <p className="hidden sm:block text-xs text-slate-500 dark:text-slate-400 truncate">
                {activeModule === 'dashboard' ? `${formattedDateBanner(tz)} · Make today count.` : `Mera Reminder · ${tz}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setSearchOpen(true)}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 text-xs font-medium transition cursor-pointer"
              aria-label="Search"
            >
              <Search className="w-4 h-4" />
              <span className="hidden md:inline">Search</span>
            </button>

            <button
              onClick={handleToggleTheme}
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition cursor-pointer"
              aria-label="Toggle light/dark theme"
            >
              {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-600" />}
            </button>

            <button
              onClick={() => setActiveModule('notifications')}
              className="relative p-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white transition cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {(dashboard?.unreadNotificationCount || 0) > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {dashboard?.unreadNotificationCount}
                </span>
              )}
            </button>
          </div>
        </header>

        {/* Scrollable Workspace */}
        <main className="flex-1 p-4 sm:p-6 pb-24 lg:pb-8 max-w-[1440px] w-full mx-auto space-y-4">
          {!emailVerified && (
            <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
              <div className="flex items-center gap-2">
                <MailWarning className="w-4 h-4 shrink-0" />
                <span>
                  Please verify your email address ({user.email}). {verifyMsg || 'Check your inbox for the verification link.'}
                </span>
              </div>
              <button
                onClick={handleResendVerification}
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-semibold cursor-pointer"
              >
                Resend Verification
              </button>
            </div>
          )}

          {appError && (
            <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-4 py-3 text-xs text-rose-800 dark:text-rose-200">
              {appError}
            </div>
          )}

          {activeModule === 'dashboard' && (
            <DashboardView
              data={dashboard}
              loading={dashboardLoading}
              userName={user.name}
              timeFormat={settings.timeFormat}
              onNavigate={setActiveModule}
              onQuickToggleHabit={handleQuickToggleHabit}
              onQuickToggleTask={handleQuickToggleTask}
            />
          )}
          {activeModule === 'planner' && (
            <DailyPlannerView
              uid={user.id}
              timezone={tz}
              timeFormat={settings.timeFormat}
              taskCategories={categories.task}
              onDataChanged={loadDashboardAndMeta}
            />
          )}
          {activeModule === 'targets' && <DailyTargetsView uid={user.id} timezone={tz} onDataChanged={loadDashboardAndMeta} />}
          {activeModule === 'habits' && <IslamicHabitsView uid={user.id} timezone={tz} onDataChanged={loadDashboardAndMeta} />}
          {activeModule === 'challenges' && <ChallengesView uid={user.id} timezone={tz} onDataChanged={loadDashboardAndMeta} />}
          {activeModule === 'social' && <SocialMediaView uid={user.id} timezone={tz} />}
          {activeModule === 'money' && <MoneyManagementView uid={user.id} timezone={tz} currency={currency} onDataChanged={loadDashboardAndMeta} />}
          {activeModule === 'finance' && (
            <IncomeExpenseView
              uid={user.id}
              timezone={tz}
              currency={currency}
              incomeCategories={categories.income}
              expenseCategories={categories.expense}
              onDataChanged={loadDashboardAndMeta}
            />
          )}
          {activeModule === 'savings' && <SavingsTrackerView uid={user.id} timezone={tz} currency={currency} onDataChanged={loadDashboardAndMeta} />}
          {activeModule === 'reminders' && <RemindersView uid={user.id} timezone={tz} timeFormat={settings.timeFormat} onDataChanged={loadDashboardAndMeta} />}
          {activeModule === 'reports' && <ReportsView uid={user.id} timezone={tz} currency={currency} />}
          {activeModule === 'notifications' && <NotificationsView uid={user.id} onDataChanged={loadDashboardAndMeta} />}
          {activeModule === 'settings' && (
            <SettingsView
              user={user}
              settings={settings}
              onUserUpdated={setUser}
              onSettingsUpdated={(s) => {
                setSettings(s);
                setThemeMode(s.theme);
              }}
              onAccountDeleted={handleLogout}
            />
          )}
        </main>
      </div>

      {/* Foreground FCM Notification Toast */}
      {fcmToast && (
        <div className="fixed bottom-20 lg:bottom-6 right-4 z-50 max-w-sm rounded-2xl bg-slate-900 text-white border border-violet-500/40 shadow-2xl p-4 flex items-start gap-3">
          <Bell className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold">{fcmToast.title}</div>
            <div className="text-xs text-slate-300 mt-0.5">{fcmToast.body}</div>
          </div>
          <button onClick={() => setFcmToast(null)} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Mobile Fixed Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 pb-safe bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 items-center">
        {[
          { id: 'dashboard' as NavModule, label: 'Home', icon: Home },
          { id: 'planner' as NavModule, label: 'Planner', icon: CalendarDays },
          { id: 'habits' as NavModule, label: 'Habits', icon: MoonStar },
          { id: 'money' as NavModule, label: 'Money', icon: Wallet },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeModule === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveModule(tab.id)}
              className={`flex flex-col items-center justify-center min-h-[44px] transition ${
                active ? 'text-violet-600 dark:text-violet-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-semibold mt-0.5">{tab.label}</span>
            </button>
          );
        })}
        <button
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center min-h-[44px] text-slate-500 dark:text-slate-400"
        >
          <MoreHorizontal className="w-5 h-5" />
          <span className="text-[10px] font-semibold mt-0.5">More</span>
        </button>
      </nav>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-72 max-w-[85vw] bg-gradient-to-b from-[#13173a] to-[#0b0e26] text-white h-full flex flex-col shadow-2xl">
            <div className="p-4 flex items-center justify-between border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <img src="/icon.svg" alt="Mera Reminder" className="w-9 h-9 rounded-xl" />
                <div>
                  <div className="text-sm font-extrabold text-amber-300">Mera Reminder</div>
                  <div className="text-[10px] text-indigo-200/80">Plan • Track • Achieve</div>
                </div>
              </div>
              <button onClick={() => setMobileMenuOpen(false)} className="p-2 rounded-lg hover:bg-white/10">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => { setActiveModule(item.id); setMobileMenuOpen(false); }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium ${
                      active ? 'bg-violet-600 text-white' : 'text-indigo-100/80 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="p-4 border-t border-white/10 space-y-3">
              <PWAInstallButton compact />
              <button onClick={handleLogout} className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-white/10 text-sm font-semibold">
                <LogOut className="w-4 h-4" /> Logout
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global Search Modal */}
      {searchOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-24 bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <Search className="w-4 h-4 text-slate-400" />
              <input
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tasks, targets, habits, challenges, money..."
                className="flex-1 bg-transparent text-sm focus:outline-none"
              />
              <button onClick={() => setSearchOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-96 overflow-y-auto p-4 space-y-3 text-sm">
              {!searchQuery.trim() ? (
                <p className="text-xs text-slate-500 text-center py-6">Start typing to search across your Cloud Firestore workspace.</p>
              ) : !searchResults ? (
                <p className="text-xs text-slate-500 text-center py-6">Searching...</p>
              ) : (
                <>
                  {searchResults.tasks.length > 0 && (
                    <div>
                      <div className="text-xs font-bold text-slate-400 mb-1">Tasks</div>
                      {searchResults.tasks.map((t) => (
                        <button key={t.id} onClick={() => { setActiveModule('planner'); setSearchOpen(false); }} className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex justify-between cursor-pointer">
                          <span>{t.title}</span><span className="text-xs text-slate-500 tabular-nums">{t.date}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {searchResults.targets.length > 0 && (
                    <div>
                      <div className="text-xs font-bold text-slate-400 mb-1">Daily Targets</div>
                      {searchResults.targets.map((t) => (
                        <button key={t.id} onClick={() => { setActiveModule('targets'); setSearchOpen(false); }} className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex justify-between cursor-pointer">
                          <span>{t.title}</span><span className="text-xs text-slate-500 tabular-nums">{t.date}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {searchResults.habits.length > 0 && (
                    <div>
                      <div className="text-xs font-bold text-slate-400 mb-1">Habits</div>
                      {searchResults.habits.map((h) => (
                        <button key={h.id} onClick={() => { setActiveModule('habits'); setSearchOpen(false); }} className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                          {h.name}
                        </button>
                      ))}
                    </div>
                  )}
                  {searchResults.challenges.length > 0 && (
                    <div>
                      <div className="text-xs font-bold text-slate-400 mb-1">Challenges</div>
                      {searchResults.challenges.map((c) => (
                        <button key={c.id} onClick={() => { setActiveModule('challenges'); setSearchOpen(false); }} className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex justify-between cursor-pointer">
                          <span>{c.name}</span><span className="text-xs text-slate-500">{c.type}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {[...searchResults.receivables, ...searchResults.payables].length > 0 && (
                    <div>
                      <div className="text-xs font-bold text-slate-400 mb-1">Money Records</div>
                      {[...searchResults.receivables, ...searchResults.payables].map((m) => (
                        <button key={m.id} onClick={() => { setActiveModule('money'); setSearchOpen(false); }} className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                          {m.personName} — {m.reason}
                        </button>
                      ))}
                    </div>
                  )}
                  {searchResults.social.length > 0 && (
                    <div>
                      <div className="text-xs font-bold text-slate-400 mb-1">Social Posts</div>
                      {searchResults.social.map((s) => (
                        <button key={s.id} onClick={() => { setActiveModule('social'); setSearchOpen(false); }} className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex justify-between cursor-pointer">
                          <span>{s.title}</span><span className="text-xs text-slate-500">{s.platform}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {searchResults.savings.length > 0 && (
                    <div>
                      <div className="text-xs font-bold text-slate-400 mb-1">Savings Goals</div>
                      {searchResults.savings.map((g) => (
                        <button key={g.id} onClick={() => { setActiveModule('savings'); setSearchOpen(false); }} className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                          {g.title}
                        </button>
                      ))}
                    </div>
                  )}
                  {Object.values(searchResults).every((arr) => arr.length === 0) && (
                    <p className="text-xs text-slate-500 text-center py-6">No matching records found.</p>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
