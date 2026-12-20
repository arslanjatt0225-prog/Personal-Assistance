import React, { useEffect, useState } from 'react';
import { Banknote, Plus, Trash2 } from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { formatCurrency, localTodayIso } from '../lib/api.ts';
import { formatReadableFirebaseError } from '../lib/firebaseErrors.ts';
import type { FinanceTxItem } from '../lib/types.ts';
import { createFinanceEntry, deleteFinanceEntry, listFinanceEntries } from '../services/moneyService.ts';
import { addCustomCategory } from '../services/settingsService.ts';

interface IncomeExpenseViewProps {
  uid: string;
  timezone: string;
  currency: string;
  incomeCategories: string[];
  expenseCategories: string[];
  onDataChanged: () => void;
}

const COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#f97316', '#8b5cf6', '#14b8a6'];

export function IncomeExpenseView({
  uid,
  timezone,
  currency,
  incomeCategories,
  expenseCategories,
  onDataChanged,
}: IncomeExpenseViewProps) {
  const today = localTodayIso(timezone);
  const [items, setItems] = useState<FinanceTxItem[]>([]);
  const [summary, setSummary] = useState<{ totalIncome: number; totalExpenses: number; netBalance: number; byCategory: Array<{ category: string; type: 'income' | 'expense'; total: number }> }>({
    totalIncome: 0, totalExpenses: 0, netBalance: 0, byCategory: [],
  });
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [error, setError] = useState('');

  const [type, setType] = useState<'income' | 'expense'>('expense');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(expenseCategories[0] || 'Food');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(today);
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [newCategory, setNewCategory] = useState('');

  const load = async () => {
    setError('');
    try {
      const res = await listFinanceEntries(uid);
      const filtered = typeFilter === 'all' ? res.items : res.items.filter((e) => e.type === typeFilter);
      setItems(filtered);
      setSummary({
        totalIncome: res.summary.totalIncome,
        totalExpenses: res.summary.totalExpenses,
        netBalance: res.summary.netBalance,
        byCategory: Object.entries(res.summary.byCategory).map(([cat, total]) => ({
          category: cat,
          type: 'expense' as const,
          total,
        })),
      });
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  useEffect(() => {
    load();
  }, [uid, typeFilter]);

  useEffect(() => {
    const list = type === 'income' ? incomeCategories : expenseCategories;
    if (!list.includes(category)) setCategory(list[0] || 'Other');
  }, [type, incomeCategories, expenseCategories]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await createFinanceEntry({
        type,
        amount: Number(amount),
        category,
        description,
        date,
        paymentMethod,
      });
      setAmount('');
      setDescription('');
      await load();
      onDataChanged();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  const handleAddCategory = async () => {
    if (!newCategory.trim()) return;
    try {
      await addCustomCategory(type, newCategory.trim());
      setNewCategory('');
      onDataChanged();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  const handleDelete = async (id: string, txType: 'income' | 'expense') => {
    try {
      await deleteFinanceEntry(id, txType);
      await load();
      onDataChanged();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  const expenseBreakdown = summary.byCategory.filter((c) => c.type === 'expense');

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-gradient-to-br from-emerald-500 to-green-600 text-white p-5">
          <div className="text-xs text-emerald-50">Total Income</div>
          <div className="text-2xl font-extrabold tabular-nums mt-1">{formatCurrency(summary.totalIncome, currency)}</div>
        </div>
        <div className="rounded-2xl bg-gradient-to-br from-rose-500 to-orange-500 text-white p-5">
          <div className="text-xs text-rose-50">Total Expenses</div>
          <div className="text-2xl font-extrabold tabular-nums mt-1">{formatCurrency(summary.totalExpenses, currency)}</div>
        </div>
        <div className="rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white p-5">
          <div className="text-xs text-indigo-100">Net Balance</div>
          <div className="text-2xl font-extrabold tabular-nums mt-1">{formatCurrency(summary.netBalance, currency)}</div>
        </div>
      </div>

      <form onSubmit={handleAdd} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm grid grid-cols-1 md:grid-cols-12 gap-3">
        <select value={type} onChange={(e) => setType(e.target.value as 'income' | 'expense')} className="md:col-span-2 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-semibold">
          <option value="income">Income</option>
          <option value="expense">Expense</option>
        </select>
        <input required type="number" step="0.01" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={`Amount (${currency})`} className="md:col-span-2 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm tabular-nums" />
        <select value={category} onChange={(e) => setCategory(e.target.value)} className="md:col-span-2 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm">
          {(type === 'income' ? incomeCategories : expenseCategories).map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <input required value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description" className="md:col-span-4 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm" />
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="md:col-span-2 px-2.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs" />
        <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="md:col-span-2 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm">
          <option value="Cash">Cash</option>
          <option value="Bank Transfer">Bank Transfer</option>
          <option value="Card">Card</option>
          <option value="JazzCash">JazzCash</option>
          <option value="EasyPaisa">EasyPaisa</option>
        </select>
        <div className="md:col-span-4 flex gap-2">
          <input value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder={`Add custom ${type} category`} className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs" />
          <button type="button" onClick={handleAddCategory} className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold">Add</button>
        </div>
        <button type="submit" className="md:col-span-2 md:col-start-11 inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold py-2.5 cursor-pointer">
          <Plus className="w-4 h-4" /> Save
        </button>
      </form>

      {error && <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-4 py-2.5 text-sm text-rose-700 dark:text-rose-200">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Transactions</h3>
            <div className="flex gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              {(['all', 'income', 'expense'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setTypeFilter(t)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold capitalize ${
                    typeFilter === t ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-sm' : 'text-slate-500'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
          {items.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              <Banknote className="w-8 h-8 text-indigo-300 mx-auto mb-2" />
              No income or expense entries recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.map((tx) => (
                <div key={tx.id} className="flex items-center justify-between py-3 gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">{tx.description}</div>
                    <div className="text-xs text-slate-500 tabular-nums">{tx.date} · {tx.category} · {tx.paymentMethod}</div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className={`font-mono text-sm font-bold tabular-nums ${tx.type === 'income' ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {tx.type === 'income' ? '+' : '-'}{formatCurrency(tx.amount, currency)}
                    </span>
                    <button onClick={() => handleDelete(tx.id, tx.type)} className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/60">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm h-fit">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">Expense Categories</h3>
          {expenseBreakdown.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-8">Add expenses to view category breakdown.</p>
          ) : (
            <ResponsiveContainer width="100%" height={230}>
              <PieChart>
                <Pie data={expenseBreakdown} dataKey="total" nameKey="category" innerRadius={50} outerRadius={80} paddingAngle={3}>
                  {expenseBreakdown.map((entry, idx) => (
                    <Cell key={entry.category} fill={COLORS[idx % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(val: unknown) => formatCurrency(Number(val), currency)} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
}
