import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Award, PiggyBank, Plus, Trash2 } from 'lucide-react';
import { formatCurrency, localTodayIso } from '../lib/api.ts';
import { formatReadableFirebaseError } from '../lib/firebaseErrors.ts';
import type { SavingsGoalItem } from '../lib/types.ts';
import { createSavingsGoal, deleteSavingsGoal, listSavingsGoals, recordSavingsTransaction } from '../services/savingsService.ts';

interface SavingsTrackerViewProps {
  uid: string;
  timezone: string;
  currency: string;
  onDataChanged: () => void;
}

export function SavingsTrackerView({ uid, timezone, currency, onDataChanged }: SavingsTrackerViewProps) {
  const today = localTodayIso(timezone);
  const [goals, setGoals] = useState<SavingsGoalItem[]>([]);
  const [summary, setSummary] = useState({ totalSaved: 0, totalTarget: 0, totalRemaining: 0, overallPercent: 0, completedGoals: 0 });
  const [error, setError] = useState('');

  const [title, setTitle] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [targetDate, setTargetDate] = useState(today);
  const [description, setDescription] = useState('');
  const [txDraft, setTxDraft] = useState<Record<string, { amount: string; note: string }>>({});

  const load = async () => {
    setError('');
    try {
      const res = await listSavingsGoals(uid);
      const { totalSaved, totalTarget, completedCount } = res.summary;
      setGoals(res.items);
      setSummary({
        totalSaved,
        totalTarget,
        totalRemaining: Math.max(0, totalTarget - totalSaved),
        overallPercent: totalTarget > 0 ? Math.min(100, Math.round((totalSaved / totalTarget) * 100)) : 0,
        completedGoals: completedCount,
      });
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  useEffect(() => {
    load();
  }, [uid]);

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await createSavingsGoal({
        title,
        targetAmount: Number(targetAmount),
        startDate: today,
        targetDate,
        description,
        icon: 'piggy-bank',
        color: '#10b981',
      });
      setTitle('');
      setTargetAmount('');
      setDescription('');
      await load();
      onDataChanged();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  const handleTx = async (goalId: string, type: 'deposit' | 'withdrawal') => {
    const draft = txDraft[goalId] || { amount: '', note: '' };
    const amount = Number(draft.amount);
    if (!amount || amount <= 0) {
      setError('Enter a valid amount greater than zero.');
      return;
    }
    setError('');
    try {
      await recordSavingsTransaction(goalId, {
        type,
        amount,
        date: today,
        note: draft.note || undefined,
      });
      setTxDraft((p) => ({ ...p, [goalId]: { amount: '', note: '' } }));
      await load();
      onDataChanged();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteSavingsGoal(id);
      await load();
      onDataChanged();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-gradient-to-r from-emerald-600 to-cyan-600 text-white p-6 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <PiggyBank className="w-5 h-5" /> Savings Tracker
          </h2>
          <p className="text-sm text-emerald-100 mt-1 tabular-nums">
            Saved {formatCurrency(summary.totalSaved, currency)} of {formatCurrency(summary.totalTarget, currency)} ({summary.overallPercent}%) · {summary.completedGoals} goals achieved
          </p>
        </div>
        <div className="text-xs text-emerald-50">
          Every deposit & withdrawal has its own ledger record.
        </div>
      </div>

      <form onSubmit={handleCreateGoal} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm grid grid-cols-1 md:grid-cols-12 gap-3">
        <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Goal title (e.g. Laptop Purchase)" className="md:col-span-4 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm" />
        <input required type="number" step="0.01" min="1" value={targetAmount} onChange={(e) => setTargetAmount(e.target.value)} placeholder={`Target (${currency})`} className="md:col-span-2 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm tabular-nums" />
        <input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} className="md:col-span-2 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs" />
        <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description" className="md:col-span-2 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm" />
        <button type="submit" className="md:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold py-2.5 cursor-pointer">
          <Plus className="w-4 h-4" /> New Goal
        </button>
      </form>

      {error && <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-4 py-2.5 text-sm text-rose-700 dark:text-rose-200">{error}</div>}

      {goals.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500">
          No savings goals yet. Create a goal to track real deposits and withdrawals.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {goals.map((g) => {
            const draft = txDraft[g.id] || { amount: '', note: '' };
            const r = 36;
            const circ = 2 * Math.PI * r;
            const offset = circ * (1 - g.progressPercent / 100);
            return (
              <div key={g.id} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-4">
                    <div className="relative w-20 h-20 shrink-0">
                      <svg className="w-20 h-20 -rotate-90" viewBox="0 0 88 88">
                        <circle cx="44" cy="44" r={r} fill="none" stroke="currentColor" strokeWidth="8" className="text-slate-200 dark:text-slate-800" />
                        <circle cx="44" cy="44" r={r} fill="none" stroke="currentColor" strokeWidth="8" strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={offset} className="text-emerald-500" />
                      </svg>
                      <span className="absolute inset-0 flex items-center justify-center text-sm font-extrabold tabular-nums">{g.progressPercent}%</span>
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        {g.title}
                        {g.isCompleted && <Award className="w-4 h-4 text-amber-500" />}
                      </h3>
                      <div className="text-xs text-slate-500 tabular-nums mt-0.5">
                        Saved {formatCurrency(g.currentAmount, currency)} / {formatCurrency(g.targetAmount, currency)}
                      </div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        Remaining {formatCurrency(g.remainingAmount, currency)} · Target {g.targetDate}
                      </div>
                    </div>
                  </div>
                  <button onClick={() => handleDelete(g.id)} className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/60">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    value={draft.amount}
                    onChange={(e) => setTxDraft((p) => ({ ...p, [g.id]: { ...draft, amount: e.target.value } }))}
                    placeholder="Amount"
                    className="w-28 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                  />
                  <input
                    value={draft.note}
                    onChange={(e) => setTxDraft((p) => ({ ...p, [g.id]: { ...draft, note: e.target.value } }))}
                    placeholder="Note"
                    className="flex-1 min-w-[120px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                  <button onClick={() => handleTx(g.id, 'deposit')} className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold cursor-pointer">
                    <ArrowDown className="w-3.5 h-3.5" /> Deposit
                  </button>
                  <button onClick={() => handleTx(g.id, 'withdrawal')} className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer">
                    <ArrowUp className="w-3.5 h-3.5" /> Withdraw
                  </button>
                </div>

                {g.transactions.length > 0 && (
                  <div className="border-t border-slate-100 dark:border-slate-800 pt-2.5 space-y-1">
                    {g.transactions.slice(0, 4).map((t) => (
                      <div key={t.id} className="flex justify-between text-xs tabular-nums">
                        <span className="text-slate-600 dark:text-slate-300">{t.date} · {t.type} {t.note ? `· ${t.note}` : ''}</span>
                        <span className={`font-mono font-bold ${t.type === 'deposit' ? 'text-emerald-600' : 'text-rose-600'}`}>
                          {t.type === 'deposit' ? '+' : '-'}{formatCurrency(t.amount, currency)}
                        </span>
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
