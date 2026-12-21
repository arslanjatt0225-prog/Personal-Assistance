export type NavModule =
  | 'dashboard'
  | 'planner'
  | 'targets'
  | 'habits'
  | 'challenges'
  | 'social'
  | 'money'
  | 'finance'
  | 'savings'
  | 'reminders'
  | 'reports'
  | 'notifications'
  | 'settings';

export type ThemeMode = 'light' | 'dark' | 'system';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
  phone?: string;
  bio?: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserSettings {
  userId: string;
  theme: ThemeMode;
  timezone: string;
  dateFormat: 'YYYY-MM-DD' | 'DD/MM/YYYY' | 'MMM D, YYYY';
  timeFormat: '12h' | '24h';
  currency: string;
  updatedAt: string;
}

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  date: string;
  startTime: string;
  endTime: string;
  category: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'pending' | 'in_progress' | 'completed' | 'missed' | 'cancelled';
  reminderTime?: string;
  repeat: 'once' | 'daily' | 'weekly' | 'monthly' | 'weekdays' | 'custom';
  completedAt?: string;
  hasOverlap?: boolean;
}

export interface DailyTargetItem {
  id: string;
  title: string;
  description: string;
  date: string;
  isMain: boolean;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  deadline?: string;
  progress: number;
  status: 'pending' | 'achieved' | 'not_achieved';
  updates: Array<{ id: string; progress: number; note: string; createdAt: string }>;
}

export interface HabitItem {
  id: string;
  name: string;
  category: 'prayer' | 'sadqa' | 'quran_reading' | 'quran_memorization' | 'daily_duas' | 'dhikr' | 'islamic_learning' | 'custom';
  description?: string;
  isDefault: boolean;
  reminderTime?: string;
  completed?: boolean;
  todayCompleted?: boolean;
  note?: string;
  todayNote?: string;
  streak: number;
  weekCompleted?: number;
  monthCompleted?: number;
}

export interface ChallengeCheckIn {
  id: string;
  challengeId: string;
  date: string;
  status: 'completed' | 'missed';
  note?: string;
  proofUrl?: string;
  createdAt: string;
}

export interface ChallengeItem {
  id: string;
  name: string;
  description: string;
  type: '7-day' | '21-day' | 'custom';
  durationDays: number;
  startDate: string;
  endDate: string;
  category: string;
  dailyRequirements: string;
  reminderTime?: string;
  icon: string;
  color: string;
  checkIns: ChallengeCheckIn[];
  completedDays: number;
  missedDays: number;
  remainingDays: number;
  completionPercent: number;
  currentStreak: number;
  bestStreak: number;
  isCompleted: boolean;
}

export interface SocialPostItem {
  id: string;
  platform: 'Facebook' | 'Instagram' | 'TikTok' | 'YouTube' | 'LinkedIn' | 'Other';
  customPlatform?: string;
  title: string;
  caption: string;
  contentType: string;
  scheduledDate: string;
  scheduledTime: string;
  status: 'idea' | 'planned' | 'scheduled' | 'published' | 'cancelled';
  publishedUrl?: string;
  notes?: string;
  publishedAt?: string;
}

export interface MoneyPayment {
  id: string;
  recordId: string;
  amount: number;
  date: string;
  method: string;
  note?: string;
  createdAt: string;
}

export interface MoneyRecordItem {
  id: string;
  direction: 'receivable' | 'payable';
  personName: string;
  phone?: string;
  originalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  reason: string;
  transactionDate: string;
  dueDate: string;
  notes?: string;
  status: 'unpaid' | 'partially_paid' | 'fully_paid' | 'overdue';
  payments: MoneyPayment[];
}

export interface MoneySummary {
  totalReceivable: number;
  totalReceived: number;
  outstandingReceivables: number;
  totalPayable: number;
  totalPaid: number;
  outstandingPayables: number;
  overdueAmounts: number;
  overdueReceivables: number;
  overduePayables: number;
}

export interface FinanceTxItem {
  id: string;
  type: 'income' | 'expense';
  amount: number;
  category: string;
  description: string;
  date: string;
  paymentMethod: string;
  attachmentRef?: string;
}

export interface SavingsGoalItem {
  id: string;
  title: string;
  targetAmount: number;
  currentAmount: number;
  remainingAmount: number;
  progressPercent: number;
  isCompleted: boolean;
  startDate: string;
  targetDate: string;
  description: string;
  icon: string;
  color: string;
  transactions: Array<{
    id: string;
    goalId: string;
    type: 'deposit' | 'withdrawal';
    amount: number;
    date: string;
    note?: string;
    createdAt: string;
  }>;
}

export type NotificationCategory =
  | 'task'
  | 'daily_target'
  | 'prayer'
  | 'sadqa'
  | 'quran'
  | 'challenge'
  | 'social_media'
  | 'payment'
  | 'savings'
  | 'custom';

export interface ReminderItem {
  id: string;
  title: string;
  description: string;
  date: string;
  time: string;
  category: NotificationCategory;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  repeat: 'once' | 'daily' | 'weekly' | 'monthly' | 'weekdays' | 'custom';
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  snoozeMinutes: number;
  active: boolean;
}

export interface NotificationPreferences {
  userId: string;
  enabled: boolean;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  defaultSnoozeMinutes: number;
  repeatReminder: boolean;
  categories: Record<NotificationCategory, boolean>;
}

export interface NotificationRecordItem {
  id: string;
  category: NotificationCategory;
  title: string;
  body: string;
  url: string;
  scheduledFor: string;
  status: 'scheduled' | 'processing' | 'sent' | 'failed' | 'opened' | 'cancelled';
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  errorMessage?: string;
  sentAt?: string;
  openedAt?: string;
  createdAt: string;
}

export interface DashboardData {
  today: string;
  timezone: string;
  currency: string;
  kpis: {
    todayTasksCompleted: number;
    todayTasksTotal: number;
    dailyTargetProgress: number;
    dailyProgress: number;
    prayersCompleted: number;
    prayersTotal: number;
    challenge7: ChallengeItem | null;
    challenge21: ChallengeItem | null;
    monthlyProductivity: number;
  };
  todaySchedule: TaskItem[];
  mainTarget: DailyTargetItem | null;
  islamicHabits: HabitItem[];
  moneySummary: MoneySummary;
  recentMoneyTransactions: Array<MoneyPayment & { personName: string; direction: 'receivable' | 'payable' }>;
  financeSummary: {
    totalIncome: number;
    totalExpenses: number;
    netBalance: number;
  };
  savings: {
    primaryGoal: SavingsGoalItem | null;
    totalSaved: number;
    totalTarget: number;
    goalCount: number;
  };
  upcomingReminders?: ReminderItem[];
  productivitySeries: Array<{ date: string; label: string; completed: number; total: number; rate: number }>;
  notifications: NotificationRecordItem[];
  unreadNotificationCount: number;
}
