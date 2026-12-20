import { Timestamp } from 'firebase/firestore';
import type {
  ChallengeCheckIn,
  ChallengeItem,
  DailyTargetItem,
  HabitItem,
  MoneyPayment,
  MoneyRecordItem,
  MoneySummary,
  SavingsGoalItem,
  SocialPostItem,
  TaskItem,
} from '../lib/types.ts';

export const DEFAULT_ISLAMIC_HABITS = [
  { key: 'fajr', name: 'Fajr', category: 'prayer' as const, description: 'Dawn obligatory prayer', reminderTime: '05:00' },
  { key: 'zuhr', name: 'Zuhr', category: 'prayer' as const, description: 'Midday obligatory prayer', reminderTime: '12:30' },
  { key: 'asr', name: 'Asr', category: 'prayer' as const, description: 'Afternoon obligatory prayer', reminderTime: '16:00' },
  { key: 'maghrib', name: 'Maghrib', category: 'prayer' as const, description: 'Sunset obligatory prayer', reminderTime: '17:45' },
  { key: 'isha', name: 'Isha', category: 'prayer' as const, description: 'Night obligatory prayer', reminderTime: '19:30' },
  { key: 'sadqa', name: 'Sadqa', category: 'sadqa' as const, description: 'Daily charity or act of kindness' },
  { key: 'quran_reading', name: 'Quran Reading', category: 'quran_reading' as const, description: 'Daily Quran recitation' },
  { key: 'quran_memorization', name: 'Quran Memorization', category: 'quran_memorization' as const, description: 'Hifz revision & new verses' },
  { key: 'daily_duas', name: 'Daily Duas', category: 'daily_duas' as const, description: 'Morning & evening supplications' },
  { key: 'dhikr', name: 'Dhikr', category: 'dhikr' as const, description: 'Remembrance of Allah' },
  { key: 'islamic_learning', name: 'Islamic Learning', category: 'islamic_learning' as const, description: 'Hadith, tafsir, or beneficial lecture' },
];

export const DEFAULT_INCOME_CATEGORIES = ['Freelancing', 'Salary', 'Business', 'Teaching', 'Projects', 'Other'];
export const DEFAULT_EXPENSE_CATEGORIES = ['Food', 'Transport', 'Shopping', 'Bills', 'Education', 'Personal', 'Family', 'Other'];
export const DEFAULT_TASK_CATEGORIES = ['General', 'Islamic Routine', 'Work', 'Study', 'Health', 'Social Media', 'Finance', 'Personal'];

export function tsToIso(value: unknown): string {
  if (!value) return new Date().toISOString();
  if (typeof value === 'string') return value;
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

export function roundCurrency(n: number): number {
  return Math.round(n * 100) / 100;
}

export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function diffDays(startStr: string, endStr: string): number {
  const [y1, m1, d1] = startStr.split('-').map(Number);
  const [y2, m2, d2] = endStr.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

export function todayInTimezone(timezone = 'Asia/Karachi'): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      timeZone: timezone,
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback
  }
  return new Date().toISOString().slice(0, 10);
}

export function localDateTimeToUtcIso(dateStr: string, timeStr: string, timezone = 'Asia/Karachi'): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  if (![y, m, d, hh, mm].every((n) => Number.isFinite(n))) {
    return new Date().toISOString();
  }
  const naiveUtcMs = Date.UTC(y, m - 1, d, hh, mm, 0);
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      timeZone: timezone,
    }).formatToParts(new Date(naiveUtcMs));
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || 0);
    const tzHour = get('hour') === 24 ? 0 : get('hour');
    const asUtcMs = Date.UTC(get('year'), get('month') - 1, get('day'), tzHour, get('minute'), get('second'));
    const offsetMs = asUtcMs - naiveUtcMs;
    return new Date(naiveUtcMs - offsetMs).toISOString();
  } catch {
    return new Date(naiveUtcMs).toISOString();
  }
}

export function sanitizeUrl(url?: string): string | undefined {
  if (!url || !url.trim()) return undefined;
  try {
    const u = new URL(url.trim());
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
    return undefined;
  } catch {
    return undefined;
  }
}

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function detectOverlappingTaskIds(tasks: TaskItem[]): Set<string> {
  const overlaps = new Set<string>();
  const byDate = new Map<string, TaskItem[]>();
  for (const t of tasks) {
    if (t.status === 'cancelled') continue;
    const list = byDate.get(t.date) || [];
    list.push(t);
    byDate.set(t.date, list);
  }
  for (const list of byDate.values()) {
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      const aS = timeToMinutes(a.startTime);
      const aE = Math.max(aS + 1, timeToMinutes(a.endTime));
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        const bS = timeToMinutes(b.startTime);
        const bE = Math.max(bS + 1, timeToMinutes(b.endTime));
        if (aS < bE && bS < aE) {
          overlaps.add(a.id);
          overlaps.add(b.id);
        }
      }
    }
  }
  return overlaps;
}

export function computeHabitStreak(
  entries: Array<{ habitId: string; date: string; completed: boolean }>,
  habitId: string,
  today: string
): number {
  const set = new Set(entries.filter((e) => e.habitId === habitId && e.completed).map((e) => e.date));
  let streak = 0;
  let cursor = set.has(today) ? today : addDays(today, -1);
  while (set.has(cursor)) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export function computeChallengeView(
  challenge: Omit<ChallengeItem, 'checkIns' | 'completedDays' | 'missedDays' | 'remainingDays' | 'completionPercent' | 'currentStreak' | 'bestStreak' | 'isCompleted'>,
  checkIns: ChallengeCheckIn[],
  today: string
): ChallengeItem {
  const mine = checkIns.filter((c) => c.challengeId === challenge.id).sort((a, b) => a.date.localeCompare(b.date));
  const completedDays = mine.filter((c) => c.status === 'completed').length;
  const missedDays = mine.filter((c) => c.status === 'missed').length;
  const remainingDays = Math.max(0, challenge.durationDays - completedDays - missedDays);
  const completionPercent = challenge.durationDays > 0 ? Math.min(100, Math.round((completedDays / challenge.durationDays) * 100)) : 0;

  const doneSet = new Set(mine.filter((c) => c.status === 'completed').map((c) => c.date));
  let currentStreak = 0;
  let cursor = doneSet.has(today) ? today : addDays(today, -1);
  while (doneSet.has(cursor)) {
    currentStreak++;
    cursor = addDays(cursor, -1);
  }

  let bestStreak = 0;
  let run = 0;
  let prev = '';
  for (const d of [...doneSet].sort()) {
    run = prev && diffDays(prev, d) === 1 ? run + 1 : 1;
    if (run > bestStreak) bestStreak = run;
    prev = d;
  }

  return {
    ...challenge,
    checkIns: mine,
    completedDays,
    missedDays,
    remainingDays,
    completionPercent,
    currentStreak,
    bestStreak,
    isCompleted: completedDays >= challenge.durationDays,
  };
}

export function enrichMoneyRecord(
  record: {
    id: string;
    direction: 'receivable' | 'payable';
    personName: string;
    phone?: string;
    originalAmount: number;
    reason: string;
    transactionDate: string;
    dueDate: string;
    notes?: string;
  },
  payments: MoneyPayment[],
  today: string
): MoneyRecordItem {
  const mine = payments
    .filter((p) => p.recordId === record.id)
    .sort((a, b) => b.date.localeCompare(a.date));
  const paidAmount = roundCurrency(mine.reduce((s, p) => s + p.amount, 0));
  const remainingAmount = roundCurrency(Math.max(0, record.originalAmount - paidAmount));
  let status: MoneyRecordItem['status'];
  if (remainingAmount <= 0) status = 'fully_paid';
  else if (record.dueDate < today) status = 'overdue';
  else if (paidAmount > 0) status = 'partially_paid';
  else status = 'unpaid';

  return { ...record, paidAmount, remainingAmount, status, payments: mine };
}

export function computeMoneySummary(records: MoneyRecordItem[]): MoneySummary {
  const rec = records.filter((r) => r.direction === 'receivable');
  const pay = records.filter((r) => r.direction === 'payable');
  const totalReceivable = roundCurrency(rec.reduce((s, r) => s + r.originalAmount, 0));
  const totalReceived = roundCurrency(rec.reduce((s, r) => s + r.paidAmount, 0));
  const outstandingReceivables = roundCurrency(rec.reduce((s, r) => s + r.remainingAmount, 0));
  const totalPayable = roundCurrency(pay.reduce((s, r) => s + r.originalAmount, 0));
  const totalPaid = roundCurrency(pay.reduce((s, r) => s + r.paidAmount, 0));
  const outstandingPayables = roundCurrency(pay.reduce((s, r) => s + r.remainingAmount, 0));
  const overdueReceivables = roundCurrency(rec.filter((r) => r.status === 'overdue').reduce((s, r) => s + r.remainingAmount, 0));
  const overduePayables = roundCurrency(pay.filter((r) => r.status === 'overdue').reduce((s, r) => s + r.remainingAmount, 0));
  return {
    totalReceivable,
    totalReceived,
    outstandingReceivables,
    totalPayable,
    totalPaid,
    outstandingPayables,
    overdueAmounts: roundCurrency(overdueReceivables + overduePayables),
    overdueReceivables,
    overduePayables,
  };
}

export function enrichSavingsGoal(
  goal: Omit<SavingsGoalItem, 'currentAmount' | 'remainingAmount' | 'progressPercent' | 'isCompleted' | 'transactions'>,
  txs: SavingsGoalItem['transactions']
): SavingsGoalItem {
  const mine = txs.filter((t) => t.goalId === goal.id).sort((a, b) => b.date.localeCompare(a.date));
  const raw = roundCurrency(mine.reduce((s, t) => (t.type === 'deposit' ? s + t.amount : s - t.amount), 0));
  const currentAmount = Math.max(0, raw);
  const remainingAmount = roundCurrency(Math.max(0, goal.targetAmount - currentAmount));
  const progressPercent = goal.targetAmount > 0 ? Math.min(100, Math.round((currentAmount / goal.targetAmount) * 100)) : 0;
  return { ...goal, currentAmount, remainingAmount, progressPercent, isCompleted: currentAmount >= goal.targetAmount, transactions: mine };
}

export function buildProductivitySeries(tasks: TaskItem[], targets: DailyTargetItem[], today: string, days = 7) {
  const out: Array<{ date: string; label: string; completed: number; total: number; rate: number }> = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = addDays(today, -i);
    const dt = tasks.filter((t) => t.date === d && t.status !== 'cancelled');
    const dg = targets.filter((t) => t.date === d);
    const completed = dt.filter((t) => t.status === 'completed').length + dg.filter((t) => t.status === 'achieved').length;
    const total = dt.length + dg.length;
    const rate = total > 0 ? Math.round((completed / total) * 100) : 0;
    out.push({ date: d, label: d.slice(5), completed, total, rate });
  }
  return out;
}

export function summarizeSocial(posts: SocialPostItem[]) {
  const byPlatform: Record<string, { total: number; published: number }> = {};
  for (const p of posts) {
    const key = p.platform === 'Other' && p.customPlatform ? p.customPlatform : p.platform;
    if (!byPlatform[key]) byPlatform[key] = { total: 0, published: 0 };
    byPlatform[key].total++;
    if (p.status === 'published') byPlatform[key].published++;
  }
  return {
    total: posts.length,
    published: posts.filter((p) => p.status === 'published').length,
    scheduled: posts.filter((p) => p.status === 'scheduled').length,
    planned: posts.filter((p) => p.status === 'planned').length,
    ideas: posts.filter((p) => p.status === 'idea').length,
    byPlatform,
  };
}

export function sanitizeId(input: string): string {
  return input.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 140);
}

export type HabitWithStats = HabitItem;
