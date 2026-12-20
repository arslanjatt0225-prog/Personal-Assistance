import { useEffect, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCurrency, localTodayIso } from '../lib/api.ts';
import { formatReadableFirebaseError } from '../lib/firebaseErrors.ts';
import { loadReportsData } from '../services/dashboardService.ts';
import { listHabitsAndEntries } from '../services/habitService.ts';
import type { HabitItem } from '../lib/types.ts';

type ReportsResult = Awaited<ReturnType<typeof loadReportsData>>;

export function ReportsView({ uid, timezone, currency }: { uid: string; timezone: string; currency: string }) {
  const today = localTodayIso(timezone);
  const [data, setData] = useState<ReportsResult | null>(null);
  const [habits, setHabits] = useState<HabitItem[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
    Promise.all([loadReportsData(uid, today), listHabitsAndEntries(uid, today)])
      .then(([rep, hab]) => {
        setData(rep);
        setHabits(hab.items);
      })
      .catch((err) => setError(formatReadableFirebaseError(err)));
  }, [uid, today]);

  if (error) return <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 p-4 text-sm text-rose-700 dark:text-rose-200">{error}</div>;
  if (!data) return <div className="h-64 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />;

  const taskChart = [
    { name: 'Completed', value: data.tasks.completed, color: '#10b981' },
    { name: 'Pending', value: data.tasks.pending, color: '#3b82f6' },
    { name: 'Missed', value: data.tasks.missed, color: '#f43f5e' },
  ];

  const financeChart = [
    { name: 'Income', value: data.finance.totalIncome, color: '#10b981' },
    { name: 'Expenses', value: data.finance.totalExpenses, color: '#f43f5e' },
    { name: 'Receivable', value: data.money.outstandingReceivables, color: '#0ea5e9' },
    { name: 'Payable', value: data.money.outstandingPayables, color: '#f59e0b' },
    { name: 'Saved', value: data.savings.totalSaved, color: '#8b5cf6' },
  ];

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-gradient-to-r from-indigo-600 via-blue-600 to-cyan-600 text-white p-6 shadow-md">
        <h2 className="text-xl font-bold flex items-center gap-2">
          <BarChart3 className="w-5 h-5" /> Reports & Analytics
        </h2>
        <p className="text-sm text-blue-100 mt-1">
          Every metric below is calculated directly from your live Cloud Firestore records.
        </p>
      </div>

      {/* Productivity KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500">Tasks Completed</div>
          <div className="text-2xl font-extrabold text-emerald-600 mt-1">{data.tasks.completed} / {data.tasks.total}</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500">Target Success Rate</div>
          <div className="text-2xl font-extrabold text-blue-600 mt-1">{data.targets.achievementRate}%</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500">Habits Logged (Month)</div>
          <div className="text-2xl font-extrabold text-teal-600 mt-1">{data.habits.monthlyTotal}</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500">Posts Published</div>
          <div className="text-2xl font-extrabold text-pink-600 mt-1">{data.social.published} / {data.social.total}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">7-Day Productivity Trend (%)</h3>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={data.productivity7}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
              <XAxis dataKey="date" tickFormatter={(d: string) => d.slice(5)} tick={{ fontSize: 11 }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
              <Tooltip formatter={(val: unknown) => [`${String(val)}%`, 'Rate']} />
              <Bar dataKey="rate" fill="#6366f1" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </section>

        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">Financial Snapshot ({currency})</h3>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={financeChart}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip formatter={(val: unknown) => formatCurrency(Number(val), currency)} />
              <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                {financeChart.map((f) => <Cell key={f.name} fill={f.color} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </section>

        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">Completed vs Missed Tasks</h3>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={taskChart}>
              <XAxis dataKey="name" tick={{ fontSize: 12 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                {taskChart.map((t) => <Cell key={t.name} fill={t.color} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </section>

        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">Habit Consistency (This Month)</h3>
          <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
            {habits.map((h) => (
              <div key={h.id} className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0">
                <span className="font-semibold text-slate-800 dark:text-slate-200">{h.name}</span>
                <span className="font-mono text-slate-500 tabular-nums">{h.monthCompleted || 0} days · {h.streak}d streak</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
