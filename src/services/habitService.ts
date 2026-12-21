import { apiRequest } from '../lib/api.ts';
import type { HabitItem } from '../lib/types.ts';

export async function listHabitsAndEntries(_uid: string, date: string): Promise<{
  date: string;
  items: HabitItem[];
  summary: { prayersTotal: number; prayersCompleted: number; totalHabits: number; completedHabits: number };
}> {
  return apiRequest(`/habits?date=${encodeURIComponent(date)}`);
}

export async function createHabit(input: {
  name: string;
  category: HabitItem['category'];
  description?: string;
  reminderTime?: string;
}) {
  return apiRequest<HabitItem>('/habits', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function logHabitEntry(habitId: string, date: string, completed: boolean, note?: string) {
  return apiRequest(`/habits/${encodeURIComponent(habitId)}/log`, {
    method: 'POST',
    body: JSON.stringify({ date, completed, note }),
  });
}

export async function deleteHabit(habitId: string) {
  return apiRequest<{ deletedId: string }>(`/habits/${encodeURIComponent(habitId)}`, {
    method: 'DELETE',
  });
}
