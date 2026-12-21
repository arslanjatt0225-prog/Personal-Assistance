import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  Banknote,
  BarChart3,
  Bell,
  BellRing,
  CalendarDays,
  Crown,
  Database,
  Home,
  Loader2,
  LogOut,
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
import {
  checkBackendHealth,
  formatApiError,
  localTodayIso,
  reconnectBackendDatabase,
  setUnauthorizedHandler,
  type BackendHealthStatus,
} from './lib/api.ts';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  DEFAULT_TASK_CATEGORIES,
} from './lib/helpers.ts';
import type { DashboardData, NavModule, PublicUser, ThemeMode, UserSettings } from './lib/types.ts';
import { fetchCurrentSession, logoutAccount } from './services/authService.ts';
import { globalSearch, loadDashboardData } from './services/dashboardService.ts';
import { logHabitEntry } from './services/habitService.ts';
import { getUserSettingsWithCategories, updateUserSettingsDoc } from './services/settingsService.ts';
import { updateTask } from './services/taskService.ts';
import { ModalSheet, PageTransition } from './components/MotionPrimitives.tsx';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton.tsx';
import { AuthView, type AuthMode } from './modules/AuthView.tsx';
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

function readAuthRouteFromUrl(): { mode: AuthMode; token: string } {
  const path = window.location.pathname.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  if (path === '/signup' || path === '/register') return { mode: 'signup', token: '' };
  if (path === '/forgot-password') return { mode: 'forgot', token: '' };
  if (path === '/reset-password') return { mode: 'reset', token: params.get('token') || '' };
  return { mode: 'login', token: '' };
}

function pathForAuthMode(mode: AuthMode, token?: string): string {
  if (mode === 'signup') return '/signup';
  if (mode === 'forgot') return '/forgot-password';
  if (mode === 'reset') return token ? `/reset-password?token=${encodeURIComponent(token)}` : '/reset-password';
  return '/login';
}

const DEFAULT_SETTINGS: UserSettings = {
  userId: '',
  theme: 'light',
  timezone: 'Asia/Karachi',
  dateFormat: 'MMM D, YYYY',
  timeFormat: '12h',
  currency: 'Rs.',
  updatedAt: new Date().toISOString(),
};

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

function createEmptyDashboard(timezone: string, currency: string): DashboardData {
  return {
    today: localTodayIso(timezone),
    timezone,
    currency,
    kpis: {
      todayTasksCompleted: 0,
      todayTasksTotal: 0,
      dailyTargetProgress: 0,
      dailyProgress: 0,
      prayersCompleted: 0,
      prayersTotal: 0,
      challenge7: null,
      challenge21: null,
      monthlyProductivity: 0,
    },
    todaySchedule: [],
    mainTarget: null,
    islamicHabits: [],
    moneySummary: {
      totalReceivable: 0,
      totalReceived: 0,
      outstandingReceivables: 0,
      totalPayable: 0,
      totalPaid: 0,
      outstandingPayables: 0,
      overdueAmounts: 0,
      overdueReceivables: 0,
      overduePayables: 0,
    },
    recentMoneyTransactions: [],
    financeSummary: {
      totalIncome: 0,
      totalExpenses: 0,
      netBalance: 0,
    },
    savings: {
      primaryGoal: null,
      totalSaved: 0,
      totalTarget: 0,
      goalCount: 0,
    },
    upcomingReminders: [],
    productivitySeries: [],
    notifications: [],
    unreadNotificationCount: 0,
  };
}

export default function App() {
  const [authUser, setAuthUser] = useState<PublicUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>(() => readAuthRouteFromUrl().mode);
  const [resetToken, setResetToken] = useState<string>(() => readAuthRouteFromUrl().token);
  const [loggingOut, setLoggingOut] = useState(false);

  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [activeModule, setActiveModule] = useState<NavModule>('dashboard');
  const [dashboard, setDashboard] = useState<DashboardData>(() =>
    createEmptyDashboard(DEFAULT_SETTINGS.timezone, DEFAULT_SETTINGS.currency)
  );
  const [dashboardLoading, setDashboardLoading] = useState(false);

  const [health, setHealth] = useState<BackendHealthStatus | null>(null);
  const [healthChecked, setHealthChecked] = useState(false);
  const [retryBusy, setRetryBusy] = useState(false);
  const [appError, setAppError] = useState('');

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

  const tz = settings.timezone || 'Asia/Karachi';
  const currency = settings.currency || 'Rs.';

  // Sync light/dark theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const isDark = themeMode === 'dark' || (themeMode === 'system' && prefersDark);
    root.classList.toggle('dark', isDark);
  }, [themeMode]);

  // Listen to browser back/forward for auth URLs
  useEffect(() => {
    const onPop = () => {
      const next = readAuthRouteFromUrl();
      setAuthMode(next.mode);
      setResetToken(next.token);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const dbConnected = Boolean(health?.database?.connected);
  const cloudReady = dbConnected && Boolean(authUser);

  const clearClientSession = useCallback(() => {
    setAuthUser(null);
    setSettings(DEFAULT_SETTINGS);
    setDashboard(createEmptyDashboard(DEFAULT_SETTINGS.timezone, DEFAULT_SETTINGS.currency));
    setSearchResults(null);
    setSearchQuery('');
    setSearchOpen(false);
    setActiveModule('dashboard');
    setAppError('');
    setMobileMenuOpen(false);
  }, []);

  const bootstrapConnection = useCallback(async () => {
    setAppError('');
    try {
      const h = await checkBackendHealth();
      setHealth(h);
      if (h.database.connected) {
        try {
          const session = await fetchCurrentSession();
          setAuthUser(session.user);
        } catch {
          setAuthUser(null);
        }
      } else {
        setAuthUser(null);
      }
    } catch (err) {
      setHealth(null);
      setAuthUser(null);
      setAppError(formatApiError(err));
    } finally {
      setHealthChecked(true);
      setAuthChecked(true);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearClientSession();
      setAuthMode('login');
      if (window.location.pathname !== '/login') {
        window.history.replaceState(null, '', '/login');
      }
    });
    void bootstrapConnection();
  }, [bootstrapConnection, clearClientSession]);

  const loadDashboardAndMeta = useCallback(async () => {
    if (!cloudReady || !authUser) return;
    setDashboardLoading(true);
    try {
      const [dash, cfg] = await Promise.all([
        loadDashboardData(authUser.id, localTodayIso(tz)),
        getUserSettingsWithCategories(authUser.id),
      ]);
      setDashboard(dash);
      setAuthUser(cfg.profile);
      setSettings(cfg.settings);
      setThemeMode(cfg.settings.theme || 'light');
      setCategories(cfg.categories);
      setAppError('');
    } catch (err) {
      setAppError(formatApiError(err));
    } finally {
      setDashboardLoading(false);
    }
  }, [cloudReady, authUser?.id, tz]);

  useEffect(() => {
    if (cloudReady) {
      void loadDashboardAndMeta();
    }
  }, [cloudReady, loadDashboardAndMeta]);

  // Global search debounced
  useEffect(() => {
    if (!searchOpen || !cloudReady || !authUser || !searchQuery.trim()) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(() => {
      globalSearch(authUser.id, searchQuery)
        .then(setSearchResults)
        .catch(() => setSearchResults(null));
    }, 220);
    return () => clearTimeout(timer);
  }, [searchOpen, searchQuery, cloudReady, authUser]);

  const handleRetryConnection = async () => {
    setRetryBusy(true);
    setAppError('');
    try {
      const h = await reconnectBackendDatabase();
      setHealth(h);
      if (h.database.connected) {
        try {
          const session = await fetchCurrentSession();
          setAuthUser(session.user);
        } catch {
          setAuthUser(null);
        }
      }
    } catch (err) {
      setAppError(formatApiError(err));
    } finally {
      setRetryBusy(false);
    }
  };

  const handleAuthModeChange = (mode: AuthMode, token?: string) => {
    setAuthMode(mode);
    setResetToken(token || '');
    const target = pathForAuthMode(mode, token);
    if (`${window.location.pathname}${window.location.search}` !== target) {
      window.history.pushState(null, '', target);
    }
  };

  const handleAuthenticated = (loggedInUser: PublicUser) => {
    setAuthUser(loggedInUser);
    setActiveModule('dashboard');
    setAppError('');
    const currentPath = window.location.pathname.toLowerCase();
    if (['/login', '/signup', '/register', '/forgot-password', '/reset-password'].includes(currentPath)) {
      window.history.replaceState(null, '', '/');
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logoutAccount();
    } catch {
      // Always clear local view even if server session already expired
    } finally {
      setLoggingOut(false);
      clearClientSession();
      setAuthMode('login');
      window.history.replaceState(null, '', '/login');
    }
  };

  const handleToggleTheme = async () => {
    const next: ThemeMode = themeMode === 'dark' ? 'light' : 'dark';
    setThemeMode(next);
    setSettings((prev) => ({ ...prev, theme: next }));
    if (cloudReady) {
      await updateUserSettingsDoc({ theme: next }).catch(() => undefined);
    }
  };

  const handleQuickToggleHabit = async (habitId: string, completed: boolean) => {
    if (!cloudReady) return;
    await logHabitEntry(habitId, dashboard.today || localTodayIso(tz), completed);
    await loadDashboardAndMeta();
  };

  const handleQuickToggleTask = async (taskId: string, completed: boolean) => {
    if (!cloudReady) return;
    await updateTask(taskId, { status: completed ? 'completed' : 'pending' });
    await loadDashboardAndMeta();
  };

  const activeNavObj = NAV_ITEMS.find((n) => n.id === activeModule) || NAV_ITEMS[0];

  // Initial session check splash
  if (!authChecked) {
    return (
      <MotionConfig reducedMotion="user">
        <div className="min-h-screen bg-[#0b0e26] text-white flex flex-col items-center justify-center gap-4 p-6">
          <img src="/icon.svg" alt="Mera Reminder" className="w-14 h-14 rounded-2xl shadow-xl shadow-violet-900/40" />
          <div className="flex items-center gap-2 text-sm text-indigo-200 font-medium">
            <Loader2 className="w-4 h-4 animate-spin text-amber-300" />
            Loading your workspace…
          </div>
        </div>
      </MotionConfig>
    );
  }

  // Protected route gate: show Login / Signup / Forgot / Reset when signed out
  if (!authUser) {
    return (
      <MotionConfig reducedMotion="user">
        <AuthView
          initialMode={authMode}
          resetToken={resetToken}
          dbConnected={dbConnected}
          dbConfigured={Boolean(health?.database?.configured)}
          onModeChange={handleAuthModeChange}
          onAuthenticated={handleAuthenticated}
          onRetryConnection={handleRetryConnection}
          retryBusy={retryBusy}
        />
        <OfflineIndicator />
      </MotionConfig>
    );
  }

  const user = authUser;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#f4f6fb] dark:bg-[#0c1026] text-slate-900 dark:text-slate-100 flex">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex w-64 shrink-0 flex-col bg-gradient-to-b from-[#13173a] to-[#0b0e26] text-white sticky top-0 h-screen border-r border-white/10">
          <div className="p-5 flex items-center gap-3 border-b border-white/10">
            <img src="/icon.svg" alt="Mera Reminder" className="w-10 h-10 rounded-xl shadow-md shrink-0" />
            <div className="min-w-0">
              <div className="text-base font-extrabold text-amber-300 tracking-tight truncate">Mera Reminder</div>
              <div className="text-[11px] text-indigo-200/80">Plan • Track • Achieve</div>
            </div>
          </div>

          <nav className="flex-1 overflow-y-auto p-3 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeModule === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveModule(item.id)}
                  className={`relative w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer whitespace-nowrap ${
                    active ? 'text-white' : 'text-indigo-100/80 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.div
                      layoutId="sidebar-active"
                      className="absolute inset-0 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 shadow-md shadow-violet-900/40"
                      transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                    />
                  )}
                  <Icon className="w-4 h-4 relative z-10 shrink-0" />
                  <span className="relative z-10 truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="p-4 border-t border-white/10 space-y-3">
            <PWAInstallButton compact />
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-amber-400/20 text-amber-300 flex items-center justify-center shrink-0">
                  <Crown className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">{user.name}</div>
                  <div className="text-[10px] text-indigo-200/70 truncate">{user.email}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                title="Sign out"
                aria-label="Sign out"
                className="p-2 rounded-lg text-indigo-200/80 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0 disabled:opacity-50"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </aside>

        {/* Main Workspace */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Top Header */}
          <header className="sticky top-0 z-30 h-16 bg-white/85 dark:bg-[#111533]/85 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                aria-label="Open menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 dark:text-white truncate">
                  {activeModule === 'dashboard' ? `${greetingForNow(tz)}, ${user.name.split(' ')[0]}` : activeNavObj.label}
                </h1>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:block truncate">
                  {formattedDateBanner(tz)} · {dbConnected ? 'MongoDB Connected' : 'Setup Needed'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => setSearchOpen(true)}
                className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <Search className="w-4 h-4" />
                <span className="hidden sm:inline">Search</span>
              </button>
              <button
                onClick={() => setActiveModule('notifications')}
                className="relative p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer shrink-0"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {dashboard.unreadNotificationCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500" />
                )}
              </button>
              <button
                onClick={handleToggleTheme}
                className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer shrink-0"
                aria-label="Toggle theme"
              >
                {themeMode === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-600" />}
              </button>
            </div>
          </header>

          {/* Content Container */}
          <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-5 pb-24 lg:pb-8 space-y-5">
            {/* Honest Backend Connection Banner */}
            {healthChecked && !dbConnected && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                  <Database className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <div>
                    {health?.database?.configured ? (
                      <>
                        <strong>MongoDB Atlas connection blocked.</strong> Your <code className="font-mono font-semibold">MONGODB_URI</code> is loaded, so add <code className="font-mono font-semibold">0.0.0.0/0</code> under Atlas <strong>Network Access</strong> and click Retry.
                      </>
                    ) : (
                      <>
                        <strong>MongoDB Atlas not connected yet.</strong> Add <code className="font-mono font-semibold">MONGODB_URI</code> to your backend environment to sync your personal records.
                      </>
                    )}
                  </div>
                </div>
                <button
                  onClick={handleRetryConnection}
                  disabled={retryBusy}
                  className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {retryBusy ? 'Checking…' : 'Retry Connection'}
                </button>
              </motion.div>
            )}

            {appError && (
              <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-4 py-3 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-3">
                <span>{appError}</span>
                <button onClick={() => setAppError('')} className="p-1 hover:bg-rose-100 dark:hover:bg-rose-900/50 rounded-lg cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <PageTransition routeKey={activeModule}>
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

              {activeModule !== 'dashboard' && activeModule !== 'settings' && !cloudReady && (
                <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 sm:p-10 text-center space-y-3 shadow-sm">
                  <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
                    <Database className="w-6 h-6" />
                  </div>
                  <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    {!dbConnected ? 'Waiting for MongoDB Atlas' : 'Private Workspace Locked'}
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                    {!dbConnected
                      ? `Configure MONGODB_URI on the backend server and retry to view and save ${activeNavObj.label}.`
                      : `Unlock your private workspace above to access ${activeNavObj.label}.`}
                  </p>
                  <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      onClick={handleRetryConnection}
                      disabled={retryBusy}
                      className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                    >
                      {retryBusy ? 'Checking…' : 'Retry Connection'}
                    </button>
                    <button
                      onClick={() => setActiveModule('dashboard')}
                      className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                    >
                      Back to Dashboard
                    </button>
                  </div>
                </div>
              )}

              {cloudReady && activeModule === 'planner' && (
                <DailyPlannerView
                  uid={user.id}
                  timezone={tz}
                  timeFormat={settings.timeFormat}
                  taskCategories={categories.task}
                  onDataChanged={loadDashboardAndMeta}
                />
              )}
              {cloudReady && activeModule === 'targets' && (
                <DailyTargetsView uid={user.id} timezone={tz} onDataChanged={loadDashboardAndMeta} />
              )}
              {cloudReady && activeModule === 'habits' && (
                <IslamicHabitsView uid={user.id} timezone={tz} onDataChanged={loadDashboardAndMeta} />
              )}
              {cloudReady && activeModule === 'challenges' && (
                <ChallengesView uid={user.id} timezone={tz} onDataChanged={loadDashboardAndMeta} />
              )}
              {cloudReady && activeModule === 'social' && <SocialMediaView uid={user.id} timezone={tz} />}
              {cloudReady && activeModule === 'money' && (
                <MoneyManagementView uid={user.id} timezone={tz} currency={currency} onDataChanged={loadDashboardAndMeta} />
              )}
              {cloudReady && activeModule === 'finance' && (
                <IncomeExpenseView
                  uid={user.id}
                  timezone={tz}
                  currency={currency}
                  incomeCategories={categories.income}
                  expenseCategories={categories.expense}
                  onDataChanged={loadDashboardAndMeta}
                />
              )}
              {cloudReady && activeModule === 'savings' && (
                <SavingsTrackerView uid={user.id} timezone={tz} currency={currency} onDataChanged={loadDashboardAndMeta} />
              )}
              {cloudReady && activeModule === 'reminders' && (
                <RemindersView uid={user.id} timezone={tz} timeFormat={settings.timeFormat} onDataChanged={loadDashboardAndMeta} />
              )}
              {cloudReady && activeModule === 'reports' && <ReportsView uid={user.id} timezone={tz} currency={currency} />}
              {cloudReady && activeModule === 'notifications' && (
                <NotificationsView uid={user.id} onDataChanged={loadDashboardAndMeta} />
              )}
              {activeModule === 'settings' && (
                <SettingsView
                  user={user}
                  settings={settings}
                  cloudReady={cloudReady}
                  onUserUpdated={setAuthUser}
                  onSettingsUpdated={(s) => {
                    setSettings(s);
                    setThemeMode(s.theme);
                  }}
                  onLogout={handleLogout}
                />
              )}
            </PageTransition>
          </main>
        </div>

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
                className={`relative flex flex-col items-center justify-center min-h-[44px] transition cursor-pointer ${
                  active ? 'text-violet-600 dark:text-violet-400' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="mobile-tab-active"
                    className="absolute top-0 w-10 h-0.5 rounded-full bg-violet-600 dark:bg-violet-400"
                    transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                  />
                )}
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-semibold mt-0.5">{tab.label}</span>
              </button>
            );
          })}
          <button
            onClick={() => setMobileMenuOpen(true)}
            className="flex flex-col items-center justify-center min-h-[44px] text-slate-500 dark:text-slate-400 cursor-pointer"
          >
            <MoreHorizontal className="w-5 h-5" />
            <span className="text-[10px] font-semibold mt-0.5">More</span>
          </button>
        </nav>

        {/* Mobile Slide-Over Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              className="lg:hidden fixed inset-0 z-50 flex"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm" onClick={() => setMobileMenuOpen(false)} />
              <motion.div
                className="relative w-72 max-w-[85vw] bg-gradient-to-b from-[#13173a] to-[#0b0e26] text-white h-full flex flex-col shadow-2xl"
                initial={{ x: -290 }}
                animate={{ x: 0 }}
                exit={{ x: -290 }}
                transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              >
                <div className="p-4 flex items-center justify-between border-b border-white/10">
                  <div className="flex items-center gap-2.5">
                    <img src="/icon.svg" alt="Mera Reminder" className="w-9 h-9 rounded-xl" />
                    <div>
                      <div className="text-sm font-extrabold text-amber-300">Mera Reminder</div>
                      <div className="text-[10px] text-indigo-200/80">Plan • Track • Achieve</div>
                    </div>
                  </div>
                  <button onClick={() => setMobileMenuOpen(false)} className="p-2 rounded-lg hover:bg-white/10 cursor-pointer">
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
                        onClick={() => {
                          setActiveModule(item.id);
                          setMobileMenuOpen(false);
                        }}
                        className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium cursor-pointer ${
                          active ? 'bg-violet-600 text-white' : 'text-indigo-100/80 hover:bg-white/10'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="p-4 border-t border-white/10 space-y-2.5">
                  <PWAInstallButton compact />
                  <button
                    type="button"
                    onClick={handleLogout}
                    disabled={loggingOut}
                    className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-rose-500/25 text-indigo-100 hover:text-rose-200 text-xs font-bold transition cursor-pointer disabled:opacity-50"
                  >
                    <LogOut className="w-4 h-4" />
                    {loggingOut ? 'Signing out…' : 'Sign Out'}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Global Search Modal */}
        <ModalSheet open={searchOpen} onClose={() => setSearchOpen(false)}>
          <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
            <Search className="w-4 h-4 text-slate-400" />
            <input
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks, targets, habits, challenges, money..."
              className="flex-1 bg-transparent text-sm focus:outline-none text-slate-900 dark:text-white"
            />
            <button
              onClick={() => setSearchOpen(false)}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="max-h-96 overflow-y-auto p-4 space-y-3 text-sm">
            {!cloudReady ? (
              <p className="text-xs text-slate-500 text-center py-6">Connect MongoDB Atlas to search across your workspace.</p>
            ) : !searchQuery.trim() ? (
              <p className="text-xs text-slate-500 text-center py-6">Start typing to search across your workspace.</p>
            ) : !searchResults ? (
              <p className="text-xs text-slate-500 text-center py-6">Searching...</p>
            ) : (
              <>
                {searchResults.tasks.length > 0 && (
                  <div>
                    <div className="text-xs font-bold text-slate-400 mb-1">Tasks</div>
                    {searchResults.tasks.map((t) => (
                      <button
                        key={t.id}
                        onClick={() => {
                          setActiveModule('planner');
                          setSearchOpen(false);
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex justify-between cursor-pointer"
                      >
                        <span>{t.title}</span>
                        <span className="text-xs text-slate-500 tabular-nums">{t.date}</span>
                      </button>
                    ))}
                  </div>
                )}
                {searchResults.targets.length > 0 && (
                  <div>
                    <div className="text-xs font-bold text-slate-400 mb-1">Daily Targets</div>
                    {searchResults.targets.map((t) => (
                      <button
                        key={t.id}
                        onClick={() => {
                          setActiveModule('targets');
                          setSearchOpen(false);
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex justify-between cursor-pointer"
                      >
                        <span>{t.title}</span>
                        <span className="text-xs text-slate-500 tabular-nums">{t.date}</span>
                      </button>
                    ))}
                  </div>
                )}
                {searchResults.habits.length > 0 && (
                  <div>
                    <div className="text-xs font-bold text-slate-400 mb-1">Habits</div>
                    {searchResults.habits.map((h) => (
                      <button
                        key={h.id}
                        onClick={() => {
                          setActiveModule('habits');
                          setSearchOpen(false);
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {h.name}
                      </button>
                    ))}
                  </div>
                )}
                {searchResults.challenges.length > 0 && (
                  <div>
                    <div className="text-xs font-bold text-slate-400 mb-1">Challenges</div>
                    {searchResults.challenges.map((c) => (
                      <button
                        key={c.id}
                        onClick={() => {
                          setActiveModule('challenges');
                          setSearchOpen(false);
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex justify-between cursor-pointer"
                      >
                        <span>{c.name}</span>
                        <span className="text-xs text-slate-500">{c.type}</span>
                      </button>
                    ))}
                  </div>
                )}
                {[...searchResults.receivables, ...searchResults.payables].length > 0 && (
                  <div>
                    <div className="text-xs font-bold text-slate-400 mb-1">Money Records</div>
                    {[...searchResults.receivables, ...searchResults.payables].map((m) => (
                      <button
                        key={m.id}
                        onClick={() => {
                          setActiveModule('money');
                          setSearchOpen(false);
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {m.personName} — {m.reason}
                      </button>
                    ))}
                  </div>
                )}
                {searchResults.social.length > 0 && (
                  <div>
                    <div className="text-xs font-bold text-slate-400 mb-1">Social Posts</div>
                    {searchResults.social.map((s) => (
                      <button
                        key={s.id}
                        onClick={() => {
                          setActiveModule('social');
                          setSearchOpen(false);
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex justify-between cursor-pointer"
                      >
                        <span>{s.title}</span>
                        <span className="text-xs text-slate-500">{s.platform}</span>
                      </button>
                    ))}
                  </div>
                )}
                {searchResults.savings.length > 0 && (
                  <div>
                    <div className="text-xs font-bold text-slate-400 mb-1">Savings Goals</div>
                    {searchResults.savings.map((g) => (
                      <button
                        key={g.id}
                        onClick={() => {
                          setActiveModule('savings');
                          setSearchOpen(false);
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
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
        </ModalSheet>

        <OfflineIndicator />
      </div>
    </MotionConfig>
  );
}
