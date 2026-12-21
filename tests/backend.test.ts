import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../backend/src/app.ts';
import { constantTimeBearerMatch, signOwnerCookieValue } from '../backend/src/middleware/accessControl.ts';
import {
  AuthSessionModel,
  ChallengeModel,
  DailyTargetModel,
  ExpenseModel,
  HabitEntryModel,
  HabitModel,
  IncomeModel,
  NotificationHistoryModel,
  NotificationSettingModel,
  PasswordResetTokenModel,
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
} from '../backend/src/models/index.ts';
import {
  computeChallengeMetrics,
  computeHabitStreak,
  computeMoneyStatus,
  computeMoneySummary,
  detectOverlappingTaskIds,
  roundCurrency,
} from '../backend/src/utils/businessLogic.ts';
import { sanitizeExternalUrl, sanitizeNotificationUrl, taskCreateSchema } from '../backend/src/utils/validation.ts';

test('All 21 existing Mongoose models remain registered and preserved', () => {
  const models = [
    UserSettingModel,
    TaskModel,
    DailyTargetModel,
    HabitModel,
    HabitEntryModel,
    ChallengeModel,
    SocialMediaPostModel,
    ReceivableModel,
    PayableModel,
    PaymentTransactionModel,
    IncomeModel,
    ExpenseModel,
    SavingsGoalModel,
    SavingsTransactionModel,
    ReminderModel,
    NotificationSettingModel,
    NotificationHistoryModel,
    PushSubscriptionModel,
    UserModel,
    AuthSessionModel,
    PasswordResetTokenModel,
  ];
  assert.equal(models.length, 21);
  for (const m of models) {
    assert.ok(m.modelName, 'Model must have a name');
  }
});

test('Single-owner bearer & signed cookie helpers verify accurately', () => {
  assert.equal(constantTimeBearerMatch('Bearer super-secret-key', 'super-secret-key'), true);
  assert.equal(constantTimeBearerMatch('Bearer wrong-key', 'super-secret-key'), false);
  assert.equal(constantTimeBearerMatch(undefined, 'super-secret-key'), false);
  assert.equal(signOwnerCookieValue('key-a'), signOwnerCookieValue('key-a'));
  assert.notEqual(signOwnerCookieValue('key-a'), signOwnerCookieValue('key-b'));
});

test('Business logic: task overlaps, habit streaks, challenge metrics, money status', () => {
  const overlaps = detectOverlappingTaskIds([
    { id: '1', date: '2026-06-01', startTime: '09:00', endTime: '10:30', status: 'pending' },
    { id: '2', date: '2026-06-01', startTime: '10:00', endTime: '11:00', status: 'pending' },
    { id: '3', date: '2026-06-01', startTime: '11:00', endTime: '12:00', status: 'pending' },
  ]);
  assert.deepEqual([...overlaps].sort(), ['1', '2']);

  const streak = computeHabitStreak(
    [
      { habitId: 'h1', date: '2026-06-03', completed: true },
      { habitId: 'h1', date: '2026-06-02', completed: true },
      { habitId: 'h1', date: '2026-06-01', completed: false },
    ],
    'h1',
    '2026-06-03'
  );
  assert.equal(streak, 2);

  const ch = computeChallengeMetrics(
    { id: 'c1', durationDays: 7 },
    [
      { challengeId: 'c1', date: '2026-06-01', status: 'completed' },
      { challengeId: 'c1', date: '2026-06-02', status: 'completed' },
      { challengeId: 'c1', date: '2026-06-03', status: 'missed' },
    ],
    '2026-06-03'
  );
  assert.equal(ch.completedDays, 2);
  assert.equal(ch.missedDays, 1);
  assert.equal(ch.bestStreak, 2);

  assert.equal(roundCurrency(10.1 + 20.2), 30.3);
  assert.equal(computeMoneyStatus(1000, 1000, '2026-01-01', '2026-06-01').status, 'fully_paid');
  assert.equal(computeMoneyStatus(1000, 200, '2026-01-01', '2026-06-01').status, 'overdue');
  assert.equal(computeMoneyStatus(1000, 200, '2026-12-01', '2026-06-01').status, 'partially_paid');

  const summary = computeMoneySummary([
    { direction: 'receivable', originalAmount: 500, paidAmount: 200, remainingAmount: 300, status: 'partially_paid' },
    { direction: 'payable', originalAmount: 400, paidAmount: 0, remainingAmount: 400, status: 'overdue' },
  ]);
  assert.equal(summary.outstandingReceivables, 300);
  assert.equal(summary.outstandingPayables, 400);
  assert.equal(summary.overdueAmounts, 400);
});

test('Validation & URL sanitization block dangerous protocols', () => {
  assert.equal(sanitizeExternalUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeExternalUrl('https://example.com/post'), 'https://example.com/post');
  assert.equal(sanitizeNotificationUrl('//evil.com'), '/');
  assert.equal(sanitizeNotificationUrl('/reminders'), '/reminders');

  assert.throws(() =>
    taskCreateSchema.parse({ title: 'Bad time', date: '2026-06-01', startTime: '14:00', endTime: '13:00' })
  );
  const ok = taskCreateSchema.parse({ title: 'Good', date: '2026-06-01', startTime: '09:00', endTime: '10:00' });
  assert.equal(ok.title, 'Good');
});

test('Express API fails closed in production and returns 503 when MongoDB is unconfigured', async () => {
  const prevMongo = process.env.MONGODB_URI;
  const prevKey = process.env.OWNER_ACCESS_KEY;
  const prevEnv = process.env.NODE_ENV;
  delete process.env.MONGODB_URI;
  delete process.env.OWNER_ACCESS_KEY;
  process.env.NODE_ENV = 'test';

  const app = createApp();
  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = (server.address() as { port: number }).port;
  const base = `http://127.0.0.1:${port}`;

  try {
    const healthRes = await fetch(`${base}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as {
      data: { status: string; engine: string; database: { connected: boolean } };
    };
    assert.equal(healthJson.data.status, 'degraded');
    assert.equal(healthJson.data.engine, 'mongodb-mongoose');
    assert.equal(healthJson.data.database.connected, false);

    // Private route returns honest 503 when MongoDB is disconnected
    assert.equal((await fetch(`${base}/api/tasks`)).status, 503);

    // Removed Login/Signup routes are never mounted (404 when DB connected, 503 before router mount when DB unconfigured)
    assert.ok([404, 503].includes((await fetch(`${base}/api/auth/login`, { method: 'POST' })).status));
    assert.ok([404, 503].includes((await fetch(`${base}/api/auth/register`, { method: 'POST' })).status));

    // Owner activation succeeds with matching key and rejects wrong key
    process.env.OWNER_ACCESS_KEY = 'test-owner-key-123';
    assert.equal(
      (await fetch(`${base}/api/owner/activate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: 'wrong' }),
      })).status,
      401
    );
    const actRes = await fetch(`${base}/api/owner/activate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'test-owner-key-123' }),
    });
    assert.equal(actRes.status, 200);
    assert.ok(actRes.headers.get('set-cookie')?.includes('mera_owner='));

    // Production fail-closed when OWNER_ACCESS_KEY is unset
    delete process.env.OWNER_ACCESS_KEY;
    process.env.NODE_ENV = 'production';
    assert.equal((await fetch(`${base}/api/owner/activate`, { method: 'POST' })).status, 503);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (prevMongo !== undefined) process.env.MONGODB_URI = prevMongo;
    if (prevKey !== undefined) process.env.OWNER_ACCESS_KEY = prevKey;
    else delete process.env.OWNER_ACCESS_KEY;
    if (prevEnv !== undefined) process.env.NODE_ENV = prevEnv;
    else delete process.env.NODE_ENV;
  }
});
