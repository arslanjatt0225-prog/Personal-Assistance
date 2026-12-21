import { apiRequest } from '../lib/api.ts';
import type { ChallengeItem } from '../lib/types.ts';

export async function listChallengesWithEntries(_uid?: string, _today?: string): Promise<ChallengeItem[]> {
  const res = await apiRequest<{ today: string; items: ChallengeItem[] }>('/challenges');
  return res.items || [];
}

export async function createChallenge(input: {
  name: string;
  description: string;
  type: '7-day' | '21-day' | 'custom';
  durationDays?: number;
  startDate: string;
  category: string;
  dailyRequirements: string;
  reminderTime?: string;
  icon?: string;
  color?: string;
}): Promise<ChallengeItem> {
  return apiRequest<ChallengeItem>('/challenges', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function recordChallengeCheckIn(
  challengeId: string,
  input: { date: string; status: 'completed' | 'missed'; note?: string; proofUrl?: string }
) {
  return apiRequest(`/challenges/${encodeURIComponent(challengeId)}/check-in`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function deleteChallenge(challengeId: string) {
  return apiRequest<{ deletedId: string }>(`/challenges/${encodeURIComponent(challengeId)}`, {
    method: 'DELETE',
  });
}
