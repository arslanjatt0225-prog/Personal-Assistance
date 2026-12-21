import mongoose, { Schema } from 'mongoose';

const baseJsonOptions = {
  virtuals: true,
  versionKey: false,
  transform: (_doc: unknown, ret: Record<string, unknown>) => {
    ret.id = String(ret._id ?? ret.id ?? '');
    delete ret._id;
    return ret;
  },
};

export interface OwnerScopedOptions {
  collection: string;
}

function schemaOpts(collection: string) {
  return {
    collection,
    timestamps: true,
    toJSON: baseJsonOptions,
    toObject: baseJsonOptions,
  };
}

// 1. UserSettings (also stores single-owner profile & custom categories)
const userSettingsSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, default: 'owner' },
    name: { type: String, required: true, trim: true, maxlength: 80, default: 'Arslan Jutt' },
    email: { type: String, required: true, trim: true, maxlength: 120, default: 'arslanjatt0225@gmail.com' },
    phone: { type: String, trim: true, maxlength: 30, default: '' },
    bio: { type: String, trim: true, maxlength: 300, default: '' },
    avatarUrl: { type: String, trim: true, maxlength: 1000, default: '' },
    theme: { type: String, enum: ['light', 'dark', 'system'], default: 'light' },
    timezone: { type: String, required: true, trim: true, maxlength: 60, default: 'Asia/Karachi' },
    dateFormat: { type: String, enum: ['YYYY-MM-DD', 'DD/MM/YYYY', 'MMM D, YYYY'], default: 'MMM D, YYYY' },
    timeFormat: { type: String, enum: ['12h', '24h'], default: '12h' },
    currency: { type: String, trim: true, maxlength: 12, default: 'Rs.' },
    customIncomeCategories: { type: [String], default: [] },
    customExpenseCategories: { type: [String], default: [] },
    customTaskCategories: { type: [String], default: [] },
  },
  schemaOpts('userSettings')
);

// 2. Tasks
const taskSchema = new Schema(
  {
    ownerKey: { type: String, default: 'owner', index: true },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, trim: true, maxlength: 1000, default: '' },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/, index: true },
    startTime: { type: String, required: true, match: /^\d{2}:\d{2}$/ },
    endTime: { type: String, required: true, match: /^\d{2}:\d{2}$/ },
    category: { type: String, trim: true, maxlength: 50, default: 'General' },
    priority: { type: String, enum: ['low', 'medium', 'high', 'urgent'], default: 'medium' },
    status: { type: String, enum: ['pending', 'in_progress', 'completed', 'missed', 'cancelled'], default: 'pending', index: true },
    reminderTime: { type: String, trim: true, maxlength: 10 },
    repeat: { type: String, enum: ['once', 'daily', 'weekly', 'monthly', 'weekdays', 'custom'], default: 'once' },
    completedAt: { type: Date },
  },
  schemaOpts('tasks')
);
taskSchema.index({ ownerKey: 1, date: 1, startTime: 1 });

// 3. DailyTargets
const targetUpdateSchema = new Schema(
  {
    progress: { type: Number, required: true, min: 0, max: 100 },
    note: { type: String, trim: true, maxlength: 400, default: '' },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true, toJSON: baseJsonOptions }
);

const dailyTargetSchema = new Schema(
  {
    ownerKey: { type: String, default: 'owner', index: true },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, trim: true, maxlength: 1000, default: '' },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/, index: true },
    isMain: { type: Boolean, default: false },
    priority: { type: String, enum: ['low', 'medium', 'high', 'urgent'], default: 'high' },
    deadline: { type: String, trim: true, maxlength: 20 },
    progress: { type: Number, min: 0, max: 100, default: 0 },
    status: { type: String, enum: ['pending', 'achieved', 'not_achieved'], default: 'pending' },
    updates: { type: [targetUpdateSchema], default: [] },
  },
  schemaOpts('dailyTargets')
);
dailyTargetSchema.index({ ownerKey: 1, date: 1, isMain: -1 });

// 4. Habits
const habitSchema = new Schema(
  {
    ownerKey: { type: String, default: 'owner', index: true },
    slug: { type: String, trim: true, maxlength: 60 },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    category: {
      type: String,
      enum: ['prayer', 'sadqa', 'quran_reading', 'quran_memorization', 'daily_duas', 'dhikr', 'islamic_learning', 'custom'],
      default: 'custom',
    },
    description: { type: String, trim: true, maxlength: 300, default: '' },
    isDefault: { type: Boolean, default: false },
    reminderTime: { type: String, trim: true, maxlength: 10, default: '' },
    active: { type: Boolean, default: true },
  },
  schemaOpts('habits')
);
habitSchema.index({ ownerKey: 1, slug: 1 }, { unique: true, sparse: true });

// 5. HabitEntries
const habitEntrySchema = new Schema(
  {
    ownerKey: { type: String, default: 'owner', index: true },
    habitId: { type: Schema.Types.ObjectId, ref: 'Habit', required: true, index: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/, index: true },
    completed: { type: Boolean, required: true, default: false },
    note: { type: String, trim: true, maxlength: 400, default: '' },
  },
  schemaOpts('habitEntries')
);
habitEntrySchema.index({ habitId: 1, date: 1 }, { unique: true });

// 6. Challenges
const challengeSchema = new Schema(
  {
    ownerKey: { type: String, default: 'owner', index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 1000, default: '' },
    type: { type: String, enum: ['7-day', '21-day', 'custom'], required: true },
    durationDays: { type: Number, required: true, min: 1, max: 365 },
    startDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    endDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    category: { type: String, trim: true, maxlength: 50, default: 'Personal Growth' },
    dailyRequirements: { type: String, trim: true, maxlength: 600, default: '' },
    reminderTime: { type: String, trim: true, maxlength: 10, default: '' },
    icon: { type: String, trim: true, maxlength: 30, default: 'trophy' },
    color: { type: String, trim: true, maxlength: 30, default: '#6366f1' },
  },
  schemaOpts('challenges')
);
challengeSchema.index({ ownerKey: 1, createdAt: -1 });

// 7. ChallengeEntries (duplicate check-in per date blocked by unique index)
const challengeEntrySchema = new Schema(
  {
    ownerKey: { type: String, default: 'owner', index: true },
    challengeId: { type: Schema.Types.ObjectId, ref: 'Challenge', required: true, index: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    status: { type: String, enum: ['completed', 'missed'], required: true },
    note: { type: String, trim: true, maxlength: 500, default: '' },
    proofUrl: { type: String, trim: true, maxlength: 1000, default: '' },
  },
  schemaOpts('challengeEntries')
);
challengeEntrySchema.index({ challengeId: 1, date: 1 }, { unique: true });

// 8. SocialMediaPosts
const socialMediaPostSchema = new Schema(
  {
    ownerKey: { type: String, default: 'owner', index: true },
    platform: { type: String, enum: ['Facebook', 'Instagram', 'TikTok', 'YouTube', 'LinkedIn', 'Other'], required: true },
    customPlatform: { type: String, trim: true, maxlength: 50, default: '' },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    caption: { type: String, trim: true, maxlength: 2000, default: '' },
    contentType: { type: String, trim: true, maxlength: 50, default: 'Post' },
    scheduledDate: { type: String, match: /^\d{4}-\d{2}-\d{2}$/, default: '' },
    scheduledTime: { type: String, match: /^(\d{2}:\d{2})?$/, default: '' },
    status: { type: String, enum: ['idea', 'planned', 'scheduled', 'published', 'cancelled'], default: 'idea', index: true },
    publishedUrl: { type: String, trim: true, maxlength: 1000, default: '' },
    notes: { type: String, trim: true, maxlength: 1000, default: '' },
    publishedAt: { type: Date },
  },
  schemaOpts('socialMediaPosts')
);
socialMediaPostSchema.index({ ownerKey: 1, scheduledDate: 1 });

// 9. Receivables
const moneyFields = {
  ownerKey: { type: String, default: 'owner', index: true },
  personName: { type: String, required: true, trim: true, maxlength: 100 },
  phone: { type: String, trim: true, maxlength: 30, default: '' },
  originalAmount: { type: Number, required: true, min: 0.01, max: 1_000_000_000 },
  paidAmount: { type: Number, min: 0, default: 0 },
  remainingAmount: { type: Number, min: 0, default: 0 },
  reason: { type: String, required: true, trim: true, maxlength: 200 },
  transactionDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  dueDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/, index: true },
  notes: { type: String, trim: true, maxlength: 500, default: '' },
  idempotencyKey: { type: String, trim: true, maxlength: 100 },
};

const receivableSchema = new Schema(moneyFields, schemaOpts('receivables'));
receivableSchema.index({ ownerKey: 1, idempotencyKey: 1 }, { unique: true, sparse: true });

// 10. Payables
const payableSchema = new Schema(moneyFields, schemaOpts('payables'));
payableSchema.index({ ownerKey: 1, idempotencyKey: 1 }, { unique: true, sparse: true });

// 11. PaymentTransactions (append-only ledger)
const paymentTransactionSchema = new Schema(
  {
    ownerKey: { type: String, default: 'owner', index: true },
    recordId: { type: Schema.Types.ObjectId, required: true, index: true },
    direction: { type: String, enum: ['receivable', 'payable'], required: true },
    amount: { type: Number, required: true, min: 0.01, max: 1_000_000_000 },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    method: { type: String, trim: true, maxlength: 40, default: 'Cash' },
    note: { type: String, trim: true, maxlength: 300, default: '' },
    idempotencyKey: { type: String, trim: true, maxlength: 100 },
  },
  schemaOpts('paymentTransactions')
);
paymentTransactionSchema.index({ recordId: 1, idempotencyKey: 1 }, { unique: true, sparse: true });

// 12. Income
const financeFields = {
  ownerKey: { type: String, default: 'owner', index: true },
  amount: { type: Number, required: true, min: 0.01, max: 1_000_000_000 },
  category: { type: String, required: true, trim: true, maxlength: 50 },
  description: { type: String, required: true, trim: true, maxlength: 240 },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/, index: true },
  paymentMethod: { type: String, trim: true, maxlength: 40, default: 'Cash' },
  attachmentRef: { type: String, trim: true, maxlength: 500, default: '' },
};

const incomeSchema = new Schema(financeFields, schemaOpts('income'));
incomeSchema.index({ ownerKey: 1, date: -1 });

// 13. Expenses
const expenseSchema = new Schema(financeFields, schemaOpts('expenses'));
expenseSchema.index({ ownerKey: 1, date: -1 });

// 14. SavingsGoals
const savingsGoalSchema = new Schema(
  {
    ownerKey: { type: String, default: 'owner', index: true },
    title: { type: String, required: true, trim: true, maxlength: 100 },
    targetAmount: { type: Number, required: true, min: 0.01, max: 1_000_000_000 },
    currentAmount: { type: Number, min: 0, default: 0 },
    startDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    targetDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    icon: { type: String, trim: true, maxlength: 30, default: 'piggy-bank' },
    color: { type: String, trim: true, maxlength: 30, default: '#10b981' },
  },
  schemaOpts('savingsGoals')
);
savingsGoalSchema.index({ ownerKey: 1, createdAt: -1 });

// 15. SavingsTransactions (append-only ledger)
const savingsTransactionSchema = new Schema(
  {
    ownerKey: { type: String, default: 'owner', index: true },
    goalId: { type: Schema.Types.ObjectId, ref: 'SavingsGoal', required: true, index: true },
    type: { type: String, enum: ['deposit', 'withdrawal'], required: true },
    amount: { type: Number, required: true, min: 0.01, max: 1_000_000_000 },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    note: { type: String, trim: true, maxlength: 300, default: '' },
  },
  schemaOpts('savingsTransactions')
);
savingsTransactionSchema.index({ goalId: 1, date: -1 });

// 16. Reminders
const notifCategories = [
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
];

const reminderSchema = new Schema(
  {
    ownerKey: { type: String, default: 'owner', index: true },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/, index: true },
    time: { type: String, required: true, match: /^\d{2}:\d{2}$/ },
    category: { type: String, enum: notifCategories, default: 'custom' },
    priority: { type: String, enum: ['low', 'medium', 'high', 'urgent'], default: 'medium' },
    repeat: { type: String, enum: ['once', 'daily', 'weekly', 'monthly', 'weekdays', 'custom'], default: 'once' },
    soundEnabled: { type: Boolean, default: true },
    vibrationEnabled: { type: Boolean, default: true },
    snoozeMinutes: { type: Number, min: 1, max: 120, default: 10 },
    active: { type: Boolean, default: true, index: true },
  },
  schemaOpts('reminders')
);
reminderSchema.index({ ownerKey: 1, date: 1, time: 1 });

// 17. NotificationSettings
const notificationSettingSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, default: 'owner' },
    enabled: { type: Boolean, default: true },
    soundEnabled: { type: Boolean, default: true },
    vibrationEnabled: { type: Boolean, default: true },
    quietHoursEnabled: { type: Boolean, default: false },
    quietHoursStart: { type: String, match: /^\d{2}:\d{2}$/, default: '23:00' },
    quietHoursEnd: { type: String, match: /^\d{2}:\d{2}$/, default: '04:30' },
    defaultSnoozeMinutes: { type: Number, min: 1, max: 120, default: 10 },
    repeatReminder: { type: Boolean, default: false },
    categories: {
      type: Map,
      of: Boolean,
      default: () => ({
        task: true,
        daily_target: true,
        prayer: true,
        sadqa: true,
        quran: true,
        challenge: true,
        social_media: true,
        payment: true,
        savings: true,
        custom: true,
      }),
    },
  },
  schemaOpts('notificationSettings')
);

// 18. NotificationHistory
const notificationHistorySchema = new Schema(
  {
    ownerKey: { type: String, default: 'owner', index: true },
    reminderId: { type: Schema.Types.ObjectId, ref: 'Reminder' },
    category: { type: String, enum: notifCategories, default: 'custom' },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    body: { type: String, trim: true, maxlength: 1000, default: '' },
    url: { type: String, trim: true, maxlength: 500, default: '/' },
    scheduledFor: { type: Date, required: true, index: true },
    status: {
      type: String,
      enum: ['scheduled', 'processing', 'sent', 'failed', 'opened', 'cancelled'],
      default: 'scheduled',
      index: true,
    },
    soundEnabled: { type: Boolean, default: true },
    vibrationEnabled: { type: Boolean, default: true },
    idempotencyKey: { type: String, trim: true, maxlength: 160 },
    errorMessage: { type: String, trim: true, maxlength: 500, default: '' },
    sentAt: { type: Date },
    openedAt: { type: Date },
  },
  schemaOpts('notificationHistory')
);
notificationHistorySchema.index({ status: 1, scheduledFor: 1 });
notificationHistorySchema.index({ idempotencyKey: 1 }, { unique: true, sparse: true });

// Standard Web Push Subscriptions (replaces Firebase FCM tokens)
const pushSubscriptionSchema = new Schema(
  {
    ownerKey: { type: String, default: 'owner', index: true },
    endpoint: { type: String, required: true, unique: true, maxlength: 1000 },
    keys: {
      p256dh: { type: String, required: true, maxlength: 300 },
      auth: { type: String, required: true, maxlength: 200 },
    },
    deviceName: { type: String, trim: true, maxlength: 80, default: 'Browser Device' },
    userAgent: { type: String, trim: true, maxlength: 240, default: '' },
  },
  schemaOpts('pushSubscriptions')
);

// 19. Users (real multi-user authentication with salted scrypt password hashes)
const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 120, index: true },
    passwordHash: { type: String, required: true, select: false },
    phone: { type: String, trim: true, maxlength: 30, default: '' },
    bio: { type: String, trim: true, maxlength: 300, default: '' },
    avatarUrl: { type: String, trim: true, maxlength: 1000, default: '' },
    role: { type: String, enum: ['user', 'owner'], default: 'user' },
    lastLoginAt: { type: Date },
  },
  {
    collection: 'users',
    timestamps: true,
    toJSON: {
      virtuals: true,
      versionKey: false,
      transform: (_doc: unknown, ret: Record<string, unknown>) => {
        ret.id = String(ret._id ?? ret.id ?? '');
        delete ret._id;
        delete ret.passwordHash;
        return ret;
      },
    },
  }
);

// 20. AuthSessions (stores SHA-256 hash of opaque session token; TTL index auto-cleans expired sessions)
const authSessionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true, index: true },
    rememberMe: { type: Boolean, default: false },
    expiresAt: { type: Date, required: true },
    userAgent: { type: String, trim: true, maxlength: 240, default: '' },
  },
  schemaOpts('authSessions')
);
authSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

// 21. PasswordResetTokens (single-use SHA-256 hashed reset token with 1h expiry)
const passwordResetTokenSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true, index: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date },
  },
  schemaOpts('passwordResetTokens')
);
passwordResetTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

function getModel<T>(name: string, schema: Schema<T>) {
  return (mongoose.models[name] as mongoose.Model<T>) || mongoose.model<T>(name, schema);
}

export const UserModel = getModel('User', userSchema);
export const AuthSessionModel = getModel('AuthSession', authSessionSchema);
export const PasswordResetTokenModel = getModel('PasswordResetToken', passwordResetTokenSchema);
export const UserSettingModel = getModel('UserSetting', userSettingsSchema);
export const TaskModel = getModel('Task', taskSchema);
export const DailyTargetModel = getModel('DailyTarget', dailyTargetSchema);
export const HabitModel = getModel('Habit', habitSchema);
export const HabitEntryModel = getModel('HabitEntry', habitEntrySchema);
export const ChallengeModel = getModel('Challenge', challengeSchema);
export const ChallengeEntryModel = getModel('ChallengeEntry', challengeEntrySchema);
export const SocialMediaPostModel = getModel('SocialMediaPost', socialMediaPostSchema);
export const ReceivableModel = getModel('Receivable', receivableSchema);
export const PayableModel = getModel('Payable', payableSchema);
export const PaymentTransactionModel = getModel('PaymentTransaction', paymentTransactionSchema);
export const IncomeModel = getModel('Income', incomeSchema);
export const ExpenseModel = getModel('Expense', expenseSchema);
export const SavingsGoalModel = getModel('SavingsGoal', savingsGoalSchema);
export const SavingsTransactionModel = getModel('SavingsTransaction', savingsTransactionSchema);
export const ReminderModel = getModel('Reminder', reminderSchema);
export const NotificationSettingModel = getModel('NotificationSetting', notificationSettingSchema);
export const NotificationHistoryModel = getModel('NotificationHistory', notificationHistorySchema);
export const PushSubscriptionModel = getModel('PushSubscription', pushSubscriptionSchema);
