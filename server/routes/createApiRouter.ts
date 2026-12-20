import { Router } from 'express';
import type { Request, Response, NextFunction } from 'express';
import type { IDataAdapter } from '../repositories/interfaces.ts';
import type { NotificationScheduler } from '../lib/notifications.ts';
import { defaultNotificationPreferences } from '../lib/notifications.ts';
import {
  dispatchDueFirestoreNotifications,
  getAdminDispatcherStatus,
  mintOwnerCustomToken,
  verifyCronBearerToken,
} from '../lib/fcmAdminDispatcher.ts';
import {
  createRateLimiter,
  generateId,
  generateOpaqueToken,
  hashPassword,
  hashToken,
  sanitizeExternalUrl,
  verifyPassword,
} from '../lib/security.ts';
import {
  AppError,
  challengeCheckInSchema,
  challengeCreateSchema,
  changePasswordSchema,
  financeCreateSchema,
  forgotPasswordSchema,
  habitCreateSchema,
  habitLogSchema,
  loginSchema,
  moneyPaymentCreateSchema,
  moneyRecordCreateSchema,
  notificationPrefsSchema,
  registerSchema,
  reminderCreateSchema,
  resetPasswordSchema,
  savingsGoalCreateSchema,
  savingsTxCreateSchema,
  settingsSchema,
  socialPostCreateSchema,
  socialPostUpdateSchema,
  subscriptionSchema,
  targetCreateSchema,
  targetProgressSchema,
  taskCreateSchema,
  taskUpdateSchema,
  updateProfileSchema,
} from '../lib/validation.ts';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  DEFAULT_ISLAMIC_HABITS,
  DEFAULT_TASK_CATEGORIES,
  addDays,
  buildMonthlyProductivitySeries,
  computeChallengeMetrics,
  computeHabitStreak,
  computeMoneySummary,
  detectOverlappingTaskIds,
  enrichMoneyRecord,
  enrichSavingsGoal,
  roundCurrency,
  summarizeFinance,
  summarizeSocialPosts,
  todayInTimezone,
} from '../lib/businessLogic.ts';
import { createAuthMiddleware, toPublicUser, type AuthenticatedRequest } from '../middleware/auth.ts';
import type { NotificationCategory, UserSettings } from '../types.ts';
import { z } from 'zod';

const SESSION_DURATION_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const RESET_DURATION_MS = 1000 * 60 * 30; // 30 minutes

const asyncHandler =
  (fn: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req as AuthenticatedRequest, res, next)).catch(next);
  };

function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new AppError(400, first?.message || 'Invalid request data', 'VALIDATION_ERROR');
  }
  return result.data;
}

function getParam(req: Request, name: string): string {
  const val = req.params[name];
  return Array.isArray(val) ? val[0] : val;
}

function defaultSettings(userId: string, timezone = 'Asia/Karachi'): UserSettings {
  return {
    userId,
    theme: 'light',
    timezone,
    dateFormat: 'MMM D, YYYY',
    timeFormat: '12h',
    currency: 'Rs.',
    updatedAt: new Date().toISOString(),
  };
}

export function createApiRouter(db: IDataAdapter, scheduler: NotificationScheduler): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);
  const authLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 30, message: 'Too many authentication attempts. Please wait a minute.' });

  // Health & Adapter Status (no secrets exposed)
  router.get('/health', (_req, res) => {
    const fcmAdmin = getAdminDispatcherStatus();
    res.json({
      success: true,
      data: {
        status: 'ok',
        adapter: db.name,
        isTemporary: db.isTemporary,
        isPersistent: db.isPersistent,
        notificationProvider: scheduler.providerStatus,
        fcmAdmin: {
          configured: fcmAdmin.configured,
          mode: fcmAdmin.mode,
          projectId: fcmAdmin.projectId,
        },
        timestamp: new Date().toISOString(),
      },
    });
  });

  // Non-secret Firebase Admin FCM dispatcher status
  router.get('/notifications/admin-status', (_req, res) => {
    res.json({
      success: true,
      data: getAdminDispatcherStatus(),
    });
  });

  // Server-to-server scheduled push dispatcher (protected by constant-time CRON_SECRET bearer check)
  router.post(
    '/cron/dispatch-notifications',
    asyncHandler(async (req, res) => {
      const authCheck = verifyCronBearerToken(req.headers.authorization, process.env.CRON_SECRET);
      if (!authCheck.ok) {
        res.status(authCheck.status).json({
          success: false,
          error: authCheck.error,
          code: authCheck.status === 503 ? 'CRON_SECRET_NOT_CONFIGURED' : 'UNAUTHORIZED',
        });
        return;
      }

      const result = await dispatchDueFirestoreNotifications(new Date());
      if (!result.configured) {
        res.status(503).json({
          success: false,
          error: result.error || 'Firebase Admin SDK is not configured.',
          data: result,
        });
        return;
      }

      res.json({
        success: true,
        data: result,
      });
    })
  );

  // Silent single-user owner custom-token bootstrap (protected by constant-time OWNER_ACCESS_KEY)
  router.post(
    '/auth/owner-token',
    authLimiter,
    asyncHandler(async (req, res) => {
      const authCheck = verifyCronBearerToken(req.headers.authorization, process.env.OWNER_ACCESS_KEY);
      if (!authCheck.ok) {
        res.status(authCheck.status).json({
          success: false,
          error:
            authCheck.status === 503
              ? 'OWNER_ACCESS_KEY is not configured on the server.'
              : authCheck.error,
          code: authCheck.status === 503 ? 'OWNER_ACCESS_KEY_NOT_CONFIGURED' : 'UNAUTHORIZED',
        });
        return;
      }

      const minted = await mintOwnerCustomToken();
      if (!minted.ok) {
        res.status(minted.status).json({
          success: false,
          error: minted.error,
        });
        return;
      }

      res.json({
        success: true,
        data: {
          customToken: minted.customToken,
          uid: minted.uid,
        },
      });
    })
  );

  // ============================
  // AUTH MODULE
  // ============================
  router.post(
    '/auth/register',
    authLimiter,
    asyncHandler(async (req, res) => {
      const input = parseBody(registerSchema, req.body);
      const existing = await db.users.findByEmail(input.email);
      if (existing) {
        throw new AppError(409, 'An account with this email already exists.', 'EMAIL_EXISTS');
      }

      const now = new Date().toISOString();
      const user = await db.users.create({
        id: generateId(),
        name: input.name,
        email: input.email.toLowerCase().trim(),
        passwordHash: hashPassword(input.password),
        createdAt: now,
        updatedAt: now,
      });

      // Initialize default settings, notification prefs, and uncompleted Islamic habit templates
      await db.settings.upsert(defaultSettings(user.id, input.timezone || 'Asia/Karachi'));
      await db.notifications.upsertPreferences(defaultNotificationPreferences(user.id));

      // Seed habit definitions ONLY (zero auto-completed historical logs!)
      for (const def of DEFAULT_ISLAMIC_HABITS) {
        await db.habits.createHabit({
          id: generateId(),
          userId: user.id,
          name: def.name,
          category: def.category,
          description: def.description,
          isDefault: true,
          reminderTime: def.reminderTime,
          active: true,
          createdAt: now,
          updatedAt: now,
        });
      }

      const rawToken = generateOpaqueToken();
      await db.users.createSession({
        id: generateId(),
        tokenHash: hashToken(rawToken),
        userId: user.id,
        createdAt: now,
        expiresAt: new Date(Date.now() + SESSION_DURATION_MS).toISOString(),
        userAgent: req.headers['user-agent'],
      });

      res.status(201).json({
        success: true,
        data: {
          token: rawToken,
          user: toPublicUser(user),
          settings: await db.settings.get(user.id),
        },
      });
    })
  );

  router.post(
    '/auth/login',
    authLimiter,
    asyncHandler(async (req, res) => {
      const input = parseBody(loginSchema, req.body);
      const user = await db.users.findByEmail(input.email);
      if (!user || !verifyPassword(input.password, user.passwordHash)) {
        throw new AppError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
      }

      const now = new Date().toISOString();
      const rawToken = generateOpaqueToken();
      await db.users.createSession({
        id: generateId(),
        tokenHash: hashToken(rawToken),
        userId: user.id,
        createdAt: now,
        expiresAt: new Date(Date.now() + SESSION_DURATION_MS).toISOString(),
        userAgent: req.headers['user-agent'],
      });

      res.json({
        success: true,
        data: {
          token: rawToken,
          user: toPublicUser(user),
          settings: (await db.settings.get(user.id)) || defaultSettings(user.id),
        },
      });
    })
  );

  router.post(
    '/auth/logout',
    requireAuth,
    asyncHandler(async (req, res) => {
      if (req.sessionTokenHash) {
        await db.users.deleteSessionByTokenHash(req.sessionTokenHash);
      }
      res.json({ success: true, data: { message: 'Logged out successfully.' } });
    })
  );

  router.get(
    '/auth/me',
    requireAuth,
    asyncHandler(async (req, res) => {
      const settings = (await db.settings.get(req.user!.id)) || defaultSettings(req.user!.id);
      const notifPrefs = (await db.notifications.getPreferences(req.user!.id)) || defaultNotificationPreferences(req.user!.id);
      res.json({
        success: true,
        data: {
          user: req.user,
          settings,
          notificationPreferences: notifPrefs,
        },
      });
    })
  );

  router.post(
    '/auth/forgot-password',
    authLimiter,
    asyncHandler(async (req, res) => {
      const input = parseBody(forgotPasswordSchema, req.body);
      const user = await db.users.findByEmail(input.email);
      let resetTokenPreview: string | undefined;

      if (user) {
        const raw = generateOpaqueToken();
        await db.users.createResetToken({
          id: generateId(),
          tokenHash: hashToken(raw),
          userId: user.id,
          expiresAt: new Date(Date.now() + RESET_DURATION_MS).toISOString(),
          createdAt: new Date().toISOString(),
        });
        // In production with SMTP/email service configured, email this link instead of returning it.
        if (process.env.NODE_ENV !== 'production') {
          resetTokenPreview = raw;
        }
      }

      res.json({
        success: true,
        data: {
          message: 'If an account matches that email, a password reset instruction has been issued.',
          ...(resetTokenPreview ? { devResetToken: resetTokenPreview } : {}),
        },
      });
    })
  );

  router.post(
    '/auth/reset-password',
    authLimiter,
    asyncHandler(async (req, res) => {
      const input = parseBody(resetPasswordSchema, req.body);
      const record = await db.users.findResetTokenByHash(hashToken(input.token));
      if (!record || record.usedAt || record.expiresAt <= new Date().toISOString()) {
        throw new AppError(400, 'Reset token is invalid or has expired.', 'INVALID_RESET_TOKEN');
      }

      await db.users.update(record.userId, {
        passwordHash: hashPassword(input.newPassword),
        updatedAt: new Date().toISOString(),
      });
      await db.users.markResetTokenUsed(record.id, new Date().toISOString());
      await db.users.deleteSessionsByUser(record.userId);

      res.json({ success: true, data: { message: 'Password updated successfully. Please sign in.' } });
    })
  );

  // All remaining routes require authentication
  router.use(requireAuth);

  // ============================
  // PROFILE & SETTINGS MODULE
  // ============================
  router.patch(
    '/auth/profile',
    asyncHandler(async (req, res) => {
      const input = parseBody(updateProfileSchema, req.body);
      const updated = await db.users.update(req.user!.id, {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.bio !== undefined ? { bio: input.bio } : {}),
        ...(input.avatarUrl !== undefined ? { avatarUrl: sanitizeExternalUrl(input.avatarUrl) } : {}),
        updatedAt: new Date().toISOString(),
      });
      if (!updated) throw new AppError(404, 'User not found.');
      res.json({ success: true, data: toPublicUser(updated) });
    })
  );

  router.post(
    '/auth/change-password',
    asyncHandler(async (req, res) => {
      const input = parseBody(changePasswordSchema, req.body);
      const user = await db.users.findById(req.user!.id);
      if (!user || !verifyPassword(input.currentPassword, user.passwordHash)) {
        throw new AppError(400, 'Current password is incorrect.');
      }
      await db.users.update(req.user!.id, {
        passwordHash: hashPassword(input.newPassword),
        updatedAt: new Date().toISOString(),
      });
      res.json({ success: true, data: { message: 'Password changed successfully.' } });
    })
  );

  router.delete(
    '/auth/account',
    asyncHandler(async (req, res) => {
      const schema = z.object({ confirmText: z.literal('DELETE') });
      parseBody(schema, req.body);
      await db.deleteAllUserData(req.user!.id);
      res.json({ success: true, data: { message: 'Your account and all associated data have been permanently deleted.' } });
    })
  );

  router.get(
    '/settings',
    asyncHandler(async (req, res) => {
      const settings = (await db.settings.get(req.user!.id)) || defaultSettings(req.user!.id);
      const customCategories = await db.settings.listCategories(req.user!.id);
      res.json({
        success: true,
        data: {
          settings,
          categories: {
            income: [...DEFAULT_INCOME_CATEGORIES, ...customCategories.filter((c) => c.scope === 'income').map((c) => c.name)],
            expense: [...DEFAULT_EXPENSE_CATEGORIES, ...customCategories.filter((c) => c.scope === 'expense').map((c) => c.name)],
            task: [...DEFAULT_TASK_CATEGORIES, ...customCategories.filter((c) => c.scope === 'task').map((c) => c.name)],
            custom: customCategories,
          },
        },
      });
    })
  );

  router.patch(
    '/settings',
    asyncHandler(async (req, res) => {
      const input = parseBody(settingsSchema, req.body);
      const existing = (await db.settings.get(req.user!.id)) || defaultSettings(req.user!.id);
      const saved = await db.settings.upsert({
        ...existing,
        ...input,
        userId: req.user!.id,
        updatedAt: new Date().toISOString(),
      });
      res.json({ success: true, data: saved });
    })
  );

  router.post(
    '/settings/categories',
    asyncHandler(async (req, res) => {
      const schema = z.object({
        scope: z.enum(['income', 'expense', 'task', 'social']),
        name: z.string().trim().min(1).max(40),
      });
      const input = parseBody(schema, req.body);
      const created = await db.settings.createCategory({
        id: generateId(),
        userId: req.user!.id,
        scope: input.scope,
        name: input.name,
        createdAt: new Date().toISOString(),
      });
      res.status(201).json({ success: true, data: created });
    })
  );

  router.delete(
    '/settings/categories/:id',
    asyncHandler(async (req, res) => {
      const ok = await db.settings.deleteCategory(req.user!.id, getParam(req, 'id'));
      if (!ok) throw new AppError(404, 'Category not found.');
      res.json({ success: true, data: { deleted: true } });
    })
  );

  router.get(
    '/settings/export',
    asyncHandler(async (req, res) => {
      const uid = req.user!.id;
      const exportPayload = {
        exportedAt: new Date().toISOString(),
        adapter: db.name,
        profile: req.user,
        settings: await db.settings.get(uid),
        tasks: await db.tasks.list(uid),
        targets: await db.targets.list(uid),
        habits: await db.habits.listHabits(uid),
        habitLogs: await db.habits.listLogs(uid),
        challenges: await db.challenges.list(uid),
        challengeCheckIns: await db.challenges.listCheckIns(uid),
        socialPosts: await db.socialPosts.list(uid),
        moneyRecords: await db.money.listRecords(uid),
        moneyPayments: await db.money.listPayments(uid),
        financeTransactions: await db.finance.list(uid),
        savingsGoals: await db.savings.listGoals(uid),
        savingsTransactions: await db.savings.listTransactions(uid),
        reminders: await db.reminders.list(uid),
        notificationPreferences: await db.notifications.getPreferences(uid),
        notificationHistory: await db.notifications.listRecords(uid),
      };
      res.json({ success: true, data: exportPayload });
    })
  );

  // ============================
  // DASHBOARD MODULE
  // ============================
  router.get(
    '/dashboard',
    asyncHandler(async (req, res) => {
      const uid = req.user!.id;
      const settings = (await db.settings.get(uid)) || defaultSettings(uid);
      const today = (typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date))
        ? req.query.date
        : todayInTimezone(settings.timezone);

      const [tasks, targets, habits, habitLogs, challenges, checkIns, moneyRecords, moneyPayments, financeTx, savingsGoals, savingsTx, notifications] =
        await Promise.all([
          db.tasks.list(uid),
          db.targets.list(uid),
          db.habits.listHabits(uid),
          db.habits.listLogs(uid),
          db.challenges.list(uid),
          db.challenges.listCheckIns(uid),
          db.money.listRecords(uid),
          db.money.listPayments(uid),
          db.finance.list(uid),
          db.savings.listGoals(uid),
          db.savings.listTransactions(uid),
          db.notifications.listRecords(uid, { limit: 6 }),
        ]);

      const todayTasks = tasks.filter((t) => t.date === today && t.status !== 'cancelled');
      const todayCompletedTasks = todayTasks.filter((t) => t.status === 'completed').length;
      const todayTargets = targets.filter((t) => t.date === today);
      const mainTarget = todayTargets.find((t) => t.isMain) || todayTargets[0] || null;
      const targetProgress = todayTargets.length > 0
        ? Math.round(todayTargets.reduce((sum, t) => sum + t.progress, 0) / todayTargets.length)
        : 0;

      const challengeViews = challenges.map((c) => computeChallengeMetrics(c, checkIns, today));
      const challenge7 = challengeViews.find((c) => c.type === '7-day') || null;
      const challenge21 = challengeViews.find((c) => c.type === '21-day') || null;

      const prayerHabits = habits.filter((h) => h.category === 'prayer');
      const todayLogsByHabit = new Map(habitLogs.filter((l) => l.date === today).map((l) => [l.habitId, l]));
      const prayersCompleted = prayerHabits.filter((h) => todayLogsByHabit.get(h.id)?.completed).length;

      const islamicHabitsToday = habits.map((h) => ({
        ...h,
        todayCompleted: Boolean(todayLogsByHabit.get(h.id)?.completed),
        todayNote: todayLogsByHabit.get(h.id)?.note || '',
        streak: computeHabitStreak(habitLogs, h.id, today),
      }));

      const moneyViews = moneyRecords.map((r) => enrichMoneyRecord(r, moneyPayments, today));
      const moneySummary = computeMoneySummary(moneyViews);
      const recentPayments = moneyPayments.slice(0, 4).map((p) => {
        const rec = moneyRecords.find((r) => r.id === p.recordId);
        return {
          ...p,
          personName: rec?.personName || 'Unknown',
          direction: rec?.direction || 'receivable',
        };
      });

      const savingsViews = savingsGoals.map((g) => enrichSavingsGoal(g, savingsTx));
      const totalSaved = roundCurrency(savingsViews.reduce((s, g) => s + g.currentAmount, 0));
      const totalSavingsTarget = roundCurrency(savingsViews.reduce((s, g) => s + g.targetAmount, 0));

      const productivitySeries = buildMonthlyProductivitySeries(tasks, targets, today, 7);
      const monthTasks = tasks.filter((t) => t.date.slice(0, 7) === today.slice(0, 7) && t.status !== 'cancelled');
      const monthlyProductivity = monthTasks.length > 0
        ? Math.round((monthTasks.filter((t) => t.status === 'completed').length / monthTasks.length) * 100)
        : 0;

      const dailyTotalItems = todayTasks.length + todayTargets.length + prayerHabits.length;
      const dailyCompletedItems = todayCompletedTasks + todayTargets.filter((t) => t.status === 'achieved').length + prayersCompleted;
      const dailyProgress = dailyTotalItems > 0 ? Math.round((dailyCompletedItems / dailyTotalItems) * 100) : 0;

      const financeSummary = summarizeFinance(financeTx);

      res.json({
        success: true,
        data: {
          today,
          timezone: settings.timezone,
          currency: settings.currency,
          kpis: {
            todayTasksCompleted: todayCompletedTasks,
            todayTasksTotal: todayTasks.length,
            dailyTargetProgress: targetProgress,
            dailyProgress,
            prayersCompleted,
            prayersTotal: prayerHabits.length,
            challenge7,
            challenge21,
            monthlyProductivity,
          },
          todaySchedule: todayTasks.slice(0, 6),
          mainTarget,
          islamicHabits: islamicHabitsToday,
          moneySummary,
          recentMoneyTransactions: recentPayments,
          recentMoneyRecords: moneyViews.slice(0, 4),
          financeSummary,
          savings: {
            primaryGoal: savingsViews[0] || null,
            totalSaved,
            totalTarget: totalSavingsTarget,
            goalCount: savingsViews.length,
          },
          productivitySeries,
          notifications,
          unreadNotificationCount: notifications.filter((n) => n.status !== 'opened' && n.status !== 'cancelled').length,
        },
      });
    })
  );

  // ============================
  // TASKS & DAILY PLANNER MODULE
  // ============================
  router.get(
    '/tasks',
    asyncHandler(async (req, res) => {
      const tasks = await db.tasks.list(req.user!.id, {
        date: typeof req.query.date === 'string' ? req.query.date : undefined,
        from: typeof req.query.from === 'string' ? req.query.from : undefined,
        to: typeof req.query.to === 'string' ? req.query.to : undefined,
        category: typeof req.query.category === 'string' && req.query.category !== 'all' ? req.query.category : undefined,
        priority: typeof req.query.priority === 'string' && req.query.priority !== 'all' ? req.query.priority : undefined,
        status: typeof req.query.status === 'string' && req.query.status !== 'all' ? req.query.status : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
      });

      const overlappingIds = detectOverlappingTaskIds(tasks);
      const enriched = tasks.map((t) => ({ ...t, hasOverlap: overlappingIds.has(t.id) }));
      const nonCancelled = tasks.filter((t) => t.status !== 'cancelled');
      const completedCount = nonCancelled.filter((t) => t.status === 'completed').length;

      res.json({
        success: true,
        data: {
          items: enriched,
          summary: {
            total: nonCancelled.length,
            completed: completedCount,
            pending: nonCancelled.filter((t) => t.status === 'pending').length,
            inProgress: nonCancelled.filter((t) => t.status === 'in_progress').length,
            missed: nonCancelled.filter((t) => t.status === 'missed').length,
            completionPercent: nonCancelled.length > 0 ? Math.round((completedCount / nonCancelled.length) * 100) : 0,
            overlapCount: overlappingIds.size,
          },
        },
      });
    })
  );

  router.post(
    '/tasks',
    asyncHandler(async (req, res) => {
      const input = parseBody(taskCreateSchema, req.body);
      if (input.endTime <= input.startTime) {
        throw new AppError(400, 'End time must be after start time.');
      }
      const now = new Date().toISOString();
      const task = await db.tasks.create({
        id: generateId(),
        userId: req.user!.id,
        ...input,
        reminderTime: input.reminderTime || undefined,
        completedAt: input.status === 'completed' ? now : undefined,
        createdAt: now,
        updatedAt: now,
      });

      if (task.reminderTime) {
        await scheduler.scheduleNotification({
          userId: req.user!.id,
          category: 'task',
          title: `Task Reminder: ${task.title}`,
          body: `Scheduled for ${task.startTime}–${task.endTime}`,
          url: '/planner',
          scheduledFor: `${task.date}T${task.reminderTime}:00Z`,
          idempotencyKey: `task:${task.id}:${task.date}:${task.reminderTime}`,
        });
      }

      res.status(201).json({ success: true, data: task });
    })
  );

  router.patch(
    '/tasks/:id',
    asyncHandler(async (req, res) => {
      const input = parseBody(taskUpdateSchema, req.body);
      const existing = await db.tasks.findById(req.user!.id, getParam(req, 'id'));
      if (!existing) throw new AppError(404, 'Task not found.');

      const startTime = input.startTime ?? existing.startTime;
      const endTime = input.endTime ?? existing.endTime;
      if (endTime <= startTime) {
        throw new AppError(400, 'End time must be after start time.');
      }

      const now = new Date().toISOString();
      const updated = await db.tasks.update(req.user!.id, existing.id, {
        ...input,
        reminderTime: input.reminderTime === '' ? undefined : (input.reminderTime ?? existing.reminderTime),
        completedAt: input.status === 'completed' ? existing.completedAt || now : input.status ? undefined : existing.completedAt,
        updatedAt: now,
      });
      res.json({ success: true, data: updated });
    })
  );

  router.delete(
    '/tasks/:id',
    asyncHandler(async (req, res) => {
      const deleted = await db.tasks.delete(req.user!.id, getParam(req, 'id'));
      if (!deleted) throw new AppError(404, 'Task not found.');
      res.json({ success: true, data: { deleted: true } });
    })
  );

  // ============================
  // DAILY TARGETS MODULE
  // ============================
  router.get(
    '/targets',
    asyncHandler(async (req, res) => {
      const items = await db.targets.list(req.user!.id, {
        date: typeof req.query.date === 'string' ? req.query.date : undefined,
        from: typeof req.query.from === 'string' ? req.query.from : undefined,
        to: typeof req.query.to === 'string' ? req.query.to : undefined,
      });
      const achieved = items.filter((t) => t.status === 'achieved').length;
      const notAchieved = items.filter((t) => t.status === 'not_achieved').length;
      res.json({
        success: true,
        data: {
          items,
          report: {
            total: items.length,
            achieved,
            notAchieved,
            pending: items.length - achieved - notAchieved,
            achievementRate: items.length > 0 ? Math.round((achieved / items.length) * 100) : 0,
          },
        },
      });
    })
  );

  router.post(
    '/targets',
    asyncHandler(async (req, res) => {
      const input = parseBody(targetCreateSchema, req.body);
      const now = new Date().toISOString();
      const target = await db.targets.create({
        id: generateId(),
        userId: req.user!.id,
        title: input.title,
        description: input.description,
        date: input.date,
        isMain: input.isMain,
        priority: input.priority,
        deadline: input.deadline || undefined,
        progress: input.progress,
        status: input.progress >= 100 ? 'achieved' : 'pending',
        updates: input.progress > 0 ? [{ id: generateId(), progress: input.progress, note: 'Initial progress', createdAt: now }] : [],
        createdAt: now,
        updatedAt: now,
      });
      res.status(201).json({ success: true, data: target });
    })
  );

  router.patch(
    '/targets/:id',
    asyncHandler(async (req, res) => {
      const input = parseBody(targetCreateSchema.partial(), req.body);
      const existing = await db.targets.findById(req.user!.id, getParam(req, 'id'));
      if (!existing) throw new AppError(404, 'Daily target not found.');
      const updated = await db.targets.update(req.user!.id, existing.id, {
        ...input,
        deadline: input.deadline === '' ? undefined : (input.deadline ?? existing.deadline),
        updatedAt: new Date().toISOString(),
      });
      res.json({ success: true, data: updated });
    })
  );

  router.post(
    '/targets/:id/progress',
    asyncHandler(async (req, res) => {
      const input = parseBody(targetProgressSchema, req.body);
      const existing = await db.targets.findById(req.user!.id, getParam(req, 'id'));
      if (!existing) throw new AppError(404, 'Daily target not found.');
      const now = new Date().toISOString();
      const status = input.status ?? (input.progress >= 100 ? 'achieved' : existing.status === 'achieved' ? 'pending' : existing.status);
      const updated = await db.targets.update(req.user!.id, existing.id, {
        progress: input.progress,
        status,
        updates: [...existing.updates, { id: generateId(), progress: input.progress, note: input.note, createdAt: now }],
        updatedAt: now,
      });
      res.json({ success: true, data: updated });
    })
  );

  router.delete(
    '/targets/:id',
    asyncHandler(async (req, res) => {
      const ok = await db.targets.delete(req.user!.id, getParam(req, 'id'));
      if (!ok) throw new AppError(404, 'Daily target not found.');
      res.json({ success: true, data: { deleted: true } });
    })
  );

  // ============================
  // ISLAMIC HABITS MODULE
  // ============================
  router.get(
    '/habits',
    asyncHandler(async (req, res) => {
      const uid = req.user!.id;
      const settings = (await db.settings.get(uid)) || defaultSettings(uid);
      const date = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : todayInTimezone(settings.timezone);

      const habits = await db.habits.listHabits(uid);
      const logs = await db.habits.listLogs(uid);
      const dateLogs = new Map(logs.filter((l) => l.date === date).map((l) => [l.habitId, l]));

      const weekStart = addDays(date, -6);
      const monthStart = `${date.slice(0, 7)}-01`;

      const items = habits.map((h) => {
        const habitLogs = logs.filter((l) => l.habitId === h.id);
        const weekCompleted = habitLogs.filter((l) => l.completed && l.date >= weekStart && l.date <= date).length;
        const monthCompleted = habitLogs.filter((l) => l.completed && l.date >= monthStart && l.date <= date).length;
        const todayEntry = dateLogs.get(h.id);
        return {
          ...h,
          completed: Boolean(todayEntry?.completed),
          note: todayEntry?.note || '',
          streak: computeHabitStreak(logs, h.id, date),
          weekCompleted,
          monthCompleted,
        };
      });

      const prayers = items.filter((h) => h.category === 'prayer');
      const prayersCompleted = prayers.filter((p) => p.completed).length;

      res.json({
        success: true,
        data: {
          date,
          items,
          summary: {
            prayersCompleted,
            prayersTotal: prayers.length,
            prayerPercent: prayers.length > 0 ? Math.round((prayersCompleted / prayers.length) * 100) : 0,
            totalCompletedToday: items.filter((i) => i.completed).length,
            totalHabits: items.length,
          },
          history: logs.filter((l) => l.date >= addDays(date, -29) && l.date <= date),
        },
      });
    })
  );

  router.post(
    '/habits',
    asyncHandler(async (req, res) => {
      const input = parseBody(habitCreateSchema, req.body);
      const now = new Date().toISOString();
      const habit = await db.habits.createHabit({
        id: generateId(),
        userId: req.user!.id,
        name: input.name,
        category: input.category,
        description: input.description,
        isDefault: false,
        reminderTime: input.reminderTime || undefined,
        targetPerDay: input.targetPerDay,
        active: true,
        createdAt: now,
        updatedAt: now,
      });
      res.status(201).json({ success: true, data: habit });
    })
  );

  router.post(
    '/habits/:id/log',
    asyncHandler(async (req, res) => {
      const input = parseBody(habitLogSchema, req.body);
      const habit = await db.habits.findHabitById(req.user!.id, getParam(req, 'id'));
      if (!habit) throw new AppError(404, 'Habit not found.');

      const saved = await db.habits.upsertLog({
        id: generateId(),
        userId: req.user!.id,
        habitId: habit.id,
        date: input.date,
        completed: input.completed,
        note: input.note,
        updatedAt: new Date().toISOString(),
      });
      res.json({ success: true, data: saved });
    })
  );

  router.delete(
    '/habits/:id',
    asyncHandler(async (req, res) => {
      const ok = await db.habits.deleteHabit(req.user!.id, getParam(req, 'id'));
      if (!ok) throw new AppError(404, 'Habit not found.');
      res.json({ success: true, data: { deleted: true } });
    })
  );

  // ============================
  // 7-DAY & 21-DAY CHALLENGES MODULE
  // ============================
  router.get(
    '/challenges',
    asyncHandler(async (req, res) => {
      const uid = req.user!.id;
      const settings = (await db.settings.get(uid)) || defaultSettings(uid);
      const today = todayInTimezone(settings.timezone);
      const [challenges, checkIns] = await Promise.all([db.challenges.list(uid), db.challenges.listCheckIns(uid)]);
      res.json({
        success: true,
        data: challenges.map((c) => computeChallengeMetrics(c, checkIns, today)),
      });
    })
  );

  router.post(
    '/challenges',
    asyncHandler(async (req, res) => {
      const input = parseBody(challengeCreateSchema, req.body);
      const durationDays = input.type === '7-day' ? 7 : input.type === '21-day' ? 21 : input.durationDays;
      const endDate = addDays(input.startDate, durationDays - 1);
      const now = new Date().toISOString();
      const challenge = await db.challenges.create({
        id: generateId(),
        userId: req.user!.id,
        name: input.name,
        description: input.description,
        type: input.type,
        durationDays,
        startDate: input.startDate,
        endDate,
        category: input.category,
        dailyRequirements: input.dailyRequirements,
        reminderTime: input.reminderTime || undefined,
        icon: input.icon,
        color: input.color,
        createdAt: now,
        updatedAt: now,
      });
      res.status(201).json({ success: true, data: computeChallengeMetrics(challenge, [], input.startDate) });
    })
  );

  router.post(
    '/challenges/:id/check-in',
    asyncHandler(async (req, res) => {
      const input = parseBody(challengeCheckInSchema, req.body);
      const challenge = await db.challenges.findById(req.user!.id, getParam(req, 'id'));
      if (!challenge) throw new AppError(404, 'Challenge not found.');

      const existing = await db.challenges.findCheckInByDate(req.user!.id, challenge.id, input.date);
      if (existing) {
        throw new AppError(409, 'A check-in already exists for this challenge and date. Duplicate check-ins are prevented.', 'DUPLICATE_CHECKIN');
      }

      const created = await db.challenges.createCheckIn({
        id: generateId(),
        userId: req.user!.id,
        challengeId: challenge.id,
        date: input.date,
        status: input.status,
        note: input.note,
        proofUrl: sanitizeExternalUrl(input.proofUrl),
        createdAt: new Date().toISOString(),
      });

      const settings = (await db.settings.get(req.user!.id)) || defaultSettings(req.user!.id);
      const allCheckIns = await db.challenges.listCheckIns(req.user!.id, challenge.id);
      res.status(201).json({
        success: true,
        data: {
          checkIn: created,
          challenge: computeChallengeMetrics(challenge, allCheckIns, todayInTimezone(settings.timezone)),
        },
      });
    })
  );

  router.delete(
    '/challenges/:id',
    asyncHandler(async (req, res) => {
      const ok = await db.challenges.delete(req.user!.id, getParam(req, 'id'));
      if (!ok) throw new AppError(404, 'Challenge not found.');
      res.json({ success: true, data: { deleted: true } });
    })
  );

  // ============================
  // SOCIAL MEDIA TRACKER MODULE
  // ============================
  router.get(
    '/social-posts',
    asyncHandler(async (req, res) => {
      const posts = await db.socialPosts.list(req.user!.id, {
        platform: typeof req.query.platform === 'string' && req.query.platform !== 'all' ? req.query.platform : undefined,
        status: typeof req.query.status === 'string' && req.query.status !== 'all' ? req.query.status : undefined,
        from: typeof req.query.from === 'string' ? req.query.from : undefined,
        to: typeof req.query.to === 'string' ? req.query.to : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
      });
      res.json({
        success: true,
        data: {
          items: posts,
          stats: summarizeSocialPosts(posts),
        },
      });
    })
  );

  router.post(
    '/social-posts',
    asyncHandler(async (req, res) => {
      const input = parseBody(socialPostCreateSchema, req.body);
      const now = new Date().toISOString();
      const post = await db.socialPosts.create({
        id: generateId(),
        userId: req.user!.id,
        ...input,
        publishedUrl: sanitizeExternalUrl(input.publishedUrl),
        publishedAt: input.status === 'published' ? now : undefined,
        createdAt: now,
        updatedAt: now,
      });
      res.status(201).json({ success: true, data: post });
    })
  );

  router.patch(
    '/social-posts/:id',
    asyncHandler(async (req, res) => {
      const input = parseBody(socialPostUpdateSchema, req.body);
      const existing = await db.socialPosts.findById(req.user!.id, getParam(req, 'id'));
      if (!existing) throw new AppError(404, 'Post not found.');
      const now = new Date().toISOString();
      const updated = await db.socialPosts.update(req.user!.id, existing.id, {
        ...input,
        publishedUrl: input.publishedUrl !== undefined ? sanitizeExternalUrl(input.publishedUrl) : existing.publishedUrl,
        publishedAt: input.status === 'published' ? existing.publishedAt || now : existing.publishedAt,
        updatedAt: now,
      });
      res.json({ success: true, data: updated });
    })
  );

  router.delete(
    '/social-posts/:id',
    asyncHandler(async (req, res) => {
      const ok = await db.socialPosts.delete(req.user!.id, getParam(req, 'id'));
      if (!ok) throw new AppError(404, 'Post not found.');
      res.json({ success: true, data: { deleted: true } });
    })
  );

  // ============================
  // MONEY MANAGEMENT MODULE
  // ============================
  router.get(
    '/money',
    asyncHandler(async (req, res) => {
      const uid = req.user!.id;
      const settings = (await db.settings.get(uid)) || defaultSettings(uid);
      const today = todayInTimezone(settings.timezone);
      const direction = req.query.direction === 'receivable' || req.query.direction === 'payable' ? req.query.direction : undefined;

      const [records, payments] = await Promise.all([db.money.listRecords(uid, direction), db.money.listPayments(uid)]);
      const views = records.map((r) => enrichMoneyRecord(r, payments, today));
      const allViews = direction
        ? (await db.money.listRecords(uid)).map((r) => enrichMoneyRecord(r, payments, today))
        : views;

      // Group by person for Person Details view
      const byPersonMap = new Map<string, { personName: string; phone?: string; totalAmount: number; paidAmount: number; remainingAmount: number; records: typeof views }>();
      for (const v of views) {
        const key = v.personName.toLowerCase().trim();
        const entry = byPersonMap.get(key) || {
          personName: v.personName,
          phone: v.phone,
          totalAmount: 0,
          paidAmount: 0,
          remainingAmount: 0,
          records: [],
        };
        entry.totalAmount = roundCurrency(entry.totalAmount + v.originalAmount);
        entry.paidAmount = roundCurrency(entry.paidAmount + v.paidAmount);
        entry.remainingAmount = roundCurrency(entry.remainingAmount + v.remainingAmount);
        if (!entry.phone && v.phone) entry.phone = v.phone;
        entry.records.push(v);
        byPersonMap.set(key, entry);
      }

      res.json({
        success: true,
        data: {
          items: views,
          summary: computeMoneySummary(allViews),
          people: [...byPersonMap.values()],
        },
      });
    })
  );

  router.post(
    '/money',
    asyncHandler(async (req, res) => {
      const input = parseBody(moneyRecordCreateSchema, req.body);
      if (input.idempotencyKey) {
        const existing = await db.money.findRecordByIdempotencyKey(req.user!.id, input.idempotencyKey);
        if (existing) {
          const settings = (await db.settings.get(req.user!.id)) || defaultSettings(req.user!.id);
          const payments = await db.money.listPayments(req.user!.id, existing.id);
          res.json({ success: true, data: enrichMoneyRecord(existing, payments, todayInTimezone(settings.timezone)) });
          return;
        }
      }

      const now = new Date().toISOString();
      const created = await db.money.createRecord({
        id: generateId(),
        userId: req.user!.id,
        direction: input.direction,
        personName: input.personName,
        phone: input.phone,
        originalAmount: roundCurrency(input.originalAmount),
        reason: input.reason,
        transactionDate: input.transactionDate,
        dueDate: input.dueDate,
        notes: input.notes,
        idempotencyKey: input.idempotencyKey,
        createdAt: now,
        updatedAt: now,
      });

      const settings = (await db.settings.get(req.user!.id)) || defaultSettings(req.user!.id);
      res.status(201).json({ success: true, data: enrichMoneyRecord(created, [], todayInTimezone(settings.timezone)) });
    })
  );

  router.post(
    '/money/:id/payments',
    asyncHandler(async (req, res) => {
      const input = parseBody(moneyPaymentCreateSchema, req.body);
      const record = await db.money.findRecordById(req.user!.id, getParam(req, 'id'));
      if (!record) throw new AppError(404, 'Money record not found.');

      if (input.idempotencyKey) {
        const dup = await db.money.findPaymentByIdempotencyKey(req.user!.id, input.idempotencyKey);
        if (dup) {
          const settings = (await db.settings.get(req.user!.id)) || defaultSettings(req.user!.id);
          const payments = await db.money.listPayments(req.user!.id, record.id);
          res.json({ success: true, data: enrichMoneyRecord(record, payments, todayInTimezone(settings.timezone)) });
          return;
        }
      }

      const existingPayments = await db.money.listPayments(req.user!.id, record.id);
      const paidSoFar = roundCurrency(existingPayments.reduce((s, p) => s + p.amount, 0));
      const remaining = roundCurrency(record.originalAmount - paidSoFar);

      if (remaining <= 0) {
        throw new AppError(400, 'This record is already fully paid.');
      }
      if (input.amount > remaining + 0.001) {
        throw new AppError(400, `Payment exceeds remaining balance of ${remaining}.`);
      }

      await db.money.createPayment({
        id: generateId(),
        userId: req.user!.id,
        recordId: record.id,
        amount: roundCurrency(input.amount),
        date: input.date,
        method: input.method,
        note: input.note,
        idempotencyKey: input.idempotencyKey,
        createdAt: new Date().toISOString(),
      });

      const updatedPayments = await db.money.listPayments(req.user!.id, record.id);
      const settings = (await db.settings.get(req.user!.id)) || defaultSettings(req.user!.id);
      res.status(201).json({
        success: true,
        data: enrichMoneyRecord(record, updatedPayments, todayInTimezone(settings.timezone)),
      });
    })
  );

  router.delete(
    '/money/:id',
    asyncHandler(async (req, res) => {
      const ok = await db.money.deleteRecord(req.user!.id, getParam(req, 'id'));
      if (!ok) throw new AppError(404, 'Money record not found.');
      res.json({ success: true, data: { deleted: true } });
    })
  );

  // ============================
  // INCOME & EXPENSE MODULE
  // ============================
  router.get(
    '/finance',
    asyncHandler(async (req, res) => {
      const items = await db.finance.list(req.user!.id, {
        type: req.query.type === 'income' || req.query.type === 'expense' ? req.query.type : undefined,
        category: typeof req.query.category === 'string' && req.query.category !== 'all' ? req.query.category : undefined,
        from: typeof req.query.from === 'string' ? req.query.from : undefined,
        to: typeof req.query.to === 'string' ? req.query.to : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
      });
      res.json({
        success: true,
        data: {
          items,
          summary: summarizeFinance(items),
        },
      });
    })
  );

  router.post(
    '/finance',
    asyncHandler(async (req, res) => {
      const input = parseBody(financeCreateSchema, req.body);
      if (input.idempotencyKey) {
        const dup = await db.finance.findByIdempotencyKey(req.user!.id, input.idempotencyKey);
        if (dup) {
          res.json({ success: true, data: dup });
          return;
        }
      }
      const now = new Date().toISOString();
      const tx = await db.finance.create({
        id: generateId(),
        userId: req.user!.id,
        ...input,
        amount: roundCurrency(input.amount),
        createdAt: now,
        updatedAt: now,
      });
      res.status(201).json({ success: true, data: tx });
    })
  );

  router.delete(
    '/finance/:id',
    asyncHandler(async (req, res) => {
      const ok = await db.finance.delete(req.user!.id, getParam(req, 'id'));
      if (!ok) throw new AppError(404, 'Transaction not found.');
      res.json({ success: true, data: { deleted: true } });
    })
  );

  // ============================
  // SAVINGS TRACKER MODULE
  // ============================
  router.get(
    '/savings',
    asyncHandler(async (req, res) => {
      const [goals, txs] = await Promise.all([db.savings.listGoals(req.user!.id), db.savings.listTransactions(req.user!.id)]);
      const views = goals.map((g) => enrichSavingsGoal(g, txs));
      const totalSaved = roundCurrency(views.reduce((s, g) => s + g.currentAmount, 0));
      const totalTarget = roundCurrency(views.reduce((s, g) => s + g.targetAmount, 0));
      res.json({
        success: true,
        data: {
          items: views,
          summary: {
            totalSaved,
            totalTarget,
            totalRemaining: roundCurrency(Math.max(0, totalTarget - totalSaved)),
            overallPercent: totalTarget > 0 ? Math.min(100, Math.round((totalSaved / totalTarget) * 100)) : 0,
            completedGoals: views.filter((v) => v.isCompleted).length,
          },
        },
      });
    })
  );

  router.post(
    '/savings',
    asyncHandler(async (req, res) => {
      const input = parseBody(savingsGoalCreateSchema, req.body);
      const now = new Date().toISOString();
      const goal = await db.savings.createGoal({
        id: generateId(),
        userId: req.user!.id,
        ...input,
        targetAmount: roundCurrency(input.targetAmount),
        createdAt: now,
        updatedAt: now,
      });
      res.status(201).json({ success: true, data: enrichSavingsGoal(goal, []) });
    })
  );

  router.post(
    '/savings/:id/transactions',
    asyncHandler(async (req, res) => {
      const input = parseBody(savingsTxCreateSchema, req.body);
      const goal = await db.savings.findGoalById(req.user!.id, getParam(req, 'id'));
      if (!goal) throw new AppError(404, 'Savings goal not found.');

      if (input.idempotencyKey) {
        const dup = await db.savings.findTransactionByIdempotencyKey(req.user!.id, input.idempotencyKey);
        if (dup) {
          const txs = await db.savings.listTransactions(req.user!.id, goal.id);
          res.json({ success: true, data: enrichSavingsGoal(goal, txs) });
          return;
        }
      }

      const existingTxs = await db.savings.listTransactions(req.user!.id, goal.id);
      const currentBalance = roundCurrency(
        existingTxs.reduce((sum, tx) => (tx.type === 'deposit' ? sum + tx.amount : sum - tx.amount), 0)
      );
      if (input.type === 'withdrawal' && input.amount > currentBalance + 0.001) {
        throw new AppError(400, `Insufficient savings balance. Available balance is ${currentBalance}.`);
      }

      await db.savings.createTransaction({
        id: generateId(),
        userId: req.user!.id,
        goalId: goal.id,
        type: input.type,
        amount: roundCurrency(input.amount),
        date: input.date,
        note: input.note,
        idempotencyKey: input.idempotencyKey,
        createdAt: new Date().toISOString(),
      });

      const updatedTxs = await db.savings.listTransactions(req.user!.id, goal.id);
      res.status(201).json({ success: true, data: enrichSavingsGoal(goal, updatedTxs) });
    })
  );

  router.delete(
    '/savings/:id',
    asyncHandler(async (req, res) => {
      const ok = await db.savings.deleteGoal(req.user!.id, getParam(req, 'id'));
      if (!ok) throw new AppError(404, 'Savings goal not found.');
      res.json({ success: true, data: { deleted: true } });
    })
  );

  // ============================
  // CUSTOM REMINDERS MODULE
  // ============================
  router.get(
    '/reminders',
    asyncHandler(async (req, res) => {
      const items = await db.reminders.list(req.user!.id, {
        category: typeof req.query.category === 'string' && req.query.category !== 'all' ? req.query.category : undefined,
        active: req.query.active === 'true' ? true : req.query.active === 'false' ? false : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
      });
      res.json({ success: true, data: items });
    })
  );

  router.post(
    '/reminders',
    asyncHandler(async (req, res) => {
      const input = parseBody(reminderCreateSchema, req.body);
      const now = new Date().toISOString();
      const reminder = await db.reminders.create({
        id: generateId(),
        userId: req.user!.id,
        ...input,
        createdAt: now,
        updatedAt: now,
      });
      if (reminder.active) {
        await scheduler.scheduleNotification({
          userId: req.user!.id,
          category: reminder.category as NotificationCategory,
          title: reminder.title,
          body: reminder.description || `Reminder scheduled for ${reminder.date} at ${reminder.time}`,
          url: '/reminders',
          scheduledFor: `${reminder.date}T${reminder.time}:00Z`,
          idempotencyKey: `reminder:${reminder.id}:${reminder.date}:${reminder.time}`,
        });
      }
      res.status(201).json({ success: true, data: reminder });
    })
  );

  router.patch(
    '/reminders/:id',
    asyncHandler(async (req, res) => {
      const input = parseBody(reminderCreateSchema.partial(), req.body);
      const updated = await db.reminders.update(req.user!.id, getParam(req, 'id'), {
        ...input,
        updatedAt: new Date().toISOString(),
      });
      if (!updated) throw new AppError(404, 'Reminder not found.');
      res.json({ success: true, data: updated });
    })
  );

  router.delete(
    '/reminders/:id',
    asyncHandler(async (req, res) => {
      const ok = await db.reminders.delete(req.user!.id, getParam(req, 'id'));
      if (!ok) throw new AppError(404, 'Reminder not found.');
      res.json({ success: true, data: { deleted: true } });
    })
  );

  // ============================
  // NOTIFICATIONS MODULE
  // ============================
  router.get(
    '/notifications',
    asyncHandler(async (req, res) => {
      const uid = req.user!.id;
      const [preferences, subscriptions, history] = await Promise.all([
        db.notifications.getPreferences(uid),
        db.notifications.listSubscriptions(uid),
        db.notifications.listRecords(uid, { limit: 100 }),
      ]);
      res.json({
        success: true,
        data: {
          preferences: preferences || defaultNotificationPreferences(uid),
          subscriptions,
          history,
          providerStatus: scheduler.providerStatus,
        },
      });
    })
  );

  router.patch(
    '/notifications/preferences',
    asyncHandler(async (req, res) => {
      const input = parseBody(notificationPrefsSchema, req.body);
      const existing = (await db.notifications.getPreferences(req.user!.id)) || defaultNotificationPreferences(req.user!.id);
      const saved = await db.notifications.upsertPreferences({
        ...existing,
        ...input,
        categories: input.categories ? { ...existing.categories, ...input.categories } : existing.categories,
        userId: req.user!.id,
        updatedAt: new Date().toISOString(),
      });
      res.json({ success: true, data: saved });
    })
  );

  router.post(
    '/notifications/subscriptions',
    asyncHandler(async (req, res) => {
      const input = parseBody(subscriptionSchema, req.body);
      const sub = await db.notifications.upsertSubscription({
        id: generateId(),
        userId: req.user!.id,
        ...input,
        createdAt: new Date().toISOString(),
      });
      res.status(201).json({ success: true, data: sub });
    })
  );

  router.delete(
    '/notifications/subscriptions/:id',
    asyncHandler(async (req, res) => {
      const ok = await db.notifications.deleteSubscription(req.user!.id, getParam(req, 'id'));
      if (!ok) throw new AppError(404, 'Subscription not found.');
      res.json({ success: true, data: { deleted: true } });
    })
  );

  router.post(
    '/notifications/test',
    asyncHandler(async (req, res) => {
      const record = await scheduler.scheduleNotification({
        userId: req.user!.id,
        category: 'custom',
        title: 'Mera Reminder Test Notification',
        body: 'Notification pipeline checked. OS sound and vibration follow device settings.',
        url: '/notifications',
        scheduledFor: new Date().toISOString(),
        idempotencyKey: `test:${req.user!.id}:${Date.now()}`,
      });
      const dispatch = await scheduler.processDueNotifications(new Date());
      const updated = await db.notifications.findRecordById(req.user!.id, record.id);
      res.json({
        success: true,
        data: {
          notification: updated || record,
          dispatch,
          providerStatus: scheduler.providerStatus,
        },
      });
    })
  );

  router.post(
    '/notifications/:id/open',
    asyncHandler(async (req, res) => {
      const updated = await db.notifications.updateRecord(req.user!.id, getParam(req, 'id'), {
        status: 'opened',
        openedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      if (!updated) throw new AppError(404, 'Notification not found.');
      res.json({ success: true, data: updated });
    })
  );

  router.post(
    '/notifications/:id/snooze',
    asyncHandler(async (req, res) => {
      const schema = z.object({ minutes: z.number().int().min(1).max(120).default(10) });
      const { minutes } = parseBody(schema, req.body || {});
      const nextIso = new Date(Date.now() + minutes * 60_000).toISOString();
      const updated = await db.notifications.updateRecord(req.user!.id, getParam(req, 'id'), {
        status: 'scheduled',
        scheduledFor: nextIso,
        updatedAt: new Date().toISOString(),
      });
      if (!updated) throw new AppError(404, 'Notification not found.');
      res.json({ success: true, data: updated });
    })
  );

  // ============================
  // REPORTS & ANALYTICS MODULE
  // ============================
  router.get(
    '/reports',
    asyncHandler(async (req, res) => {
      const uid = req.user!.id;
      const settings = (await db.settings.get(uid)) || defaultSettings(uid);
      const today = todayInTimezone(settings.timezone);

      const [tasks, targets, habits, habitLogs, challenges, checkIns, socialPosts, moneyRecords, moneyPayments, financeTx, savingsGoals, savingsTx] =
        await Promise.all([
          db.tasks.list(uid),
          db.targets.list(uid),
          db.habits.listHabits(uid),
          db.habits.listLogs(uid),
          db.challenges.list(uid),
          db.challenges.listCheckIns(uid),
          db.socialPosts.list(uid),
          db.money.listRecords(uid),
          db.money.listPayments(uid),
          db.finance.list(uid),
          db.savings.listGoals(uid),
          db.savings.listTransactions(uid),
        ]);

      const productivitySeries = buildMonthlyProductivitySeries(tasks, targets, today, 14);
      const nonCancelled = tasks.filter((t) => t.status !== 'cancelled');
      const taskBreakdown = {
        completed: nonCancelled.filter((t) => t.status === 'completed').length,
        missed: nonCancelled.filter((t) => t.status === 'missed').length,
        pending: nonCancelled.filter((t) => t.status === 'pending' || t.status === 'in_progress').length,
        total: nonCancelled.length,
      };
      const targetSuccessRate = targets.length > 0
        ? Math.round((targets.filter((t) => t.status === 'achieved').length / targets.length) * 100)
        : 0;

      const last30 = addDays(today, -29);
      const prayerIds = new Set(habits.filter((h) => h.category === 'prayer').map((h) => h.id));
      const sadqaIds = new Set(habits.filter((h) => h.category === 'sadqa').map((h) => h.id));
      const prayerLogs30 = habitLogs.filter((l) => prayerIds.has(l.habitId) && l.date >= last30 && l.date <= today);
      const sadqaLogs30 = habitLogs.filter((l) => sadqaIds.has(l.habitId) && l.date >= last30 && l.date <= today);

      const challengeStats = challenges.map((c) => computeChallengeMetrics(c, checkIns, today));
      const moneyViews = moneyRecords.map((r) => enrichMoneyRecord(r, moneyPayments, today));
      const savingsViews = savingsGoals.map((g) => enrichSavingsGoal(g, savingsTx));

      res.json({
        success: true,
        data: {
          today,
          productivity: {
            series: productivitySeries,
            taskBreakdown,
            targetSuccessRate,
          },
          habits: {
            prayerCompleted30d: prayerLogs30.filter((l) => l.completed).length,
            prayerLogged30d: prayerLogs30.length,
            sadqaCompleted30d: sadqaLogs30.filter((l) => l.completed).length,
            byHabit: habits.map((h) => ({
              id: h.id,
              name: h.name,
              category: h.category,
              completed30d: habitLogs.filter((l) => l.habitId === h.id && l.completed && l.date >= last30 && l.date <= today).length,
              streak: computeHabitStreak(habitLogs, h.id, today),
            })),
          },
          challenges: challengeStats,
          financial: {
            ...summarizeFinance(financeTx),
            moneySummary: computeMoneySummary(moneyViews),
            savingsSummary: {
              totalSaved: roundCurrency(savingsViews.reduce((s, g) => s + g.currentAmount, 0)),
              totalTarget: roundCurrency(savingsViews.reduce((s, g) => s + g.targetAmount, 0)),
              goals: savingsViews,
            },
          },
          social: summarizeSocialPosts(socialPosts),
        },
      });
    })
  );

  // ============================
  // GLOBAL SEARCH MODULE
  // ============================
  router.get(
    '/search',
    asyncHandler(async (req, res) => {
      const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
      if (!q) {
        res.json({ success: true, data: { tasks: [], targets: [], reminders: [], challenges: [], money: [], social: [] } });
        return;
      }

      const uid = req.user!.id;
      const [tasks, targets, reminders, challenges, money, social] = await Promise.all([
        db.tasks.list(uid, { search: q }),
        db.targets.list(uid),
        db.reminders.list(uid, { search: q }),
        db.challenges.list(uid),
        db.money.listRecords(uid),
        db.socialPosts.list(uid, { search: q }),
      ]);

      res.json({
        success: true,
        data: {
          tasks: tasks.slice(0, 6),
          targets: targets.filter((t) => (`${t.title} ${t.description}`).toLowerCase().includes(q)).slice(0, 5),
          reminders: reminders.slice(0, 6),
          challenges: challenges.filter((c) => (`${c.name} ${c.description} ${c.category}`).toLowerCase().includes(q)).slice(0, 5),
          money: money.filter((m) => (`${m.personName} ${m.reason} ${m.notes || ''}`).toLowerCase().includes(q)).slice(0, 6),
          social: social.slice(0, 5),
        },
      });
    })
  );

  return router;
}
