export const DEFAULT_ISLAMIC_HABITS = [
  { slug: 'fajr', name: 'Fajr', category: 'prayer' as const, description: 'Dawn obligatory prayer', reminderTime: '05:00' },
  { slug: 'zuhr', name: 'Zuhr', category: 'prayer' as const, description: 'Midday obligatory prayer', reminderTime: '12:30' },
  { slug: 'asr', name: 'Asr', category: 'prayer' as const, description: 'Afternoon obligatory prayer', reminderTime: '16:00' },
  { slug: 'maghrib', name: 'Maghrib', category: 'prayer' as const, description: 'Sunset obligatory prayer', reminderTime: '17:45' },
  { slug: 'isha', name: 'Isha', category: 'prayer' as const, description: 'Night obligatory prayer', reminderTime: '19:30' },
  { slug: 'sadqa', name: 'Sadqa', category: 'sadqa' as const, description: 'Daily charity or act of kindness', reminderTime: '' },
  { slug: 'quran_reading', name: 'Quran Reading', category: 'quran_reading' as const, description: 'Daily Quran recitation', reminderTime: '' },
  { slug: 'quran_memorization', name: 'Quran Memorization', category: 'quran_memorization' as const, description: 'Hifz revision & new verses', reminderTime: '' },
  { slug: 'daily_duas', name: 'Daily Duas', category: 'daily_duas' as const, description: 'Morning & evening supplications', reminderTime: '' },
  { slug: 'dhikr', name: 'Dhikr', category: 'dhikr' as const, description: 'Remembrance of Allah', reminderTime: '' },
  { slug: 'islamic_learning', name: 'Islamic Learning', category: 'islamic_learning' as const, description: 'Hadith, tafsir, or beneficial lecture', reminderTime: '' },
];

export const DEFAULT_INCOME_CATEGORIES = ['Freelancing', 'Salary', 'Business', 'Teaching', 'Projects', 'Other'];
export const DEFAULT_EXPENSE_CATEGORIES = ['Food', 'Transport', 'Shopping', 'Bills', 'Education', 'Personal', 'Family', 'Other'];
export const DEFAULT_TASK_CATEGORIES = ['General', 'Islamic Routine', 'Work', 'Study', 'Health', 'Social Media', 'Finance', 'Personal'];

export const DEFAULT_NOTIFICATION_CATEGORIES = {
  task: true,
  daily_target: true,
  prayer: true,
  sadqa: true,
  quran: true,
  challenge: true,
  social_media: true,
  payment: true,
  savings: true,
  custom: true,
};

export function roundCurrency(value: number): number {
  return Math.round(Number(value || 0) * 100) / 100;
}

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
    // fallback
  }
  return now.toISOString().slice(0, 10);
}

export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function diffDays(startStr: string, endStr: string): number {
  const [y1, m1, d1] = startStr.split('-').map(Number);
  const [y2, m2, d2] = endStr.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function localDateTimeToUtcDate(dateStr: string, timeStr: string, timezone = 'Asia/Karachi'): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  const approxUtc = Date.UTC(y, m - 1, d, hh, mm, 0);
  try {
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    const parts = dtf.formatToParts(new Date(approxUtc));
    const val = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);
    const hr = val('hour') === 24 ? 0 : val('hour');
    const tzWallAsUtc = Date.UTC(val('year'), val('month') - 1, val('day'), hr, val('minute'), val('second'));
    const offset = tzWallAsUtc - approxUtc;
    return new Date(approxUtc - offset);
  } catch {
    return new Date(approxUtc);
  }
}

export function isWithinQuietHours(now: Date, timezone: string, startHHMM: string, endHHMM: string): boolean {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(now);
    const h = Number(parts.find((p) => p.type === 'hour')?.value || 0) % 24;
    const m = Number(parts.find((p) => p.type === 'minute')?.value || 0);
    const cur = h * 60 + m;
    const start = timeToMinutes(startHHMM);
    const end = timeToMinutes(endHHMM);
    if (start === end) return false;
    if (start < end) return cur >= start && cur < end;
    return cur >= start || cur < end;
  } catch {
    return false;
  }
}

export function detectOverlappingTaskIds(
  tasks: Array<{ id: string; date: string; startTime: string; endTime: string; status: string }>
): Set<string> {
  const overlaps = new Set<string>();
  const byDate = new Map<string, typeof tasks>();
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

export function computeHabitStreak(
  entries: Array<{ habitId: string; date: string; completed: boolean }>,
  habitId: string,
  today: string
): number {
  const completedDates = new Set(entries.filter((e) => e.habitId === habitId && e.completed).map((e) => e.date));
  let streak = 0;
  let cursor = completedDates.has(today) ? today : addDays(today, -1);
  while (completedDates.has(cursor)) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export function computeChallengeMetrics<
  T extends { id: string; durationDays: number }
>(
  challenge: T,
  checkIns: Array<{ challengeId: string; date: string; status: 'completed' | 'missed'; [k: string]: unknown }>,
  today: string
) {
  const mine = checkIns.filter((ci) => ci.challengeId === challenge.id);
  const completedDays = mine.filter((ci) => ci.status === 'completed').length;
  const missedDays = mine.filter((ci) => ci.status === 'missed').length;
  const completionPercent = challenge.durationDays > 0 ? Math.min(100, Math.round((completedDays / challenge.durationDays) * 100)) : 0;
  const remainingDays = Math.max(0, challenge.durationDays - completedDays - missedDays);

  const completedSet = new Set(mine.filter((ci) => ci.status === 'completed').map((ci) => ci.date));
  let currentStreak = 0;
  let cursor = completedSet.has(today) ? today : addDays(today, -1);
  while (completedSet.has(cursor)) {
    currentStreak++;
    cursor = addDays(cursor, -1);
  }

  const sorted = [...completedSet].sort();
  let bestStreak = 0;
  let run = 0;
  let prev = '';
  for (const d of sorted) {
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

export function computeMoneyStatus(originalAmount: number, paidAmount: number, dueDate: string, today: string) {
  const remainingAmount = roundCurrency(Math.max(0, originalAmount - paidAmount));
  if (remainingAmount <= 0) return { remainingAmount: 0, status: 'fully_paid' as const };
  if (dueDate < today) return { remainingAmount, status: 'overdue' as const };
  if (paidAmount > 0) return { remainingAmount, status: 'partially_paid' as const };
  return { remainingAmount, status: 'unpaid' as const };
}

export function computeMoneySummary(
  records: Array<{ direction: 'receivable' | 'payable'; originalAmount: number; paidAmount: number; remainingAmount: number; status: string }>
) {
  const rec = records.filter((r) => r.direction === 'receivable');
  const pay = records.filter((r) => r.direction === 'payable');
  const overdueReceivables = roundCurrency(rec.filter((r) => r.status === 'overdue').reduce((s, r) => s + r.remainingAmount, 0));
  const overduePayables = roundCurrency(pay.filter((r) => r.status === 'overdue').reduce((s, r) => s + r.remainingAmount, 0));
  return {
    totalReceivable: roundCurrency(rec.reduce((s, r) => s + r.originalAmount, 0)),
    totalReceived: roundCurrency(rec.reduce((s, r) => s + r.paidAmount, 0)),
    outstandingReceivables: roundCurrency(rec.reduce((s, r) => s + r.remainingAmount, 0)),
    totalPayable: roundCurrency(pay.reduce((s, r) => s + r.originalAmount, 0)),
    totalPaid: roundCurrency(pay.reduce((s, r) => s + r.paidAmount, 0)),
    outstandingPayables: roundCurrency(pay.reduce((s, r) => s + r.remainingAmount, 0)),
    overdueAmounts: roundCurrency(overdueReceivables + overduePayables),
    overdueReceivables,
    overduePayables,
  };
}

export function buildProductivitySeries(
  tasks: Array<{ date: string; status: string }>,
  targets: Array<{ date: string; status: string }>,
  today: string,
  days = 7
) {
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

export function summarizeSocialPosts(
  posts: Array<{ platform: string; customPlatform?: string; status: 'idea' | 'planned' | 'scheduled' | 'published' | 'cancelled' }>
) {
  const byPlatform: Record<string, { total: number; published: number; scheduled: number; planned: number; idea: number; cancelled: number }> = {};
  for (const p of posts) {
    const key = p.platform === 'Other' && p.customPlatform ? p.customPlatform : p.platform;
    if (!byPlatform[key]) byPlatform[key] = { total: 0, published: 0, scheduled: 0, planned: 0, idea: 0, cancelled: 0 };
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

export function summarizeFinance(transactions: Array<{ type: 'income' | 'expense'; category: string; amount: number }>) {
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
