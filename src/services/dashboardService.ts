import { apiRequest } from '../lib/api.ts';
import type {
  ChallengeItem,
  DailyTargetItem,
  DashboardData,
  HabitItem,
  MoneyRecordItem,
  SavingsGoalItem,
  SocialPostItem,
  TaskItem,
} from '../lib/types.ts';

export async function loadDashboardData(_uid: string, today?: string): Promise<DashboardData> {
  const query = today ? `?date=${encodeURIComponent(today)}` : '';
  return apiRequest<DashboardData>(`/dashboard${query}`);
}

export interface ReportsPayload {
  rangeDays: number;
  startDate: string;
  endDate: string;
  productivitySeries: Array<{ date: string; label: string; completed: number; total: number; rate: number }>;
  tasks: { total: number; completed: number; missed: number; completionRate: number };
  habits: { totalDefinitions: number; completedEntries: number };
  finance: {
    totalIncome: number;
    totalExpenses: number;
    netBalance: number;
    byCategory: Record<string, number>;
    monthly: Array<{ month: string; income: number; expense: number }>;
  };
  savings: { goalCount: number; totalSaved: number; totalTarget: number };
  social: { total: number; published: number; scheduled: number };
}

export async function loadReportsData(_uid: string, days = 30): Promise<ReportsPayload> {
  return apiRequest<ReportsPayload>(`/reports?days=${encodeURIComponent(String(days))}`);
}

export interface SearchResults {
  tasks: TaskItem[];
  targets: DailyTargetItem[];
  habits: HabitItem[];
  challenges: ChallengeItem[];
  social: SocialPostItem[];
  receivables: MoneyRecordItem[];
  payables: MoneyRecordItem[];
  savings: SavingsGoalItem[];
}

export async function globalSearch(_uid: string, qText: string): Promise<SearchResults> {
  const q = qText.trim();
  if (!q) {
    return { tasks: [], targets: [], habits: [], challenges: [], social: [], receivables: [], payables: [], savings: [] };
  }
  return apiRequest<SearchResults>(`/search?q=${encodeURIComponent(q)}`);
}
