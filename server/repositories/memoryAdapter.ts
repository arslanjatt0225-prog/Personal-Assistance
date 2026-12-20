import type {
  Challenge,
  ChallengeCheckIn,
  CustomCategory,
  DailyTarget,
  FinanceTransaction,
  Habit,
  HabitLog,
  MoneyPayment,
  MoneyRecord,
  NotificationPreferences,
  NotificationRecord,
  NotificationSubscription,
  PasswordResetToken,
  Reminder,
  SavingsGoal,
  SavingsTransaction,
  Session,
  SocialPost,
  Task,
  User,
  UserSettings,
} from '../types.ts';
import type { IDataAdapter } from './interfaces.ts';

/**
 * TEMPORARY IN-MEMORY DEVELOPMENT ADAPTER
 *
 * WARNING: Data stored in this adapter lives strictly in server RAM and resets
 * whenever the server restarts. It is NOT a permanent database and does NOT use
 * localStorage, sessionStorage, or JSON files.
 *
 * Replace this adapter with the owner-selected database adapter (PostgreSQL,
 * MongoDB, Firestore, etc.) implementing IDataAdapter for production use.
 */
export class TemporaryMemoryDataAdapter implements IDataAdapter {
  readonly name = 'TEMPORARY_IN_MEMORY_DEV_ADAPTER';
  readonly isTemporary = true;
  readonly isPersistent = false;

  private _users = new Map<string, User>();
  private _sessions = new Map<string, Session>();
  private _resetTokens = new Map<string, PasswordResetToken>();
  private _settings = new Map<string, UserSettings>();
  private _categories = new Map<string, CustomCategory>();
  private _tasks = new Map<string, Task>();
  private _targets = new Map<string, DailyTarget>();
  private _habits = new Map<string, Habit>();
  private _habitLogs = new Map<string, HabitLog>();
  private _challenges = new Map<string, Challenge>();
  private _challengeCheckIns = new Map<string, ChallengeCheckIn>();
  private _socialPosts = new Map<string, SocialPost>();
  private _moneyRecords = new Map<string, MoneyRecord>();
  private _moneyPayments = new Map<string, MoneyPayment>();
  private _finance = new Map<string, FinanceTransaction>();
  private _savingsGoals = new Map<string, SavingsGoal>();
  private _savingsTx = new Map<string, SavingsTransaction>();
  private _reminders = new Map<string, Reminder>();
  private _notifPrefs = new Map<string, NotificationPreferences>();
  private _notifSubs = new Map<string, NotificationSubscription>();
  private _notifRecords = new Map<string, NotificationRecord>();

  readonly users: IDataAdapter['users'] = {
    create: async (user) => {
      const normalized = { ...user, email: user.email.toLowerCase().trim() };
      for (const existing of this._users.values()) {
        if (existing.email === normalized.email) {
          throw new Error('DUPLICATE_EMAIL');
        }
      }
      this._users.set(normalized.id, normalized);
      return { ...normalized };
    },
    findById: async (id) => {
      const found = this._users.get(id);
      return found ? { ...found } : null;
    },
    findByEmail: async (email) => {
      const norm = email.toLowerCase().trim();
      for (const u of this._users.values()) {
        if (u.email === norm) return { ...u };
      }
      return null;
    },
    update: async (id, patch) => {
      const existing = this._users.get(id);
      if (!existing) return null;
      const updated = { ...existing, ...patch, id: existing.id, email: patch.email ? patch.email.toLowerCase().trim() : existing.email };
      this._users.set(id, updated);
      return { ...updated };
    },
    delete: async (id) => this._users.delete(id),

    createSession: async (session) => {
      this._sessions.set(session.tokenHash, { ...session });
      return { ...session };
    },
    findSessionByTokenHash: async (tokenHash) => {
      const found = this._sessions.get(tokenHash);
      return found ? { ...found } : null;
    },
    deleteSessionByTokenHash: async (tokenHash) => {
      this._sessions.delete(tokenHash);
    },
    deleteSessionsByUser: async (userId) => {
      for (const [key, sess] of this._sessions.entries()) {
        if (sess.userId === userId) this._sessions.delete(key);
      }
    },

    createResetToken: async (token) => {
      this._resetTokens.set(token.tokenHash, { ...token });
      return { ...token };
    },
    findResetTokenByHash: async (tokenHash) => {
      const found = this._resetTokens.get(tokenHash);
      return found ? { ...found } : null;
    },
    markResetTokenUsed: async (id, usedAt) => {
      for (const [key, tok] of this._resetTokens.entries()) {
        if (tok.id === id) {
          this._resetTokens.set(key, { ...tok, usedAt });
          return;
        }
      }
    },
  };

  readonly settings: IDataAdapter['settings'] = {
    get: async (userId) => {
      const s = this._settings.get(userId);
      return s ? { ...s } : null;
    },
    upsert: async (settings) => {
      this._settings.set(settings.userId, { ...settings });
      return { ...settings };
    },
    listCategories: async (userId, scope) =>
      [...this._categories.values()].filter((c) => c.userId === userId && (!scope || c.scope === scope)),
    createCategory: async (category) => {
      this._categories.set(category.id, { ...category });
      return { ...category };
    },
    deleteCategory: async (userId, id) => {
      const existing = this._categories.get(id);
      if (!existing || existing.userId !== userId) return false;
      return this._categories.delete(id);
    },
  };

  readonly tasks: IDataAdapter['tasks'] = {
    list: async (userId, filter) => {
      const q = filter?.search?.toLowerCase().trim();
      return [...this._tasks.values()]
        .filter((t) => {
          if (t.userId !== userId) return false;
          if (filter?.date && t.date !== filter.date) return false;
          if (filter?.from && t.date < filter.from) return false;
          if (filter?.to && t.date > filter.to) return false;
          if (filter?.category && t.category !== filter.category) return false;
          if (filter?.priority && t.priority !== filter.priority) return false;
          if (filter?.status && t.status !== filter.status) return false;
          if (q && !(`${t.title} ${t.description} ${t.category}`).toLowerCase().includes(q)) return false;
          return true;
        })
        .sort((a, b) => (a.date === b.date ? a.startTime.localeCompare(b.startTime) : a.date.localeCompare(b.date)));
    },
    findById: async (userId, id) => {
      const t = this._tasks.get(id);
      return t && t.userId === userId ? { ...t } : null;
    },
    create: async (task) => {
      this._tasks.set(task.id, { ...task });
      return { ...task };
    },
    update: async (userId, id, patch) => {
      const existing = this._tasks.get(id);
      if (!existing || existing.userId !== userId) return null;
      const updated = { ...existing, ...patch, id: existing.id, userId: existing.userId };
      this._tasks.set(id, updated);
      return { ...updated };
    },
    delete: async (userId, id) => {
      const existing = this._tasks.get(id);
      if (!existing || existing.userId !== userId) return false;
      return this._tasks.delete(id);
    },
  };

  readonly targets: IDataAdapter['targets'] = {
    list: async (userId, filter) =>
      [...this._targets.values()]
        .filter((t) => {
          if (t.userId !== userId) return false;
          if (filter?.date && t.date !== filter.date) return false;
          if (filter?.from && t.date < filter.from) return false;
          if (filter?.to && t.date > filter.to) return false;
          return true;
        })
        .sort((a, b) => (b.date === a.date ? Number(b.isMain) - Number(a.isMain) : b.date.localeCompare(a.date))),
    findById: async (userId, id) => {
      const t = this._targets.get(id);
      return t && t.userId === userId ? { ...t, updates: [...t.updates] } : null;
    },
    create: async (target) => {
      this._targets.set(target.id, { ...target, updates: [...target.updates] });
      return { ...target, updates: [...target.updates] };
    },
    update: async (userId, id, patch) => {
      const existing = this._targets.get(id);
      if (!existing || existing.userId !== userId) return null;
      const updated = {
        ...existing,
        ...patch,
        id: existing.id,
        userId: existing.userId,
        updates: patch.updates ? [...patch.updates] : [...existing.updates],
      };
      this._targets.set(id, updated);
      return { ...updated, updates: [...updated.updates] };
    },
    delete: async (userId, id) => {
      const existing = this._targets.get(id);
      if (!existing || existing.userId !== userId) return false;
      return this._targets.delete(id);
    },
  };

  readonly habits: IDataAdapter['habits'] = {
    listHabits: async (userId) =>
      [...this._habits.values()].filter((h) => h.userId === userId).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    findHabitById: async (userId, id) => {
      const h = this._habits.get(id);
      return h && h.userId === userId ? { ...h } : null;
    },
    createHabit: async (habit) => {
      this._habits.set(habit.id, { ...habit });
      return { ...habit };
    },
    updateHabit: async (userId, id, patch) => {
      const existing = this._habits.get(id);
      if (!existing || existing.userId !== userId) return null;
      const updated = { ...existing, ...patch, id: existing.id, userId: existing.userId };
      this._habits.set(id, updated);
      return { ...updated };
    },
    deleteHabit: async (userId, id) => {
      const existing = this._habits.get(id);
      if (!existing || existing.userId !== userId) return false;
      for (const [k, log] of this._habitLogs.entries()) {
        if (log.userId === userId && log.habitId === id) this._habitLogs.delete(k);
      }
      return this._habits.delete(id);
    },
    listLogs: async (userId, filter) =>
      [...this._habitLogs.values()].filter((l) => {
        if (l.userId !== userId) return false;
        if (filter?.habitId && l.habitId !== filter.habitId) return false;
        if (filter?.date && l.date !== filter.date) return false;
        if (filter?.from && l.date < filter.from) return false;
        if (filter?.to && l.date > filter.to) return false;
        return true;
      }),
    upsertLog: async (log) => {
      const key = `${log.userId}:${log.habitId}:${log.date}`;
      const existing = this._habitLogs.get(key);
      const saved = existing ? { ...existing, ...log, id: existing.id } : { ...log };
      this._habitLogs.set(key, saved);
      return { ...saved };
    },
  };

  readonly challenges: IDataAdapter['challenges'] = {
    list: async (userId) =>
      [...this._challenges.values()].filter((c) => c.userId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    findById: async (userId, id) => {
      const c = this._challenges.get(id);
      return c && c.userId === userId ? { ...c } : null;
    },
    create: async (challenge) => {
      this._challenges.set(challenge.id, { ...challenge });
      return { ...challenge };
    },
    update: async (userId, id, patch) => {
      const existing = this._challenges.get(id);
      if (!existing || existing.userId !== userId) return null;
      const updated = { ...existing, ...patch, id: existing.id, userId: existing.userId };
      this._challenges.set(id, updated);
      return { ...updated };
    },
    delete: async (userId, id) => {
      const existing = this._challenges.get(id);
      if (!existing || existing.userId !== userId) return false;
      for (const [k, ci] of this._challengeCheckIns.entries()) {
        if (ci.userId === userId && ci.challengeId === id) this._challengeCheckIns.delete(k);
      }
      return this._challenges.delete(id);
    },
    listCheckIns: async (userId, challengeId) =>
      [...this._challengeCheckIns.values()]
        .filter((ci) => ci.userId === userId && (!challengeId || ci.challengeId === challengeId))
        .sort((a, b) => a.date.localeCompare(b.date)),
    findCheckInByDate: async (userId, challengeId, date) => {
      const key = `${userId}:${challengeId}:${date}`;
      const found = this._challengeCheckIns.get(key);
      return found ? { ...found } : null;
    },
    createCheckIn: async (checkIn) => {
      const key = `${checkIn.userId}:${checkIn.challengeId}:${checkIn.date}`;
      if (this._challengeCheckIns.has(key)) {
        throw new Error('DUPLICATE_CHECKIN');
      }
      this._challengeCheckIns.set(key, { ...checkIn });
      return { ...checkIn };
    },
  };

  readonly socialPosts: IDataAdapter['socialPosts'] = {
    list: async (userId, filter) => {
      const q = filter?.search?.toLowerCase().trim();
      return [...this._socialPosts.values()]
        .filter((p) => {
          if (p.userId !== userId) return false;
          if (filter?.platform && p.platform !== filter.platform) return false;
          if (filter?.status && p.status !== filter.status) return false;
          if (filter?.from && p.scheduledDate < filter.from) return false;
          if (filter?.to && p.scheduledDate > filter.to) return false;
          if (q && !(`${p.title} ${p.caption} ${p.platform}`).toLowerCase().includes(q)) return false;
          return true;
        })
        .sort((a, b) => b.scheduledDate.localeCompare(a.scheduledDate));
    },
    findById: async (userId, id) => {
      const p = this._socialPosts.get(id);
      return p && p.userId === userId ? { ...p } : null;
    },
    create: async (post) => {
      this._socialPosts.set(post.id, { ...post });
      return { ...post };
    },
    update: async (userId, id, patch) => {
      const existing = this._socialPosts.get(id);
      if (!existing || existing.userId !== userId) return null;
      const updated = { ...existing, ...patch, id: existing.id, userId: existing.userId };
      this._socialPosts.set(id, updated);
      return { ...updated };
    },
    delete: async (userId, id) => {
      const existing = this._socialPosts.get(id);
      if (!existing || existing.userId !== userId) return false;
      return this._socialPosts.delete(id);
    },
  };

  readonly money: IDataAdapter['money'] = {
    listRecords: async (userId, direction) =>
      [...this._moneyRecords.values()]
        .filter((r) => r.userId === userId && (!direction || r.direction === direction))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    findRecordById: async (userId, id) => {
      const r = this._moneyRecords.get(id);
      return r && r.userId === userId ? { ...r } : null;
    },
    findRecordByIdempotencyKey: async (userId, key) => {
      for (const r of this._moneyRecords.values()) {
        if (r.userId === userId && r.idempotencyKey === key) return { ...r };
      }
      return null;
    },
    createRecord: async (record) => {
      this._moneyRecords.set(record.id, { ...record });
      return { ...record };
    },
    updateRecord: async (userId, id, patch) => {
      const existing = this._moneyRecords.get(id);
      if (!existing || existing.userId !== userId) return null;
      const updated = { ...existing, ...patch, id: existing.id, userId: existing.userId };
      this._moneyRecords.set(id, updated);
      return { ...updated };
    },
    deleteRecord: async (userId, id) => {
      const existing = this._moneyRecords.get(id);
      if (!existing || existing.userId !== userId) return false;
      for (const [k, p] of this._moneyPayments.entries()) {
        if (p.userId === userId && p.recordId === id) this._moneyPayments.delete(k);
      }
      return this._moneyRecords.delete(id);
    },
    listPayments: async (userId, recordId) =>
      [...this._moneyPayments.values()]
        .filter((p) => p.userId === userId && (!recordId || p.recordId === recordId))
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
    findPaymentByIdempotencyKey: async (userId, key) => {
      for (const p of this._moneyPayments.values()) {
        if (p.userId === userId && p.idempotencyKey === key) return { ...p };
      }
      return null;
    },
    createPayment: async (payment) => {
      this._moneyPayments.set(payment.id, { ...payment });
      return { ...payment };
    },
  };

  readonly finance: IDataAdapter['finance'] = {
    list: async (userId, filter) => {
      const q = filter?.search?.toLowerCase().trim();
      return [...this._finance.values()]
        .filter((t) => {
          if (t.userId !== userId) return false;
          if (filter?.type && t.type !== filter.type) return false;
          if (filter?.category && t.category !== filter.category) return false;
          if (filter?.from && t.date < filter.from) return false;
          if (filter?.to && t.date > filter.to) return false;
          if (q && !(`${t.description} ${t.category} ${t.paymentMethod}`).toLowerCase().includes(q)) return false;
          return true;
        })
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
    },
    findById: async (userId, id) => {
      const t = this._finance.get(id);
      return t && t.userId === userId ? { ...t } : null;
    },
    findByIdempotencyKey: async (userId, key) => {
      for (const t of this._finance.values()) {
        if (t.userId === userId && t.idempotencyKey === key) return { ...t };
      }
      return null;
    },
    create: async (tx) => {
      this._finance.set(tx.id, { ...tx });
      return { ...tx };
    },
    update: async (userId, id, patch) => {
      const existing = this._finance.get(id);
      if (!existing || existing.userId !== userId) return null;
      const updated = { ...existing, ...patch, id: existing.id, userId: existing.userId };
      this._finance.set(id, updated);
      return { ...updated };
    },
    delete: async (userId, id) => {
      const existing = this._finance.get(id);
      if (!existing || existing.userId !== userId) return false;
      return this._finance.delete(id);
    },
  };

  readonly savings: IDataAdapter['savings'] = {
    listGoals: async (userId) =>
      [...this._savingsGoals.values()].filter((g) => g.userId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    findGoalById: async (userId, id) => {
      const g = this._savingsGoals.get(id);
      return g && g.userId === userId ? { ...g } : null;
    },
    createGoal: async (goal) => {
      this._savingsGoals.set(goal.id, { ...goal });
      return { ...goal };
    },
    updateGoal: async (userId, id, patch) => {
      const existing = this._savingsGoals.get(id);
      if (!existing || existing.userId !== userId) return null;
      const updated = { ...existing, ...patch, id: existing.id, userId: existing.userId };
      this._savingsGoals.set(id, updated);
      return { ...updated };
    },
    deleteGoal: async (userId, id) => {
      const existing = this._savingsGoals.get(id);
      if (!existing || existing.userId !== userId) return false;
      for (const [k, tx] of this._savingsTx.entries()) {
        if (tx.userId === userId && tx.goalId === id) this._savingsTx.delete(k);
      }
      return this._savingsGoals.delete(id);
    },
    listTransactions: async (userId, goalId) =>
      [...this._savingsTx.values()]
        .filter((tx) => tx.userId === userId && (!goalId || tx.goalId === goalId))
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
    findTransactionByIdempotencyKey: async (userId, key) => {
      for (const tx of this._savingsTx.values()) {
        if (tx.userId === userId && tx.idempotencyKey === key) return { ...tx };
      }
      return null;
    },
    createTransaction: async (tx) => {
      this._savingsTx.set(tx.id, { ...tx });
      return { ...tx };
    },
  };

  readonly reminders: IDataAdapter['reminders'] = {
    list: async (userId, filter) => {
      const q = filter?.search?.toLowerCase().trim();
      return [...this._reminders.values()]
        .filter((r) => {
          if (r.userId !== userId) return false;
          if (filter?.category && r.category !== filter.category) return false;
          if (filter?.active !== undefined && r.active !== filter.active) return false;
          if (q && !(`${r.title} ${r.description} ${r.category}`).toLowerCase().includes(q)) return false;
          return true;
        })
        .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));
    },
    findById: async (userId, id) => {
      const r = this._reminders.get(id);
      return r && r.userId === userId ? { ...r } : null;
    },
    create: async (reminder) => {
      this._reminders.set(reminder.id, { ...reminder });
      return { ...reminder };
    },
    update: async (userId, id, patch) => {
      const existing = this._reminders.get(id);
      if (!existing || existing.userId !== userId) return null;
      const updated = { ...existing, ...patch, id: existing.id, userId: existing.userId };
      this._reminders.set(id, updated);
      return { ...updated };
    },
    delete: async (userId, id) => {
      const existing = this._reminders.get(id);
      if (!existing || existing.userId !== userId) return false;
      return this._reminders.delete(id);
    },
  };

  readonly notifications: IDataAdapter['notifications'] = {
    getPreferences: async (userId) => {
      const p = this._notifPrefs.get(userId);
      return p ? { ...p, categories: { ...p.categories } } : null;
    },
    upsertPreferences: async (prefs) => {
      const saved = { ...prefs, categories: { ...prefs.categories } };
      this._notifPrefs.set(prefs.userId, saved);
      return { ...saved, categories: { ...saved.categories } };
    },
    listSubscriptions: async (userId) =>
      [...this._notifSubs.values()].filter((s) => s.userId === userId),
    upsertSubscription: async (sub) => {
      for (const [k, existing] of this._notifSubs.entries()) {
        if (existing.userId === sub.userId && existing.endpoint === sub.endpoint) {
          this._notifSubs.delete(k);
        }
      }
      this._notifSubs.set(sub.id, { ...sub });
      return { ...sub };
    },
    deleteSubscription: async (userId, id) => {
      const existing = this._notifSubs.get(id);
      if (!existing || existing.userId !== userId) return false;
      return this._notifSubs.delete(id);
    },
    listRecords: async (userId, filter) => {
      const rows = [...this._notifRecords.values()]
        .filter((n) => n.userId === userId && (!filter?.status || n.status === filter.status))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return filter?.limit ? rows.slice(0, filter.limit) : rows;
    },
    findRecordById: async (userId, id) => {
      const n = this._notifRecords.get(id);
      return n && n.userId === userId ? { ...n } : null;
    },
    findRecordByIdempotencyKey: async (userId, key) => {
      for (const n of this._notifRecords.values()) {
        if (n.userId === userId && n.idempotencyKey === key) return { ...n };
      }
      return null;
    },
    createRecord: async (record) => {
      this._notifRecords.set(record.id, { ...record });
      return { ...record };
    },
    updateRecord: async (userId, id, patch) => {
      const existing = this._notifRecords.get(id);
      if (!existing || existing.userId !== userId) return null;
      const updated = { ...existing, ...patch, id: existing.id, userId: existing.userId };
      this._notifRecords.set(id, updated);
      return { ...updated };
    },
    listDueScheduled: async (nowIso) =>
      [...this._notifRecords.values()].filter((n) => n.status === 'scheduled' && n.scheduledFor <= nowIso),
  };

  async deleteAllUserData(userId: string): Promise<void> {
    const deleteWhere = <T extends { userId: string }>(map: Map<string, T>) => {
      for (const [k, v] of map.entries()) {
        if (v.userId === userId) map.delete(k);
      }
    };
    deleteWhere(this._sessions);
    deleteWhere(this._resetTokens);
    deleteWhere(this._categories);
    deleteWhere(this._tasks);
    deleteWhere(this._targets);
    deleteWhere(this._habits);
    deleteWhere(this._habitLogs);
    deleteWhere(this._challenges);
    deleteWhere(this._challengeCheckIns);
    deleteWhere(this._socialPosts);
    deleteWhere(this._moneyRecords);
    deleteWhere(this._moneyPayments);
    deleteWhere(this._finance);
    deleteWhere(this._savingsGoals);
    deleteWhere(this._savingsTx);
    deleteWhere(this._reminders);
    deleteWhere(this._notifSubs);
    deleteWhere(this._notifRecords);
    this._settings.delete(userId);
    this._notifPrefs.delete(userId);
    this._users.delete(userId);
  }
}
