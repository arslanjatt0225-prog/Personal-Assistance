import React, { useEffect, useState } from 'react';
import { BellRing, Plus, Trash2, Vibrate, Volume2 } from 'lucide-react';
import { formatTimeDisplay, localTodayIso } from '../lib/api.ts';
import { formatReadableFirebaseError } from '../lib/firebaseErrors.ts';
import type { NotificationCategory, ReminderItem } from '../lib/types.ts';
import { createReminder, deleteReminder, listReminders, updateReminder } from '../services/reminderService.ts';

interface RemindersViewProps {
  uid: string;
  timezone: string;
  timeFormat: '12h' | '24h';
  onDataChanged: () => void;
}

const CATEGORIES: NotificationCategory[] = [
  'custom', 'task', 'daily_target', 'prayer', 'sadqa', 'quran', 'challenge', 'social_media', 'payment', 'savings',
];

export function RemindersView({ uid, timezone, timeFormat, onDataChanged }: RemindersViewProps) {
  const today = localTodayIso(timezone);
  const [items, setItems] = useState<ReminderItem[]>([]);
  const [error, setError] = useState('');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(today);
  const [time, setTime] = useState('09:00');
  const [category, setCategory] = useState<NotificationCategory>('custom');
  const [priority, setPriority] = useState<ReminderItem['priority']>('medium');
  const [repeat, setRepeat] = useState<ReminderItem['repeat']>('once');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [vibrationEnabled, setVibrationEnabled] = useState(true);
  const [snoozeMinutes, setSnoozeMinutes] = useState(10);

  const load = async () => {
    setError('');
    try {
      const res = await listReminders(uid);
      setItems(res);
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  useEffect(() => {
    load();
  }, [uid]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await createReminder(
        {
          title: title.trim(),
          description,
          date,
          time,
          category,
          priority,
          repeat,
          soundEnabled,
          vibrationEnabled,
          snoozeMinutes: Math.max(1, Math.min(120, Math.round(Number(snoozeMinutes) || 10))),
          active: true,
        },
        timezone
      );
      setTitle('');
      setDescription('');
      await load();
      onDataChanged();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  const toggleActive = async (item: ReminderItem) => {
    try {
      await updateReminder(item.id, { active: !item.active });
      await load();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteReminder(id);
      await load();
      onDataChanged();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-gradient-to-r from-amber-500 to-orange-600 text-white p-6 shadow-md">
        <h2 className="text-xl font-bold flex items-center gap-2">
          <BellRing className="w-5 h-5" /> Custom Reminders
        </h2>
        <p className="text-sm text-amber-50 mt-1">
          Create unlimited reminders with repeat rules, sound & vibration preferences, and snooze intervals.
        </p>
      </div>

      <form onSubmit={handleCreate} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm grid grid-cols-1 md:grid-cols-12 gap-3">
        <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Reminder title" className="md:col-span-4 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm" />
        <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description" className="md:col-span-4 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm" />
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="md:col-span-2 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs" />
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="md:col-span-2 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs" />
        <select value={category} onChange={(e) => setCategory(e.target.value as NotificationCategory)} className="md:col-span-3 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs">
          {CATEGORIES.map((c) => <option key={c} value={c}>{c.replace('_', ' ')}</option>)}
        </select>
        <select value={priority} onChange={(e) => setPriority(e.target.value as ReminderItem['priority'])} className="md:col-span-2 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs">
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
          <option value="urgent">Urgent</option>
        </select>
        <select value={repeat} onChange={(e) => setRepeat(e.target.value as ReminderItem['repeat'])} className="md:col-span-2 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs">
          <option value="once">Once</option>
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
          <option value="monthly">Monthly</option>
          <option value="weekdays">Weekdays</option>
          <option value="custom">Custom</option>
        </select>
        <input type="number" min={1} max={120} value={snoozeMinutes} onChange={(e) => setSnoozeMinutes(Number(e.target.value))} title="Snooze minutes" className="md:col-span-1 px-2 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums" />
        <label className="md:col-span-1 flex items-center gap-1 text-xs">
          <input type="checkbox" checked={soundEnabled} onChange={(e) => setSoundEnabled(e.target.checked)} />
          <Volume2 className="w-3.5 h-3.5" />
        </label>
        <label className="md:col-span-1 flex items-center gap-1 text-xs">
          <input type="checkbox" checked={vibrationEnabled} onChange={(e) => setVibrationEnabled(e.target.checked)} />
          <Vibrate className="w-3.5 h-3.5" />
        </label>
        <button type="submit" className="md:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold py-2.5 cursor-pointer">
          <Plus className="w-4 h-4" /> Add
        </button>
      </form>

      {error && <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-4 py-2.5 text-sm text-rose-700 dark:text-rose-200">{error}</div>}

      {items.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500">
          No custom reminders scheduled yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((r) => (
            <div key={r.id} className={`rounded-2xl bg-white dark:bg-slate-900 border p-4 flex items-start justify-between gap-3 ${r.active ? 'border-slate-200 dark:border-slate-800' : 'border-slate-200/60 dark:border-slate-800/50 opacity-65'}`}>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                  {r.date} at {formatTimeDisplay(r.time, timeFormat)} · {r.repeat} · {r.category.replace('_', ' ')}
                </div>
                <h4 className="text-base font-bold text-slate-900 dark:text-white mt-0.5 truncate">{r.title}</h4>
                {r.description && <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{r.description}</p>}
                <div className="mt-2 text-[11px] text-slate-500 flex items-center gap-3">
                  <span>Snooze {r.snoozeMinutes}m</span>
                  <span>{r.soundEnabled ? 'Sound on' : 'Muted'}</span>
                  <span>{r.vibrationEnabled ? 'Vibrate on' : 'No vibrate'}</span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button onClick={() => toggleActive(r)} className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold ${r.active ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-800'}`}>
                  {r.active ? 'Active' : 'Paused'}
                </button>
                <button onClick={() => handleDelete(r.id)} className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/60">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
