import { apiRequest } from '../lib/api.ts';
import type { ReminderItem } from '../lib/types.ts';

export async function listReminders(_uid?: string): Promise<ReminderItem[]> {
  const data = await apiRequest<{ items: ReminderItem[] }>('/reminders');
  return data.items || [];
}

export async function createReminder(input: Omit<ReminderItem, 'id'>, _timezone?: string): Promise<string> {
  const created = await apiRequest<ReminderItem>('/reminders', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return created.id;
}

export async function updateReminder(id: string, patch: Partial<Omit<ReminderItem, 'id'>>) {
  return apiRequest<ReminderItem>(`/reminders/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
}

export async function deleteReminder(id: string) {
  return apiRequest<{ deletedId: string }>(`/reminders/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
