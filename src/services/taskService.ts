import { apiRequest } from '../lib/api.ts';
import type { TaskItem } from '../lib/types.ts';

export async function listTasks(_uid?: string): Promise<{
  items: TaskItem[];
  summary: { total: number; completed: number; pending: number; overlapCount: number };
}> {
  return apiRequest<{
    date: string;
    items: TaskItem[];
    summary: { total: number; completed: number; pending: number; overlapCount: number };
  }>('/tasks');
}

export function subscribeTasks(_uid: string, onChange: (items: TaskItem[]) => void) {
  let active = true;
  listTasks()
    .then((res) => {
      if (active) onChange(res.items);
    })
    .catch(() => undefined);
  return () => {
    active = false;
  };
}

export async function createTask(input: Omit<TaskItem, 'id' | 'hasOverlap' | 'completedAt'>): Promise<string> {
  const created = await apiRequest<TaskItem>('/tasks', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return created.id;
}

export async function updateTask(id: string, patch: Partial<Omit<TaskItem, 'id' | 'hasOverlap'>>) {
  return apiRequest<TaskItem>(`/tasks/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
}

export async function deleteTask(id: string) {
  return apiRequest<{ deletedId: string }>(`/tasks/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
