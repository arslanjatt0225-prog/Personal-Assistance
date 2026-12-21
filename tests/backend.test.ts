import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../backend/src/app.ts';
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
import { hashPassword, hashToken, parseCookies, verifyPassword } from '../backend/src/utils/authCrypto.ts';
import {
  computeChallengeMetrics,
  computeHabitStreak,
  computeMoneyStatus,
  computeMoneySummary,
  detectOverlappingTaskIds,
  roundCurrency,
} from '../backend/src/utils/businessLogic.ts';
import { sanitizeExternalUrl, sanitizeNotificationUrl, taskCreateSchema } from '../backend/src/utils/validation.ts';

test('All 21 Mongoose models (18 domain + 3 auth) are registered', () => {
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

test('scrypt password hashing & verification plus cookie/token helpers', async () => {
  const hash = await hashPassword('StrongPass!2026');
  assert.ok(hash.startsWith('scrypt$'));
  assert.notEqual(hash, 'StrongPass!2026');
  assert.equal(await verifyPassword('StrongPass!2026', hash), true);
  assert.equal(await verifyPassword('WrongPass!2026', hash), false);
  assert.equal(await verifyPassword('StrongPass!2026', 'invalid-format'), false);

  const cookies = parseCookies('foo=bar; mera_session=abc%3D123; theme=dark');
  assert.equal(cookies.mera_session, 'abc=123');
  assert.equal(cookies.theme, 'dark');

  assert.equal(hashToken('tok_1').length, 64);
  assert.notEqual(hashToken('tok_1'), hashToken('tok_2'));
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

test('Express API returns honest 503 when MongoDB is unconfigured', async () => {
  const prevMongo = process.env.MONGODB_URI;
  const prevEnv = process.env.NODE_ENV;
  delete process.env.MONGODB_URI;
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
    const healthJson = (await healthRes.json()) as { data: { engine: string; database: { connected: boolean } } };
    assert.equal(healthJson.data.engine, 'mongodb-mongoose');
    assert.equal(healthJson.data.database.connected, false);

    // Private routes and auth routes return honest 503 when MongoDB is disconnected
    const tasksRes = await fetch(`${base}/api/tasks`);
    assert.equal(tasksRes.status, 503);

    const meRes = await fetch(`${base}/api/auth/me`);
    assert.equal(meRes.status, 503);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (prevMongo !== undefined) process.env.MONGODB_URI = prevMongo;
    if (prevEnv !== undefined) process.env.NODE_ENV = prevEnv;
    else delete process.env.NODE_ENV;
  }
});
