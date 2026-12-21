import { apiRequest } from '../lib/api.ts';
import type { SocialPostItem } from '../lib/types.ts';

export interface SocialSummary {
  total: number;
  published: number;
  scheduled: number;
  planned: number;
  ideas: number;
  byPlatform: Record<string, { total: number; published: number }>;
}

export async function listSocialPosts(_uid?: string): Promise<{
  items: SocialPostItem[];
  summary: SocialSummary;
}> {
  const data = await apiRequest<{ items: SocialPostItem[]; summary?: Record<string, unknown> }>('/social');
  const items = data.items || [];
  const byPlatform: Record<string, { total: number; published: number }> = {};
  for (const p of items) {
    const key = p.platform === 'Other' && p.customPlatform ? p.customPlatform : p.platform;
    const entry = byPlatform[key] || { total: 0, published: 0 };
    entry.total++;
    if (p.status === 'published') entry.published++;
    byPlatform[key] = entry;
  }
  return {
    items,
    summary: {
      total: items.length,
      published: items.filter((p) => p.status === 'published').length,
      scheduled: items.filter((p) => p.status === 'scheduled').length,
      planned: items.filter((p) => p.status === 'planned').length,
      ideas: items.filter((p) => p.status === 'idea').length,
      byPlatform,
    },
  };
}

export async function createSocialPost(input: Omit<SocialPostItem, 'id' | 'publishedAt'>): Promise<string> {
  const created = await apiRequest<SocialPostItem>('/social', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return created.id;
}

export async function updateSocialPost(id: string, patch: Partial<Omit<SocialPostItem, 'id'>>) {
  return apiRequest<SocialPostItem>(`/social/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
}

export async function deleteSocialPost(id: string) {
  return apiRequest<{ deletedId: string }>(`/social/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
