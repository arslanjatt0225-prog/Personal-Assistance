export const DEFAULT_INCOME_CATEGORIES = [
  'Salary',
  'Freelance',
  'Business',
  'Bonus',
  'Gift',
  'Investment',
  'Other',
];

export const DEFAULT_EXPENSE_CATEGORIES = [
  'Food',
  'Transport',
  'Bills',
  'Rent',
  'Shopping',
  'Health',
  'Education',
  'Charity',
  'Entertainment',
  'Family',
  'Other',
];

export const DEFAULT_TASK_CATEGORIES = [
  'Personal',
  'Work',
  'Business',
  'Health',
  'Learning',
  'Family',
  'Islamic',
  'Finance',
];

export function roundCurrency(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function sanitizeUrl(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function detectOverlappingTaskIds(
  tasks: Array<{ id: string; date: string; startTime: string; endTime: string; status: string }>
): Set<string> {
  const overlaps = new Set<string>();
  const active = tasks.filter((t) => t.status !== 'cancelled' && t.startTime && t.endTime);
  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i];
      const b = active[j];
      if (a.date !== b.date) continue;
      if (a.startTime < b.endTime && b.startTime < a.endTime) {
        overlaps.add(a.id);
        overlaps.add(b.id);
      }
    }
  }
  return overlaps;
}
