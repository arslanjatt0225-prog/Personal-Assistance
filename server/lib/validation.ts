import { z } from 'zod';

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, message: string, code = 'APP_ERROR') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format');
export const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm 24-hour time format');

export const safeUrlSchema = z
  .string()
  .trim()
  .optional()
  .refine(
    (val) => {
      if (!val) return true;
      try {
        const u = new URL(val);
        return u.protocol === 'https:' || u.protocol === 'http:';
      } catch {
        return false;
      }
    },
    { message: 'URL must start with https:// or http://' }
  );

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Enter a valid email address').max(120),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  timezone: z.string().trim().min(2).max(60).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(10, 'Invalid reset token'),
  newPassword: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  phone: z.string().trim().max(30).optional(),
  bio: z.string().trim().max(300).optional(),
  avatarUrl: safeUrlSchema,
});

export const settingsSchema = z.object({
  theme: z.enum(['light', 'dark', 'system']).optional(),
  timezone: z.string().trim().min(2).max(60).optional(),
  dateFormat: z.enum(['YYYY-MM-DD', 'DD/MM/YYYY', 'MMM D, YYYY']).optional(),
  timeFormat: z.enum(['12h', '24h']).optional(),
  currency: z.string().trim().min(1).max(10).optional(),
});

export const taskCreateSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(140),
  description: z.string().trim().max(1000).default(''),
  date: dateSchema,
  startTime: timeSchema,
  endTime: timeSchema,
  category: z.string().trim().min(1).max(40).default('General'),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  status: z.enum(['pending', 'in_progress', 'completed', 'missed', 'cancelled']).default('pending'),
  reminderTime: timeSchema.optional().or(z.literal('')),
  repeat: z.enum(['once', 'daily', 'weekly', 'monthly', 'weekdays', 'custom']).default('once'),
  repeatDays: z.array(z.number().int().min(0).max(6)).optional(),
});

export const taskUpdateSchema = taskCreateSchema.partial();

export const targetCreateSchema = z.object({
  title: z.string().trim().min(1, 'Target title is required').max(140),
  description: z.string().trim().max(1000).default(''),
  date: dateSchema,
  isMain: z.boolean().default(false),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('high'),
  deadline: timeSchema.optional().or(z.literal('')),
  progress: z.number().min(0).max(100).default(0),
});

export const targetProgressSchema = z.object({
  progress: z.number().min(0).max(100),
  note: z.string().trim().max(300).default(''),
  status: z.enum(['pending', 'achieved', 'not_achieved']).optional(),
});

export const habitCreateSchema = z.object({
  name: z.string().trim().min(1, 'Habit name is required').max(80),
  category: z.enum([
    'prayer',
    'sadqa',
    'quran_reading',
    'quran_memorization',
    'daily_duas',
    'dhikr',
    'islamic_learning',
    'custom',
  ]).default('custom'),
  description: z.string().trim().max(400).optional(),
  reminderTime: timeSchema.optional().or(z.literal('')),
  targetPerDay: z.number().int().min(1).max(100).optional(),
});

export const habitLogSchema = z.object({
  date: dateSchema,
  completed: z.boolean(),
  note: z.string().trim().max(400).optional(),
});

export const challengeCreateSchema = z.object({
  name: z.string().trim().min(1, 'Challenge name is required').max(120),
  description: z.string().trim().max(1000).default(''),
  type: z.enum(['7-day', '21-day', 'custom']).default('7-day'),
  durationDays: z.number().int().min(1).max(365).default(7),
  startDate: dateSchema,
  category: z.string().trim().min(1).max(50).default('Discipline'),
  dailyRequirements: z.string().trim().max(500).default(''),
  reminderTime: timeSchema.optional().or(z.literal('')),
  icon: z.string().trim().max(30).default('trophy'),
  color: z.string().trim().max(30).default('violet'),
});

export const challengeCheckInSchema = z.object({
  date: dateSchema,
  status: z.enum(['completed', 'missed']),
  note: z.string().trim().max(500).optional(),
  proofUrl: safeUrlSchema,
});

export const socialPostCreateSchema = z.object({
  platform: z.enum(['Facebook', 'Instagram', 'TikTok', 'YouTube', 'LinkedIn', 'Other']),
  customPlatform: z.string().trim().max(40).optional(),
  title: z.string().trim().min(1, 'Post title is required').max(140),
  caption: z.string().trim().max(2200).default(''),
  contentType: z.string().trim().min(1).max(40).default('Post'),
  scheduledDate: dateSchema,
  scheduledTime: timeSchema.default('12:00'),
  status: z.enum(['idea', 'planned', 'scheduled', 'published', 'cancelled']).default('planned'),
  publishedUrl: safeUrlSchema,
  notes: z.string().trim().max(500).optional(),
});

export const socialPostUpdateSchema = socialPostCreateSchema.partial();

export const moneyRecordCreateSchema = z.object({
  direction: z.enum(['receivable', 'payable']),
  personName: z.string().trim().min(1, 'Person name is required').max(100),
  phone: z.string().trim().max(30).optional(),
  originalAmount: z.number().positive('Amount must be greater than zero').max(1_000_000_000),
  reason: z.string().trim().min(1, 'Reason is required').max(200),
  transactionDate: dateSchema,
  dueDate: dateSchema,
  notes: z.string().trim().max(500).optional(),
  idempotencyKey: z.string().trim().max(120).optional(),
});

export const moneyPaymentCreateSchema = z.object({
  amount: z.number().positive('Payment amount must be greater than zero').max(1_000_000_000),
  date: dateSchema,
  method: z.string().trim().min(1).max(40).default('Cash'),
  note: z.string().trim().max(300).optional(),
  idempotencyKey: z.string().trim().max(120).optional(),
});

export const financeCreateSchema = z.object({
  type: z.enum(['income', 'expense']),
  amount: z.number().positive('Amount must be greater than zero').max(1_000_000_000),
  category: z.string().trim().min(1, 'Category is required').max(50),
  description: z.string().trim().min(1, 'Description is required').max(240),
  date: dateSchema,
  paymentMethod: z.string().trim().min(1).max(40).default('Cash'),
  attachmentRef: z.string().trim().max(240).optional(),
  idempotencyKey: z.string().trim().max(120).optional(),
});

export const savingsGoalCreateSchema = z.object({
  title: z.string().trim().min(1, 'Goal title is required').max(100),
  targetAmount: z.number().positive('Target amount must be greater than zero').max(1_000_000_000),
  startDate: dateSchema,
  targetDate: dateSchema,
  description: z.string().trim().max(500).default(''),
  icon: z.string().trim().max(30).default('piggy-bank'),
  color: z.string().trim().max(30).default('emerald'),
});

export const savingsTxCreateSchema = z.object({
  type: z.enum(['deposit', 'withdrawal']),
  amount: z.number().positive('Amount must be greater than zero').max(1_000_000_000),
  date: dateSchema,
  note: z.string().trim().max(300).optional(),
  idempotencyKey: z.string().trim().max(120).optional(),
});

export const notificationCategoryEnum = z.enum([
  'task',
  'daily_target',
  'prayer',
  'sadqa',
  'quran',
  'challenge',
  'social_media',
  'payment',
  'savings',
  'custom',
]);

export const reminderCreateSchema = z.object({
  title: z.string().trim().min(1, 'Reminder title is required').max(140),
  description: z.string().trim().max(500).default(''),
  date: dateSchema,
  time: timeSchema,
  category: notificationCategoryEnum.default('custom'),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  repeat: z.enum(['once', 'daily', 'weekly', 'monthly', 'weekdays', 'custom']).default('once'),
  repeatDays: z.array(z.number().int().min(0).max(6)).optional(),
  soundEnabled: z.boolean().default(true),
  vibrationEnabled: z.boolean().default(true),
  snoozeMinutes: z.number().int().min(1).max(120).default(10),
  active: z.boolean().default(true),
});

export const notificationPrefsSchema = z.object({
  enabled: z.boolean().optional(),
  soundEnabled: z.boolean().optional(),
  vibrationEnabled: z.boolean().optional(),
  quietHoursEnabled: z.boolean().optional(),
  quietHoursStart: timeSchema.optional(),
  quietHoursEnd: timeSchema.optional(),
  defaultSnoozeMinutes: z.number().int().min(1).max(120).optional(),
  repeatReminder: z.boolean().optional(),
  categories: z.record(notificationCategoryEnum, z.boolean()).optional(),
});

export const subscriptionSchema = z.object({
  endpoint: z.string().trim().min(10).max(1000),
  provider: z.enum(['web_push', 'fcm']).default('web_push'),
  token: z.string().trim().max(500).optional(),
  p256dh: z.string().trim().max(500).optional(),
  auth: z.string().trim().max(500).optional(),
  deviceLabel: z.string().trim().max(120).optional(),
});
