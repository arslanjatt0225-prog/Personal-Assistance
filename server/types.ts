export type ThemeMode = 'light' | 'dark' | 'system';

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskStatus = 'pending' | 'in_progress' | 'completed' | 'missed' | 'cancelled';
export type RepeatRule = 'once' | 'daily' | 'weekly' | 'monthly' | 'weekdays' | 'custom';

export interface User {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  avatarUrl?: string;
  phone?: string;
  bio?: string;
  createdAt: string;
  updatedAt: string;
}

export type PublicUser = Omit<User, 'passwordHash'>;

export interface Session {
  id: string;
  tokenHash: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
  userAgent?: string;
}

export interface PasswordResetToken {
  id: string;
  tokenHash: string;
  userId: string;
  expiresAt: string;
  usedAt?: string;
  createdAt: string;
}

export interface UserSettings {
  userId: string;
  theme: ThemeMode;
  timezone: string; // default 'Asia/Karachi'
  dateFormat: 'YYYY-MM-DD' | 'DD/MM/YYYY' | 'MMM D, YYYY';
  timeFormat: '12h' | '24h';
  currency: string; // default 'Rs.'
  updatedAt: string;
}

export interface Task {
  id: string;
  userId: string;
  title: string;
  description: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  category: string;
  priority: TaskPriority;
  status: TaskStatus;
  reminderTime?: string; // HH:mm
  repeat: RepeatRule;
  repeatDays?: number[]; // 0..6
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TargetProgressUpdate {
  id: string;
  progress: number;
  note: string;
  createdAt: string;
}

export interface DailyTarget {
  id: string;
  userId: string;
  title: string;
  description: string;
  date: string; // YYYY-MM-DD
  isMain: boolean;
  priority: TaskPriority;
  deadline?: string; // HH:mm
  progress: number; // 0..100
  status: 'pending' | 'achieved' | 'not_achieved';
  updates: TargetProgressUpdate[];
  createdAt: string;
  updatedAt: string;
}

export type PrayerName = 'Fajr' | 'Zuhr' | 'Asr' | 'Maghrib' | 'Isha';

export type HabitCategory =
  | 'prayer'
  | 'sadqa'
  | 'quran_reading'
  | 'quran_memorization'
  | 'daily_duas'
  | 'dhikr'
  | 'islamic_learning'
  | 'custom';

export interface Habit {
  id: string;
  userId: string;
  name: string;
  category: HabitCategory;
  description?: string;
  isDefault: boolean;
  reminderTime?: string;
  targetPerDay?: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface HabitLog {
  id: string;
  userId: string;
  habitId: string;
  date: string; // YYYY-MM-DD
  completed: boolean;
  note?: string;
  updatedAt: string;
}

export interface Challenge {
  id: string;
  userId: string;
  name: string;
  description: string;
  type: '7-day' | '21-day' | 'custom';
  durationDays: number;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  category: string;
  dailyRequirements: string;
  reminderTime?: string;
  icon: string;
  color: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChallengeCheckIn {
  id: string;
  userId: string;
  challengeId: string;
  date: string; // YYYY-MM-DD
  status: 'completed' | 'missed';
  note?: string;
  proofUrl?: string;
  createdAt: string;
}

export type SocialPlatform = 'Facebook' | 'Instagram' | 'TikTok' | 'YouTube' | 'LinkedIn' | 'Other';
export type SocialPostStatus = 'idea' | 'planned' | 'scheduled' | 'published' | 'cancelled';

export interface SocialPost {
  id: string;
  userId: string;
  platform: SocialPlatform;
  customPlatform?: string;
  title: string;
  caption: string;
  contentType: string;
  scheduledDate: string; // YYYY-MM-DD
  scheduledTime: string; // HH:mm
  status: SocialPostStatus;
  publishedUrl?: string;
  notes?: string;
  publishedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type MoneyDirection = 'receivable' | 'payable';
export type MoneyStatus = 'unpaid' | 'partially_paid' | 'fully_paid' | 'overdue';

export interface MoneyPayment {
  id: string;
  userId: string;
  recordId: string;
  amount: number;
  date: string; // YYYY-MM-DD
  method: string;
  note?: string;
  idempotencyKey?: string;
  createdAt: string;
}

export interface MoneyRecord {
  id: string;
  userId: string;
  direction: MoneyDirection;
  personName: string;
  phone?: string;
  originalAmount: number;
  reason: string;
  transactionDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  notes?: string;
  idempotencyKey?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MoneyRecordView extends MoneyRecord {
  paidAmount: number;
  remainingAmount: number;
  status: MoneyStatus;
  payments: MoneyPayment[];
}

export type FinanceType = 'income' | 'expense';

export interface FinanceTransaction {
  id: string;
  userId: string;
  type: FinanceType;
  amount: number;
  category: string;
  description: string;
  date: string; // YYYY-MM-DD
  paymentMethod: string;
  attachmentRef?: string;
  idempotencyKey?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomCategory {
  id: string;
  userId: string;
  scope: 'income' | 'expense' | 'task' | 'social';
  name: string;
  createdAt: string;
}

export interface SavingsGoal {
  id: string;
  userId: string;
  title: string;
  targetAmount: number;
  startDate: string; // YYYY-MM-DD
  targetDate: string; // YYYY-MM-DD
  description: string;
  icon: string;
  color: string;
  createdAt: string;
  updatedAt: string;
}

export interface SavingsTransaction {
  id: string;
  userId: string;
  goalId: string;
  type: 'deposit' | 'withdrawal';
  amount: number;
  date: string; // YYYY-MM-DD
  note?: string;
  idempotencyKey?: string;
  createdAt: string;
}

export interface SavingsGoalView extends SavingsGoal {
  currentAmount: number;
  remainingAmount: number;
  progressPercent: number;
  isCompleted: boolean;
  transactions: SavingsTransaction[];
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

export interface Reminder {
  id: string;
  userId: string;
  title: string;
  description: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  category: NotificationCategory;
  priority: TaskPriority;
  repeat: RepeatRule;
  repeatDays?: number[];
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  snoozeMinutes: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationSubscription {
  id: string;
  userId: string;
  endpoint: string;
  provider: 'web_push' | 'fcm';
  token?: string;
  p256dh?: string;
  auth?: string;
  deviceLabel?: string;
  createdAt: string;
}

export interface NotificationPreferences {
  userId: string;
  enabled: boolean;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: string; // HH:mm
  quietHoursEnd: string; // HH:mm
  defaultSnoozeMinutes: number;
  repeatReminder: boolean;
  categories: Record<NotificationCategory, boolean>;
  updatedAt: string;
}

export type NotificationDeliveryStatus =
  | 'scheduled'
  | 'processing'
  | 'sent'
  | 'failed'
  | 'opened'
  | 'cancelled';

export interface NotificationRecord {
  id: string;
  userId: string;
  category: NotificationCategory;
  title: string;
  body: string;
  url: string;
  scheduledFor: string; // ISO string
  status: NotificationDeliveryStatus;
  idempotencyKey: string;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  errorMessage?: string;
  sentAt?: string;
  openedAt?: string;
  createdAt: string;
  updatedAt: string;
}
