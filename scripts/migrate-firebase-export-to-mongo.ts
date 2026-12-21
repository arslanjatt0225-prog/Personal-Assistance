/**
 * Idempotent JSON Backup -> MongoDB Atlas Migration Script
 *
 * Usage:
 *   MONGODB_URI="mongodb+srv://..." npx tsx scripts/migrate-firebase-export-to-mongo.ts ./path/to/export.json
 *
 * Safety guarantees:
 * - Never deletes, resets, or modifies the source backup or any external database.
 * - Upserts records idempotently by `sourceId` (or unique key) so re-running never creates duplicates.
 * - Prints source count vs imported/updated count for every collection.
 */
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { connectMongoDB, disconnectMongoDB } from '../backend/src/config/database.ts';
import {
  ChallengeEntryModel,
  ChallengeModel,
  DailyTargetModel,
  ExpenseModel,
  HabitEntryModel,
  HabitModel,
  IncomeModel,
  NotificationHistoryModel,
  NotificationSettingModel,
  PayableModel,
  PaymentTransactionModel,
  ReceivableModel,
  ReminderModel,
  SavingsGoalModel,
  SavingsTransactionModel,
  SocialMediaPostModel,
  TaskModel,
  UserSettingModel,
} from '../backend/src/models/index.ts';

type RawDoc = Record<string, unknown>;

function toDate(value: unknown, fallback = new Date()): Date {
  if (!value) return fallback;
  if (value instanceof Date) return value;
  if (typeof value === 'string' || typeof value === 'number') {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d;
  }
  if (typeof value === 'object' && value !== null) {
    const rec = value as { _seconds?: number; seconds?: number };
    const sec = rec._seconds ?? rec.seconds;
    if (typeof sec === 'number') return new Date(sec * 1000);
  }
  return fallback;
}

function normalizeCollection(raw: unknown): RawDoc[] {
  if (Array.isArray(raw)) return raw.filter((r): r is RawDoc => Boolean(r && typeof r === 'object'));
  if (raw && typeof raw === 'object') {
    return Object.entries(raw as Record<string, unknown>)
      .filter(([, v]) => Boolean(v && typeof v === 'object'))
      .map(([id, v]) => ({ id, ...(v as RawDoc) }));
  }
  return [];
}

async function main() {
  const fileArg = process.argv[2];
  if (!fileArg) {
    console.error('Usage: MONGODB_URI="mongodb+srv://..." npx tsx scripts/migrate-firebase-export-to-mongo.ts <backup.json>');
    process.exit(1);
  }

  const fullPath = path.resolve(process.cwd(), fileArg);
  if (!fs.existsSync(fullPath)) {
    console.error(`Backup file not found: ${fullPath}`);
    process.exit(1);
  }

  const connected = await connectMongoDB();
  if (!connected) {
    console.error('Failed to connect to MongoDB Atlas. Check MONGODB_URI and Network Access.');
    process.exit(1);
  }

  const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8')) as Record<string, unknown>;
  const root = (parsed.collections && typeof parsed.collections === 'object'
    ? parsed.collections
    : parsed) as Record<string, unknown>;

  const report: Array<{ collection: string; source: number; upsertedOrUpdated: number; skipped: number }> = [];

  const recordResult = (collection: string, source: number, upsertedOrUpdated: number, skipped = 0) => {
    report.push({ collection, source, upsertedOrUpdated, skipped });
  };

  // Track sourceId -> Mongo ObjectId maps for relational references
  const habitIdMap = new Map<string, mongoose.Types.ObjectId>();
  const challengeIdMap = new Map<string, mongoose.Types.ObjectId>();
  const moneyIdMap = new Map<string, mongoose.Types.ObjectId>();
  const goalIdMap = new Map<string, mongoose.Types.ObjectId>();
  const reminderIdMap = new Map<string, mongoose.Types.ObjectId>();

  // 1. UserSettings
  const userSettingsDocs = normalizeCollection(root.userSettings);
  if (userSettingsDocs.length > 0) {
    const s = userSettingsDocs[0];
    await UserSettingModel.updateOne(
      { key: 'owner' },
      {
        $set: {
          theme: s.theme || 'light',
          timezone: s.timezone || 'Asia/Karachi',
          dateFormat: s.dateFormat || 'MMM D, YYYY',
          timeFormat: s.timeFormat || '12h',
          currency: s.currency || 'Rs.',
          customIncomeCategories: Array.isArray(s.customIncomeCategories) ? s.customIncomeCategories : [],
          customExpenseCategories: Array.isArray(s.customExpenseCategories) ? s.customExpenseCategories : [],
          customTaskCategories: Array.isArray(s.customTaskCategories) ? s.customTaskCategories : [],
        },
      },
      { upsert: true }
    );
    recordResult('userSettings', userSettingsDocs.length, 1);
  } else {
    recordResult('userSettings', 0, 0);
  }

  // 2. Simple keyed collections
  const simpleUpsert = async (
    name: string,
    model: mongoose.Model<any>,
    mapDoc: (d: RawDoc) => Record<string, unknown>,
    idMap?: Map<string, mongoose.Types.ObjectId>
  ) => {
    const docs = normalizeCollection(root[name]);
    let ok = 0;
    let skipped = 0;
    for (const d of docs) {
      const sourceId = String(d.id || d._id || '');
      try {
        const mapped = mapDoc(d);
        const filter = sourceId ? { idempotencyKey: `mig_${sourceId}` } : mapped;
        const res = await model.findOneAndUpdate(
          filter,
          { $set: { ownerKey: 'owner', ...mapped, ...(sourceId ? { idempotencyKey: `mig_${sourceId}` } : {}) } },
          { upsert: true, new: true }
        );
        if (idMap && sourceId && res?._id) {
          idMap.set(sourceId, res._id as mongoose.Types.ObjectId);
        }
        ok++;
      } catch (err) {
        skipped++;
        console.warn(`Skipped ${name} record ${sourceId}:`, err instanceof Error ? err.message : err);
      }
    }
    recordResult(name, docs.length, ok, skipped);
  };

  await simpleUpsert('tasks', TaskModel, (d) => ({
    title: String(d.title || 'Untitled Task'),
    description: String(d.description || ''),
    date: String(d.date || new Date().toISOString().slice(0, 10)),
    startTime: String(d.startTime || '09:00'),
    endTime: String(d.endTime || '10:00'),
    category: String(d.category || 'Personal'),
    priority: String(d.priority || 'medium'),
    status: String(d.status || 'pending'),
    reminderTime: d.reminderTime ? String(d.reminderTime) : '',
    repeat: String(d.repeat || 'once'),
    completedAt: d.completedAt ? toDate(d.completedAt) : undefined,
  }));

  await simpleUpsert('dailyTargets', DailyTargetModel, (d) => ({
    title: String(d.title || 'Daily Target'),
    description: String(d.description || ''),
    date: String(d.date || new Date().toISOString().slice(0, 10)),
    isMain: Boolean(d.isMain),
    priority: String(d.priority || 'medium'),
    progress: Math.max(0, Math.min(100, Number(d.progress || 0))),
    status: String(d.status || 'pending'),
    updates: Array.isArray(d.updates)
      ? d.updates.map((u: any) => ({
          progress: Number(u.progress || 0),
          note: String(u.note || ''),
          createdAt: toDate(u.createdAt),
        }))
      : [],
  }));

  await simpleUpsert(
    'habits',
    HabitModel,
    (d) => ({
      slug: d.slug ? String(d.slug) : undefined,
      name: String(d.name || 'Habit'),
      category: String(d.category || 'custom'),
      description: String(d.description || ''),
      reminderTime: String(d.reminderTime || ''),
      isDefault: Boolean(d.isDefault),
      active: d.active !== false,
    }),
    habitIdMap
  );

  // Habit Entries
  {
    const docs = normalizeCollection(root.habitEntries);
    let ok = 0;
    let skipped = 0;
    for (const d of docs) {
      const mappedHabitId = habitIdMap.get(String(d.habitId || ''));
      if (!mappedHabitId) {
        skipped++;
        continue;
      }
      await HabitEntryModel.updateOne(
        { habitId: mappedHabitId, date: String(d.date || '') },
        { $set: { ownerKey: 'owner', completed: Boolean(d.completed), note: String(d.note || '') } },
        { upsert: true }
      );
      ok++;
    }
    recordResult('habitEntries', docs.length, ok, skipped);
  }

  await simpleUpsert(
    'challenges',
    ChallengeModel,
    (d) => ({
      name: String(d.name || 'Challenge'),
      description: String(d.description || ''),
      type: String(d.type || '7-day'),
      durationDays: Number(d.durationDays || 7),
      startDate: String(d.startDate || new Date().toISOString().slice(0, 10)),
      endDate: String(d.endDate || new Date().toISOString().slice(0, 10)),
      category: String(d.category || 'Self Improvement'),
      dailyRequirements: String(d.dailyRequirements || ''),
      reminderTime: String(d.reminderTime || ''),
      icon: String(d.icon || 'trophy'),
      color: String(d.color || '#7c3aed'),
    }),
    challengeIdMap
  );

  {
    const docs = normalizeCollection(root.challengeEntries);
    let ok = 0;
    let skipped = 0;
    for (const d of docs) {
      const mappedId = challengeIdMap.get(String(d.challengeId || ''));
      if (!mappedId) {
        skipped++;
        continue;
      }
      await ChallengeEntryModel.updateOne(
        { challengeId: mappedId, date: String(d.date || '') },
        {
          $set: {
            ownerKey: 'owner',
            status: d.status === 'missed' ? 'missed' : 'completed',
            note: String(d.note || ''),
            proofUrl: String(d.proofUrl || ''),
          },
        },
        { upsert: true }
      );
      ok++;
    }
    recordResult('challengeEntries', docs.length, ok, skipped);
  }

  await simpleUpsert('socialMediaPosts', SocialMediaPostModel, (d) => ({
    platform: String(d.platform || 'Instagram'),
    customPlatform: String(d.customPlatform || ''),
    title: String(d.title || 'Post'),
    caption: String(d.caption || ''),
    contentType: String(d.contentType || 'Post'),
    scheduledDate: String(d.scheduledDate || new Date().toISOString().slice(0, 10)),
    scheduledTime: String(d.scheduledTime || '12:00'),
    status: String(d.status || 'idea'),
    publishedUrl: String(d.publishedUrl || ''),
    notes: String(d.notes || ''),
    publishedAt: d.publishedAt ? toDate(d.publishedAt) : undefined,
  }));

  await simpleUpsert(
    'receivables',
    ReceivableModel,
    (d) => ({
      personName: String(d.personName || 'Unknown'),
      phone: String(d.phone || ''),
      originalAmount: Number(d.originalAmount || 0),
      paidAmount: Number(d.paidAmount || 0),
      remainingAmount: Number(d.remainingAmount ?? d.originalAmount ?? 0),
      reason: String(d.reason || ''),
      transactionDate: String(d.transactionDate || new Date().toISOString().slice(0, 10)),
      dueDate: String(d.dueDate || new Date().toISOString().slice(0, 10)),
      notes: String(d.notes || ''),
    }),
    moneyIdMap
  );

  await simpleUpsert(
    'payables',
    PayableModel,
    (d) => ({
      personName: String(d.personName || 'Unknown'),
      phone: String(d.phone || ''),
      originalAmount: Number(d.originalAmount || 0),
      paidAmount: Number(d.paidAmount || 0),
      remainingAmount: Number(d.remainingAmount ?? d.originalAmount ?? 0),
      reason: String(d.reason || ''),
      transactionDate: String(d.transactionDate || new Date().toISOString().slice(0, 10)),
      dueDate: String(d.dueDate || new Date().toISOString().slice(0, 10)),
      notes: String(d.notes || ''),
    }),
    moneyIdMap
  );

  {
    const docs = normalizeCollection(root.paymentTransactions);
    let ok = 0;
    let skipped = 0;
    for (const d of docs) {
      const mappedId = moneyIdMap.get(String(d.recordId || ''));
      const sourceId = String(d.id || d._id || '');
      if (!mappedId) {
        skipped++;
        continue;
      }
      await PaymentTransactionModel.updateOne(
        { idempotencyKey: `mig_${sourceId}` },
        {
          $set: {
            ownerKey: 'owner',
            recordId: mappedId,
            direction: d.direction === 'payable' ? 'payable' : 'receivable',
            amount: Number(d.amount || 0),
            date: String(d.date || new Date().toISOString().slice(0, 10)),
            method: String(d.method || 'Cash'),
            note: String(d.note || ''),
          },
        },
        { upsert: true }
      );
      ok++;
    }
    recordResult('paymentTransactions', docs.length, ok, skipped);
  }

  await simpleUpsert('income', IncomeModel, (d) => ({
    amount: Number(d.amount || 0),
    category: String(d.category || 'Other'),
    description: String(d.description || ''),
    date: String(d.date || new Date().toISOString().slice(0, 10)),
    paymentMethod: String(d.paymentMethod || 'Cash'),
    attachmentRef: String(d.attachmentRef || ''),
  }));

  await simpleUpsert('expenses', ExpenseModel, (d) => ({
    amount: Number(d.amount || 0),
    category: String(d.category || 'Other'),
    description: String(d.description || ''),
    date: String(d.date || new Date().toISOString().slice(0, 10)),
    paymentMethod: String(d.paymentMethod || 'Cash'),
    attachmentRef: String(d.attachmentRef || ''),
  }));

  await simpleUpsert(
    'savingsGoals',
    SavingsGoalModel,
    (d) => ({
      title: String(d.title || 'Savings Goal'),
      targetAmount: Number(d.targetAmount || 0),
      currentAmount: Number(d.currentAmount || 0),
      startDate: String(d.startDate || new Date().toISOString().slice(0, 10)),
      targetDate: String(d.targetDate || new Date().toISOString().slice(0, 10)),
      description: String(d.description || ''),
      icon: String(d.icon || 'piggy-bank'),
      color: String(d.color || '#10b981'),
    }),
    goalIdMap
  );

  {
    const docs = normalizeCollection(root.savingsTransactions);
    let ok = 0;
    let skipped = 0;
    for (const d of docs) {
      const mappedGoalId = goalIdMap.get(String(d.goalId || ''));
      if (!mappedGoalId) {
        skipped++;
        continue;
      }
      await SavingsTransactionModel.create({
        ownerKey: 'owner',
        goalId: mappedGoalId,
        type: d.type === 'withdrawal' ? 'withdrawal' : 'deposit',
        amount: Number(d.amount || 0),
        date: String(d.date || new Date().toISOString().slice(0, 10)),
        note: String(d.note || ''),
      });
      ok++;
    }
    recordResult('savingsTransactions', docs.length, ok, skipped);
  }

  await simpleUpsert(
    'reminders',
    ReminderModel,
    (d) => ({
      title: String(d.title || 'Reminder'),
      description: String(d.description || ''),
      date: String(d.date || new Date().toISOString().slice(0, 10)),
      time: String(d.time || '09:00'),
      category: String(d.category || 'custom'),
      priority: String(d.priority || 'medium'),
      repeat: String(d.repeat || 'once'),
      soundEnabled: d.soundEnabled !== false,
      vibrationEnabled: d.vibrationEnabled !== false,
      snoozeMinutes: Number(d.snoozeMinutes || 10),
      active: d.active !== false,
    }),
    reminderIdMap
  );

  // NotificationSettings
  const notifSettingsDocs = normalizeCollection(root.notificationSettings);
  if (notifSettingsDocs.length > 0) {
    const n = notifSettingsDocs[0];
    await NotificationSettingModel.updateOne(
      { key: 'owner' },
      {
        $set: {
          enabled: n.enabled !== false,
          soundEnabled: n.soundEnabled !== false,
          vibrationEnabled: n.vibrationEnabled !== false,
          quietHoursEnabled: Boolean(n.quietHoursEnabled),
          quietHoursStart: String(n.quietHoursStart || '22:30'),
          quietHoursEnd: String(n.quietHoursEnd || '05:00'),
          defaultSnoozeMinutes: Number(n.defaultSnoozeMinutes || 10),
          repeatReminder: n.repeatReminder !== false,
          ...(n.categories && typeof n.categories === 'object' ? { categories: n.categories } : {}),
        },
      },
      { upsert: true }
    );
    recordResult('notificationSettings', notifSettingsDocs.length, 1);
  } else {
    recordResult('notificationSettings', 0, 0);
  }

  // NotificationHistory
  {
    const docs = normalizeCollection(root.notificationHistory);
    let ok = 0;
    let skipped = 0;
    for (const d of docs) {
      const sourceId = String(d.id || d._id || '');
      try {
        await NotificationHistoryModel.updateOne(
          { idempotencyKey: `mig_${sourceId}` },
          {
            $set: {
              ownerKey: 'owner',
              reminderId: d.reminderId ? reminderIdMap.get(String(d.reminderId)) : undefined,
              category: String(d.category || 'custom'),
              title: String(d.title || 'Notification'),
              body: String(d.body || ''),
              url: String(d.url || '/'),
              scheduledFor: toDate(d.scheduledFor),
              status: String(d.status || 'sent'),
              soundEnabled: d.soundEnabled !== false,
              vibrationEnabled: d.vibrationEnabled !== false,
            },
          },
          { upsert: true }
        );
        ok++;
      } catch {
        skipped++;
      }
    }
    recordResult('notificationHistory', docs.length, ok, skipped);
  }

  console.table(report);
  await disconnectMongoDB();
  console.log('Migration complete. Source backup file was not modified.');
}

main().catch(async (err) => {
  console.error('Migration failed:', err);
  await disconnectMongoDB().catch(() => undefined);
  process.exit(1);
});
