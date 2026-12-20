import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server/app.ts';
import { TemporaryMemoryDataAdapter } from '../server/repositories/memoryAdapter.ts';

async function startTestServer() {
  const adapter = new TemporaryMemoryDataAdapter();
  const { app, scheduler } = createApp(adapter);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}/api`;

  const req = async (path: string, options: { method?: string; token?: string; body?: unknown } = {}) => {
    const res = await fetch(`${baseUrl}${path}`, {
      method: options.method || 'GET',
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const json = await res.json();
    return { status: res.status, json };
  };

  const close = () => new Promise<void>((resolve) => server.close(() => resolve()));
  return { req, close, scheduler };
}

test('Mera Reminder full backend workflows, business logic, and user isolation', async () => {
  const { req, close } = await startTestServer();
  try {
    // 1. Health reports temporary adapter honestly
    const health = await req('/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.data.isTemporary, true);
    assert.equal(health.json.data.isPersistent, false);

    // 2. Unauthenticated access rejected
    const unauth = await req('/tasks');
    assert.equal(unauth.status, 401);

    // 3. Register User A & User B
    const regA = await req('/auth/register', {
      method: 'POST',
      body: { name: 'Arslan Jutt', email: 'arslan@example.com', password: 'Password123!' },
    });
    assert.equal(regA.status, 201);
    const tokenA = regA.json.data.token;

    const dup = await req('/auth/register', {
      method: 'POST',
      body: { name: 'Arslan Dup', email: 'arslan@example.com', password: 'Password123!' },
    });
    assert.equal(dup.status, 409);

    const badLogin = await req('/auth/login', {
      method: 'POST',
      body: { email: 'arslan@example.com', password: 'wrong' },
    });
    assert.equal(badLogin.status, 401);

    const regB = await req('/auth/register', {
      method: 'POST',
      body: { name: 'Other User', email: 'other@example.com', password: 'Password123!' },
    });
    assert.equal(regB.status, 201);
    const tokenB = regB.json.data.token;

    // 4. Tasks CRUD, validation, overlap detection, and user isolation
    const invalidTask = await req('/tasks', {
      method: 'POST',
      token: tokenA,
      body: { title: 'Bad Time', date: '2026-12-20', startTime: '14:00', endTime: '13:00' },
    });
    assert.equal(invalidTask.status, 400);

    const task1 = await req('/tasks', {
      method: 'POST',
      token: tokenA,
      body: { title: 'Morning Study', date: '2026-12-20', startTime: '09:00', endTime: '11:00', category: 'Study', priority: 'high' },
    });
    assert.equal(task1.status, 201);

    const task2 = await req('/tasks', {
      method: 'POST',
      token: tokenA,
      body: { title: 'Overlapping Call', date: '2026-12-20', startTime: '10:00', endTime: '11:30', category: 'Work', priority: 'medium' },
    });
    assert.equal(task2.status, 201);

    const listA = await req('/tasks?date=2026-12-20', { token: tokenA });
    assert.equal(listA.json.data.summary.overlapCount, 2);

    // User B cannot see or delete User A's task
    const listB = await req('/tasks?date=2026-12-20', { token: tokenB });
    assert.equal(listB.json.data.items.length, 0);
    const crossDel = await req(`/tasks/${task1.json.data.id}`, { method: 'DELETE', token: tokenB });
    assert.equal(crossDel.status, 404);

    // 5. Islamic Habits: 5 prayers initialized as NOT completed
    const habitsRes = await req('/habits?date=2026-12-20', { token: tokenA });
    assert.equal(habitsRes.json.data.summary.prayersTotal, 5);
    assert.equal(habitsRes.json.data.summary.prayersCompleted, 0);

    const fajr = habitsRes.json.data.items.find((h: { name: string }) => h.name === 'Fajr');
    assert.ok(fajr);
    await req(`/habits/${fajr.id}/log`, {
      method: 'POST',
      token: tokenA,
      body: { date: '2026-12-20', completed: true, note: 'On time' },
    });
    const habitsAfter = await req('/habits?date=2026-12-20', { token: tokenA });
    assert.equal(habitsAfter.json.data.summary.prayersCompleted, 1);
    assert.equal(habitsAfter.json.data.items.find((h: { name: string }) => h.name === 'Fajr').streak, 1);

    // 6. Challenges: duplicate check-in blocked
    const ch = await req('/challenges', {
      method: 'POST',
      token: tokenA,
      body: { name: '7 Days Early Wake-up', type: '7-day', startDate: '2026-12-18', category: 'Routine' },
    });
    assert.equal(ch.status, 201);
    const chId = ch.json.data.id;

    const ci1 = await req(`/challenges/${chId}/check-in`, {
      method: 'POST',
      token: tokenA,
      body: { date: '2026-12-20', status: 'completed', note: 'Woke up at 5 AM' },
    });
    assert.equal(ci1.status, 201);
    assert.equal(ci1.json.data.challenge.completedDays, 1);

    const ciDup = await req(`/challenges/${chId}/check-in`, {
      method: 'POST',
      token: tokenA,
      body: { date: '2026-12-20', status: 'completed' },
    });
    assert.equal(ciDup.status, 409);

    // 7. Money Management: Partial payment & overpayment & idempotency
    const rec = await req('/money', {
      method: 'POST',
      token: tokenA,
      body: {
        direction: 'receivable',
        personName: 'Ali',
        originalAmount: 10000,
        reason: 'Loan',
        transactionDate: '2026-12-15',
        dueDate: '2026-12-30',
        idempotencyKey: 'ali-loan-1',
      },
    });
    assert.equal(rec.status, 201);
    const recId = rec.json.data.id;

    const pay1 = await req(`/money/${recId}/payments`, {
      method: 'POST',
      token: tokenA,
      body: { amount: 3000, date: '2026-12-20', method: 'Cash', idempotencyKey: 'ali-pay-1' },
    });
    assert.equal(pay1.status, 201);
    assert.equal(pay1.json.data.paidAmount, 3000);
    assert.equal(pay1.json.data.remainingAmount, 7000);
    assert.equal(pay1.json.data.status, 'partially_paid');

    // Duplicate idempotent retry does NOT double-charge
    const pay1Dup = await req(`/money/${recId}/payments`, {
      method: 'POST',
      token: tokenA,
      body: { amount: 3000, date: '2026-12-20', method: 'Cash', idempotencyKey: 'ali-pay-1' },
    });
    assert.equal(pay1Dup.json.data.paidAmount, 3000);

    // Overpayment blocked
    const overpay = await req(`/money/${recId}/payments`, {
      method: 'POST',
      token: tokenA,
      body: { amount: 8000, date: '2026-12-20', method: 'Cash' },
    });
    assert.equal(overpay.status, 400);

    // Settle remaining
    const pay2 = await req(`/money/${recId}/payments`, {
      method: 'POST',
      token: tokenA,
      body: { amount: 7000, date: '2026-12-21', method: 'Bank Transfer' },
    });
    assert.equal(pay2.json.data.remainingAmount, 0);
    assert.equal(pay2.json.data.status, 'fully_paid');

    // 8. Savings Tracker: separate ledger & insufficient withdrawal guard
    const goal = await req('/savings', {
      method: 'POST',
      token: tokenA,
      body: { title: 'Laptop Purchase', targetAmount: 150000, startDate: '2026-12-01', targetDate: '2027-06-01' },
    });
    const goalId = goal.json.data.id;

    const dep = await req(`/savings/${goalId}/transactions`, {
      method: 'POST',
      token: tokenA,
      body: { type: 'deposit', amount: 5000, date: '2026-12-20', note: 'First deposit' },
    });
    assert.equal(dep.json.data.currentAmount, 5000);

    const tooMuch = await req(`/savings/${goalId}/transactions`, {
      method: 'POST',
      token: tokenA,
      body: { type: 'withdrawal', amount: 9000, date: '2026-12-20' },
    });
    assert.equal(tooMuch.status, 400);

    // 9. Honest notification tracking when FCM is unconfigured
    const testNotif = await req('/notifications/test', { method: 'POST', token: tokenA });
    assert.equal(testNotif.status, 200);
    assert.equal(testNotif.json.data.notification.status, 'failed');

    // 10. Dashboard & Reports return real computed metrics
    const dash = await req('/dashboard?date=2026-12-20', { token: tokenA });
    assert.equal(dash.json.data.kpis.todayTasksTotal, 2);
    assert.equal(dash.json.data.kpis.prayersCompleted, 1);
    assert.equal(dash.json.data.savings.totalSaved, 5000);

    const search = await req('/search?q=Ali', { token: tokenA });
    assert.equal(search.json.data.money.length, 1);
    const searchB = await req('/search?q=Ali', { token: tokenB });
    assert.equal(searchB.json.data.money.length, 0);
  } finally {
    await close();
  }
});

test('Cron auth guard, URL sanitizer, and FCM Admin dispatcher safety checks', async () => {
  const {
    dispatchDueFirestoreNotifications,
    sanitizeNotificationUrl,
    verifyCronBearerToken,
  } = await import('../server/lib/fcmAdminDispatcher.ts');

  // 1. Constant-time CRON_SECRET verification
  assert.deepEqual(verifyCronBearerToken('Bearer anything', undefined).ok, false);
  const unsetRes = verifyCronBearerToken('Bearer anything', '');
  assert.equal(unsetRes.ok, false);
  if (!unsetRes.ok) assert.equal(unsetRes.status, 503);

  const missingRes = verifyCronBearerToken(undefined, 'super-secret-value');
  assert.equal(missingRes.ok, false);
  if (!missingRes.ok) assert.equal(missingRes.status, 401);

  const badRes = verifyCronBearerToken('Bearer wrong-secret', 'super-secret-value');
  assert.equal(badRes.ok, false);
  if (!badRes.ok) assert.equal(badRes.status, 401);

  const okRes = verifyCronBearerToken('Bearer super-secret-value', 'super-secret-value');
  assert.equal(okRes.ok, true);

  // 2. Notification click URL sanitizer blocks unsafe schemes
  assert.equal(sanitizeNotificationUrl('/reminders'), '/reminders');
  assert.equal(sanitizeNotificationUrl('https://example.com/alerts'), 'https://example.com/alerts');
  assert.equal(sanitizeNotificationUrl('javascript:alert(1)'), '/');
  assert.equal(sanitizeNotificationUrl('data:text/html,hi'), '/');
  assert.equal(sanitizeNotificationUrl('//evil.example/path'), '/');

  // 3. HTTP route rejects unauthenticated cron trigger and reports non-secret status
  const prevCronSecret = process.env.CRON_SECRET;
  const { req, close } = await startTestServer();
  try {
    delete process.env.CRON_SECRET;
    const statusRes = await req('/notifications/admin-status');
    assert.equal(statusRes.status, 200);
    assert.equal(typeof statusRes.json.data.configured, 'boolean');
    assert.equal(typeof statusRes.json.data.projectId, 'string');

    const cronUnset = await req('/cron/dispatch-notifications', { method: 'POST' });
    assert.equal(cronUnset.status, 503);

    process.env.CRON_SECRET = 'test-cron-secret-123';
    const cronUnauth = await req('/cron/dispatch-notifications', { method: 'POST' });
    assert.equal(cronUnauth.status, 401);

    const cronBad = await req('/cron/dispatch-notifications', { method: 'POST', token: 'wrong-token' });
    assert.equal(cronBad.status, 401);
  } finally {
    if (prevCronSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevCronSecret;
    await close();
  }

  // 4. Transactional dedupe, quiet hours deferral, and stale token cleanup
  const store = new Map<string, Record<string, unknown>>([
    [
      'notificationHistory/due-ok',
      {
        userId: 'u1',
        category: 'task',
        title: 'Fajr Reminder',
        body: 'Time to pray Fajr.',
        url: '/habits',
        scheduledFor: '2026-12-20T05:00:00.000Z',
        status: 'scheduled',
        soundEnabled: true,
        vibrationEnabled: true,
      },
    ],
    [
      'notificationHistory/already-claimed',
      {
        userId: 'u1',
        category: 'task',
        title: 'Duplicate Tick',
        body: 'Should be skipped.',
        scheduledFor: '2026-12-20T05:00:00.000Z',
        status: 'processing',
      },
    ],
    [
      'notificationSettings/u1',
      {
        enabled: true,
        soundEnabled: true,
        vibrationEnabled: true,
        quietHoursEnabled: false,
        categories: { task: true },
      },
    ],
    ['userSettings/u1', { timezone: 'UTC' }],
    ['pushSubscriptions/sub-good', { userId: 'u1', token: 'token-good' }],
    ['pushSubscriptions/sub-stale', { userId: 'u1', token: 'token-stale' }],
  ]);

  const makeDocRef = (path: string) => ({
    id: path.split('/')[1],
    path,
    async get() {
      const data = store.get(path);
      return { exists: Boolean(data), id: path.split('/')[1], data: () => (data ? { ...data } : undefined) };
    },
    async update(patch: Record<string, unknown>) {
      const existing = store.get(path) || {};
      store.set(path, { ...existing, ...patch });
    },
  });

  const deletedPaths: string[] = [];
  const fakeDb = {
    collection(name: string) {
      return {
        doc: (id: string) => makeDocRef(`${name}/${id}`),
        where: () => ({
          where: () => ({
            limit: () => ({
              async get() {
                const docs = Array.from(store.entries())
                  .filter(([k]) => k.startsWith(`${name}/`))
                  .map(([k, v]) => ({ id: k.split('/')[1], ref: makeDocRef(k), data: () => ({ ...v }) }));
                return { size: docs.length, docs };
              },
            }),
          }),
          limit: () => ({
            async get() {
              const docs = Array.from(store.entries())
                .filter(([k]) => k.startsWith(`${name}/`))
                .map(([k, v]) => ({ id: k.split('/')[1], ref: makeDocRef(k), data: () => ({ ...v }) }));
              return { size: docs.length, docs };
            },
          }),
        }),
      };
    },
    async runTransaction<T>(fn: (tx: { get: (r: ReturnType<typeof makeDocRef>) => ReturnType<ReturnType<typeof makeDocRef>['get']>; update: (r: ReturnType<typeof makeDocRef>, patch: Record<string, unknown>) => void }) => Promise<T>) {
      return fn({
        get: (r) => r.get(),
        update: (r, patch) => {
          const existing = store.get(r.path) || {};
          store.set(r.path, { ...existing, ...patch });
        },
      });
    },
    batch() {
      const ops: Array<() => void> = [];
      return {
        delete: (r: ReturnType<typeof makeDocRef>) => {
          ops.push(() => {
            store.delete(r.path);
            deletedPaths.push(r.path);
          });
        },
        async commit() {
          for (const op of ops) op();
        },
      };
    },
  };

  let capturedTokens: string[] = [];
  const fakeMessaging = {
    async sendEachForMulticast(payload: { tokens: string[] }) {
      capturedTokens = payload.tokens;
      return {
        successCount: 1,
        failureCount: 1,
        responses: [
          { success: true, messageId: 'msg-1' },
          {
            success: false,
            error: {
              code: 'messaging/registration-token-not-registered',
              message: 'Requested entity was not found.',
            },
          },
        ],
      };
    },
  };

  const summary = await dispatchDueFirestoreNotifications(new Date('2026-12-20T06:00:00.000Z'), {
    db: fakeDb as never,
    messaging: fakeMessaging as never,
  });

  assert.equal(summary.sent, 1);
  assert.equal(summary.skippedAlreadyClaimed, 1);
  assert.equal(summary.cleanedTokens, 1);
  assert.deepEqual(capturedTokens, ['token-good', 'token-stale']);
  assert.deepEqual(deletedPaths, ['pushSubscriptions/sub-stale']);
  assert.equal(store.get('notificationHistory/due-ok')?.status, 'sent');
  assert.equal(store.has('pushSubscriptions/sub-stale'), false);
  assert.equal(store.has('pushSubscriptions/sub-good'), true);

  // Quiet hours defers notification back to 'scheduled'
  store.set('notificationHistory/quiet-test', {
    userId: 'u1',
    category: 'task',
    title: 'Late Reminder',
    body: 'Deferred during quiet hours.',
    scheduledFor: '2026-12-20T23:30:00.000Z',
    status: 'scheduled',
  });
  store.set('notificationSettings/u1', {
    enabled: true,
    soundEnabled: true,
    vibrationEnabled: true,
    quietHoursEnabled: true,
    quietHoursStart: '23:00',
    quietHoursEnd: '04:30',
    categories: { task: true },
  });
  const quietSummary = await dispatchDueFirestoreNotifications(new Date('2026-12-20T23:30:00.000Z'), {
    db: fakeDb as never,
    messaging: fakeMessaging as never,
  });
  assert.equal(quietSummary.skippedQuietHours, 1);
  assert.equal(store.get('notificationHistory/quiet-test')?.status, 'scheduled');
});

test('localDateTimeToUtcIso converts user local reminder time to exact UTC ISO', async () => {
  const { localDateTimeToUtcIso, sanitizeUrl } = await import('../src/services/firestoreHelpers.ts');

  assert.equal(localDateTimeToUtcIso('2026-12-20', '09:00', 'Asia/Karachi'), '2026-12-20T04:00:00.000Z');
  assert.equal(localDateTimeToUtcIso('2026-12-20', '09:00', 'UTC'), '2026-12-20T09:00:00.000Z');
  assert.equal(localDateTimeToUtcIso('2026-12-20', '00:30', 'Asia/Karachi'), '2026-12-19T19:30:00.000Z');
  assert.equal(sanitizeUrl('javascript:alert(1)'), undefined);
  assert.equal(sanitizeUrl('https://example.com/photo.png'), 'https://example.com/photo.png');
});

test('Owner custom-token bootstrap endpoint enforces server-side OWNER_ACCESS_KEY', async () => {
  const prevKey = process.env.OWNER_ACCESS_KEY;
  const { req, close } = await startTestServer();
  try {
    delete process.env.OWNER_ACCESS_KEY;
    const unset = await req('/auth/owner-token', { method: 'POST' });
    assert.equal(unset.status, 503);

    process.env.OWNER_ACCESS_KEY = 'test-owner-unlock-secret-xyz';
    const missing = await req('/auth/owner-token', { method: 'POST' });
    assert.equal(missing.status, 401);

    const wrong = await req('/auth/owner-token', { method: 'POST', token: 'wrong-key' });
    assert.equal(wrong.status, 401);
  } finally {
    if (prevKey === undefined) delete process.env.OWNER_ACCESS_KEY;
    else process.env.OWNER_ACCESS_KEY = prevKey;
    await close();
  }
});
