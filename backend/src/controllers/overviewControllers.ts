import type { Request, Response } from 'express';
import mongoose from 'mongoose';
import { clearOwnerContextCache, getOwnerKey } from '../middleware/accessControl.ts';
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
  PushSubscriptionModel,
  ReceivableModel,
  ReminderModel,
  SavingsGoalModel,
  SavingsTransactionModel,
  SocialMediaPostModel,
  TaskModel,
  UserModel,
  UserSettingModel,
} from '../models/index.ts';
import { ensureDefaultHabits } from './dataControllers.ts';
import {
  dispatchDueNotifications,
  getOrCreateNotificationPrefs,
  getWebPushStatus,
  sendTestWebPush,
} from '../services/notificationService.ts';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  DEFAULT_TASK_CATEGORIES,
  addDays,
  buildProductivitySeries,
  computeChallengeMetrics,
  computeHabitStreak,
  computeMoneyStatus,
  computeMoneySummary,
  roundCurrency,
  summarizeFinance,
  todayInTimezone,
} from '../utils/businessLogic.ts';
import {
  AppError,
  assertValidObjectId,
  notificationPrefsSchema,
  parseBody,
  pushSubscriptionSchema,
  sanitizeExternalUrl,
  settingsUpdateSchema,
} from '../utils/validation.ts';

export async function getOrCreateUserSettings(ownerKey: string, fallbackName = 'User', fallbackEmail = '') {
  let doc = await UserSettingModel.findOne({ key: ownerKey });
  if (!doc) {
    doc = await UserSettingModel.create({
      key: ownerKey,
      name: fallbackName,
      email: fallbackEmail || 'user@example.com',
      theme: 'light',
      timezone: 'Asia/Karachi',
      dateFormat: 'MMM D, YYYY',
      timeFormat: '12h',
      currency: 'Rs.',
    });
  }
  return doc;
}

// ---------- DASHBOARD ----------
export async function getDashboard(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  await ensureDefaultHabits(ownerKey);
  const settingsDoc = await getOrCreateUserSettings(ownerKey, req.user?.name, req.user?.email);
  const timezone = settingsDoc.timezone || 'Asia/Karachi';
  const currency = settingsDoc.currency || 'Rs.';
  const today =
    typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
      ? req.query.date
      : todayInTimezone(timezone);
  const monthStart = `${today.slice(0, 7)}-01`;

  const [
    tasks,
    targets,
    habits,
    habitEntries,
    challenges,
    challengeEntries,
    receivables,
    payables,
    payments,
    incomes,
    expenses,
    savingsGoals,
    savingsTxs,
    reminders,
    notifications,
  ] = await Promise.all([
    TaskModel.find({ ownerKey, date: { $gte: addDays(today, -35), $lte: today } }).sort({ startTime: 1 }),
    DailyTargetModel.find({ ownerKey, date: { $gte: addDays(today, -35), $lte: today } }).sort({ isMain: -1, createdAt: -1 }),
    HabitModel.find({ ownerKey, active: true }).sort({ isDefault: -1, createdAt: 1 }),
    HabitEntryModel.find({ ownerKey, date: { $gte: addDays(today, -60), $lte: today } }),
    ChallengeModel.find({ ownerKey }).sort({ createdAt: -1 }),
    ChallengeEntryModel.find({ ownerKey }),
    ReceivableModel.find({ ownerKey }),
    PayableModel.find({ ownerKey }),
    PaymentTransactionModel.find({ ownerKey }).sort({ date: -1, createdAt: -1 }).limit(10),
    IncomeModel.find({ ownerKey }),
    ExpenseModel.find({ ownerKey }),
    SavingsGoalModel.find({ ownerKey }).sort({ createdAt: -1 }),
    SavingsTransactionModel.find({ ownerKey }),
    ReminderModel.find({ ownerKey, active: true, date: { $gte: today } }).sort({ date: 1, time: 1 }).limit(5),
    NotificationHistoryModel.find({ ownerKey }).sort({ scheduledFor: -1 }).limit(10),
  ]);

  const todayTasks = tasks.filter((t) => t.date === today && t.status !== 'cancelled');
  const todayTasksCompleted = todayTasks.filter((t) => t.status === 'completed').length;
  const todayTargets = targets.filter((t) => t.date === today);
  const mainTarget = todayTargets.find((t) => t.isMain) || todayTargets[0] || null;
  const dailyTargetProgress = mainTarget ? Math.round(mainTarget.progress) : 0;

  const normHabitEntries = habitEntries.map((e) => ({ habitId: String(e.habitId), date: e.date, completed: Boolean(e.completed) }));
  const habitItems = habits.map((h) => {
    const obj = h.toJSON() as { id: string; category: string };
    const todayLog = normHabitEntries.find((e) => e.habitId === obj.id && e.date === today);
    return {
      ...obj,
      completed: Boolean(todayLog?.completed),
      todayCompleted: Boolean(todayLog?.completed),
      streak: computeHabitStreak(normHabitEntries, obj.id, today),
    };
  });
  const prayers = habitItems.filter((h) => h.category === 'prayer');
  const prayersCompleted = prayers.filter((p) => p.todayCompleted).length;

  const taskPct = todayTasks.length > 0 ? Math.round((todayTasksCompleted / todayTasks.length) * 100) : 0;
  const prayerPct = prayers.length > 0 ? Math.round((prayersCompleted / prayers.length) * 100) : 0;
  const activeSignals = [
    ...(todayTasks.length > 0 ? [taskPct] : []),
    ...(mainTarget ? [dailyTargetProgress] : []),
    ...(prayers.length > 0 ? [prayerPct] : []),
  ];
  const dailyProgress = activeSignals.length > 0 ? Math.round(activeSignals.reduce((a, b) => a + b, 0) / activeSignals.length) : 0;

  const normChEntries = challengeEntries.map((e) => {
    const obj = e.toJSON() as { challengeId: string; date: string; status: 'completed' | 'missed'; [k: string]: unknown };
    return { ...obj, challengeId: String(obj.challengeId) };
  });
  const enrichedChallenges = challenges.map((c) =>
    computeChallengeMetrics(c.toJSON() as { id: string; durationDays: number; type?: string }, normChEntries, today)
  );
  const challenge7 = enrichedChallenges.find((c) => c.type === '7-day') || null;
  const challenge21 = enrichedChallenges.find((c) => c.type === '21-day') || null;

  const monthTasks = tasks.filter((t) => t.date >= monthStart && t.date <= today && t.status !== 'cancelled');
  const monthlyProductivity =
    monthTasks.length > 0 ? Math.round((monthTasks.filter((t) => t.status === 'completed').length / monthTasks.length) * 100) : 0;

  const allMoney = [
    ...receivables.map((r) => ({ ...(r.toJSON() as { id: string; personName: string; originalAmount: number; paidAmount: number; dueDate: string }), direction: 'receivable' as const })),
    ...payables.map((p) => ({ ...(p.toJSON() as { id: string; personName: string; originalAmount: number; paidAmount: number; dueDate: string }), direction: 'payable' as const })),
  ].map((m) => {
    const { remainingAmount, status } = computeMoneyStatus(m.originalAmount, m.paidAmount || 0, m.dueDate, today);
    return { ...m, remainingAmount, status };
  });
  const moneyNameMap = new Map(allMoney.map((m) => [m.id, m.personName]));
  const recentMoneyTransactions = payments.slice(0, 5).map((p) => {
    const obj = p.toJSON() as { recordId: unknown; direction: 'receivable' | 'payable'; [k: string]: unknown };
    return { ...obj, recordId: String(obj.recordId), personName: moneyNameMap.get(String(obj.recordId)) || 'Unknown' };
  });

  const allFinance = [
    ...incomes.map((i) => ({ type: 'income' as const, category: i.category, amount: i.amount })),
    ...expenses.map((e) => ({ type: 'expense' as const, category: e.category, amount: e.amount })),
  ];
  const finSum = summarizeFinance(allFinance);

  const txByGoal = new Map<string, number>();
  for (const tx of savingsTxs) {
    const key = String(tx.goalId);
    const prev = txByGoal.get(key) || 0;
    txByGoal.set(key, prev + (tx.type === 'deposit' ? tx.amount : -tx.amount));
  }
  const enrichedGoals = savingsGoals.map((g) => {
    const obj = g.toJSON() as { id: string; targetAmount: number };
    const currentAmount = Math.max(0, roundCurrency(txByGoal.get(obj.id) || 0));
    const remainingAmount = roundCurrency(Math.max(0, obj.targetAmount - currentAmount));
    const progressPercent = obj.targetAmount > 0 ? Math.min(100, Math.round((currentAmount / obj.targetAmount) * 100)) : 0;
    return { ...obj, currentAmount, remainingAmount, progressPercent, isCompleted: currentAmount >= obj.targetAmount, transactions: [] };
  });

  const notifList = notifications.map((n) => n.toJSON() as { status: string });

  res.json({
    success: true,
    data: {
      today,
      timezone,
      currency,
      kpis: {
        todayTasksCompleted,
        todayTasksTotal: todayTasks.length,
        dailyTargetProgress,
        dailyProgress,
        prayersCompleted,
        prayersTotal: prayers.length,
        challenge7,
        challenge21,
        monthlyProductivity,
      },
      todaySchedule: todayTasks.map((t) => t.toJSON()),
      mainTarget: mainTarget ? mainTarget.toJSON() : null,
      islamicHabits: habitItems,
      moneySummary: computeMoneySummary(allMoney),
      recentMoneyTransactions,
      financeSummary: {
        totalIncome: finSum.totalIncome,
        totalExpenses: finSum.totalExpenses,
        netBalance: finSum.netBalance,
      },
      savings: {
        primaryGoal: enrichedGoals[0] || null,
        totalSaved: roundCurrency(enrichedGoals.reduce((s, g) => s + g.currentAmount, 0)),
        totalTarget: roundCurrency(enrichedGoals.reduce((s, g) => s + g.targetAmount, 0)),
        goalCount: enrichedGoals.length,
      },
      upcomingReminders: reminders.map((r) => r.toJSON()),
      productivitySeries: buildProductivitySeries(tasks, targets, today, 7),
      notifications: notifList,
      unreadNotificationCount: notifList.filter((n) => n.status === 'sent' || n.status === 'scheduled').length,
    },
  });
}

// ---------- REPORTS ----------
export async function getReports(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const settingsDoc = await getOrCreateUserSettings(ownerKey, req.user?.name, req.user?.email);
  const tz = settingsDoc.timezone || 'Asia/Karachi';
  const today = todayInTimezone(tz);
  const days = Math.min(90, Math.max(7, Number(req.query.days) || 30));
  const startDate = addDays(today, -(days - 1));

  const [tasks, targets, habitEntries, habits, incomes, expenses, goals, savingsTxs, posts] = await Promise.all([
    TaskModel.find({ ownerKey, date: { $gte: startDate, $lte: today } }),
    DailyTargetModel.find({ ownerKey, date: { $gte: startDate, $lte: today } }),
    HabitEntryModel.find({ ownerKey, date: { $gte: startDate, $lte: today } }),
    HabitModel.find({ ownerKey, active: true }),
    IncomeModel.find({ ownerKey, date: { $gte: startDate, $lte: today } }),
    ExpenseModel.find({ ownerKey, date: { $gte: startDate, $lte: today } }),
    SavingsGoalModel.find({ ownerKey }),
    SavingsTransactionModel.find({ ownerKey }),
    SocialMediaPostModel.find({ ownerKey }),
  ]);

  const nonCancelled = tasks.filter((t) => t.status !== 'cancelled');
  const fin = summarizeFinance([
    ...incomes.map((i) => ({ type: 'income' as const, category: i.category, amount: i.amount })),
    ...expenses.map((e) => ({ type: 'expense' as const, category: e.category, amount: e.amount })),
  ]);

  const totalSaved = Math.max(
    0,
    roundCurrency(savingsTxs.reduce((s, t) => (t.type === 'deposit' ? s + t.amount : s - t.amount), 0))
  );

  res.json({
    success: true,
    data: {
      rangeDays: days,
      startDate,
      endDate: today,
      productivitySeries: buildProductivitySeries(tasks, targets, today, Math.min(days, 14)),
      tasks: {
        total: nonCancelled.length,
        completed: nonCancelled.filter((t) => t.status === 'completed').length,
        missed: nonCancelled.filter((t) => t.status === 'missed').length,
        completionRate:
          nonCancelled.length > 0 ? Math.round((nonCancelled.filter((t) => t.status === 'completed').length / nonCancelled.length) * 100) : 0,
      },
      habits: {
        totalDefinitions: habits.length,
        completedEntries: habitEntries.filter((e) => e.completed).length,
      },
      finance: fin,
      savings: {
        goalCount: goals.length,
        totalSaved,
        totalTarget: roundCurrency(goals.reduce((s, g) => s + g.targetAmount, 0)),
      },
      social: {
        total: posts.length,
        published: posts.filter((p) => p.status === 'published').length,
        scheduled: posts.filter((p) => p.status === 'scheduled').length,
      },
    },
  });
}

// ---------- GLOBAL SEARCH (NoSQL-injection safe escaped regex, strictly scoped per user) ----------
export async function globalSearch(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
  if (!q) {
    res.json({
      success: true,
      data: { tasks: [], targets: [], habits: [], challenges: [], receivables: [], payables: [], social: [], savings: [] },
    });
    return;
  }
  const safe = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const [tasks, targets, habits, challenges, receivables, payables, social, savings] = await Promise.all([
    TaskModel.find({ ownerKey, $or: [{ title: safe }, { description: safe }] }).limit(8),
    DailyTargetModel.find({ ownerKey, $or: [{ title: safe }, { description: safe }] }).limit(8),
    HabitModel.find({ ownerKey, name: safe }).limit(8),
    ChallengeModel.find({ ownerKey, name: safe }).limit(8),
    ReceivableModel.find({ ownerKey, $or: [{ personName: safe }, { reason: safe }] }).limit(8),
    PayableModel.find({ ownerKey, $or: [{ personName: safe }, { reason: safe }] }).limit(8),
    SocialMediaPostModel.find({ ownerKey, $or: [{ title: safe }, { caption: safe }] }).limit(8),
    SavingsGoalModel.find({ ownerKey, title: safe }).limit(8),
  ]);

  res.json({
    success: true,
    data: {
      tasks: tasks.map((d) => d.toJSON()),
      targets: targets.map((d) => d.toJSON()),
      habits: habits.map((d) => d.toJSON()),
      challenges: challenges.map((d) => d.toJSON()),
      receivables: receivables.map((d) => d.toJSON()),
      payables: payables.map((d) => d.toJSON()),
      social: social.map((d) => d.toJSON()),
      savings: savings.map((d) => d.toJSON()),
    },
  });
}

// ---------- SETTINGS & PROFILE ----------
export async function getSettings(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const doc = await getOrCreateUserSettings(ownerKey, req.user?.name, req.user?.email);
  const userDoc = mongoose.isValidObjectId(ownerKey) ? await UserModel.findById(ownerKey) : null;
  const obj = doc.toJSON() as Record<string, unknown>;
  const uObj = userDoc ? (userDoc.toJSON() as Record<string, unknown>) : {};

  res.json({
    success: true,
    data: {
      profile: {
        id: ownerKey,
        name: String(uObj.name || obj.name || req.user?.name || ''),
        email: String(uObj.email || req.user?.email || ''),
        phone: String(uObj.phone ?? obj.phone ?? ''),
        bio: String(uObj.bio ?? obj.bio ?? ''),
        avatarUrl: String(uObj.avatarUrl ?? obj.avatarUrl ?? ''),
        createdAt: String(uObj.createdAt || obj.createdAt || new Date().toISOString()),
        updatedAt: String(uObj.updatedAt || obj.updatedAt || new Date().toISOString()),
      },
      settings: {
        userId: ownerKey,
        theme: obj.theme || 'light',
        timezone: String(obj.timezone || 'Asia/Karachi'),
        dateFormat: obj.dateFormat || 'MMM D, YYYY',
        timeFormat: obj.timeFormat || '12h',
        currency: String(obj.currency || 'Rs.'),
        updatedAt: String(obj.updatedAt || new Date().toISOString()),
      },
      categories: {
        income: [...new Set([...DEFAULT_INCOME_CATEGORIES, ...((obj.customIncomeCategories as string[]) || [])])],
        expense: [...new Set([...DEFAULT_EXPENSE_CATEGORIES, ...((obj.customExpenseCategories as string[]) || [])])],
        task: [...new Set([...DEFAULT_TASK_CATEGORIES, ...((obj.customTaskCategories as string[]) || [])])],
      },
    },
  });
}

export async function updateSettings(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const patch = parseBody(settingsUpdateSchema, req.body);
  if (patch.avatarUrl !== undefined && patch.avatarUrl !== '') {
    const safe = sanitizeExternalUrl(patch.avatarUrl);
    if (!safe) throw new AppError(400, 'Avatar URL must start with https:// or http://.', 'INVALID_URL');
    patch.avatarUrl = safe;
  }

  const doc = await getOrCreateUserSettings(ownerKey, req.user?.name, req.user?.email);
  Object.assign(doc, patch);
  await doc.save();

  // Keep User profile fields synchronized in the users collection
  const userPatch: Record<string, string> = {};
  if (patch.name !== undefined) userPatch.name = patch.name;
  if (patch.phone !== undefined) userPatch.phone = patch.phone;
  if (patch.bio !== undefined) userPatch.bio = patch.bio;
  if (patch.avatarUrl !== undefined) userPatch.avatarUrl = patch.avatarUrl;
  if (Object.keys(userPatch).length > 0 && mongoose.isValidObjectId(ownerKey)) {
    await UserModel.updateOne({ _id: ownerKey }, { $set: userPatch });
  }
  clearOwnerContextCache();

  await getSettings(req, res);
}

// ---------- NOTIFICATIONS & WEB PUSH ----------
export async function getNotificationsOverview(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const [preferences, history, subscriptions] = await Promise.all([
    getOrCreateNotificationPrefs(ownerKey),
    NotificationHistoryModel.find({ ownerKey }).sort({ scheduledFor: -1 }).limit(100),
    PushSubscriptionModel.find({ ownerKey }).sort({ createdAt: -1 }),
  ]);

  res.json({
    success: true,
    data: {
      preferences,
      history: history.map((h) => h.toJSON()),
      subscriptions: subscriptions.map((s) => ({
        id: String(s._id),
        deviceName: s.deviceName,
        endpointPreview: s.endpoint.slice(0, 48) + '…',
        createdAt: s.createdAt,
      })),
      webPush: {
        configured: getWebPushStatus().configured,
        publicKey: getWebPushStatus().publicKey,
      },
    },
  });
}

export async function updateNotificationPrefs(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const patch = parseBody(notificationPrefsSchema, req.body);
  await getOrCreateNotificationPrefs(ownerKey);
  const updateSet: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) {
    if (k === 'categories' && v && typeof v === 'object') {
      for (const [ck, cv] of Object.entries(v as Record<string, boolean>)) {
        updateSet[`categories.${ck}`] = Boolean(cv);
      }
    } else if (v !== undefined) {
      updateSet[k] = v;
    }
  }
  await NotificationSettingModel.updateOne({ key: ownerKey }, { $set: updateSet });
  const updated = await getOrCreateNotificationPrefs(ownerKey);
  res.json({ success: true, data: updated });
}

export async function savePushSubscription(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const data = parseBody(pushSubscriptionSchema, req.body);
  const sub = await PushSubscriptionModel.findOneAndUpdate(
    { endpoint: data.endpoint },
    { $set: { ownerKey, keys: data.keys, deviceName: data.deviceName, userAgent: data.userAgent } },
    { upsert: true, new: true }
  );
  res.status(201).json({ success: true, data: { id: String(sub._id), deviceName: sub.deviceName } });
}

export async function deletePushSubscription(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const id = assertValidObjectId(String(req.params.id), 'subscription ID');
  await PushSubscriptionModel.deleteOne({ _id: id, ownerKey });
  res.json({ success: true, data: { deletedId: id } });
}

export async function markNotificationOpened(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const id = assertValidObjectId(String(req.params.id), 'notification ID');
  const updated = await NotificationHistoryModel.findOneAndUpdate(
    { _id: id, ownerKey },
    { $set: { status: 'opened', openedAt: new Date() } },
    { new: true }
  );
  if (!updated) throw new AppError(404, 'Notification not found.', 'NOT_FOUND');
  res.json({ success: true, data: updated.toJSON() });
}

export async function snoozeNotification(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const id = assertValidObjectId(String(req.params.id), 'notification ID');
  const minutes = Math.min(120, Math.max(1, Number(req.body?.minutes) || 10));
  const updated = await NotificationHistoryModel.findOneAndUpdate(
    { _id: id, ownerKey },
    { $set: { status: 'scheduled', scheduledFor: new Date(Date.now() + minutes * 60_000) } },
    { new: true }
  );
  if (!updated) throw new AppError(404, 'Notification not found.', 'NOT_FOUND');
  res.json({ success: true, data: updated.toJSON() });
}

export async function triggerTestNotification(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const notif = await sendTestWebPush(ownerKey);
  res.json({ success: true, data: { notification: notif } });
}

export async function cronDispatch(_req: Request, res: Response) {
  const summary = await dispatchDueNotifications();
  res.json({ success: true, data: summary });
}

// ---------- FULL DATA EXPORT (strictly authenticated user's own records) ----------
export async function exportAllData(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const [
    userSettings,
    tasks,
    dailyTargets,
    habits,
    habitEntries,
    challenges,
    challengeEntries,
    socialMediaPosts,
    receivables,
    payables,
    paymentTransactions,
    income,
    expenses,
    savingsGoals,
    savingsTransactions,
    reminders,
    notificationSettings,
    notificationHistory,
  ] = await Promise.all([
    UserSettingModel.find({ key: ownerKey }).lean(),
    TaskModel.find({ ownerKey }).lean(),
    DailyTargetModel.find({ ownerKey }).lean(),
    HabitModel.find({ ownerKey }).lean(),
    HabitEntryModel.find({ ownerKey }).lean(),
    ChallengeModel.find({ ownerKey }).lean(),
    ChallengeEntryModel.find({ ownerKey }).lean(),
    SocialMediaPostModel.find({ ownerKey }).lean(),
    ReceivableModel.find({ ownerKey }).lean(),
    PayableModel.find({ ownerKey }).lean(),
    PaymentTransactionModel.find({ ownerKey }).lean(),
    IncomeModel.find({ ownerKey }).lean(),
    ExpenseModel.find({ ownerKey }).lean(),
    SavingsGoalModel.find({ ownerKey }).lean(),
    SavingsTransactionModel.find({ ownerKey }).lean(),
    ReminderModel.find({ ownerKey }).lean(),
    NotificationSettingModel.find({ key: ownerKey }).lean(),
    NotificationHistoryModel.find({ ownerKey }).lean(),
  ]);

  res.json({
    success: true,
    data: {
      exportedAt: new Date().toISOString(),
      source: 'mongodb',
      userId: ownerKey,
      collections: {
        userSettings,
        tasks,
        dailyTargets,
        habits,
        habitEntries,
        challenges,
        challengeEntries,
        socialMediaPosts,
        receivables,
        payables,
        paymentTransactions,
        income,
        expenses,
        savingsGoals,
        savingsTransactions,
        reminders,
        notificationSettings,
        notificationHistory,
      },
    },
  });
}
