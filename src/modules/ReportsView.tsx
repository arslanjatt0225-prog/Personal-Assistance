import { useEffect, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AnimatedCounter, AnimatedProgressBar } from '../components/MotionPrimitives.tsx';
import { formatApiError, formatCurrency, localTodayIso } from '../lib/api.ts';
import type { HabitItem } from '../lib/types.ts';
import { loadReportsData, type ReportsPayload } from '../services/dashboardService.ts';
import { listHabitsAndEntries } from '../services/habitService.ts';

export function ReportsView({ uid, timezone, currency }: { uid: string; timezone: string; currency: string }) {
  const today = localTodayIso(timezone);
  const [data, setData] = useState<ReportsPayload | null>(null);
  const [habits, setHabits] = useState<HabitItem[]>([]);
  const [rangeDays, setRangeDays] = useState(30);
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
    Promise.all([loadReportsData(uid, rangeDays), listHabitsAndEntries(uid, today)])
      .then(([rep, hab]) => {
        setData(rep);
        setHabits(hab.items);
      })
      .catch((err) => setError(formatApiError(err)));
  }, [uid, today, rangeDays]);

  if (error) {
    return (
      <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 p-4 text-sm text-rose-700 dark:text-rose-200">
        {error}
      </div>
    );
  }
  if (!data) return <div className="h-64 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />;

  const pendingTasks = Math.max(0, data.tasks.total - data.tasks.completed - data.tasks.missed);
  const taskChart = [
    { name: 'Completed', value: data.tasks.completed, color: '#10b981' },
    { name: 'Pending', value: pendingTasks, color: '#3b82f6' },
    { name: 'Missed', value: data.tasks.missed, color: '#f43f5e' },
  ];

  const financeChart = [
    { name: 'Income', value: data.finance.totalIncome, color: '#10b981' },
    { name: 'Expenses', value: data.finance.totalExpenses, color: '#f43f5e' },
    { name: 'Net', value: Math.max(0, data.finance.netBalance), color: '#0ea5e9' },
    { name: 'Saved', value: data.savings.totalSaved, color: '#8b5cf6' },
  ];

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-gradient-to-r from-indigo-600 via-blue-600 to-cyan-600 text-white p-6 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <BarChart3 className="w-5 h-5" /> Reports &amp; Analytics
          </h2>
          <p className="text-sm text-blue-100 mt-1">
            Calculated live from your MongoDB Atlas records ({data.startDate} to {data.endDate}).
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              onClick={() => setRangeDays(d)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition ${
                rangeDays === d ? 'bg-white text-indigo-700' : 'bg-white/15 text-white hover:bg-white/25'
              }`}
            >
              {d}d
            </button>
          ))}
        </div>
      </div>

      {/* Productivity KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500">Tasks Completed</div>
          <div className="text-2xl font-extrabold text-emerald-600 mt-1">
            <AnimatedCounter value={data.tasks.completed} /> / {data.tasks.total}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500">Completion Rate</div>
          <div className="text-2xl font-extrabold text-blue-600 mt-1">
            <AnimatedCounter value={data.tasks.completionRate} suffix="%" />
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500">Habit Check-ins</div>
          <div className="text-2xl font-extrabold text-teal-600 mt-1">
            <AnimatedCounter value={data.habits.completedEntries} />
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500">Posts Published</div>
          <div className="text-2xl font-extrabold text-pink-600 mt-1">
            <AnimatedCounter value={data.social.published} /> / {data.social.total}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">Productivity Trend (%)</h3>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={data.productivitySeries}>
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
                {financeChart.map((f) => (
                  <Cell key={f.name} fill={f.color} />
                ))}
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
                {taskChart.map((t) => (
                  <Cell key={t.name} fill={t.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </section>

        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">Habit Consistency (This Month)</h3>
          {habits.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No habits tracked yet.</p>
          ) : (
            <div className="space-y-3">
              {habits.slice(0, 7).map((h) => {
                const daysInMonth = Math.max(1, Number(today.slice(8, 10)));
                const pct = Math.min(100, Math.round(((h.monthCompleted || 0) / daysInMonth) * 100));
                return (
                  <div key={h.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800 dark:text-slate-100">{h.name}</span>
                      <span className="tabular-nums text-slate-500">
                        {h.monthCompleted || 0} days · {h.streak}d streak
                      </span>
                    </div>
                    <AnimatedProgressBar percent={pct} barClassName="bg-teal-500" />
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
