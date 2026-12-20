import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Circle,
  Clock,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { formatTimeDisplay, localTodayIso } from '../lib/api.ts';
import { formatReadableFirebaseError } from '../lib/firebaseErrors.ts';
import type { TaskItem } from '../lib/types.ts';
import { createTask, deleteTask, listTasks, updateTask } from '../services/taskService.ts';
import { detectOverlappingTaskIds } from '../services/firestoreHelpers.ts';

interface DailyPlannerViewProps {
  uid: string;
  timezone: string;
  timeFormat: '12h' | '24h';
  taskCategories: string[];
  onDataChanged: () => void;
}

const HOURS = Array.from({ length: 24 }, (_, i) => i);

const EMPTY_FORM = {
  title: '',
  description: '',
  date: '',
  startTime: '09:00',
  endTime: '10:00',
  category: 'General',
  priority: 'medium' as TaskItem['priority'],
  status: 'pending' as TaskItem['status'],
  reminderTime: '',
  repeat: 'once' as TaskItem['repeat'],
};

function hourLabel(hour: number, fmt: '12h' | '24h') {
  const hh = String(hour).padStart(2, '0');
  return formatTimeDisplay(`${hh}:00`, fmt);
}

function addDaysLocal(dateStr: string, offset: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offset));
  return dt.toISOString().slice(0, 10);
}

export function DailyPlannerView({ uid, timezone, timeFormat, taskCategories, onDataChanged }: DailyPlannerViewProps) {
  const [selectedDate, setSelectedDate] = useState(() => localTodayIso(timezone));
  const [viewMode, setViewMode] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [summary, setSummary] = useState({ total: 0, completed: 0, pending: 0, inProgress: 0, missed: 0, completionPercent: 0, overlapCount: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM, date: localTodayIso(timezone) });
  const [saving, setSaving] = useState(false);

  const loadTasks = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listTasks(uid);
      let fromDate = selectedDate;
      let toDate = selectedDate;
      if (viewMode === 'weekly') {
        fromDate = addDaysLocal(selectedDate, -3);
        toDate = addDaysLocal(selectedDate, 3);
      } else if (viewMode === 'monthly') {
        const ym = selectedDate.slice(0, 7);
        fromDate = `${ym}-01`;
        toDate = `${ym}-31`;
      }
      const q = search.trim().toLowerCase();
      const filtered = res.items.filter((t) => {
        if (t.date < fromDate || t.date > toDate) return false;
        if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
        if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
        if (q && !`${t.title} ${t.description} ${t.category}`.toLowerCase().includes(q)) return false;
        return true;
      });
      const overlaps = detectOverlappingTaskIds(filtered);
      const active = filtered.filter((t) => t.status !== 'cancelled');
      const completed = active.filter((t) => t.status === 'completed').length;
      setTasks(filtered.map((t) => ({ ...t, hasOverlap: overlaps.has(t.id) })));
      setSummary({
        total: active.length,
        completed,
        pending: active.filter((t) => t.status === 'pending').length,
        inProgress: active.filter((t) => t.status === 'in_progress').length,
        missed: active.filter((t) => t.status === 'missed').length,
        completionPercent: active.length > 0 ? Math.round((completed / active.length) * 100) : 0,
        overlapCount: overlaps.size,
      });
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTasks();
  }, [uid, selectedDate, viewMode, categoryFilter, priorityFilter, search]);

  const openNewModal = (hour?: number) => {
    const startH = hour !== undefined ? hour : 9;
    const endH = Math.min(23, startH + 1);
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      date: selectedDate,
      startTime: `${String(startH).padStart(2, '0')}:00`,
      endTime: `${String(endH).padStart(2, '0')}:${endH === startH ? '59' : '00'}`,
      category: taskCategories[0] || 'General',
    });
    setModalOpen(true);
  };

  const openEditModal = (t: TaskItem) => {
    setEditingId(t.id);
    setForm({
      title: t.title,
      description: t.description,
      date: t.date,
      startTime: t.startTime,
      endTime: t.endTime,
      category: t.category,
      priority: t.priority,
      status: t.status,
      reminderTime: t.reminderTime || '',
      repeat: t.repeat,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (editingId) {
        await updateTask(editingId, form);
      } else {
        await createTask(form);
      }
      setModalOpen(false);
      await loadTasks();
      onDataChanged();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    } finally {
      setSaving(false);
    }
  };

  const updateStatus = async (task: TaskItem, status: TaskItem['status']) => {
    try {
      await updateTask(task.id, { status });
      await loadTasks();
      onDataChanged();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteTask(id);
      await loadTasks();
      onDataChanged();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  const handleDropToHour = async (e: React.DragEvent, targetHour: number) => {
    e.preventDefault();
    const taskId = e.dataTransfer.getData('text/plain');
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    const [sh, sm] = task.startTime.split(':').map(Number);
    const [eh, em] = task.endTime.split(':').map(Number);
    const durationMins = Math.max(30, eh * 60 + em - (sh * 60 + sm));
    const newStart = `${String(targetHour).padStart(2, '0')}:00`;
    const endTotal = Math.min(23 * 60 + 59, targetHour * 60 + durationMins);
    const newEnd = `${String(Math.floor(endTotal / 60)).padStart(2, '0')}:${String(endTotal % 60).padStart(2, '0')}`;
    try {
      await updateTask(taskId, { startTime: newStart, endTime: newEnd });
      await loadTasks();
      onDataChanged();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  const tasksByHour = useMemo(() => {
    const map = new Map<number, TaskItem[]>();
    for (const t of tasks) {
      if (t.date !== selectedDate) continue;
      const h = Number(t.startTime.split(':')[0]);
      const list = map.get(h) || [];
      list.push(t);
      map.set(h, list);
    }
    return map;
  }, [tasks, selectedDate]);

  const monthDays = useMemo(() => {
    const [y, m] = selectedDate.split('-').map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    return Array.from({ length: daysInMonth }, (_, i) => `${y}-${String(m).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`);
  }, [selectedDate]);

  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, i) => addDaysLocal(selectedDate, i - 3)), [selectedDate]);

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <CalendarDays className="w-5 h-5 text-indigo-600" />
              Daily Planner & Hourly Calendar
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {summary.completed} of {summary.total} completed ({summary.completionPercent}%) · {summary.overlapCount > 0 ? `${summary.overlapCount} overlapping tasks` : 'No schedule overlaps'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
              {(['daily', 'weekly', 'monthly'] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setViewMode(m)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition ${
                    viewMode === m ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm' : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold tabular-nums"
            />
            <button
              onClick={() => openNewModal()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white hover:opacity-95 transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Add Task
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
          >
            <option value="all">All categories</option>
            {taskCategories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
          >
            <option value="all">All priorities</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </div>

        {error && (
          <div className="mt-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-200">
            {error}
          </div>
        )}
      </div>

      {/* Views */}
      {loading ? (
        <div className="h-64 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
      ) : viewMode === 'daily' ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {HOURS.map((hour) => {
              const slotTasks = tasksByHour.get(hour) || [];
              return (
                <div
                  key={hour}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => handleDropToHour(e, hour)}
                  className="flex flex-col sm:flex-row min-h-[64px] hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition"
                >
                  <div className="sm:w-28 px-4 py-3 flex sm:flex-col items-center sm:items-start justify-between border-b sm:border-b-0 sm:border-r border-slate-100 dark:border-slate-800 shrink-0">
                    <span className="text-xs font-mono font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                      {hourLabel(hour, timeFormat)}
                    </span>
                    <button
                      onClick={() => openNewModal(hour)}
                      className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      + Add
                    </button>
                  </div>
                  <div className="flex-1 p-2.5 space-y-2">
                    {slotTasks.map((task) => {
                      const done = task.status === 'completed';
                      return (
                        <div
                          key={task.id}
                          draggable
                          onDragStart={(e) => e.dataTransfer.setData('text/plain', task.id)}
                          className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border p-3 cursor-grab active:cursor-grabbing ${
                            task.hasOverlap
                              ? 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700'
                              : done
                              ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900'
                              : 'bg-indigo-50/50 dark:bg-slate-800/70 border-indigo-200/70 dark:border-slate-700'
                          }`}
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <button
                              onClick={() => updateStatus(task, done ? 'pending' : 'completed')}
                              className="mt-0.5 shrink-0"
                              aria-label="Toggle status"
                            >
                              {done ? <CheckCircle2 className="w-5 h-5 text-emerald-600" /> : <Circle className="w-5 h-5 text-indigo-500" />}
                            </button>
                            <div className="min-w-0">
                              <div className={`text-sm font-bold ${done ? 'line-through text-slate-400' : 'text-slate-900 dark:text-white'}`}>
                                {task.title}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="w-3 h-3" />
                                  {formatTimeDisplay(task.startTime, timeFormat)}–{formatTimeDisplay(task.endTime, timeFormat)}
                                </span>
                                <span>· {task.category}</span>
                                <span>· {task.priority}</span>
                                <span>· {task.status.replace('_', ' ')}</span>
                                {task.hasOverlap && (
                                  <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 font-semibold">
                                    <AlertTriangle className="w-3 h-3" /> Overlap
                                  </span>
                                )}
                              </div>
                              {task.description && (
                                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{task.description}</p>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0 self-end sm:self-center">
                            <button onClick={() => updateStatus(task, 'missed')} className="p-2 rounded-lg text-amber-600 hover:bg-amber-100 dark:hover:bg-amber-950/60" title="Mark missed">
                              <XCircle className="w-4 h-4" />
                            </button>
                            <button onClick={() => openEditModal(task)} className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700" title="Edit">
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button onClick={() => handleDelete(task.id)} className="p-2 rounded-lg text-rose-600 hover:bg-rose-100 dark:hover:bg-rose-950/60" title="Delete">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : viewMode === 'weekly' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
          {weekDays.map((day) => {
            const dayTasks = tasks.filter((t) => t.date === day);
            const active = day === selectedDate;
            return (
              <div
                key={day}
                className={`rounded-2xl border p-3.5 bg-white dark:bg-slate-900 ${
                  active ? 'border-indigo-500 ring-1 ring-indigo-500' : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <button onClick={() => { setSelectedDate(day); setViewMode('daily'); }} className="w-full text-left mb-2">
                  <div className="text-xs font-bold text-slate-900 dark:text-white tabular-nums">{day}</div>
                  <div className="text-[11px] text-slate-500">{dayTasks.length} tasks</div>
                </button>
                <div className="space-y-1.5">
                  {dayTasks.map((t) => (
                    <div key={t.id} className="rounded-lg bg-slate-50 dark:bg-slate-800 p-2 text-xs">
                      <div className="font-semibold truncate">{t.title}</div>
                      <div className="text-[10px] text-slate-500 tabular-nums">{formatTimeDisplay(t.startTime, timeFormat)}</div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2.5">
          {monthDays.map((day) => {
            const count = tasks.filter((t) => t.date === day).length;
            const done = tasks.filter((t) => t.date === day && t.status === 'completed').length;
            const isSelected = day === selectedDate;
            return (
              <button
                key={day}
                onClick={() => { setSelectedDate(day); setViewMode('daily'); }}
                className={`text-left rounded-xl border p-3 transition ${
                  isSelected
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-indigo-400'
                }`}
              >
                <div className="text-sm font-bold tabular-nums">{day.slice(8)}</div>
                <div className={`text-[11px] mt-1 tabular-nums ${isSelected ? 'text-indigo-100' : 'text-slate-500'}`}>
                  {count > 0 ? `${done}/${count} done` : 'Open'}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Task Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">{editingId ? 'Edit Task' : 'New Task'}</h3>
              <button onClick={() => setModalOpen(false)} className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold mb-1">Task title</label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Description</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Date</label>
                  <input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Start</label>
                  <input type="time" required value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">End</label>
                  <input type="time" required value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Category</label>
                  <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                    {taskCategories.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Priority</label>
                  <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as TaskItem['priority'] })} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Status</label>
                  <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as TaskItem['status'] })} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                    <option value="pending">Pending</option>
                    <option value="in_progress">In Progress</option>
                    <option value="completed">Completed</option>
                    <option value="missed">Missed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Reminder time (optional)</label>
                  <input type="time" value={form.reminderTime} onChange={(e) => setForm({ ...form, reminderTime: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Repeat</label>
                  <select value={form.repeat} onChange={(e) => setForm({ ...form, repeat: e.target.value as TaskItem['repeat'] })} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                    <option value="once">Once</option>
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                    <option value="weekdays">Weekdays</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-60">
                  {saving ? 'Saving...' : 'Save Task'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
