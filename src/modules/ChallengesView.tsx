import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, Flame, Plus, Trash2, Trophy, XCircle } from 'lucide-react';
import { localTodayIso } from '../lib/api.ts';
import { formatReadableFirebaseError } from '../lib/firebaseErrors.ts';
import type { ChallengeItem } from '../lib/types.ts';
import { createChallenge, deleteChallenge, listChallengesWithEntries, recordChallengeCheckIn } from '../services/challengeService.ts';

interface ChallengesViewProps {
  uid: string;
  timezone: string;
  onDataChanged: () => void;
}

const COLOR_STYLES: Record<string, string> = {
  violet: 'from-violet-600 to-fuchsia-600',
  amber: 'from-amber-500 to-orange-600',
  emerald: 'from-emerald-500 to-teal-600',
  blue: 'from-blue-500 to-indigo-600',
};

export function ChallengesView({ uid, timezone, onDataChanged }: ChallengesViewProps) {
  const today = localTodayIso(timezone);
  const [items, setItems] = useState<ChallengeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<'7-day' | '21-day' | 'custom'>('7-day');
  const [durationDays, setDurationDays] = useState(14);
  const [category, setCategory] = useState('Discipline');
  const [dailyRequirements, setDailyRequirements] = useState('');
  const [startDate, setStartDate] = useState(today);
  const [color, setColor] = useState('violet');

  const [checkInDate, setCheckInDate] = useState<Record<string, string>>({});
  const [checkInNote, setCheckInNote] = useState<Record<string, string>>({});
  const [checkInProof, setCheckInProof] = useState<Record<string, string>>({});

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listChallengesWithEntries(uid, today);
      setItems(res);
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [uid]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await createChallenge({
        name,
        description,
        type,
        durationDays: type === '7-day' ? 7 : type === '21-day' ? 21 : durationDays,
        startDate,
        category,
        dailyRequirements,
        icon: 'trophy',
        color,
      });
      setName('');
      setDescription('');
      setDailyRequirements('');
      await load();
      onDataChanged();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  const handleCheckIn = async (challenge: ChallengeItem, status: 'completed' | 'missed') => {
    setError('');
    try {
      await recordChallengeCheckIn(challenge.id, {
        date: checkInDate[challenge.id] || today,
        status,
        note: checkInNote[challenge.id] || undefined,
        proofUrl: checkInProof[challenge.id] || undefined,
      });
      setCheckInNote((p) => ({ ...p, [challenge.id]: '' }));
      setCheckInProof((p) => ({ ...p, [challenge.id]: '' }));
      await load();
      onDataChanged();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteChallenge(id);
      await load();
      onDataChanged();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-orange-500 text-white p-6 shadow-md">
        <h2 className="text-xl font-bold flex items-center gap-2">
          <Trophy className="w-5 h-5 text-amber-200" /> 7-Day, 21-Day & Custom Challenges
        </h2>
        <p className="text-sm text-violet-100 mt-1">
          Build unstoppable consistency. Duplicate check-ins on the same date are blocked and days are never auto-completed.
        </p>
      </div>

      {/* Quick Create */}
      <form onSubmit={handleCreate} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm grid grid-cols-1 md:grid-cols-12 gap-3">
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Challenge name (e.g. 21 Days of Consistent Prayers)"
          className="md:col-span-4 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
        />
        <select value={type} onChange={(e) => setType(e.target.value as '7-day' | '21-day' | 'custom')} className="md:col-span-2 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm">
          <option value="7-day">7-Day</option>
          <option value="21-day">21-Day</option>
          <option value="custom">Custom Days</option>
        </select>
        {type === 'custom' && (
          <input type="number" min={1} max={365} value={durationDays} onChange={(e) => setDurationDays(Number(e.target.value))} className="md:col-span-1 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm" />
        )}
        <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="md:col-span-2 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs" />
        <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Category" className="md:col-span-2 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm" />
        <select value={color} onChange={(e) => setColor(e.target.value)} className="md:col-span-2 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm">
          <option value="violet">Violet</option>
          <option value="amber">Amber</option>
          <option value="emerald">Emerald</option>
          <option value="blue">Blue</option>
        </select>
        <input value={dailyRequirements} onChange={(e) => setDailyRequirements(e.target.value)} placeholder="Daily requirement" className="md:col-span-5 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm" />
        <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional description" className="md:col-span-3 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm" />
        <button type="submit" className="md:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold py-2.5 cursor-pointer">
          <Plus className="w-4 h-4" /> Create
        </button>
      </form>

      {error && <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-4 py-2.5 text-sm text-rose-700 dark:text-rose-200">{error}</div>}

      {loading ? (
        <div className="h-48 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
      ) : items.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center">
          <Trophy className="w-10 h-10 text-amber-400 mx-auto mb-2" />
          <p className="text-sm font-semibold">No active challenges yet.</p>
          <p className="text-xs text-slate-500 mt-1">Try starting a 7-Day Early Wake-up or 21-Day Learning challenge above.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {items.map((c) => {
            const grad = COLOR_STYLES[c.color] || COLOR_STYLES.violet;
            return (
              <div key={c.id} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
                <div className={`bg-gradient-to-r ${grad} text-white p-5 flex items-start justify-between gap-3`}>
                  <div>
                    <div className="text-xs text-white/85 font-semibold">{c.type} · {c.category} · {c.startDate} to {c.endDate}</div>
                    <h3 className="text-lg font-extrabold mt-0.5">{c.name}</h3>
                    {c.dailyRequirements && <p className="text-xs text-white/90 mt-1">{c.dailyRequirements}</p>}
                  </div>
                  <button onClick={() => handleDelete(c.id)} className="p-2 rounded-lg bg-white/15 hover:bg-white/25">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-5 space-y-4">
                  {c.isCompleted && (
                    <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-3 flex items-center gap-2 text-amber-800 dark:text-amber-200 text-sm font-bold">
                      <Award className="w-5 h-5" /> Challenge Completed! Congratulations!
                    </div>
                  )}

                  <div className="grid grid-cols-4 gap-2 text-center tabular-nums">
                    <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 p-2.5">
                      <div className="text-lg font-extrabold text-emerald-700 dark:text-emerald-300">{c.completedDays}</div>
                      <div className="text-[11px] text-slate-500">Done</div>
                    </div>
                    <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 p-2.5">
                      <div className="text-lg font-extrabold text-rose-700 dark:text-rose-300">{c.missedDays}</div>
                      <div className="text-[11px] text-slate-500">Missed</div>
                    </div>
                    <div className="rounded-xl bg-blue-50 dark:bg-blue-950/40 p-2.5">
                      <div className="text-lg font-extrabold text-blue-700 dark:text-blue-300">{c.remainingDays}</div>
                      <div className="text-[11px] text-slate-500">Left</div>
                    </div>
                    <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 p-2.5">
                      <div className="text-lg font-extrabold text-amber-700 dark:text-amber-300 inline-flex items-center gap-0.5">
                        <Flame className="w-4 h-4" />{c.currentStreak}
                      </div>
                      <div className="text-[11px] text-slate-500">Streak</div>
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-semibold mb-1 tabular-nums">
                      <span>Completion</span>
                      <span>{c.completionPercent}%</span>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div className={`h-full bg-gradient-to-r ${grad} rounded-full`} style={{ width: `${c.completionPercent}%` }} />
                    </div>
                  </div>

                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="date"
                        value={checkInDate[c.id] || today}
                        onChange={(e) => setCheckInDate((p) => ({ ...p, [c.id]: e.target.value }))}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums"
                      />
                      <input
                        value={checkInProof[c.id] || ''}
                        onChange={(e) => setCheckInProof((p) => ({ ...p, [c.id]: e.target.value }))}
                        placeholder="Optional proof URL (https://...)"
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      />
                    </div>
                    <input
                      value={checkInNote[c.id] || ''}
                      onChange={(e) => setCheckInNote((p) => ({ ...p, [c.id]: e.target.value }))}
                      placeholder="Daily check-in note..."
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleCheckIn(c, 'completed')}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white py-2 text-xs font-semibold cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" /> Mark Day Done
                      </button>
                      <button
                        onClick={() => handleCheckIn(c, 'missed')}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white py-2 text-xs font-semibold cursor-pointer"
                      >
                        <XCircle className="w-4 h-4" /> Mark Missed
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
