import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  Circle,
  MoonStar,
  PiggyBank,
  Plus,
  Rocket,
  Star,
  Target,
  TrendingUp,
  Trophy,
  Wallet,
} from 'lucide-react';
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCurrency, formatTimeDisplay } from '../lib/api.ts';
import type { DashboardData, NavModule } from '../lib/types.ts';

interface DashboardViewProps {
  data: DashboardData | null;
  loading: boolean;
  userName: string;
  timeFormat: '12h' | '24h';
  onNavigate: (module: NavModule) => void;
  onQuickToggleHabit: (habitId: string, completed: boolean) => Promise<void>;
  onQuickToggleTask: (taskId: string, completed: boolean) => Promise<void>;
}

const CHART_COLORS = ['#10b981', '#06b6d4', '#3b82f6', '#8b5cf6', '#f59e0b', '#f97316', '#ec4899'];

export function DashboardView({
  data,
  loading,
  timeFormat,
  onNavigate,
  onQuickToggleHabit,
  onQuickToggleTask,
}: DashboardViewProps) {
  if (loading && !data) {
    return (
      <div className="space-y-5 animate-pulse">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-slate-200 dark:bg-slate-800" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="h-80 rounded-2xl bg-slate-200 dark:bg-slate-800" />
          <div className="h-80 rounded-2xl bg-slate-200 dark:bg-slate-800" />
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center">
        <p className="text-slate-600 dark:text-slate-300 font-medium">Unable to load dashboard summary yet.</p>
      </div>
    );
  }

  const { kpis, currency } = data;
  const tasksRatio = kpis.todayTasksTotal > 0 ? Math.round((kpis.todayTasksCompleted / kpis.todayTasksTotal) * 100) : 0;
  const c7 = kpis.challenge7;
  const c21 = kpis.challenge21;
  const prayers = data.islamicHabits.filter((h) => h.category === 'prayer');
  const sadqa = data.islamicHabits.find((h) => h.category === 'sadqa');
  const quran = data.islamicHabits.find((h) => h.category === 'quran_reading');
  const primaryGoal = data.savings.primaryGoal;
  const ringPct = primaryGoal ? primaryGoal.progressPercent : 0;
  const ringCircumference = 2 * Math.PI * 38;
  const ringOffset = ringCircumference * (1 - ringPct / 100);

  return (
    <div className="space-y-5">
      {/* Row 1: 4 Vibrant Gradient KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          onClick={() => onNavigate('planner')}
          className="text-left rounded-2xl bg-gradient-to-br from-emerald-500 to-green-600 text-white p-5 shadow-lg shadow-emerald-600/20 hover:translate-y-[-2px] transition cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <div className="w-11 h-11 rounded-full bg-white/20 flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="text-right">
              <div className="text-xs font-medium text-emerald-50">Today&apos;s Tasks</div>
              <div className="text-2xl font-extrabold tabular-nums">
                {kpis.todayTasksCompleted} / {kpis.todayTasksTotal}
              </div>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-3">
            <div className="flex-1 h-2 rounded-full bg-white/25 overflow-hidden">
              <div className="h-full rounded-full bg-white" style={{ width: `${tasksRatio}%` }} />
            </div>
            <span className="text-xs font-bold tabular-nums">{tasksRatio}%</span>
          </div>
        </button>

        <button
          onClick={() => onNavigate('targets')}
          className="text-left rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white p-5 shadow-lg shadow-blue-600/20 hover:translate-y-[-2px] transition cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <div className="w-11 h-11 rounded-full bg-white/20 flex items-center justify-center">
              <Target className="w-6 h-6" />
            </div>
            <div className="text-right">
              <div className="text-xs font-medium text-blue-50">Daily Target</div>
              <div className="text-2xl font-extrabold tabular-nums">{kpis.dailyTargetProgress}%</div>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-3">
            <div className="flex-1 h-2 rounded-full bg-white/25 overflow-hidden">
              <div className="h-full rounded-full bg-white" style={{ width: `${kpis.dailyTargetProgress}%` }} />
            </div>
            <span className="text-xs font-bold tabular-nums">Daily {kpis.dailyProgress}%</span>
          </div>
        </button>

        <button
          onClick={() => onNavigate('challenges')}
          className="text-left rounded-2xl bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white p-5 shadow-lg shadow-violet-600/20 hover:translate-y-[-2px] transition cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <div className="w-11 h-11 rounded-full bg-white/20 flex items-center justify-center">
              <Trophy className="w-6 h-6 text-amber-200" />
            </div>
            <div className="text-right">
              <div className="text-xs font-medium text-violet-100">7-Day Challenge</div>
              <div className="text-2xl font-extrabold tabular-nums">
                {c7 ? `${c7.completedDays} / ${c7.durationDays}` : 'Start'}
              </div>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-3">
            <div className="flex-1 h-2 rounded-full bg-white/25 overflow-hidden">
              <div className="h-full rounded-full bg-amber-300" style={{ width: `${c7?.completionPercent || 0}%` }} />
            </div>
            <span className="text-xs font-bold tabular-nums">{c7?.completionPercent || 0}%</span>
          </div>
        </button>

        <button
          onClick={() => onNavigate('challenges')}
          className="text-left rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 text-white p-5 shadow-lg shadow-orange-600/20 hover:translate-y-[-2px] transition cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <div className="w-11 h-11 rounded-full bg-white/20 flex items-center justify-center">
              <Star className="w-6 h-6 text-yellow-200" />
            </div>
            <div className="text-right">
              <div className="text-xs font-medium text-amber-50">21-Day Challenge</div>
              <div className="text-2xl font-extrabold tabular-nums">
                {c21 ? `${c21.completedDays} / ${c21.durationDays}` : 'Start'}
              </div>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-3">
            <div className="flex-1 h-2 rounded-full bg-white/25 overflow-hidden">
              <div className="h-full rounded-full bg-white" style={{ width: `${c21?.completionPercent || 0}%` }} />
            </div>
            <span className="text-xs font-bold tabular-nums">{c21?.completionPercent || 0}%</span>
          </div>
        </button>
      </div>

      {/* Row 2: Today's Schedule + Islamic Habits */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Today's Schedule */}
        <section className="lg:col-span-6 rounded-2xl bg-white dark:bg-slate-900 border border-indigo-100 dark:border-slate-800 shadow-sm p-5 flex flex-col">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-blue-100 dark:bg-blue-950 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <Calendar className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">Today&apos;s Schedule</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{data.today}</p>
              </div>
            </div>
            <button
              onClick={() => onNavigate('planner')}
              className="flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap shrink-0"
            >
              View Calendar <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {data.todaySchedule.length === 0 ? (
            <div className="flex-1 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-dashed border-slate-200 dark:border-slate-700 p-8 text-center flex flex-col items-center justify-center">
              <Calendar className="w-9 h-9 text-indigo-400 mb-2" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">No tasks scheduled for today</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Plan your day hour by hour from 12 AM to 11 PM.</p>
              <button
                onClick={() => onNavigate('planner')}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition"
              >
                <Plus className="w-3.5 h-3.5" /> Add Task
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.todaySchedule.map((task) => {
                const done = task.status === 'completed';
                return (
                  <div key={task.id} className="flex items-center gap-3 py-3 first:pt-1 last:pb-1">
                    <span className="w-20 text-xs font-mono font-medium text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                      {formatTimeDisplay(task.startTime, timeFormat)}
                    </span>
                    <button
                      onClick={() => onQuickToggleTask(task.id, !done)}
                      className="shrink-0 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                      aria-label={done ? 'Mark pending' : 'Mark complete'}
                    >
                      {done ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                      ) : (
                        <Circle className="w-5 h-5 text-blue-500" />
                      )}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className={`text-sm font-semibold truncate ${done ? 'line-through text-slate-400' : 'text-slate-900 dark:text-white'}`}>
                        {task.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {task.category} · {task.priority}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Islamic Habits */}
        <section className="lg:col-span-6 rounded-2xl bg-gradient-to-br from-emerald-50/90 to-teal-50/60 dark:from-emerald-950/30 dark:to-slate-900 border border-emerald-200/70 dark:border-emerald-900/50 shadow-sm p-5 flex flex-col">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center">
                <MoonStar className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">Islamic Habits</h2>
                <p className="text-xs text-emerald-700 dark:text-emerald-300 tabular-nums">
                  {kpis.prayersCompleted} / {kpis.prayersTotal} prayers completed today
                </p>
              </div>
            </div>
            <button
              onClick={() => onNavigate('habits')}
              className="flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
            >
              Track All <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {prayers.map((prayer) => {
              const done = Boolean(prayer.todayCompleted);
              return (
                <button
                  key={prayer.id}
                  onClick={() => onQuickToggleHabit(prayer.id, !done)}
                  className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-sm font-semibold transition cursor-pointer ${
                    done
                      ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm'
                      : 'bg-white dark:bg-slate-900 border-emerald-200/80 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:border-emerald-400'
                  }`}
                >
                  <span className="truncate">{prayer.name}</span>
                  {done ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <Circle className="w-4 h-4 text-emerald-500 shrink-0" />}
                </button>
              );
            })}
            {sadqa && (
              <button
                onClick={() => onQuickToggleHabit(sadqa.id, !sadqa.todayCompleted)}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-sm font-semibold transition cursor-pointer ${
                  sadqa.todayCompleted
                    ? 'bg-teal-600 border-teal-600 text-white shadow-sm'
                    : 'bg-white dark:bg-slate-900 border-emerald-200/80 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:border-teal-400'
                }`}
              >
                <span className="truncate">{sadqa.name}</span>
                {sadqa.todayCompleted ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <Circle className="w-4 h-4 text-teal-500 shrink-0" />}
              </button>
            )}
          </div>

          {quran && (
            <button
              onClick={() => onQuickToggleHabit(quran.id, !quran.todayCompleted)}
              className={`mt-3 w-full flex items-center justify-between px-4 py-3 rounded-xl border transition cursor-pointer ${
                quran.todayCompleted
                  ? 'bg-emerald-600 border-emerald-600 text-white'
                  : 'bg-white dark:bg-slate-900 border-emerald-200/80 dark:border-slate-700 text-slate-900 dark:text-white hover:border-emerald-400'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <BookOpen className="w-5 h-5 shrink-0" />
                <span className="text-sm font-semibold">Quran Reading</span>
              </div>
              {quran.todayCompleted ? <CheckCircle2 className="w-5 h-5 shrink-0" /> : <Circle className="w-5 h-5 text-emerald-500 shrink-0" />}
            </button>
          )}

          <div className="mt-3 rounded-xl bg-emerald-100/80 dark:bg-emerald-950/50 px-4 py-3 text-center">
            <p className="text-xs italic text-emerald-900 dark:text-emerald-200 font-medium">
              &ldquo;And whoever does good, it is for his own soul...&rdquo;
            </p>
            <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5">— Quran 2:286</p>
          </div>
        </section>
      </div>

      {/* Row 3: Challenges + Money Management */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* 7 & 21 Days Challenges */}
        <section className="lg:col-span-6 rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-700 text-white p-5 shadow-md">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Trophy className="w-5 h-5 text-amber-300" />
              <h2 className="text-base font-bold">7 & 21 Days Challenges</h2>
            </div>
            <button
              onClick={() => onNavigate('challenges')}
              className="flex items-center gap-1 text-xs font-semibold text-violet-100 hover:text-white"
            >
              View All <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="rounded-xl bg-white/95 dark:bg-slate-900 text-slate-900 dark:text-white p-4">
              <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">7-Day Challenge</div>
              {c7 ? (
                <>
                  <div className="text-sm font-bold truncate mt-1">{c7.name}</div>
                  <div className="text-2xl font-extrabold tabular-nums mt-1">
                    {c7.completedDays} / {c7.durationDays}
                  </div>
                  <div className="mt-2.5 h-2 rounded-full bg-emerald-100 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${c7.completionPercent}%` }} />
                  </div>
                  <div className="mt-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    Ends {c7.endDate} · {c7.currentStreak}d streak
                  </div>
                </>
              ) : (
                <button
                  onClick={() => onNavigate('challenges')}
                  className="mt-3 w-full rounded-lg bg-emerald-50 dark:bg-emerald-950/60 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100"
                >
                  + Start 7-Day Challenge
                </button>
              )}
            </div>

            <div className="rounded-xl bg-white/95 dark:bg-slate-900 text-slate-900 dark:text-white p-4">
              <div className="text-xs font-semibold text-blue-700 dark:text-blue-400">21-Day Challenge</div>
              {c21 ? (
                <>
                  <div className="text-sm font-bold truncate mt-1">{c21.name}</div>
                  <div className="text-2xl font-extrabold tabular-nums mt-1">
                    {c21.completedDays} / {c21.durationDays}
                  </div>
                  <div className="mt-2.5 h-2 rounded-full bg-blue-100 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full bg-blue-600 rounded-full" style={{ width: `${c21.completionPercent}%` }} />
                  </div>
                  <div className="mt-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    Ends {c21.endDate} · {c21.currentStreak}d streak
                  </div>
                </>
              ) : (
                <button
                  onClick={() => onNavigate('challenges')}
                  className="mt-3 w-full rounded-lg bg-blue-50 dark:bg-blue-950/60 py-2.5 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100"
                >
                  + Start 21-Day Challenge
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Money Management */}
        <section className="lg:col-span-6 rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50/70 dark:from-amber-950/25 dark:to-slate-900 border border-amber-200/80 dark:border-amber-900/50 shadow-sm p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center">
                <Wallet className="w-5 h-5" />
              </div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Money Management</h2>
            </div>
            <button
              onClick={() => onNavigate('money')}
              className="flex items-center gap-1 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:underline"
            >
              View Details <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={() => onNavigate('money')}
              className="text-left rounded-xl bg-emerald-100/80 dark:bg-emerald-950/50 p-3.5 border border-emerald-200/60 dark:border-emerald-900"
            >
              <div className="text-xs font-medium text-emerald-800 dark:text-emerald-300">Receivable Outstanding</div>
              <div className="text-lg font-extrabold text-emerald-700 dark:text-emerald-200 tabular-nums mt-0.5 flex items-center gap-1">
                {formatCurrency(data.moneySummary.outstandingReceivables, currency)}
                <ArrowDownLeft className="w-4 h-4 shrink-0" />
              </div>
            </button>
            <button
              onClick={() => onNavigate('money')}
              className="text-left rounded-xl bg-rose-100/80 dark:bg-rose-950/50 p-3.5 border border-rose-200/60 dark:border-rose-900"
            >
              <div className="text-xs font-medium text-rose-800 dark:text-rose-300">Payable Outstanding</div>
              <div className="text-lg font-extrabold text-rose-700 dark:text-rose-200 tabular-nums mt-0.5 flex items-center gap-1">
                {formatCurrency(data.moneySummary.outstandingPayables, currency)}
                <ArrowUpRight className="w-4 h-4 shrink-0" />
              </div>
            </button>
          </div>

          <div className="mt-3 flex-1 rounded-xl bg-white/90 dark:bg-slate-900 border border-amber-200/60 dark:border-slate-800 p-3.5">
            <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200 mb-2">
              <span>Recent Payments</span>
              <button onClick={() => onNavigate('finance')} className="text-amber-700 dark:text-amber-400 hover:underline">
                Income & Expenses
              </button>
            </div>
            {data.recentMoneyTransactions.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                No payment records yet. Net Income/Expense balance: <strong className="tabular-nums">{formatCurrency(data.financeSummary.netBalance, currency)}</strong>.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.recentMoneyTransactions.map((p) => (
                  <div key={p.id} className="flex items-center justify-between py-2 text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                      {p.direction === 'receivable' ? 'From' : 'To'} {p.personName}
                    </span>
                    <span className={`font-mono font-bold tabular-nums shrink-0 ${p.direction === 'receivable' ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {p.direction === 'receivable' ? '+' : '-'}{formatCurrency(p.amount, currency)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Row 4: Savings + Quick Actions + Monthly Overview + Notifications */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-5">
        {/* Savings Tracker */}
        <section className="xl:col-span-3 rounded-2xl bg-gradient-to-br from-emerald-50 to-cyan-50/70 dark:from-slate-900 dark:to-emerald-950/25 border border-emerald-200/70 dark:border-slate-800 p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <PiggyBank className="w-5 h-5 text-emerald-600" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Savings Tracker</h2>
            </div>
            <button onClick={() => onNavigate('savings')} className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline">
              Goals
            </button>
          </div>
          <div className="flex items-center gap-4 my-2">
            <div className="relative w-24 h-24 shrink-0">
              <svg className="w-24 h-24 -rotate-90" viewBox="0 0 96 96">
                <circle cx="48" cy="48" r="38" fill="none" stroke="currentColor" strokeWidth="9" className="text-emerald-200/70 dark:text-slate-800" />
                <circle
                  cx="48"
                  cy="48"
                  r="38"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  className="text-emerald-500 transition-all"
                />
              </svg>
              <span className="absolute inset-0 flex items-center justify-center text-lg font-extrabold tabular-nums text-slate-900 dark:text-white">
                {ringPct}%
              </span>
            </div>
            <div className="min-w-0">
              {primaryGoal ? (
                <>
                  <div className="text-sm font-bold truncate text-slate-900 dark:text-white">{primaryGoal.title}</div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums mt-0.5">
                    Target: {formatCurrency(primaryGoal.targetAmount, currency)}
                  </div>
                  <div className="text-xs text-emerald-700 dark:text-emerald-400 tabular-nums mt-1 font-semibold">
                    Saved: {formatCurrency(primaryGoal.currentAmount, currency)}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    Left: {formatCurrency(primaryGoal.remainingAmount, currency)}
                  </div>
                </>
              ) : (
                <p className="text-xs text-slate-600 dark:text-slate-300">No savings goal yet. Create one to start depositing.</p>
              )}
            </div>
          </div>
          <button
            onClick={() => onNavigate('savings')}
            className="mt-3 w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white py-2 text-xs font-semibold transition cursor-pointer"
          >
            {primaryGoal ? 'Add Savings' : 'Create Savings Goal'}
          </button>
        </section>

        {/* Quick Actions */}
        <section className="xl:col-span-3 rounded-2xl bg-gradient-to-br from-violet-50 to-fuchsia-50/60 dark:from-slate-900 dark:to-violet-950/25 border border-violet-200/70 dark:border-slate-800 p-5">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-3">Quick Actions</h2>
          <div className="grid grid-cols-3 gap-2.5">
            {[
              { label: 'Task', icon: Plus, color: 'text-blue-600 bg-blue-100 dark:bg-blue-950/70', target: 'planner' as NavModule },
              { label: 'Expense', icon: Wallet, color: 'text-indigo-600 bg-indigo-100 dark:bg-indigo-950/70', target: 'finance' as NavModule },
              { label: 'Habit', icon: Star, color: 'text-amber-600 bg-amber-100 dark:bg-amber-950/70', target: 'habits' as NavModule },
              { label: 'Receivable', icon: ArrowDownLeft, color: 'text-emerald-600 bg-emerald-100 dark:bg-emerald-950/70', target: 'money' as NavModule },
              { label: 'Payable', icon: ArrowUpRight, color: 'text-rose-600 bg-rose-100 dark:bg-rose-950/70', target: 'money' as NavModule },
              { label: 'Challenge', icon: Trophy, color: 'text-orange-600 bg-orange-100 dark:bg-orange-950/70', target: 'challenges' as NavModule },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  onClick={() => onNavigate(item.target)}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 p-2.5 hover:border-violet-400 transition cursor-pointer"
                >
                  <span className={`w-8 h-8 rounded-full flex items-center justify-center ${item.color}`}>
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 truncate w-full text-center">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* This Month Overview Chart */}
        <section className="xl:col-span-4 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white p-5 shadow-md flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-5 h-5" />
              <h2 className="text-sm font-bold">This Month Overview</h2>
            </div>
            <button onClick={() => onNavigate('reports')} className="text-xs font-semibold text-blue-100 hover:text-white">
              View Report
            </button>
          </div>
          <div className="flex-1 min-h-[150px] rounded-xl bg-white/95 dark:bg-slate-900 p-3">
            <ResponsiveContainer width="100%" height={145}>
              <BarChart data={data.productivitySeries}>
                <XAxis dataKey="date" tickFormatter={(d: string) => d.slice(8)} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} hide />
                <Tooltip
                  formatter={(value: unknown) => [`${String(value)}%`, 'Productivity']}
                  contentStyle={{ borderRadius: 12, border: 'none', boxShadow: '0 8px 24px rgba(0,0,0,0.12)', fontSize: 12 }}
                />
                <Bar dataKey="rate" radius={[6, 6, 0, 0]}>
                  {data.productivitySeries.map((entry, idx) => (
                    <Cell key={entry.date} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex items-center justify-between text-xs font-semibold">
            <span className="tabular-nums">{kpis.monthlyProductivity}% Monthly Task Productivity</span>
            <span className="text-blue-100 tabular-nums">Target {kpis.dailyTargetProgress}%</span>
          </div>
        </section>

        {/* Notifications Preview */}
        <section className="xl:col-span-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-1.5">
              <Bell className="w-4 h-4 text-violet-600" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Alerts</h2>
            </div>
            <button onClick={() => onNavigate('notifications')} className="text-xs font-semibold text-violet-600 dark:text-violet-400 hover:underline">
              All
            </button>
          </div>
          {data.notifications.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-4">
              <Bell className="w-7 h-7 text-slate-300 dark:text-slate-600 mb-1.5" />
              <p className="text-xs text-slate-500 dark:text-slate-400">No reminders triggered yet.</p>
            </div>
          ) : (
            <div className="space-y-2.5 overflow-hidden">
              {data.notifications.slice(0, 3).map((n) => (
                <button
                  key={n.id}
                  onClick={() => onNavigate('notifications')}
                  className="w-full text-left rounded-xl bg-slate-50 dark:bg-slate-800/70 p-2.5 hover:bg-violet-50 dark:hover:bg-slate-800 transition"
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">{n.title}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{n.status} · {n.category}</div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Bottom Motivational Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-indigo-700 via-violet-600 to-fuchsia-600 text-white px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-lg shadow-violet-700/20">
        <div className="flex items-center gap-3 text-center sm:text-left">
          <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
            <Rocket className="w-5 h-5 text-amber-300" />
          </div>
          <div>
            <div className="text-base sm:text-lg font-extrabold">Dream Big, Plan Well, Achieve More!</div>
            <div className="text-xs text-violet-100">Every completed prayer, task, and habit compounds into lasting progress.</div>
          </div>
        </div>
        <button
          onClick={() => onNavigate('targets')}
          className="px-5 py-2.5 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-900 text-xs font-extrabold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition cursor-pointer"
        >
          Keep Going <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
