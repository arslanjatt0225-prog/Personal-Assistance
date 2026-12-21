import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { connectMongoDB, getDatabaseStatus } from '../config/database.ts';
import {
  OWNER_COOKIE_NAME,
  constantTimeBearerMatch,
  constantTimeSecretMatch,
  createRateLimiter,
  getConfiguredOwnerAccessKey,
  isOwnerLockConfigured,
  isProductionLockMissing,
  requireCronSecret,
  requireDatabase,
  requireOwnerAccess,
  setOwnerCookie,
  signOwnerCookieValue,
} from '../middleware/accessControl.ts';
import { parseCookies } from '../utils/authCrypto.ts';
import { getWebPushStatus } from '../services/notificationService.ts';
import {
  checkInChallenge,
  createChallenge,
  createHabit,
  createReminder,
  createSocialPost,
  createTarget,
  createTask,
  deleteChallenge,
  deleteHabit,
  deleteReminder,
  deleteSocialPost,
  deleteTarget,
  deleteTask,
  listChallenges,
  listHabits,
  listReminders,
  listSocialPosts,
  listTargets,
  listTasks,
  logHabit,
  updateReminder,
  updateSocialPost,
  updateTarget,
  updateTask,
} from '../controllers/dataControllers.ts';
import {
  addMoneyPayment,
  addSavingsTransaction,
  createFinanceEntry,
  createMoneyRecord,
  createSavingsGoal,
  deleteFinanceEntry,
  deleteMoneyRecord,
  deleteSavingsGoal,
  listFinance,
  listMoneyRecords,
  listSavingsGoals,
} from '../controllers/financeControllers.ts';
import {
  cronDispatch,
  deletePushSubscription,
  exportAllData,
  getDashboard,
  getNotificationsOverview,
  getReports,
  getSettings,
  globalSearch,
  markNotificationOpened,
  savePushSubscription,
  snoozeNotification,
  triggerTestNotification,
  updateNotificationPrefs,
  updateSettings,
} from '../controllers/overviewControllers.ts';

const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

function healthPayload(req: Request) {
  const db = getDatabaseStatus();
  const push = getWebPushStatus();
  const expectedKey = getConfiguredOwnerAccessKey();
  const cookies = parseCookies(req.headers.cookie);
  const validCookie =
    Boolean(expectedKey) &&
    Boolean(cookies[OWNER_COOKIE_NAME]) &&
    constantTimeSecretMatch(cookies[OWNER_COOKIE_NAME], signOwnerCookieValue(expectedKey));
  const validBearer = Boolean(expectedKey) && constantTimeBearerMatch(req.headers.authorization, expectedKey);

  return {
    status: db.connected ? 'ok' : 'degraded',
    engine: 'mongodb-mongoose',
    database: db,
    ownerLockEnabled: isOwnerLockConfigured(),
    productionLockMissing: isProductionLockMissing(),
    ownerPaired: !expectedKey || validCookie || validBearer,
    webPushConfigured: push.configured,
  };
}

export function createApiRouter(): Router {
  const router = Router();
  const limiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 25,
    message: 'Too many attempts. Please wait a minute.',
  });

  // Public non-secret health & reconnect endpoints
  router.get('/health', (req, res) => {
    res.json({ success: true, data: healthPayload(req) });
  });

  router.post(
    '/health/reconnect',
    limiter,
    asyncHandler(async (req, res) => {
      await connectMongoDB();
      res.json({ success: true, data: healthPayload(req) });
    })
  );

  // Silent single-owner device pairing endpoint (no Login/Signup UI)
  router.post('/owner/activate', limiter, (req, res) => {
    const expectedKey = getConfiguredOwnerAccessKey();
    if (isProductionLockMissing()) {
      res.status(503).json({
        success: false,
        error: 'OWNER_ACCESS_KEY is not configured on the backend server.',
        code: 'OWNER_LOCK_UNCONFIGURED',
      });
      return;
    }
    if (!expectedKey) {
      res.json({ success: true, data: { paired: true, required: false } });
      return;
    }

    const bodyKey = typeof req.body?.key === 'string' ? req.body.key.trim() : '';
    const validBearer = constantTimeBearerMatch(req.headers.authorization, expectedKey);
    const validBody = Boolean(bodyKey) && constantTimeSecretMatch(bodyKey, expectedKey);

    if (!validBearer && !validBody) {
      res.status(401).json({
        success: false,
        error: 'Invalid owner access key.',
        code: 'OWNER_KEY_REQUIRED',
      });
      return;
    }

    setOwnerCookie(req, res, expectedKey);
    res.json({ success: true, data: { paired: true, required: true } });
  });

  // Server-side cron endpoint for background Web Push dispatch
  router.post('/cron/dispatch-notifications', requireCronSecret, requireDatabase, asyncHandler(cronDispatch));

  // Protect ALL private personal & financial API routes with DB check + single-owner backend guard
  router.use(requireDatabase);
  router.use(requireOwnerAccess);

  // Overview, Search, Reports, Settings, Export
  router.get('/dashboard', asyncHandler(getDashboard));
  router.get('/reports', asyncHandler(getReports));
  router.get('/search', asyncHandler(globalSearch));
  router.get('/settings', asyncHandler(getSettings));
  router.put('/settings', asyncHandler(updateSettings));
  router.get('/export', asyncHandler(exportAllData));

  // Tasks
  router.get('/tasks', asyncHandler(listTasks));
  router.post('/tasks', asyncHandler(createTask));
  router.put('/tasks/:id', asyncHandler(updateTask));
  router.delete('/tasks/:id', asyncHandler(deleteTask));

  // Daily Targets
  router.get('/targets', asyncHandler(listTargets));
  router.post('/targets', asyncHandler(createTarget));
  router.put('/targets/:id', asyncHandler(updateTarget));
  router.delete('/targets/:id', asyncHandler(deleteTarget));

  // Habits & Habit Entries
  router.get('/habits', asyncHandler(listHabits));
  router.post('/habits', asyncHandler(createHabit));
  router.post('/habits/:id/log', asyncHandler(logHabit));
  router.delete('/habits/:id', asyncHandler(deleteHabit));

  // Challenges & Check-ins
  router.get('/challenges', asyncHandler(listChallenges));
  router.post('/challenges', asyncHandler(createChallenge));
  router.post('/challenges/:id/check-in', asyncHandler(checkInChallenge));
  router.delete('/challenges/:id', asyncHandler(deleteChallenge));

  // Social Media Posts
  router.get('/social', asyncHandler(listSocialPosts));
  router.post('/social', asyncHandler(createSocialPost));
  router.put('/social/:id', asyncHandler(updateSocialPost));
  router.delete('/social/:id', asyncHandler(deleteSocialPost));

  // Money Management (Receivables, Payables, Payment Transactions)
  router.get('/money', asyncHandler(listMoneyRecords));
  router.post('/money', asyncHandler(createMoneyRecord));
  router.post('/money/:id/payments', asyncHandler(addMoneyPayment));
  router.delete('/money/:id', asyncHandler(deleteMoneyRecord));

  // Income & Expenses
  router.get('/finance', asyncHandler(listFinance));
  router.post('/finance', asyncHandler(createFinanceEntry));
  router.delete('/finance/:id', asyncHandler(deleteFinanceEntry));

  // Savings Tracker
  router.get('/savings', asyncHandler(listSavingsGoals));
  router.post('/savings', asyncHandler(createSavingsGoal));
  router.post('/savings/:id/transactions', asyncHandler(addSavingsTransaction));
  router.delete('/savings/:id', asyncHandler(deleteSavingsGoal));

  // Reminders
  router.get('/reminders', asyncHandler(listReminders));
  router.post('/reminders', asyncHandler(createReminder));
  router.put('/reminders/:id', asyncHandler(updateReminder));
  router.delete('/reminders/:id', asyncHandler(deleteReminder));

  // Notifications & Standard Web Push
  router.get('/notifications', asyncHandler(getNotificationsOverview));
  router.put('/notifications/settings', asyncHandler(updateNotificationPrefs));
  router.post('/notifications/subscriptions', asyncHandler(savePushSubscription));
  router.delete('/notifications/subscriptions/:id', asyncHandler(deletePushSubscription));
  router.post('/notifications/:id/open', asyncHandler(markNotificationOpened));
  router.post('/notifications/:id/snooze', asyncHandler(snoozeNotification));
  router.post('/notifications/test', asyncHandler(triggerTestNotification));

  return router;
}
