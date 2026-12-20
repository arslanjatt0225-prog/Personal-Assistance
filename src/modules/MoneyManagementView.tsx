import React, { useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Plus, Trash2, UserCheck, Wallet, X } from 'lucide-react';
import { formatCurrency, localTodayIso } from '../lib/api.ts';
import { formatReadableFirebaseError } from '../lib/firebaseErrors.ts';
import type { MoneyRecordItem, MoneySummary } from '../lib/types.ts';
import { createMoneyRecord, deleteMoneyRecord, listMoneyRecords, recordMoneyPayment } from '../services/moneyService.ts';
import { roundCurrency } from '../services/firestoreHelpers.ts';

interface MoneyManagementViewProps {
  uid: string;
  timezone: string;
  currency: string;
  onDataChanged: () => void;
}

interface PersonGroup {
  personName: string;
  phone?: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  records: MoneyRecordItem[];
}

export function MoneyManagementView({ uid, timezone, currency, onDataChanged }: MoneyManagementViewProps) {
  const today = localTodayIso(timezone);
  const [tab, setTab] = useState<'receivable' | 'payable'>('receivable');
  const [items, setItems] = useState<MoneyRecordItem[]>([]);
  const [people, setPeople] = useState<PersonGroup[]>([]);
  const [summary, setSummary] = useState<MoneySummary>({
    totalReceivable: 0, totalReceived: 0, outstandingReceivables: 0,
    totalPayable: 0, totalPaid: 0, outstandingPayables: 0,
    overdueAmounts: 0, overdueReceivables: 0, overduePayables: 0,
  });
  const [selectedPerson, setSelectedPerson] = useState<PersonGroup | null>(null);
  const [error, setError] = useState('');

  const [personName, setPersonName] = useState('');
  const [phone, setPhone] = useState('');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [transactionDate, setTransactionDate] = useState(today);
  const [dueDate, setDueDate] = useState(today);
  const [notes, setNotes] = useState('');

  const [payDraft, setPayDraft] = useState<Record<string, { amount: string; date: string; method: string; note: string }>>({});

  const buildPeople = (records: MoneyRecordItem[]): PersonGroup[] => {
    const map = new Map<string, PersonGroup>();
    for (const r of records) {
      const key = r.personName.trim().toLowerCase();
      const existing = map.get(key) || {
        personName: r.personName,
        phone: r.phone,
        totalAmount: 0,
        paidAmount: 0,
        remainingAmount: 0,
        records: [],
      };
      existing.totalAmount = roundCurrency(existing.totalAmount + r.originalAmount);
      existing.paidAmount = roundCurrency(existing.paidAmount + r.paidAmount);
      existing.remainingAmount = roundCurrency(existing.remainingAmount + r.remainingAmount);
      existing.records.push(r);
      map.set(key, existing);
    }
    return [...map.values()].sort((a, b) => b.remainingAmount - a.remainingAmount);
  };

  const load = async () => {
    setError('');
    try {
      const res = await listMoneyRecords(uid, tab, today);
      const grouped = buildPeople(res.items);
      setItems(res.items);
      setSummary(res.summary);
      setPeople(grouped);
      if (selectedPerson) {
        const refreshed = grouped.find((p) => p.personName.toLowerCase() === selectedPerson.personName.toLowerCase()) || null;
        setSelectedPerson(refreshed);
      }
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  useEffect(() => {
    load();
  }, [uid, tab]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await createMoneyRecord({
        direction: tab,
        personName,
        phone: phone || undefined,
        originalAmount: Number(amount),
        reason,
        transactionDate,
        dueDate,
        notes: notes || undefined,
      });
      setPersonName('');
      setPhone('');
      setAmount('');
      setReason('');
      setNotes('');
      await load();
      onDataChanged();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  const handleRecordPayment = async (record: MoneyRecordItem) => {
    const draft = payDraft[record.id] || { amount: '', date: today, method: 'Cash', note: '' };
    const val = Number(draft.amount);
    if (!val || val <= 0) {
      setError('Enter a valid payment amount greater than zero.');
      return;
    }
    setError('');
    try {
      await recordMoneyPayment(
        record.id,
        record.direction,
        {
          amount: val,
          date: draft.date || today,
          method: draft.method || 'Cash',
          note: draft.note || undefined,
        },
        today
      );
      setPayDraft((p) => ({ ...p, [record.id]: { amount: '', date: today, method: 'Cash', note: '' } }));
      await load();
      onDataChanged();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteMoneyRecord(id, tab);
      await load();
      onDataChanged();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  return (
    <div className="space-y-5">
      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white p-4 shadow-sm">
          <div className="text-xs text-emerald-50">Total Receivable</div>
          <div className="text-xl font-extrabold tabular-nums mt-0.5">{formatCurrency(summary.totalReceivable, currency)}</div>
          <div className="text-[11px] text-emerald-100 mt-1 tabular-nums">Received: {formatCurrency(summary.totalReceived, currency)}</div>
        </div>
        <div className="rounded-2xl bg-gradient-to-br from-rose-500 to-pink-600 text-white p-4 shadow-sm">
          <div className="text-xs text-rose-50">Total Payable</div>
          <div className="text-xl font-extrabold tabular-nums mt-0.5">{formatCurrency(summary.totalPayable, currency)}</div>
          <div className="text-[11px] text-rose-100 mt-1 tabular-nums">Paid: {formatCurrency(summary.totalPaid, currency)}</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500">Outstanding Receivables</div>
          <div className="text-xl font-extrabold text-emerald-600 tabular-nums mt-0.5">{formatCurrency(summary.outstandingReceivables, currency)}</div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">Payables due: {formatCurrency(summary.outstandingPayables, currency)}</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500">Overdue Amounts</div>
          <div className="text-xl font-extrabold text-amber-600 tabular-nums mt-0.5">{formatCurrency(summary.overdueAmounts, currency)}</div>
          <div className="text-[11px] text-slate-500 mt-1">Across receivables & payables</div>
        </div>
      </div>

      {/* Direction Tabs */}
      <div className="flex items-center gap-2 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800 w-fit">
        <button
          onClick={() => setTab('receivable')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold transition ${
            tab === 'receivable' ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-sm' : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <ArrowDownLeft className="w-4 h-4" /> Money Receivable
        </button>
        <button
          onClick={() => setTab('payable')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold transition ${
            tab === 'payable' ? 'bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-400 shadow-sm' : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <ArrowUpRight className="w-4 h-4" /> Money Payable
        </button>
      </div>

      {/* Create Form */}
      <form onSubmit={handleCreate} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm grid grid-cols-1 md:grid-cols-12 gap-3">
        <input required value={personName} onChange={(e) => setPersonName(e.target.value)} placeholder="Person's name" className="md:col-span-3 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm" />
        <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone (optional)" className="md:col-span-2 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm" />
        <input required type="number" step="0.01" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={`Amount (${currency})`} className="md:col-span-2 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm tabular-nums" />
        <input required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason" className="md:col-span-5 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm" />
        <div className="md:col-span-3 flex items-center gap-2 text-xs">
          <span className="text-slate-500 shrink-0">Date</span>
          <input type="date" value={transactionDate} onChange={(e) => setTransactionDate(e.target.value)} className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
        </div>
        <div className="md:col-span-3 flex items-center gap-2 text-xs">
          <span className="text-slate-500 shrink-0">Due</span>
          <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
        </div>
        <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional notes..." className="md:col-span-4 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm" />
        <button type="submit" className={`md:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl text-white text-sm font-semibold py-2.5 cursor-pointer ${tab === 'receivable' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'}`}>
          <Plus className="w-4 h-4" /> Add Entry
        </button>
      </form>

      {error && <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-4 py-2.5 text-sm text-rose-700 dark:text-rose-200">{error}</div>}

      {/* People Summary Chips */}
      {people.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {people.map((p) => (
            <button
              key={p.personName}
              onClick={() => setSelectedPerson(p)}
              className="inline-flex items-center gap-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3.5 py-2 text-xs font-semibold hover:border-amber-400 transition"
            >
              <UserCheck className="w-3.5 h-3.5 text-amber-600" />
              <span>{p.personName}</span>
              <span className="font-mono text-slate-500 tabular-nums">({formatCurrency(p.remainingAmount, currency)} left)</span>
            </button>
          ))}
        </div>
      )}

      {/* Records List */}
      {items.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center">
          <Wallet className="w-10 h-10 text-amber-400 mx-auto mb-2" />
          <p className="text-sm font-semibold">No {tab} entries yet.</p>
          <p className="text-xs text-slate-500 mt-1">Record partial payments anytime while preserving every previous payment record.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((rec) => {
            const draft = payDraft[rec.id] || { amount: '', date: today, method: 'Cash', note: '' };
            return (
              <div key={rec.id} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-500 tabular-nums">
                      Status: <span className={rec.status === 'fully_paid' ? 'text-emerald-600' : rec.status === 'overdue' ? 'text-rose-600' : 'text-amber-600'}>{rec.status.replace('_', ' ')}</span> · Due {rec.dueDate}
                    </div>
                    <h4 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">{rec.personName} — {rec.reason}</h4>
                    <div className="text-xs text-slate-600 dark:text-slate-300 mt-1 tabular-nums flex flex-wrap gap-x-4 gap-y-1">
                      <span>Original: <strong>{formatCurrency(rec.originalAmount, currency)}</strong></span>
                      <span>Paid: <strong className="text-emerald-600">{formatCurrency(rec.paidAmount, currency)}</strong></span>
                      <span>Remaining: <strong className="text-rose-600">{formatCurrency(rec.remainingAmount, currency)}</strong></span>
                    </div>
                  </div>
                  <button onClick={() => handleDelete(rec.id)} className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/60 self-end sm:self-start">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {rec.remainingAmount > 0 && (
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      max={rec.remainingAmount}
                      value={draft.amount}
                      onChange={(e) => setPayDraft((p) => ({ ...p, [rec.id]: { ...draft, amount: e.target.value } }))}
                      placeholder={`Partial payment (max ${rec.remainingAmount})`}
                      className="sm:col-span-3 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums"
                    />
                    <input
                      type="date"
                      value={draft.date}
                      onChange={(e) => setPayDraft((p) => ({ ...p, [rec.id]: { ...draft, date: e.target.value } }))}
                      className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    />
                    <select
                      value={draft.method}
                      onChange={(e) => setPayDraft((p) => ({ ...p, [rec.id]: { ...draft, method: e.target.value } }))}
                      className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    >
                      <option value="Cash">Cash</option>
                      <option value="Bank Transfer">Bank</option>
                      <option value="JazzCash">JazzCash</option>
                      <option value="EasyPaisa">EasyPaisa</option>
                    </select>
                    <input
                      value={draft.note}
                      onChange={(e) => setPayDraft((p) => ({ ...p, [rec.id]: { ...draft, note: e.target.value } }))}
                      placeholder="Note"
                      className="sm:col-span-3 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    />
                    <button
                      onClick={() => handleRecordPayment(rec)}
                      className="sm:col-span-2 rounded-lg bg-slate-900 dark:bg-emerald-600 text-white text-xs font-semibold py-1.5 cursor-pointer"
                    >
                      Record Payment
                    </button>
                  </div>
                )}

                {rec.payments.length > 0 && (
                  <div className="border-t border-slate-100 dark:border-slate-800 pt-2.5 space-y-1">
                    <div className="text-[11px] font-bold text-slate-500">Payment History</div>
                    {rec.payments.map((p) => (
                      <div key={p.id} className="flex items-center justify-between text-xs tabular-nums">
                        <span className="text-slate-600 dark:text-slate-300">{p.date} · {p.method} {p.note ? `· ${p.note}` : ''}</span>
                        <span className="font-mono font-bold text-emerald-600">{formatCurrency(p.amount, currency)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Person Details Modal */}
      {selectedPerson && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">{selectedPerson.personName}</h3>
                {selectedPerson.phone && <p className="text-xs text-slate-500">{selectedPerson.phone}</p>}
              </div>
              <button onClick={() => setSelectedPerson(null)} className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 mb-4 tabular-nums">
              <div className="rounded-xl bg-slate-100 dark:bg-slate-800 p-3 text-xs">
                <div className="text-slate-500">Total</div>
                <div className="font-bold mt-0.5">{formatCurrency(selectedPerson.totalAmount, currency)}</div>
              </div>
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs">
                <div className="text-emerald-700 dark:text-emerald-300">Paid</div>
                <div className="font-bold mt-0.5">{formatCurrency(selectedPerson.paidAmount, currency)}</div>
              </div>
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 p-3 text-xs">
                <div className="text-rose-700 dark:text-rose-300">Remaining</div>
                <div className="font-bold mt-0.5">{formatCurrency(selectedPerson.remainingAmount, currency)}</div>
              </div>
            </div>
            <div className="space-y-3">
              {selectedPerson.records.map((r) => (
                <div key={r.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1.5">
                  <div className="font-bold text-slate-900 dark:text-white">{r.reason}</div>
                  <div className="text-slate-500 tabular-nums">Original {formatCurrency(r.originalAmount, currency)} · Remaining {formatCurrency(r.remainingAmount, currency)}</div>
                  {r.payments.map((p) => (
                    <div key={p.id} className="flex justify-between text-emerald-700 dark:text-emerald-400 tabular-nums">
                      <span>{p.date} ({p.method})</span>
                      <span className="font-mono font-bold">{formatCurrency(p.amount, currency)}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
