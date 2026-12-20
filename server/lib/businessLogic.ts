import type {
  Challenge,
  ChallengeCheckIn,
  DailyTarget,
  FinanceTransaction,
  Habit,
  HabitLog,
  MoneyPayment,
  MoneyRecord,
  MoneyRecordView,
  MoneyStatus,
  SavingsGoal,
  SavingsGoalView,
  SavingsTransaction,
  SocialPost,
  Task,
} from '../types.ts';

export const DEFAULT_ISLAMIC_HABITS = [
  { name: 'Fajr', category: 'prayer' as const, description: 'Dawn obligatory prayer', reminderTime: '05:00' },
  { name: 'Zuhr', category: 'prayer' as const, description: 'Midday obligatory prayer', reminderTime: '12:30' },
  { name: 'Asr', category: 'prayer' as const, description: 'Afternoon obligatory prayer', reminderTime: '16:00' },
  { name: 'Maghrib', category: 'prayer' as const, description: 'Sunset obligatory prayer', reminderTime: '17:45' },
  { name: 'Isha', category: 'prayer' as const, description: 'Night obligatory prayer', reminderTime: '19:30' },
  { name: 'Sadqa', category: 'sadqa' as const, description: 'Daily charity or act of kindness' },
  { name: 'Quran Reading', category: 'quran_reading' as const, description: 'Daily Quran recitation' },
  { name: 'Quran Memorization', category: 'quran_memorization' as const, description: 'Hifz revision & new verses' },
  { name: 'Daily Duas', category: 'daily_duas' as const, description: 'Morning & evening supplications' },
  { name: 'Dhikr', category: 'dhikr' as const, description: 'Remembrance of Allah' },
  { name: 'Islamic Learning', category: 'islamic_learning' as const, description: 'Hadith, tafsir, or beneficial lecture' },
];

export const DEFAULT_INCOME_CATEGORIES = ['Freelancing', 'Salary', 'Business', 'Teaching', 'Projects', 'Other'];
export const DEFAULT_EXPENSE_CATEGORIES = ['Food', 'Transport', 'Shopping', 'Bills', 'Education', 'Personal', 'Family', 'Other'];
export const DEFAULT_TASK_CATEGORIES = ['General', 'Islamic Routine', 'Work', 'Study', 'Health', 'Social Media', 'Finance', 'Personal'];

export function todayInTimezone(timezone = 'Asia/Karachi', now = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      timeZone: timezone,
    }).formatToParts(now);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to UTC ISO date
  }
  return now.toISOString().slice(0, 10);
}

export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function diffDays(startStr: string, endStr: string): number {
  const [y1, m1, d1] = startStr.split('-').map(Number);
  const [y2, m2, d2] = endStr.split('-').map(Number);
  const a = Date.UTC(y1, m1 - 1, d1);
  const b = Date.UTC(y2, m2 - 1, d2);
  return Math.round((b - a) / 86_400_000);
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function detectOverlappingTaskIds(tasks: Task[]): Set<string> {
  const overlaps = new Set<string>();
  const byDate = new Map<string, Task[]>();
  for (const t of tasks) {
    if (t.status === 'cancelled') continue;
    const list = byDate.get(t.date) || [];
    list.push(t);
    byDate.set(t.date, list);
  }
  for (const list of byDate.values()) {
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      const aStart = timeToMinutes(a.startTime);
      const aEnd = Math.max(aStart + 1, timeToMinutes(a.endTime));
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        const bStart = timeToMinutes(b.startTime);
        const bEnd = Math.max(bStart + 1, timeToMinutes(b.endTime));
        if (aStart < bEnd && bStart < aEnd) {
          overlaps.add(a.id);
          overlaps.add(b.id);
        }
      }
    }
  }
  return overlaps;
}

export function computeHabitStreak(logs: HabitLog[], habitId: string, today: string): number {
  const completedDates = new Set(logs.filter((l) => l.habitId === habitId && l.completed).map((l) => l.date));
  let streak = 0;
  let cursor = completedDates.has(today) ? today : addDays(today, -1);
  while (completedDates.has(cursor)) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export function computeChallengeMetrics(challenge: Challenge, checkIns: ChallengeCheckIn[], today: string) {
  const mine = checkIns.filter((ci) => ci.challengeId === challenge.id);
  const completedDays = mine.filter((ci) => ci.status === 'completed').length;
  const missedDays = mine.filter((ci) => ci.status === 'missed').length;
  const totalDays = challenge.durationDays;
  const completionPercent = totalDays > 0 ? Math.min(100, Math.round((completedDays / totalDays) * 100)) : 0;
  const remainingDays = Math.max(0, totalDays - completedDays - missedDays);

  // Streak ending at today or yesterday
  const completedSet = new Set(mine.filter((ci) => ci.status === 'completed').map((ci) => ci.date));
  let currentStreak = 0;
  let cursor = completedSet.has(today) ? today : addDays(today, -1);
  while (completedSet.has(cursor)) {
    currentStreak++;
    cursor = addDays(cursor, -1);
  }

  // Best streak
  const sortedDates = [...completedSet].sort();
  let bestStreak = 0;
  let run = 0;
  let prev = '';
  for (const d of sortedDates) {
    if (prev && diffDays(prev, d) === 1) {
      run++;
    } else {
      run = 1;
    }
    if (run > bestStreak) bestStreak = run;
    prev = d;
  }

  const isCompleted = completedDays >= totalDays;
  return {
    ...challenge,
    checkIns: mine,
    completedDays,
    missedDays,
    remainingDays,
    completionPercent,
    currentStreak,
    bestStreak,
    isCompleted,
  };
}

export function enrichMoneyRecord(record: MoneyRecord, payments: MoneyPayment[], today: string): MoneyRecordView {
  const recordPayments = payments.filter((p) => p.recordId === record.id);
  const paidAmount = roundCurrency(recordPayments.reduce((sum, p) => sum + p.amount, 0));
  const remainingAmount = roundCurrency(Math.max(0, record.originalAmount - paidAmount));

  let status: MoneyStatus;
  if (remainingAmount <= 0) {
    status = 'fully_paid';
  } else if (record.dueDate < today) {
    status = 'overdue';
  } else if (paidAmount > 0) {
    status = 'partially_paid';
  } else {
    status = 'unpaid';
  }

  return {
    ...record,
    paidAmount,
    remainingAmount,
    status,
    payments: recordPayments,
  };
}

export function enrichSavingsGoal(goal: SavingsGoal, transactions: SavingsTransaction[]): SavingsGoalView {
  const goalTxs = transactions.filter((t) => t.goalId === goal.id);
  const currentAmount = roundCurrency(
    goalTxs.reduce((sum, tx) => (tx.type === 'deposit' ? sum + tx.amount : sum - tx.amount), 0)
  );
  const safeCurrent = Math.max(0, currentAmount);
  const remainingAmount = roundCurrency(Math.max(0, goal.targetAmount - safeCurrent));
  const progressPercent = goal.targetAmount > 0 ? Math.min(100, Math.round((safeCurrent / goal.targetAmount) * 100)) : 0;

  return {
    ...goal,
    currentAmount: safeCurrent,
    remainingAmount,
    progressPercent,
    isCompleted: safeCurrent >= goal.targetAmount,
    transactions: goalTxs,
  };
}

export function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

export function computeMoneySummary(views: MoneyRecordView[]) {
  const receivables = views.filter((v) => v.direction === 'receivable');
  const payables = views.filter((v) => v.direction === 'payable');

  const totalReceivable = roundCurrency(receivables.reduce((s, r) => s + r.originalAmount, 0));
  const totalReceived = roundCurrency(receivables.reduce((s, r) => s + r.paidAmount, 0));
  const outstandingReceivables = roundCurrency(receivables.reduce((s, r) => s + r.remainingAmount, 0));

  const totalPayable = roundCurrency(payables.reduce((s, r) => s + r.originalAmount, 0));
  const totalPaid = roundCurrency(payables.reduce((s, r) => s + r.paidAmount, 0));
  const outstandingPayables = roundCurrency(payables.reduce((s, r) => s + r.remainingAmount, 0));

  const overdueReceivables = roundCurrency(
    receivables.filter((r) => r.status === 'overdue').reduce((s, r) => s + r.remainingAmount, 0)
  );
  const overduePayables = roundCurrency(
    payables.filter((r) => r.status === 'overdue').reduce((s, r) => s + r.remainingAmount, 0)
  );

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

export function buildMonthlyProductivitySeries(tasks: Task[], targets: DailyTarget[], today: string, days = 7) {
  const series: Array<{ date: string; label: string; completed: number; total: number; rate: number }> = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = addDays(today, -i);
    const dayTasks = tasks.filter((t) => t.date === d && t.status !== 'cancelled');
    const dayTargets = targets.filter((t) => t.date === d);
    const completed = dayTasks.filter((t) => t.status === 'completed').length + dayTargets.filter((t) => t.status === 'achieved').length;
    const total = dayTasks.length + dayTargets.length;
    const rate = total > 0 ? Math.round((completed / total) * 100) : 0;
    const dt = new Date(`${d}T00:00:00Z`);
    const label = dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
    series.push({ date: d, label, completed, total, rate });
  }
  return series;
}

export function summarizeSocialPosts(posts: SocialPost[]) {
  const byPlatform: Record<string, { total: number; published: number; scheduled: number; planned: number; idea: number; cancelled: number }> = {};
  for (const p of posts) {
    const key = p.platform === 'Other' && p.customPlatform ? p.customPlatform : p.platform;
    if (!byPlatform[key]) {
      byPlatform[key] = { total: 0, published: 0, scheduled: 0, planned: 0, idea: 0, cancelled: 0 };
    }
    byPlatform[key].total++;
    byPlatform[key][p.status]++;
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

export function summarizeFinance(transactions: FinanceTransaction[]) {
  const totalIncome = roundCurrency(transactions.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0));
  const totalExpenses = roundCurrency(transactions.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0));
  const netBalance = roundCurrency(totalIncome - totalExpenses);

  const byCategory: Record<string, { type: 'income' | 'expense'; total: number; count: number }> = {};
  for (const tx of transactions) {
    const key = `${tx.type}:${tx.category}`;
    if (!byCategory[key]) byCategory[key] = { type: tx.type, total: 0, count: 0 };
    byCategory[key].total = roundCurrency(byCategory[key].total + tx.amount);
    byCategory[key].count++;
  }

  return {
    totalIncome,
    totalExpenses,
    netBalance,
    byCategory: Object.entries(byCategory).map(([key, val]) => ({
      category: key.slice(val.type.length + 1),
      ...val,
    })),
  };
}
