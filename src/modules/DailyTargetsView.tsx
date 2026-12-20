import React, { useEffect, useState } from 'react';
import { CheckCircle2, Plus, Target, Trash2, XCircle } from 'lucide-react';
import { localTodayIso } from '../lib/api.ts';
import { formatReadableFirebaseError } from '../lib/firebaseErrors.ts';
import type { DailyTargetItem } from '../lib/types.ts';
import { createTarget, deleteTarget, listTargets, logTargetProgress } from '../services/targetService.ts';

interface DailyTargetsViewProps {
  uid: string;
  timezone: string;
  onDataChanged: () => void;
}

export function DailyTargetsView({ uid, timezone, onDataChanged }: DailyTargetsViewProps) {
  const [date, setDate] = useState(() => localTodayIso(timezone));
  const [targets, setTargets] = useState<DailyTargetItem[]>([]);
  const [report, setReport] = useState({ total: 0, achieved: 0, notAchieved: 0, pending: 0, achievementRate: 0 });
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isMain, setIsMain] = useState(true);
  const [priority, setPriority] = useState<DailyTargetItem['priority']>('high');
  const [deadline, setDeadline] = useState('');

  const [progressDraft, setProgressDraft] = useState<Record<string, { value: number; note: string }>>({});

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listTargets(uid, showAllHistory ? undefined : date);
      setTargets(res.items);
      setReport(res.report);
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [uid, date, showAllHistory]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await createTarget({ title, description, date, isMain, priority, deadline: deadline || undefined });
      setTitle('');
      setDescription('');
      setDeadline('');
      await load();
      onDataChanged();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  const updateProgress = async (target: DailyTargetItem, status?: DailyTargetItem['status'], forcePct?: number) => {
    const draft = progressDraft[target.id] || { value: target.progress, note: '' };
    const progress = forcePct !== undefined ? forcePct : draft.value;
    try {
      await logTargetProgress(target.id, progress, draft.note || (status ? `Marked ${status}` : 'Progress update'), status);
      setProgressDraft((prev) => ({ ...prev, [target.id]: { value: progress, note: '' } }));
      await load();
      onDataChanged();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteTarget(id);
      await load();
      onDataChanged();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  return (
    <div className="space-y-5">
      {/* Summary */}
      <div className="rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-700 text-white p-6 shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Target className="w-5 h-5" /> Daily Target Management
          </h2>
          <p className="text-sm text-blue-100 mt-1 tabular-nums">
            {report.achieved} achieved · {report.notAchieved} missed · {report.pending} in progress · {report.achievementRate}% success rate
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="px-3 py-2 rounded-xl bg-white/15 border border-white/25 text-white text-xs font-semibold tabular-nums"
          />
          <button
            onClick={() => setShowAllHistory((v) => !v)}
            className="px-3.5 py-2 rounded-xl bg-white text-blue-700 text-xs font-bold hover:bg-blue-50 transition"
          >
            {showAllHistory ? 'Show Selected Day' : 'Review All History'}
          </button>
        </div>
      </div>

      {/* Create Form */}
      <form onSubmit={handleCreate} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm grid grid-cols-1 md:grid-cols-12 gap-3">
        <input
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Define today's main or optional target..."
          className="md:col-span-4 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
        />
        <input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Description or success criteria"
          className="md:col-span-3 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
        />
        <select value={priority} onChange={(e) => setPriority(e.target.value as DailyTargetItem['priority'])} className="md:col-span-2 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm">
          <option value="urgent">Urgent</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <input type="time" value={deadline} onChange={(e) => setDeadline(e.target.value)} className="md:col-span-1 px-2 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs" />
        <button type="submit" className="md:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold py-2.5 cursor-pointer">
          <Plus className="w-4 h-4" /> Add Target
        </button>
        <label className="md:col-span-12 flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
          <input type="checkbox" checked={isMain} onChange={(e) => setIsMain(e.target.checked)} className="rounded" />
          Set as Main Daily Target
        </label>
      </form>

      {error && <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-4 py-2.5 text-sm text-rose-700 dark:text-rose-200">{error}</div>}

      {/* List */}
      {loading ? (
        <div className="h-44 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
      ) : targets.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center">
          <Target className="w-10 h-10 text-blue-400 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">No targets set for this view.</p>
          <p className="text-xs text-slate-500 mt-1">Set one clear main goal each morning to anchor your focus.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {targets.map((t) => {
            const draft = progressDraft[t.id] || { value: t.progress, note: '' };
            return (
              <div key={t.id} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm flex flex-col">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                      {t.isMain ? 'Main Target' : 'Optional Target'} · {t.date} · {t.priority}
                    </div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">{t.title}</h3>
                    {t.description && <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{t.description}</p>}
                  </div>
                  <button onClick={() => handleDelete(t.id)} className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="mt-4">
                  <div className="flex items-center justify-between text-xs font-semibold mb-1.5 tabular-nums">
                    <span className="capitalize text-slate-600 dark:text-slate-300">Status: {t.status.replace('_', ' ')}</span>
                    <span>{t.progress}%</span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        t.status === 'achieved' ? 'bg-emerald-500' : t.status === 'not_achieved' ? 'bg-rose-500' : 'bg-blue-600'
                      }`}
                      style={{ width: `${t.progress}%` }}
                    />
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={draft.value}
                    onChange={(e) => setProgressDraft((p) => ({ ...p, [t.id]: { ...draft, value: Number(e.target.value) } }))}
                    className="flex-1 min-w-[120px]"
                  />
                  <span className="text-xs font-mono font-bold tabular-nums w-10 text-right">{draft.value}%</span>
                  <input
                    value={draft.note}
                    onChange={(e) => setProgressDraft((p) => ({ ...p, [t.id]: { ...draft, note: e.target.value } }))}
                    placeholder="Update note"
                    className="flex-1 min-w-[140px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                  <button
                    onClick={() => updateProgress(t)}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold"
                  >
                    Log
                  </button>
                </div>

                <div className="mt-3 flex items-center gap-2">
                  <button
                    onClick={() => updateProgress(t, 'achieved', 100)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 py-2 text-xs font-semibold hover:bg-emerald-100"
                  >
                    <CheckCircle2 className="w-4 h-4" /> Mark Achieved
                  </button>
                  <button
                    onClick={() => updateProgress(t, 'not_achieved')}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 py-2 text-xs font-semibold hover:bg-rose-100"
                  >
                    <XCircle className="w-4 h-4" /> Not Achieved
                  </button>
                </div>

                {t.updates.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1">
                    {t.updates.slice(-3).map((u) => (
                      <div key={u.id} className="text-[11px] text-slate-500 dark:text-slate-400 flex justify-between tabular-nums">
                        <span className="truncate">{u.note}</span>
                        <span className="font-mono font-semibold shrink-0 ml-2">{u.progress}%</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
