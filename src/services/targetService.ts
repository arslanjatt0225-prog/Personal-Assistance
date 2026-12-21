import { apiRequest } from '../lib/api.ts';
import type { DailyTargetItem } from '../lib/types.ts';

export async function listTargets(_uid?: string, date?: string): Promise<{
  items: DailyTargetItem[];
  report: { total: number; achieved: number; notAchieved: number; pending: number; achievementRate: number };
}> {
  const query = date ? `?date=${encodeURIComponent(date)}` : '';
  const data = await apiRequest<{ date: string; items: DailyTargetItem[] }>(`/targets${query}`);
  const items = data.items || [];
  const achieved = items.filter((t) => t.status === 'achieved').length;
  const notAchieved = items.filter((t) => t.status === 'not_achieved').length;
  const pending = items.filter((t) => t.status === 'pending').length;
  const achievementRate = items.length > 0 ? Math.round((achieved / items.length) * 100) : 0;
  return {
    items,
    report: { total: items.length, achieved, notAchieved, pending, achievementRate },
  };
}

export async function createTarget(input: {
  title: string;
  description: string;
  date: string;
  isMain: boolean;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  deadline?: string;
  progress?: number;
}): Promise<string> {
  const created = await apiRequest<DailyTargetItem>('/targets', {
    method: 'POST',
    body: JSON.stringify({ ...input, progress: input.progress ?? 0 }),
  });
  return created.id;
}

export async function logTargetProgress(
  id: string,
  progress: number,
  note: string,
  status?: 'pending' | 'achieved' | 'not_achieved'
) {
  return apiRequest<DailyTargetItem>(`/targets/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify({ progress, note, status }),
  });
}

export async function deleteTarget(id: string) {
  return apiRequest<{ deletedId: string }>(`/targets/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
