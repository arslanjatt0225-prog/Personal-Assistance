import mongoose from 'mongoose';
import { z } from 'zod';

export class AppError extends Error {
  statusCode: number;
  code?: string;
  constructor(statusCode: number, message: string, code?: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function assertValidObjectId(id: string, label = 'ID'): string {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(400, `Invalid ${label}.`, 'INVALID_ID');
  }
  return id;
}

export function sanitizeExternalUrl(url: string | undefined | null): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
    return '';
  } catch {
    return '';
  }
}

export function sanitizeNotificationUrl(rawUrl: string | undefined | null): string {
  if (!rawUrl) return '/';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '/';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
  } catch {
    // invalid URL
  }
  return '/';
}

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format.');
const hhmm = z.string().regex(/^\d{2}:\d{2}$/, 'Time must use HH:MM format.');
const optionalHhmm = z.union([hhmm, z.literal('')]).optional().transform((v) => v || undefined);
const positiveMoney = z.number().finite().positive('Amount must be greater than 0.').max(1_000_000_000);
const notifCategory = z.enum([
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

export const taskCreateSchema = z
  .object({
    title: z.string().trim().min(1).max(140),
    description: z.string().trim().max(1000).optional().default(''),
    date: isoDate,
    startTime: hhmm,
    endTime: hhmm,
    category: z.string().trim().min(1).max(50).optional().default('General'),
    priority: z.enum(['low', 'medium', 'high', 'urgent']).optional().default('medium'),
    status: z.enum(['pending', 'in_progress', 'completed', 'missed', 'cancelled']).optional().default('pending'),
    reminderTime: optionalHhmm,
    repeat: z.enum(['once', 'daily', 'weekly', 'monthly', 'weekdays', 'custom']).optional().default('once'),
  })
  .refine((v) => v.endTime > v.startTime, { message: 'End time must be after start time.' });

export const taskUpdateSchema = z
  .object({
    title: z.string().trim().min(1).max(140).optional(),
    description: z.string().trim().max(1000).optional(),
    date: isoDate.optional(),
    startTime: hhmm.optional(),
    endTime: hhmm.optional(),
    category: z.string().trim().min(1).max(50).optional(),
    priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
    status: z.enum(['pending', 'in_progress', 'completed', 'missed', 'cancelled']).optional(),
    reminderTime: optionalHhmm,
    repeat: z.enum(['once', 'daily', 'weekly', 'monthly', 'weekdays', 'custom']).optional(),
  })
  .refine((v) => !(v.startTime && v.endTime && v.endTime <= v.startTime), {
    message: 'End time must be after start time.',
  });

export const targetCreateSchema = z.object({
  title: z.string().trim().min(1).max(140),
  description: z.string().trim().max(1000).optional().default(''),
  date: isoDate,
  isMain: z.boolean().optional().default(false),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional().default('high'),
  deadline: z.string().trim().max(20).optional(),
  progress: z.number().min(0).max(100).optional().default(0),
});

export const targetUpdateSchema = z.object({
  title: z.string().trim().min(1).max(140).optional(),
  description: z.string().trim().max(1000).optional(),
  isMain: z.boolean().optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  status: z.enum(['pending', 'achieved', 'not_achieved']).optional(),
  progress: z.number().min(0).max(100).optional(),
  note: z.string().trim().max(400).optional(),
});

export const habitCreateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  category: z
    .enum(['prayer', 'sadqa', 'quran_reading', 'quran_memorization', 'daily_duas', 'dhikr', 'islamic_learning', 'custom'])
    .optional()
    .default('custom'),
  description: z.string().trim().max(300).optional().default(''),
  reminderTime: z.string().trim().max(10).optional().default(''),
});

export const habitLogSchema = z.object({
  date: isoDate,
  completed: z.boolean(),
  note: z.string().trim().max(400).optional().default(''),
});

export const challengeCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).optional().default(''),
  type: z.enum(['7-day', '21-day', 'custom']),
  durationDays: z.number().int().min(1).max(365).optional(),
  startDate: isoDate,
  category: z.string().trim().max(50).optional().default('Personal Growth'),
  dailyRequirements: z.string().trim().max(600).optional().default(''),
  reminderTime: z.string().trim().max(10).optional().default(''),
  icon: z.string().trim().max(30).optional().default('trophy'),
  color: z.string().trim().max(30).optional().default('#6366f1'),
});

export const challengeCheckInSchema = z.object({
  date: isoDate,
  status: z.enum(['completed', 'missed']),
  note: z.string().trim().max(500).optional().default(''),
  proofUrl: z.string().trim().max(1000).optional().default(''),
});

export const socialPostCreateSchema = z.object({
  platform: z.enum(['Facebook', 'Instagram', 'TikTok', 'YouTube', 'LinkedIn', 'Other']),
  customPlatform: z.string().trim().max(50).optional().default(''),
  title: z.string().trim().min(1).max(140),
  caption: z.string().trim().max(2000).optional().default(''),
  contentType: z.string().trim().max(50).optional().default('Post'),
  scheduledDate: z.union([isoDate, z.literal('')]).optional().default(''),
  scheduledTime: z.union([hhmm, z.literal('')]).optional().default(''),
  status: z.enum(['idea', 'planned', 'scheduled', 'published', 'cancelled']).optional().default('idea'),
  publishedUrl: z.string().trim().max(1000).optional().default(''),
  notes: z.string().trim().max(1000).optional().default(''),
});

export const socialPostUpdateSchema = socialPostCreateSchema.partial();

export const moneyCreateSchema = z.object({
  direction: z.enum(['receivable', 'payable']),
  personName: z.string().trim().min(1).max(100),
  phone: z.string().trim().max(30).optional().default(''),
  originalAmount: positiveMoney,
  reason: z.string().trim().min(1).max(200),
  transactionDate: isoDate,
  dueDate: isoDate,
  notes: z.string().trim().max(500).optional().default(''),
  idempotencyKey: z.string().trim().max(100).optional(),
});

export const moneyPaymentSchema = z.object({
  amount: positiveMoney,
  date: isoDate,
  method: z.string().trim().max(40).optional().default('Cash'),
  note: z.string().trim().max(300).optional().default(''),
  idempotencyKey: z.string().trim().max(100).optional(),
});

export const financeCreateSchema = z.object({
  type: z.enum(['income', 'expense']),
  amount: positiveMoney,
  category: z.string().trim().min(1).max(50),
  description: z.string().trim().min(1).max(240),
  date: isoDate,
  paymentMethod: z.string().trim().max(40).optional().default('Cash'),
  attachmentRef: z.string().trim().max(500).optional().default(''),
});

export const savingsGoalCreateSchema = z.object({
  title: z.string().trim().min(1).max(100),
  targetAmount: positiveMoney,
  startDate: isoDate,
  targetDate: isoDate,
  description: z.string().trim().max(500).optional().default(''),
  icon: z.string().trim().max(30).optional().default('piggy-bank'),
  color: z.string().trim().max(30).optional().default('#10b981'),
});

export const savingsTxSchema = z.object({
  type: z.enum(['deposit', 'withdrawal']),
  amount: positiveMoney,
  date: isoDate,
  note: z.string().trim().max(300).optional().default(''),
});

export const reminderCreateSchema = z.object({
  title: z.string().trim().min(1).max(140),
  description: z.string().trim().max(500).optional().default(''),
  date: isoDate,
  time: hhmm,
  category: notifCategory.optional().default('custom'),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional().default('medium'),
  repeat: z.enum(['once', 'daily', 'weekly', 'monthly', 'weekdays', 'custom']).optional().default('once'),
  soundEnabled: z.boolean().optional().default(true),
  vibrationEnabled: z.boolean().optional().default(true),
  snoozeMinutes: z.number().int().min(1).max(120).optional().default(10),
  active: z.boolean().optional().default(true),
});

export const notificationPrefsSchema = z.object({
  enabled: z.boolean().optional(),
  soundEnabled: z.boolean().optional(),
  vibrationEnabled: z.boolean().optional(),
  quietHoursEnabled: z.boolean().optional(),
  quietHoursStart: hhmm.optional(),
  quietHoursEnd: hhmm.optional(),
  defaultSnoozeMinutes: z.number().int().min(1).max(120).optional(),
  repeatReminder: z.boolean().optional(),
  categories: z.record(notifCategory, z.boolean()).optional(),
});

export const pushSubscriptionSchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({
    p256dh: z.string().min(10).max(300),
    auth: z.string().min(6).max(200),
  }),
  deviceName: z.string().trim().max(80).optional().default('Browser Device'),
  userAgent: z.string().trim().max(240).optional().default(''),
});

export const settingsUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  email: z.string().trim().email().max(120).optional(),
  phone: z.string().trim().max(30).optional(),
  bio: z.string().trim().max(300).optional(),
  avatarUrl: z.string().trim().max(1000).optional(),
  theme: z.enum(['light', 'dark', 'system']).optional(),
  timezone: z.string().trim().min(2).max(60).optional(),
  dateFormat: z.enum(['YYYY-MM-DD', 'DD/MM/YYYY', 'MMM D, YYYY']).optional(),
  timeFormat: z.enum(['12h', '24h']).optional(),
  currency: z.string().trim().min(1).max(12).optional(),
  customIncomeCategories: z.array(z.string().trim().min(1).max(40)).max(40).optional(),
  customExpenseCategories: z.array(z.string().trim().min(1).max(40)).max(40).optional(),
  customTaskCategories: z.array(z.string().trim().min(1).max(40)).max(40).optional(),
});

export function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new AppError(400, first?.message || 'Invalid request payload.', 'VALIDATION_ERROR');
  }
  return result.data;
}
