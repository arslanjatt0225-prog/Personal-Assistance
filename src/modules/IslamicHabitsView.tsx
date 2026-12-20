import React, { useEffect, useState } from 'react';
import { CheckCircle2, Circle, Flame, MoonStar, Plus, Trash2 } from 'lucide-react';
import { localTodayIso } from '../lib/api.ts';
import { formatReadableFirebaseError } from '../lib/firebaseErrors.ts';
import type { HabitItem } from '../lib/types.ts';
import { createHabit, deleteHabit as deleteHabitDoc, listHabitsAndEntries, logHabitEntry } from '../services/habitService.ts';

interface IslamicHabitsViewProps {
  uid: string;
  timezone: string;
  onDataChanged: () => void;
}

export function IslamicHabitsView({ uid, timezone, onDataChanged }: IslamicHabitsViewProps) {
  const [date, setDate] = useState(() => localTodayIso(timezone));
  const [items, setItems] = useState<HabitItem[]>([]);
  const [summary, setSummary] = useState({ prayersCompleted: 0, prayersTotal: 5, prayerPercent: 0, totalCompletedToday: 0, totalHabits: 0, monthlyTotal: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<HabitItem['category']>('custom');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listHabitsAndEntries(uid, date);
      setItems(res.items);
      setSummary({
        prayersCompleted: res.summary.prayersCompleted,
        prayersTotal: res.summary.prayersTotal,
        prayerPercent: res.summary.prayersTotal > 0 ? Math.round((res.summary.prayersCompleted / res.summary.prayersTotal) * 100) : 0,
        totalCompletedToday: res.summary.completed,
        totalHabits: res.summary.total,
        monthlyTotal: res.summary.monthlyTotal,
      });
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [uid, date]);

  const toggleHabit = async (habit: HabitItem, completed: boolean) => {
    try {
      await logHabitEntry(habit.id, date, completed, noteDrafts[habit.id] ?? habit.note ?? '');
      await load();
      onDataChanged();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  const addCustomHabit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    try {
      await createHabit({ name: newName.trim(), category: newCategory });
      setNewName('');
      await load();
      onDataChanged();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  const deleteHabit = async (id: string) => {
    try {
      await deleteHabitDoc(id);
      await load();
      onDataChanged();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  const prayers = items.filter((i) => i.category === 'prayer');
  const otherHabits = items.filter((i) => i.category !== 'prayer');

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-700 text-white p-6 shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <MoonStar className="w-5 h-5" /> Islamic Habit Tracker
          </h2>
          <p className="text-sm text-emerald-100 mt-1 tabular-nums">
            Prayers today: {summary.prayersCompleted}/{summary.prayersTotal} ({summary.prayerPercent}%) · All habits: {summary.totalCompletedToday}/{summary.totalHabits}
          </p>
        </div>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="px-3.5 py-2 rounded-xl bg-white/15 border border-white/25 text-white text-xs font-semibold tabular-nums"
        />
      </div>

      {error && <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-4 py-2.5 text-sm text-rose-700 dark:text-rose-200">{error}</div>}

      {/* Five Daily Prayers */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
        <div className="mb-4">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Five Daily Prayers</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">Prayers are never automatically marked completed. Track each date honestly.</p>
        </div>
        {loading ? (
          <div className="h-32 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
            {prayers.map((prayer) => {
              const done = Boolean(prayer.completed);
              return (
                <div
                  key={prayer.id}
                  className={`rounded-2xl border p-4 transition ${
                    done
                      ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-300 dark:border-emerald-700'
                      : 'bg-slate-50/70 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <button
                    onClick={() => toggleHabit(prayer, !done)}
                    className="w-full flex items-center justify-between cursor-pointer"
                  >
                    <span className="text-base font-bold text-slate-900 dark:text-white">{prayer.name}</span>
                    {done ? <CheckCircle2 className="w-6 h-6 text-emerald-600" /> : <Circle className="w-6 h-6 text-slate-400" />}
                  </button>
                  <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    <span className="inline-flex items-center gap-1 text-amber-600 font-semibold">
                      <Flame className="w-3 h-3" /> {prayer.streak}d
                    </span>
                    <span>· {prayer.weekCompleted || 0}/7 wk</span>
                    <span>· {prayer.monthCompleted || 0} mo</span>
                  </div>
                  <input
                    value={noteDrafts[prayer.id] ?? prayer.note ?? ''}
                    onChange={(e) => setNoteDrafts((prev) => ({ ...prev, [prayer.id]: e.target.value }))}
                    onBlur={() => toggleHabit(prayer, done)}
                    placeholder="Optional note..."
                    className="mt-2.5 w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  />
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Additional Islamic Habits */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Additional & Custom Habits</h3>
          <form onSubmit={addCustomHabit} className="flex flex-wrap items-center gap-2">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New habit name"
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as HabitItem['category'])}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            >
              <option value="custom">Custom</option>
              <option value="sadqa">Sadqa</option>
              <option value="quran_reading">Quran Reading</option>
              <option value="quran_memorization">Memorization</option>
              <option value="daily_duas">Daily Duas</option>
              <option value="dhikr">Dhikr</option>
              <option value="islamic_learning">Islamic Learning</option>
            </select>
            <button type="submit" className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer">
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </form>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {otherHabits.map((habit) => {
            const done = Boolean(habit.completed);
            return (
              <div key={habit.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex items-start justify-between gap-3">
                <button onClick={() => toggleHabit(habit, !done)} className="flex items-start gap-3 text-left flex-1 min-w-0 cursor-pointer">
                  {done ? <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" /> : <Circle className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />}
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 dark:text-white truncate">{habit.name}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      Streak: {habit.streak}d · {habit.weekCompleted || 0}/7 wk · {habit.monthCompleted || 0} mo
                    </div>
                  </div>
                </button>
                {!habit.isDefault && (
                  <button onClick={() => deleteHabit(habit.id)} className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/60">
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Historical Activity Count */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-2">Recent 30-Day Completed Logs</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          Total logged completions this month: <strong className="text-emerald-600">{summary.monthlyTotal}</strong>. Historical entries are preserved per date in Cloud Firestore.
        </p>
      </section>
    </div>
  );
}
