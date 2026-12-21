import { apiRequest } from '../lib/api.ts';
import type { PublicUser, UserSettings } from '../lib/types.ts';

export interface SettingsBundle {
  profile: PublicUser;
  settings: UserSettings;
  categories: { income: string[]; expense: string[]; task: string[] };
}

export async function getUserSettingsWithCategories(_uid?: string): Promise<SettingsBundle> {
  return apiRequest<SettingsBundle>('/settings');
}

export async function updateUserSettingsDoc(
  patch: Partial<
    Omit<UserSettings, 'userId' | 'updatedAt'> & {
      name: string;
      phone: string;
      bio: string;
      avatarUrl: string;
      customIncomeCategories: string[];
      customExpenseCategories: string[];
      customTaskCategories: string[];
    }
  >
): Promise<SettingsBundle> {
  return apiRequest<SettingsBundle>('/settings', {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
}

export async function addCustomCategory(scope: 'income' | 'expense' | 'task', name: string) {
  const cleaned = name.trim().slice(0, 40);
  if (!cleaned) return;
  const current = await getUserSettingsWithCategories();
  const list = [...new Set([...current.categories[scope], cleaned])];
  const field =
    scope === 'income'
      ? 'customIncomeCategories'
      : scope === 'expense'
      ? 'customExpenseCategories'
      : 'customTaskCategories';
  await updateUserSettingsDoc({ [field]: list });
}

export async function removeCustomCategory(scope: 'income' | 'expense' | 'task', name: string) {
  const current = await getUserSettingsWithCategories();
  const list = current.categories[scope].filter((c) => c !== name);
  const field =
    scope === 'income'
      ? 'customIncomeCategories'
      : scope === 'expense'
      ? 'customExpenseCategories'
      : 'customTaskCategories';
  await updateUserSettingsDoc({ [field]: list });
}

export async function exportAllUserData() {
  return apiRequest<Record<string, unknown>>('/export');
}
