import { apiRequest } from '../lib/api.ts';
import type { SavingsGoalItem } from '../lib/types.ts';

export async function listSavingsGoals(_uid?: string): Promise<{
  items: SavingsGoalItem[];
  summary: { totalSaved: number; totalTarget: number; goalCount: number; completedCount: number };
}> {
  const data = await apiRequest<{
    items: SavingsGoalItem[];
    summary: { goalCount: number; totalSaved: number; totalTarget: number };
  }>('/savings');
  const items = data.items || [];
  return {
    items,
    summary: {
      totalSaved: data.summary?.totalSaved || 0,
      totalTarget: data.summary?.totalTarget || 0,
      goalCount: data.summary?.goalCount || items.length,
      completedCount: items.filter((g) => g.isCompleted).length,
    },
  };
}

export async function createSavingsGoal(input: {
  title: string;
  targetAmount: number;
  startDate: string;
  targetDate: string;
  description: string;
  icon?: string;
  color?: string;
}): Promise<string> {
  const created = await apiRequest<SavingsGoalItem>('/savings', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return created.id;
}

export async function recordSavingsTransaction(
  goalId: string,
  input: { type: 'deposit' | 'withdrawal'; amount: number; date: string; note?: string }
) {
  return apiRequest<SavingsGoalItem>(`/savings/${encodeURIComponent(goalId)}/transactions`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function deleteSavingsGoal(goalId: string) {
  return apiRequest<{ deletedId: string }>(`/savings/${encodeURIComponent(goalId)}`, {
    method: 'DELETE',
  });
}
