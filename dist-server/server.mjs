// server.ts
import "dotenv/config";
import express2 from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";

// server/app.ts
import express from "express";

// server/repositories/memoryAdapter.ts
var TemporaryMemoryDataAdapter = class {
  constructor() {
    this.name = "TEMPORARY_IN_MEMORY_DEV_ADAPTER";
    this.isTemporary = true;
    this.isPersistent = false;
    this._users = /* @__PURE__ */ new Map();
    this._sessions = /* @__PURE__ */ new Map();
    this._resetTokens = /* @__PURE__ */ new Map();
    this._settings = /* @__PURE__ */ new Map();
    this._categories = /* @__PURE__ */ new Map();
    this._tasks = /* @__PURE__ */ new Map();
    this._targets = /* @__PURE__ */ new Map();
    this._habits = /* @__PURE__ */ new Map();
    this._habitLogs = /* @__PURE__ */ new Map();
    this._challenges = /* @__PURE__ */ new Map();
    this._challengeCheckIns = /* @__PURE__ */ new Map();
    this._socialPosts = /* @__PURE__ */ new Map();
    this._moneyRecords = /* @__PURE__ */ new Map();
    this._moneyPayments = /* @__PURE__ */ new Map();
    this._finance = /* @__PURE__ */ new Map();
    this._savingsGoals = /* @__PURE__ */ new Map();
    this._savingsTx = /* @__PURE__ */ new Map();
    this._reminders = /* @__PURE__ */ new Map();
    this._notifPrefs = /* @__PURE__ */ new Map();
    this._notifSubs = /* @__PURE__ */ new Map();
    this._notifRecords = /* @__PURE__ */ new Map();
    this.users = {
      create: async (user) => {
        const normalized = { ...user, email: user.email.toLowerCase().trim() };
        for (const existing of this._users.values()) {
          if (existing.email === normalized.email) {
            throw new Error("DUPLICATE_EMAIL");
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
      }
    };
    this.settings = {
      get: async (userId) => {
        const s = this._settings.get(userId);
        return s ? { ...s } : null;
      },
      upsert: async (settings) => {
        this._settings.set(settings.userId, { ...settings });
        return { ...settings };
      },
      listCategories: async (userId, scope) => [...this._categories.values()].filter((c) => c.userId === userId && (!scope || c.scope === scope)),
      createCategory: async (category) => {
        this._categories.set(category.id, { ...category });
        return { ...category };
      },
      deleteCategory: async (userId, id) => {
        const existing = this._categories.get(id);
        if (!existing || existing.userId !== userId) return false;
        return this._categories.delete(id);
      }
    };
    this.tasks = {
      list: async (userId, filter) => {
        const q = filter?.search?.toLowerCase().trim();
        return [...this._tasks.values()].filter((t) => {
          if (t.userId !== userId) return false;
          if (filter?.date && t.date !== filter.date) return false;
          if (filter?.from && t.date < filter.from) return false;
          if (filter?.to && t.date > filter.to) return false;
          if (filter?.category && t.category !== filter.category) return false;
          if (filter?.priority && t.priority !== filter.priority) return false;
          if (filter?.status && t.status !== filter.status) return false;
          if (q && !`${t.title} ${t.description} ${t.category}`.toLowerCase().includes(q)) return false;
          return true;
        }).sort((a, b) => a.date === b.date ? a.startTime.localeCompare(b.startTime) : a.date.localeCompare(b.date));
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
      }
    };
    this.targets = {
      list: async (userId, filter) => [...this._targets.values()].filter((t) => {
        if (t.userId !== userId) return false;
        if (filter?.date && t.date !== filter.date) return false;
        if (filter?.from && t.date < filter.from) return false;
        if (filter?.to && t.date > filter.to) return false;
        return true;
      }).sort((a, b) => b.date === a.date ? Number(b.isMain) - Number(a.isMain) : b.date.localeCompare(a.date)),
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
          updates: patch.updates ? [...patch.updates] : [...existing.updates]
        };
        this._targets.set(id, updated);
        return { ...updated, updates: [...updated.updates] };
      },
      delete: async (userId, id) => {
        const existing = this._targets.get(id);
        if (!existing || existing.userId !== userId) return false;
        return this._targets.delete(id);
      }
    };
    this.habits = {
      listHabits: async (userId) => [...this._habits.values()].filter((h) => h.userId === userId).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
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
      listLogs: async (userId, filter) => [...this._habitLogs.values()].filter((l) => {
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
      }
    };
    this.challenges = {
      list: async (userId) => [...this._challenges.values()].filter((c) => c.userId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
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
      listCheckIns: async (userId, challengeId) => [...this._challengeCheckIns.values()].filter((ci) => ci.userId === userId && (!challengeId || ci.challengeId === challengeId)).sort((a, b) => a.date.localeCompare(b.date)),
      findCheckInByDate: async (userId, challengeId, date) => {
        const key = `${userId}:${challengeId}:${date}`;
        const found = this._challengeCheckIns.get(key);
        return found ? { ...found } : null;
      },
      createCheckIn: async (checkIn) => {
        const key = `${checkIn.userId}:${checkIn.challengeId}:${checkIn.date}`;
        if (this._challengeCheckIns.has(key)) {
          throw new Error("DUPLICATE_CHECKIN");
        }
        this._challengeCheckIns.set(key, { ...checkIn });
        return { ...checkIn };
      }
    };
    this.socialPosts = {
      list: async (userId, filter) => {
        const q = filter?.search?.toLowerCase().trim();
        return [...this._socialPosts.values()].filter((p) => {
          if (p.userId !== userId) return false;
          if (filter?.platform && p.platform !== filter.platform) return false;
          if (filter?.status && p.status !== filter.status) return false;
          if (filter?.from && p.scheduledDate < filter.from) return false;
          if (filter?.to && p.scheduledDate > filter.to) return false;
          if (q && !`${p.title} ${p.caption} ${p.platform}`.toLowerCase().includes(q)) return false;
          return true;
        }).sort((a, b) => b.scheduledDate.localeCompare(a.scheduledDate));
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
      }
    };
    this.money = {
      listRecords: async (userId, direction) => [...this._moneyRecords.values()].filter((r) => r.userId === userId && (!direction || r.direction === direction)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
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
      listPayments: async (userId, recordId) => [...this._moneyPayments.values()].filter((p) => p.userId === userId && (!recordId || p.recordId === recordId)).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
      findPaymentByIdempotencyKey: async (userId, key) => {
        for (const p of this._moneyPayments.values()) {
          if (p.userId === userId && p.idempotencyKey === key) return { ...p };
        }
        return null;
      },
      createPayment: async (payment) => {
        this._moneyPayments.set(payment.id, { ...payment });
        return { ...payment };
      }
    };
    this.finance = {
      list: async (userId, filter) => {
        const q = filter?.search?.toLowerCase().trim();
        return [...this._finance.values()].filter((t) => {
          if (t.userId !== userId) return false;
          if (filter?.type && t.type !== filter.type) return false;
          if (filter?.category && t.category !== filter.category) return false;
          if (filter?.from && t.date < filter.from) return false;
          if (filter?.to && t.date > filter.to) return false;
          if (q && !`${t.description} ${t.category} ${t.paymentMethod}`.toLowerCase().includes(q)) return false;
          return true;
        }).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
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
      }
    };
    this.savings = {
      listGoals: async (userId) => [...this._savingsGoals.values()].filter((g) => g.userId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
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
      listTransactions: async (userId, goalId) => [...this._savingsTx.values()].filter((tx) => tx.userId === userId && (!goalId || tx.goalId === goalId)).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
      findTransactionByIdempotencyKey: async (userId, key) => {
        for (const tx of this._savingsTx.values()) {
          if (tx.userId === userId && tx.idempotencyKey === key) return { ...tx };
        }
        return null;
      },
      createTransaction: async (tx) => {
        this._savingsTx.set(tx.id, { ...tx });
        return { ...tx };
      }
    };
    this.reminders = {
      list: async (userId, filter) => {
        const q = filter?.search?.toLowerCase().trim();
        return [...this._reminders.values()].filter((r) => {
          if (r.userId !== userId) return false;
          if (filter?.category && r.category !== filter.category) return false;
          if (filter?.active !== void 0 && r.active !== filter.active) return false;
          if (q && !`${r.title} ${r.description} ${r.category}`.toLowerCase().includes(q)) return false;
          return true;
        }).sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));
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
      }
    };
    this.notifications = {
      getPreferences: async (userId) => {
        const p = this._notifPrefs.get(userId);
        return p ? { ...p, categories: { ...p.categories } } : null;
      },
      upsertPreferences: async (prefs) => {
        const saved = { ...prefs, categories: { ...prefs.categories } };
        this._notifPrefs.set(prefs.userId, saved);
        return { ...saved, categories: { ...saved.categories } };
      },
      listSubscriptions: async (userId) => [...this._notifSubs.values()].filter((s) => s.userId === userId),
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
        const rows = [...this._notifRecords.values()].filter((n) => n.userId === userId && (!filter?.status || n.status === filter.status)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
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
      listDueScheduled: async (nowIso) => [...this._notifRecords.values()].filter((n) => n.status === "scheduled" && n.scheduledFor <= nowIso)
    };
  }
  async deleteAllUserData(userId) {
    const deleteWhere = (map) => {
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
};

// server/repositories/factory.ts
function createDataAdapter(explicitAdapter) {
  const adapterKey = (explicitAdapter || process.env.DATA_ADAPTER || "memory").toLowerCase().trim();
  if (adapterKey === "memory") {
    if (process.env.NODE_ENV === "production" && process.env.ALLOW_TEMP_MEMORY_ADAPTER !== "true") {
      console.warn(
        "[Mera Reminder] WARNING: Running with TEMPORARY_IN_MEMORY_DEV_ADAPTER. No permanent database is connected yet; data will reset on restart. Set DATA_ADAPTER to your chosen database adapter before production launch."
      );
    }
    return new TemporaryMemoryDataAdapter();
  }
  if (adapterKey === "firestore") {
    console.info(
      "[Mera Reminder] Client app is connected to Firebase Cloud Firestore (personal-assistance-f3959). Server-side /api routes are running on the lightweight dev fallback until Firebase Admin credentials are provided."
    );
    return new TemporaryMemoryDataAdapter();
  }
  throw new Error(
    `Database adapter "${adapterKey}" is not wired yet. Implement IDataAdapter for "${adapterKey}" in server/repositories/ and register it in factory.ts.`
  );
}

// server/lib/security.ts
import crypto from "node:crypto";
var SCRYPT_KEYLEN = 64;
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString("hex");
  return `scrypt:${salt}:${derived}`;
}
function verifyPassword(password, storedHash) {
  const parts = storedHash.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
  const original = Buffer.from(originalHex, "hex");
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}
function generateOpaqueToken() {
  return crypto.randomBytes(32).toString("base64url");
}
function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}
function generateId() {
  return crypto.randomUUID();
}
function sanitizeExternalUrl(url) {
  if (!url || !url.trim()) return void 0;
  const trimmed = url.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return void 0;
  } catch {
    return void 0;
  }
}
function createRateLimiter(options) {
  const buckets = /* @__PURE__ */ new Map();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip || req.socket.remoteAddress || "unknown";
    const timestamps = (buckets.get(key) || []).filter((ts) => now - ts < options.windowMs);
    if (timestamps.length >= options.maxRequests) {
      res.status(429).json({
        success: false,
        error: options.message || "Too many requests. Please wait a moment and try again."
      });
      return;
    }
    timestamps.push(now);
    buckets.set(key, timestamps);
    next();
  };
}

// server/lib/fcmAdminDispatcher.ts
import crypto2 from "node:crypto";
import {
  applicationDefault,
  cert,
  getApp,
  getApps,
  initializeApp
} from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
var STALE_TOKEN_ERROR_CODES = /* @__PURE__ */ new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token"
]);
var cachedApp = null;
var cachedMode = "unconfigured";
var cachedError;
function resolveProjectId() {
  return (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || "personal-assistance-f3959").trim();
}
function hasExplicitCertEnv() {
  return Boolean(
    process.env.FIREBASE_PROJECT_ID?.trim() && process.env.FIREBASE_CLIENT_EMAIL?.trim() && process.env.FIREBASE_PRIVATE_KEY?.trim()
  );
}
function hasAdcRuntime() {
  return Boolean(
    process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim() || process.env.K_SERVICE?.trim() || process.env.FUNCTION_TARGET?.trim() || process.env.GAE_ENV?.trim()
  );
}
function initializeFirebaseAdmin() {
  const projectId = resolveProjectId();
  if (cachedApp) {
    return {
      initialized: true,
      configured: true,
      mode: cachedMode,
      projectId
    };
  }
  if (getApps().length > 0) {
    cachedApp = getApp();
    cachedMode = hasExplicitCertEnv() ? "env_cert" : "adc";
    return {
      initialized: true,
      configured: true,
      mode: cachedMode,
      projectId
    };
  }
  try {
    if (hasExplicitCertEnv()) {
      const privateKey = process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n");
      cachedApp = initializeApp({
        credential: cert({
          projectId,
          clientEmail: process.env.FIREBASE_CLIENT_EMAIL.trim(),
          privateKey
        }),
        projectId
      });
      cachedMode = "env_cert";
      cachedError = void 0;
      return { initialized: true, configured: true, mode: cachedMode, projectId };
    }
    if (hasAdcRuntime()) {
      cachedApp = initializeApp({
        credential: applicationDefault(),
        projectId
      });
      cachedMode = "adc";
      cachedError = void 0;
      return { initialized: true, configured: true, mode: cachedMode, projectId };
    }
    cachedMode = "unconfigured";
    return {
      initialized: false,
      configured: false,
      mode: "unconfigured",
      projectId,
      reason: "Firebase Admin SDK credentials not detected. Configure Application Default Credentials (Cloud Run/GCP IAM) or set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY on the server."
    };
  } catch (err) {
    cachedMode = "unconfigured";
    cachedError = err instanceof Error ? err.message : "Failed to initialize Firebase Admin SDK.";
    return {
      initialized: false,
      configured: false,
      mode: "unconfigured",
      projectId,
      reason: cachedError
    };
  }
}
function getAdminDispatcherStatus() {
  const status = initializeFirebaseAdmin();
  return status;
}
function verifyCronBearerToken(authHeader, expectedSecret) {
  const secret = expectedSecret?.trim() || "";
  if (!secret) {
    return {
      ok: false,
      status: 503,
      error: "CRON_SECRET is not configured on the server."
    };
  }
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return {
      ok: false,
      status: 401,
      error: "Missing or malformed Authorization bearer token."
    };
  }
  const provided = authHeader.slice("Bearer ".length).trim();
  if (!provided) {
    return {
      ok: false,
      status: 401,
      error: "Empty bearer token."
    };
  }
  const expectedDigest = crypto2.createHash("sha256").update(secret).digest();
  const providedDigest = crypto2.createHash("sha256").update(provided).digest();
  if (!crypto2.timingSafeEqual(expectedDigest, providedDigest)) {
    return {
      ok: false,
      status: 401,
      error: "Invalid cron bearer token."
    };
  }
  return { ok: true };
}
function sanitizeNotificationUrl(rawUrl) {
  const str = typeof rawUrl === "string" ? rawUrl.trim() : "";
  if (!str) return "/";
  if (str.startsWith("/") && !str.startsWith("//")) return str.slice(0, 300);
  try {
    const parsed = new URL(str);
    if (parsed.protocol === "https:") {
      return parsed.toString().slice(0, 500);
    }
  } catch {
  }
  return "/";
}
function normalizePrefs(userId, raw) {
  const base = defaultNotificationPreferences(userId);
  if (!raw) return base;
  const rawCats = raw.categories && typeof raw.categories === "object" ? raw.categories : {};
  return {
    ...base,
    enabled: raw.enabled !== false,
    soundEnabled: raw.soundEnabled !== false,
    vibrationEnabled: raw.vibrationEnabled !== false,
    quietHoursEnabled: Boolean(raw.quietHoursEnabled),
    quietHoursStart: typeof raw.quietHoursStart === "string" ? raw.quietHoursStart : base.quietHoursStart,
    quietHoursEnd: typeof raw.quietHoursEnd === "string" ? raw.quietHoursEnd : base.quietHoursEnd,
    defaultSnoozeMinutes: Number(raw.defaultSnoozeMinutes || base.defaultSnoozeMinutes),
    repeatReminder: Boolean(raw.repeatReminder),
    categories: { ...base.categories, ...rawCats }
  };
}
async function dispatchDueFirestoreNotifications(now = /* @__PURE__ */ new Date(), deps = {}) {
  const usingInjectedDeps = Boolean(deps.db && deps.messaging);
  let db;
  let messaging;
  let mode = "adc";
  if (usingInjectedDeps) {
    db = deps.db;
    messaging = deps.messaging;
    mode = "adc";
  } else {
    const status = initializeFirebaseAdmin();
    if (!status.configured || !cachedApp) {
      return {
        configured: false,
        mode: status.mode,
        scanned: 0,
        claimed: 0,
        sent: 0,
        failed: 0,
        cancelled: 0,
        skippedQuietHours: 0,
        skippedAlreadyClaimed: 0,
        cleanedTokens: 0,
        error: status.reason || "Firebase Admin SDK is not configured."
      };
    }
    db = getFirestore(cachedApp);
    messaging = getMessaging(cachedApp);
    mode = status.mode;
  }
  const batchLimit = Math.min(Math.max(deps.batchLimit || 50, 1), 100);
  const nowIso = now.toISOString();
  const summary = {
    configured: true,
    mode,
    scanned: 0,
    claimed: 0,
    sent: 0,
    failed: 0,
    cancelled: 0,
    skippedQuietHours: 0,
    skippedAlreadyClaimed: 0,
    cleanedTokens: 0
  };
  try {
    const dueSnap = await db.collection("notificationHistory").where("status", "==", "scheduled").where("scheduledFor", "<=", nowIso).limit(batchLimit).get();
    summary.scanned = dueSnap.size;
    for (const docSnap of dueSnap.docs) {
      const docRef = docSnap.ref;
      const claimedData = await db.runTransaction(async (tx) => {
        const fresh = await tx.get(docRef);
        if (!fresh.exists) return null;
        const data = fresh.data();
        if (data.status !== "scheduled") return null;
        tx.update(docRef, {
          status: "processing",
          claimedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp()
        });
        return data;
      });
      if (!claimedData) {
        summary.skippedAlreadyClaimed++;
        continue;
      }
      summary.claimed++;
      const userId = typeof claimedData.userId === "string" ? claimedData.userId : "";
      if (!userId) {
        await docRef.update({
          status: "failed",
          errorMessage: "Notification record missing userId.",
          updatedAt: FieldValue.serverTimestamp()
        });
        summary.failed++;
        continue;
      }
      const [prefsSnap, userSettingsSnap] = await Promise.all([
        db.collection("notificationSettings").doc(userId).get(),
        db.collection("userSettings").doc(userId).get()
      ]);
      const prefs = normalizePrefs(userId, prefsSnap.exists ? prefsSnap.data() : void 0);
      const timezone = userSettingsSnap.exists && typeof userSettingsSnap.data()?.timezone === "string" ? String(userSettingsSnap.data()?.timezone) : "Asia/Karachi";
      const category = typeof claimedData.category === "string" ? claimedData.category : "custom";
      if (!prefs.enabled || prefs.categories[category] === false) {
        await docRef.update({
          status: "cancelled",
          errorMessage: "Notification disabled by user preferences.",
          updatedAt: FieldValue.serverTimestamp()
        });
        summary.cancelled++;
        continue;
      }
      if (isWithinQuietHours(prefs, now, timezone)) {
        await docRef.update({
          status: "scheduled",
          updatedAt: FieldValue.serverTimestamp()
        });
        summary.skippedQuietHours++;
        continue;
      }
      const subsSnap = await db.collection("pushSubscriptions").where("userId", "==", userId).limit(30).get();
      const targets = [];
      for (const s of subsSnap.docs) {
        const sData = s.data();
        const token = typeof sData.token === "string" ? sData.token.trim() : "";
        if (token) targets.push({ id: s.id, token });
      }
      if (targets.length === 0) {
        await docRef.update({
          status: "failed",
          errorMessage: "No active FCM device token registered for this account.",
          updatedAt: FieldValue.serverTimestamp()
        });
        summary.failed++;
        continue;
      }
      const title = typeof claimedData.title === "string" ? claimedData.title : "Mera Reminder";
      const body = typeof claimedData.body === "string" ? claimedData.body : "You have a scheduled reminder.";
      const safeUrl = sanitizeNotificationUrl(claimedData.url);
      const soundEnabled = claimedData.soundEnabled !== false && prefs.soundEnabled;
      const vibrationEnabled = claimedData.vibrationEnabled !== false && prefs.vibrationEnabled;
      try {
        const result = await messaging.sendEachForMulticast({
          tokens: targets.map((t) => t.token),
          notification: { title, body },
          data: {
            url: safeUrl,
            notificationId: docSnap.id,
            category,
            soundEnabled: String(soundEnabled),
            vibrationEnabled: String(vibrationEnabled)
          },
          android: {
            priority: "high",
            notification: {
              channelId: "mera_reminder_alerts",
              defaultSound: soundEnabled,
              sound: soundEnabled ? "default" : void 0,
              defaultVibrateTimings: vibrationEnabled
            }
          },
          webpush: {
            headers: { Urgency: "high" },
            notification: {
              title,
              body,
              icon: "/icon.svg",
              badge: "/icon.svg",
              silent: !soundEnabled,
              vibrate: vibrationEnabled ? [200, 100, 200] : void 0,
              requireInteraction: true,
              tag: docSnap.id
            },
            fcmOptions: {
              link: safeUrl
            }
          }
        });
        const staleDocIds = [];
        let firstError = "";
        result.responses.forEach((resp, idx) => {
          if (!resp.success) {
            const code = resp.error?.code || "";
            if (!firstError) {
              firstError = resp.error?.message || code || "FCM send error";
            }
            if (STALE_TOKEN_ERROR_CODES.has(code)) {
              staleDocIds.push(targets[idx].id);
            }
          }
        });
        if (staleDocIds.length > 0) {
          const batch = db.batch();
          for (const subId of staleDocIds) {
            batch.delete(db.collection("pushSubscriptions").doc(subId));
          }
          await batch.commit();
          summary.cleanedTokens += staleDocIds.length;
        }
        if (result.successCount > 0) {
          await docRef.update({
            status: "sent",
            sentAt: FieldValue.serverTimestamp(),
            successCount: result.successCount,
            failureCount: result.failureCount,
            cleanedTokens: staleDocIds.length,
            errorMessage: result.failureCount > 0 ? firstError : "",
            updatedAt: FieldValue.serverTimestamp()
          });
          summary.sent++;
        } else {
          await docRef.update({
            status: "failed",
            successCount: 0,
            failureCount: result.failureCount,
            cleanedTokens: staleDocIds.length,
            errorMessage: firstError || "All FCM device deliveries failed.",
            updatedAt: FieldValue.serverTimestamp()
          });
          summary.failed++;
        }
      } catch (sendErr) {
        await docRef.update({
          status: "failed",
          errorMessage: sendErr instanceof Error ? sendErr.message : "Unexpected FCM send error.",
          updatedAt: FieldValue.serverTimestamp()
        });
        summary.failed++;
      }
    }
    return summary;
  } catch (err) {
    return {
      ...summary,
      error: err instanceof Error ? err.message : "Failed to query or dispatch due notifications."
    };
  }
}

// server/lib/notifications.ts
var FCMNotificationProvider = class {
  constructor() {
    this.name = "fcm";
  }
  get isConfigured() {
    return getAdminDispatcherStatus().configured;
  }
  async send(_sub, _record) {
    const status = getAdminDispatcherStatus();
    if (!status.configured) {
      return {
        success: false,
        provider: "unconfigured",
        errorMessage: status.reason || "FCM Admin credentials are not configured yet. Configure ADC or set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY on the server."
      };
    }
    return {
      success: false,
      provider: "fcm",
      errorMessage: "Use POST /api/cron/dispatch-notifications for Firestore-backed FCM Admin delivery."
    };
  }
};
function defaultNotificationPreferences(userId) {
  const categories = {
    task: true,
    daily_target: true,
    prayer: true,
    sadqa: true,
    quran: true,
    challenge: true,
    social_media: true,
    payment: true,
    savings: true,
    custom: true
  };
  return {
    userId,
    enabled: true,
    soundEnabled: true,
    vibrationEnabled: true,
    quietHoursEnabled: false,
    quietHoursStart: "23:00",
    quietHoursEnd: "04:30",
    defaultSnoozeMinutes: 10,
    repeatReminder: false,
    categories,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
function isWithinQuietHours(prefs, date, timezone = "Asia/Karachi") {
  if (!prefs.quietHoursEnabled) return false;
  let hhmm = "12:00";
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: timezone
    }).formatToParts(date);
    const h = parts.find((p) => p.type === "hour")?.value || "00";
    const m = parts.find((p) => p.type === "minute")?.value || "00";
    hhmm = `${h}:${m}`;
  } catch {
    hhmm = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  }
  const start2 = prefs.quietHoursStart;
  const end = prefs.quietHoursEnd;
  if (start2 <= end) {
    return hhmm >= start2 && hhmm <= end;
  }
  return hhmm >= start2 || hhmm <= end;
}
var NotificationScheduler = class {
  constructor(db, provider = new FCMNotificationProvider()) {
    this.db = db;
    this.provider = provider;
  }
  get providerStatus() {
    return {
      provider: this.provider.name,
      configured: this.provider.isConfigured
    };
  }
  async scheduleNotification(input) {
    const existing = await this.db.notifications.findRecordByIdempotencyKey(input.userId, input.idempotencyKey);
    if (existing) return existing;
    const prefs = await this.db.notifications.getPreferences(input.userId) || defaultNotificationPreferences(input.userId);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const record = {
      id: generateId(),
      userId: input.userId,
      category: input.category,
      title: input.title,
      body: input.body,
      url: input.url || "/",
      scheduledFor: input.scheduledFor,
      status: !prefs.enabled || !prefs.categories[input.category] ? "cancelled" : "scheduled",
      idempotencyKey: input.idempotencyKey,
      soundEnabled: prefs.soundEnabled,
      vibrationEnabled: prefs.vibrationEnabled,
      createdAt: now,
      updatedAt: now
    };
    return this.db.notifications.createRecord(record);
  }
  async processDueNotifications(now = /* @__PURE__ */ new Date()) {
    const due = await this.db.notifications.listDueScheduled(now.toISOString());
    let processed = 0;
    let sent = 0;
    let failed = 0;
    let skippedQuietHours = 0;
    for (const record of due) {
      const prefs = await this.db.notifications.getPreferences(record.userId) || defaultNotificationPreferences(record.userId);
      const settings = await this.db.settings.get(record.userId);
      if (!prefs.enabled || !prefs.categories[record.category]) {
        await this.db.notifications.updateRecord(record.userId, record.id, {
          status: "cancelled",
          updatedAt: (/* @__PURE__ */ new Date()).toISOString()
        });
        continue;
      }
      if (isWithinQuietHours(prefs, now, settings?.timezone || "Asia/Karachi")) {
        skippedQuietHours++;
        continue;
      }
      await this.db.notifications.updateRecord(record.userId, record.id, {
        status: "processing",
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      processed++;
      const subs = await this.db.notifications.listSubscriptions(record.userId);
      if (subs.length === 0) {
        await this.db.notifications.updateRecord(record.userId, record.id, {
          status: "failed",
          errorMessage: "No active push subscription registered on this account.",
          updatedAt: (/* @__PURE__ */ new Date()).toISOString()
        });
        failed++;
        continue;
      }
      let delivered = false;
      let lastError = "";
      for (const sub of subs) {
        const res = await this.provider.send(sub, record);
        if (res.success) {
          delivered = true;
        } else if (res.errorMessage) {
          lastError = res.errorMessage;
        }
      }
      if (delivered) {
        await this.db.notifications.updateRecord(record.userId, record.id, {
          status: "sent",
          sentAt: (/* @__PURE__ */ new Date()).toISOString(),
          updatedAt: (/* @__PURE__ */ new Date()).toISOString()
        });
        sent++;
      } else {
        await this.db.notifications.updateRecord(record.userId, record.id, {
          status: "failed",
          errorMessage: lastError || "Push delivery provider is not configured.",
          updatedAt: (/* @__PURE__ */ new Date()).toISOString()
        });
        failed++;
      }
    }
    return { processed, sent, failed, skippedQuietHours };
  }
};

// server/routes/createApiRouter.ts
import { Router } from "express";

// server/lib/validation.ts
import { z } from "zod";
var AppError = class extends Error {
  constructor(statusCode, message, code = "APP_ERROR") {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
};
var dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD date format");
var timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:mm 24-hour time format");
var safeUrlSchema = z.string().trim().optional().refine(
  (val) => {
    if (!val) return true;
    try {
      const u = new URL(val);
      return u.protocol === "https:" || u.protocol === "http:";
    } catch {
      return false;
    }
  },
  { message: "URL must start with https:// or http://" }
);
var registerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  email: z.string().trim().email("Enter a valid email address").max(120),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  timezone: z.string().trim().min(2).max(60).optional()
});
var loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required")
});
var forgotPasswordSchema = z.object({
  email: z.string().trim().email("Enter a valid email address")
});
var resetPasswordSchema = z.object({
  token: z.string().min(10, "Invalid reset token"),
  newPassword: z.string().min(8, "Password must be at least 8 characters").max(128)
});
var changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: z.string().min(8, "New password must be at least 8 characters").max(128)
});
var updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  phone: z.string().trim().max(30).optional(),
  bio: z.string().trim().max(300).optional(),
  avatarUrl: safeUrlSchema
});
var settingsSchema = z.object({
  theme: z.enum(["light", "dark", "system"]).optional(),
  timezone: z.string().trim().min(2).max(60).optional(),
  dateFormat: z.enum(["YYYY-MM-DD", "DD/MM/YYYY", "MMM D, YYYY"]).optional(),
  timeFormat: z.enum(["12h", "24h"]).optional(),
  currency: z.string().trim().min(1).max(10).optional()
});
var taskCreateSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(140),
  description: z.string().trim().max(1e3).default(""),
  date: dateSchema,
  startTime: timeSchema,
  endTime: timeSchema,
  category: z.string().trim().min(1).max(40).default("General"),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
  status: z.enum(["pending", "in_progress", "completed", "missed", "cancelled"]).default("pending"),
  reminderTime: timeSchema.optional().or(z.literal("")),
  repeat: z.enum(["once", "daily", "weekly", "monthly", "weekdays", "custom"]).default("once"),
  repeatDays: z.array(z.number().int().min(0).max(6)).optional()
});
var taskUpdateSchema = taskCreateSchema.partial();
var targetCreateSchema = z.object({
  title: z.string().trim().min(1, "Target title is required").max(140),
  description: z.string().trim().max(1e3).default(""),
  date: dateSchema,
  isMain: z.boolean().default(false),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("high"),
  deadline: timeSchema.optional().or(z.literal("")),
  progress: z.number().min(0).max(100).default(0)
});
var targetProgressSchema = z.object({
  progress: z.number().min(0).max(100),
  note: z.string().trim().max(300).default(""),
  status: z.enum(["pending", "achieved", "not_achieved"]).optional()
});
var habitCreateSchema = z.object({
  name: z.string().trim().min(1, "Habit name is required").max(80),
  category: z.enum([
    "prayer",
    "sadqa",
    "quran_reading",
    "quran_memorization",
    "daily_duas",
    "dhikr",
    "islamic_learning",
    "custom"
  ]).default("custom"),
  description: z.string().trim().max(400).optional(),
  reminderTime: timeSchema.optional().or(z.literal("")),
  targetPerDay: z.number().int().min(1).max(100).optional()
});
var habitLogSchema = z.object({
  date: dateSchema,
  completed: z.boolean(),
  note: z.string().trim().max(400).optional()
});
var challengeCreateSchema = z.object({
  name: z.string().trim().min(1, "Challenge name is required").max(120),
  description: z.string().trim().max(1e3).default(""),
  type: z.enum(["7-day", "21-day", "custom"]).default("7-day"),
  durationDays: z.number().int().min(1).max(365).default(7),
  startDate: dateSchema,
  category: z.string().trim().min(1).max(50).default("Discipline"),
  dailyRequirements: z.string().trim().max(500).default(""),
  reminderTime: timeSchema.optional().or(z.literal("")),
  icon: z.string().trim().max(30).default("trophy"),
  color: z.string().trim().max(30).default("violet")
});
var challengeCheckInSchema = z.object({
  date: dateSchema,
  status: z.enum(["completed", "missed"]),
  note: z.string().trim().max(500).optional(),
  proofUrl: safeUrlSchema
});
var socialPostCreateSchema = z.object({
  platform: z.enum(["Facebook", "Instagram", "TikTok", "YouTube", "LinkedIn", "Other"]),
  customPlatform: z.string().trim().max(40).optional(),
  title: z.string().trim().min(1, "Post title is required").max(140),
  caption: z.string().trim().max(2200).default(""),
  contentType: z.string().trim().min(1).max(40).default("Post"),
  scheduledDate: dateSchema,
  scheduledTime: timeSchema.default("12:00"),
  status: z.enum(["idea", "planned", "scheduled", "published", "cancelled"]).default("planned"),
  publishedUrl: safeUrlSchema,
  notes: z.string().trim().max(500).optional()
});
var socialPostUpdateSchema = socialPostCreateSchema.partial();
var moneyRecordCreateSchema = z.object({
  direction: z.enum(["receivable", "payable"]),
  personName: z.string().trim().min(1, "Person name is required").max(100),
  phone: z.string().trim().max(30).optional(),
  originalAmount: z.number().positive("Amount must be greater than zero").max(1e9),
  reason: z.string().trim().min(1, "Reason is required").max(200),
  transactionDate: dateSchema,
  dueDate: dateSchema,
  notes: z.string().trim().max(500).optional(),
  idempotencyKey: z.string().trim().max(120).optional()
});
var moneyPaymentCreateSchema = z.object({
  amount: z.number().positive("Payment amount must be greater than zero").max(1e9),
  date: dateSchema,
  method: z.string().trim().min(1).max(40).default("Cash"),
  note: z.string().trim().max(300).optional(),
  idempotencyKey: z.string().trim().max(120).optional()
});
var financeCreateSchema = z.object({
  type: z.enum(["income", "expense"]),
  amount: z.number().positive("Amount must be greater than zero").max(1e9),
  category: z.string().trim().min(1, "Category is required").max(50),
  description: z.string().trim().min(1, "Description is required").max(240),
  date: dateSchema,
  paymentMethod: z.string().trim().min(1).max(40).default("Cash"),
  attachmentRef: z.string().trim().max(240).optional(),
  idempotencyKey: z.string().trim().max(120).optional()
});
var savingsGoalCreateSchema = z.object({
  title: z.string().trim().min(1, "Goal title is required").max(100),
  targetAmount: z.number().positive("Target amount must be greater than zero").max(1e9),
  startDate: dateSchema,
  targetDate: dateSchema,
  description: z.string().trim().max(500).default(""),
  icon: z.string().trim().max(30).default("piggy-bank"),
  color: z.string().trim().max(30).default("emerald")
});
var savingsTxCreateSchema = z.object({
  type: z.enum(["deposit", "withdrawal"]),
  amount: z.number().positive("Amount must be greater than zero").max(1e9),
  date: dateSchema,
  note: z.string().trim().max(300).optional(),
  idempotencyKey: z.string().trim().max(120).optional()
});
var notificationCategoryEnum = z.enum([
  "task",
  "daily_target",
  "prayer",
  "sadqa",
  "quran",
  "challenge",
  "social_media",
  "payment",
  "savings",
  "custom"
]);
var reminderCreateSchema = z.object({
  title: z.string().trim().min(1, "Reminder title is required").max(140),
  description: z.string().trim().max(500).default(""),
  date: dateSchema,
  time: timeSchema,
  category: notificationCategoryEnum.default("custom"),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
  repeat: z.enum(["once", "daily", "weekly", "monthly", "weekdays", "custom"]).default("once"),
  repeatDays: z.array(z.number().int().min(0).max(6)).optional(),
  soundEnabled: z.boolean().default(true),
  vibrationEnabled: z.boolean().default(true),
  snoozeMinutes: z.number().int().min(1).max(120).default(10),
  active: z.boolean().default(true)
});
var notificationPrefsSchema = z.object({
  enabled: z.boolean().optional(),
  soundEnabled: z.boolean().optional(),
  vibrationEnabled: z.boolean().optional(),
  quietHoursEnabled: z.boolean().optional(),
  quietHoursStart: timeSchema.optional(),
  quietHoursEnd: timeSchema.optional(),
  defaultSnoozeMinutes: z.number().int().min(1).max(120).optional(),
  repeatReminder: z.boolean().optional(),
  categories: z.record(notificationCategoryEnum, z.boolean()).optional()
});
var subscriptionSchema = z.object({
  endpoint: z.string().trim().min(10).max(1e3),
  provider: z.enum(["web_push", "fcm"]).default("web_push"),
  token: z.string().trim().max(500).optional(),
  p256dh: z.string().trim().max(500).optional(),
  auth: z.string().trim().max(500).optional(),
  deviceLabel: z.string().trim().max(120).optional()
});

// server/lib/businessLogic.ts
var DEFAULT_ISLAMIC_HABITS = [
  { name: "Fajr", category: "prayer", description: "Dawn obligatory prayer", reminderTime: "05:00" },
  { name: "Zuhr", category: "prayer", description: "Midday obligatory prayer", reminderTime: "12:30" },
  { name: "Asr", category: "prayer", description: "Afternoon obligatory prayer", reminderTime: "16:00" },
  { name: "Maghrib", category: "prayer", description: "Sunset obligatory prayer", reminderTime: "17:45" },
  { name: "Isha", category: "prayer", description: "Night obligatory prayer", reminderTime: "19:30" },
  { name: "Sadqa", category: "sadqa", description: "Daily charity or act of kindness" },
  { name: "Quran Reading", category: "quran_reading", description: "Daily Quran recitation" },
  { name: "Quran Memorization", category: "quran_memorization", description: "Hifz revision & new verses" },
  { name: "Daily Duas", category: "daily_duas", description: "Morning & evening supplications" },
  { name: "Dhikr", category: "dhikr", description: "Remembrance of Allah" },
  { name: "Islamic Learning", category: "islamic_learning", description: "Hadith, tafsir, or beneficial lecture" }
];
var DEFAULT_INCOME_CATEGORIES = ["Freelancing", "Salary", "Business", "Teaching", "Projects", "Other"];
var DEFAULT_EXPENSE_CATEGORIES = ["Food", "Transport", "Shopping", "Bills", "Education", "Personal", "Family", "Other"];
var DEFAULT_TASK_CATEGORIES = ["General", "Islamic Routine", "Work", "Study", "Health", "Social Media", "Finance", "Personal"];
function todayInTimezone(timezone = "Asia/Karachi", now = /* @__PURE__ */ new Date()) {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      timeZone: timezone
    }).formatToParts(now);
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
  }
  return now.toISOString().slice(0, 10);
}
function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}
function diffDays(startStr, endStr) {
  const [y1, m1, d1] = startStr.split("-").map(Number);
  const [y2, m2, d2] = endStr.split("-").map(Number);
  const a = Date.UTC(y1, m1 - 1, d1);
  const b = Date.UTC(y2, m2 - 1, d2);
  return Math.round((b - a) / 864e5);
}
function timeToMinutes(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}
function detectOverlappingTaskIds(tasks) {
  const overlaps = /* @__PURE__ */ new Set();
  const byDate = /* @__PURE__ */ new Map();
  for (const t of tasks) {
    if (t.status === "cancelled") continue;
    const list = byDate.get(t.date) || [];
    list.push(t);
    byDate.set(t.date, list);
  }
  for (const list of byDate.values()) {
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      const aStart = timeToMinutes(a.startTime);
      const aEnd = Math.max(aStart + 1, timeToMinutes(a.endTime));
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        const bStart = timeToMinutes(b.startTime);
        const bEnd = Math.max(bStart + 1, timeToMinutes(b.endTime));
        if (aStart < bEnd && bStart < aEnd) {
          overlaps.add(a.id);
          overlaps.add(b.id);
        }
      }
    }
  }
  return overlaps;
}
function computeHabitStreak(logs, habitId, today) {
  const completedDates = new Set(logs.filter((l) => l.habitId === habitId && l.completed).map((l) => l.date));
  let streak = 0;
  let cursor = completedDates.has(today) ? today : addDays(today, -1);
  while (completedDates.has(cursor)) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}
function computeChallengeMetrics(challenge, checkIns, today) {
  const mine = checkIns.filter((ci) => ci.challengeId === challenge.id);
  const completedDays = mine.filter((ci) => ci.status === "completed").length;
  const missedDays = mine.filter((ci) => ci.status === "missed").length;
  const totalDays = challenge.durationDays;
  const completionPercent = totalDays > 0 ? Math.min(100, Math.round(completedDays / totalDays * 100)) : 0;
  const remainingDays = Math.max(0, totalDays - completedDays - missedDays);
  const completedSet = new Set(mine.filter((ci) => ci.status === "completed").map((ci) => ci.date));
  let currentStreak = 0;
  let cursor = completedSet.has(today) ? today : addDays(today, -1);
  while (completedSet.has(cursor)) {
    currentStreak++;
    cursor = addDays(cursor, -1);
  }
  const sortedDates = [...completedSet].sort();
  let bestStreak = 0;
  let run = 0;
  let prev = "";
  for (const d of sortedDates) {
    if (prev && diffDays(prev, d) === 1) {
      run++;
    } else {
      run = 1;
    }
    if (run > bestStreak) bestStreak = run;
    prev = d;
  }
  const isCompleted = completedDays >= totalDays;
  return {
    ...challenge,
    checkIns: mine,
    completedDays,
    missedDays,
    remainingDays,
    completionPercent,
    currentStreak,
    bestStreak,
    isCompleted
  };
}
function enrichMoneyRecord(record, payments, today) {
  const recordPayments = payments.filter((p) => p.recordId === record.id);
  const paidAmount = roundCurrency(recordPayments.reduce((sum, p) => sum + p.amount, 0));
  const remainingAmount = roundCurrency(Math.max(0, record.originalAmount - paidAmount));
  let status;
  if (remainingAmount <= 0) {
    status = "fully_paid";
  } else if (record.dueDate < today) {
    status = "overdue";
  } else if (paidAmount > 0) {
    status = "partially_paid";
  } else {
    status = "unpaid";
  }
  return {
    ...record,
    paidAmount,
    remainingAmount,
    status,
    payments: recordPayments
  };
}
function enrichSavingsGoal(goal, transactions) {
  const goalTxs = transactions.filter((t) => t.goalId === goal.id);
  const currentAmount = roundCurrency(
    goalTxs.reduce((sum, tx) => tx.type === "deposit" ? sum + tx.amount : sum - tx.amount, 0)
  );
  const safeCurrent = Math.max(0, currentAmount);
  const remainingAmount = roundCurrency(Math.max(0, goal.targetAmount - safeCurrent));
  const progressPercent = goal.targetAmount > 0 ? Math.min(100, Math.round(safeCurrent / goal.targetAmount * 100)) : 0;
  return {
    ...goal,
    currentAmount: safeCurrent,
    remainingAmount,
    progressPercent,
    isCompleted: safeCurrent >= goal.targetAmount,
    transactions: goalTxs
  };
}
function roundCurrency(value) {
  return Math.round(value * 100) / 100;
}
function computeMoneySummary(views) {
  const receivables = views.filter((v) => v.direction === "receivable");
  const payables = views.filter((v) => v.direction === "payable");
  const totalReceivable = roundCurrency(receivables.reduce((s, r) => s + r.originalAmount, 0));
  const totalReceived = roundCurrency(receivables.reduce((s, r) => s + r.paidAmount, 0));
  const outstandingReceivables = roundCurrency(receivables.reduce((s, r) => s + r.remainingAmount, 0));
  const totalPayable = roundCurrency(payables.reduce((s, r) => s + r.originalAmount, 0));
  const totalPaid = roundCurrency(payables.reduce((s, r) => s + r.paidAmount, 0));
  const outstandingPayables = roundCurrency(payables.reduce((s, r) => s + r.remainingAmount, 0));
  const overdueReceivables = roundCurrency(
    receivables.filter((r) => r.status === "overdue").reduce((s, r) => s + r.remainingAmount, 0)
  );
  const overduePayables = roundCurrency(
    payables.filter((r) => r.status === "overdue").reduce((s, r) => s + r.remainingAmount, 0)
  );
  return {
    totalReceivable,
    totalReceived,
    outstandingReceivables,
    totalPayable,
    totalPaid,
    outstandingPayables,
    overdueAmounts: roundCurrency(overdueReceivables + overduePayables),
    overdueReceivables,
    overduePayables
  };
}
function buildMonthlyProductivitySeries(tasks, targets, today, days = 7) {
  const series = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = addDays(today, -i);
    const dayTasks = tasks.filter((t) => t.date === d && t.status !== "cancelled");
    const dayTargets = targets.filter((t) => t.date === d);
    const completed = dayTasks.filter((t) => t.status === "completed").length + dayTargets.filter((t) => t.status === "achieved").length;
    const total = dayTasks.length + dayTargets.length;
    const rate = total > 0 ? Math.round(completed / total * 100) : 0;
    const dt = /* @__PURE__ */ new Date(`${d}T00:00:00Z`);
    const label = dt.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
    series.push({ date: d, label, completed, total, rate });
  }
  return series;
}
function summarizeSocialPosts(posts) {
  const byPlatform = {};
  for (const p of posts) {
    const key = p.platform === "Other" && p.customPlatform ? p.customPlatform : p.platform;
    if (!byPlatform[key]) {
      byPlatform[key] = { total: 0, published: 0, scheduled: 0, planned: 0, idea: 0, cancelled: 0 };
    }
    byPlatform[key].total++;
    byPlatform[key][p.status]++;
  }
  return {
    total: posts.length,
    published: posts.filter((p) => p.status === "published").length,
    scheduled: posts.filter((p) => p.status === "scheduled").length,
    planned: posts.filter((p) => p.status === "planned").length,
    ideas: posts.filter((p) => p.status === "idea").length,
    byPlatform
  };
}
function summarizeFinance(transactions) {
  const totalIncome = roundCurrency(transactions.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0));
  const totalExpenses = roundCurrency(transactions.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0));
  const netBalance = roundCurrency(totalIncome - totalExpenses);
  const byCategory = {};
  for (const tx of transactions) {
    const key = `${tx.type}:${tx.category}`;
    if (!byCategory[key]) byCategory[key] = { type: tx.type, total: 0, count: 0 };
    byCategory[key].total = roundCurrency(byCategory[key].total + tx.amount);
    byCategory[key].count++;
  }
  return {
    totalIncome,
    totalExpenses,
    netBalance,
    byCategory: Object.entries(byCategory).map(([key, val]) => ({
      category: key.slice(val.type.length + 1),
      ...val
    }))
  };
}

// server/middleware/auth.ts
function toPublicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
    phone: user.phone,
    bio: user.bio,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt
  };
}
function createAuthMiddleware(db) {
  return async (req, res, next) => {
    try {
      const header = req.headers.authorization;
      if (!header || !header.startsWith("Bearer ")) {
        res.status(401).json({ success: false, error: "Authentication required. Please sign in." });
        return;
      }
      const rawToken = header.slice("Bearer ".length).trim();
      if (!rawToken) {
        res.status(401).json({ success: false, error: "Invalid authentication token." });
        return;
      }
      const tokenHash = hashToken(rawToken);
      const session = await db.users.findSessionByTokenHash(tokenHash);
      if (!session || session.expiresAt <= (/* @__PURE__ */ new Date()).toISOString()) {
        if (session) await db.users.deleteSessionByTokenHash(tokenHash);
        res.status(401).json({ success: false, error: "Session expired. Please sign in again." });
        return;
      }
      const user = await db.users.findById(session.userId);
      if (!user) {
        res.status(401).json({ success: false, error: "User account not found." });
        return;
      }
      req.user = toPublicUser(user);
      req.sessionTokenHash = tokenHash;
      next();
    } catch (err) {
      next(err);
    }
  };
}

// server/routes/createApiRouter.ts
import { z as z2 } from "zod";
var SESSION_DURATION_MS = 1e3 * 60 * 60 * 24 * 7;
var RESET_DURATION_MS = 1e3 * 60 * 30;
var asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};
function parseBody(schema, body) {
  const result = schema.safeParse(body);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new AppError(400, first?.message || "Invalid request data", "VALIDATION_ERROR");
  }
  return result.data;
}
function getParam(req, name) {
  const val = req.params[name];
  return Array.isArray(val) ? val[0] : val;
}
function defaultSettings(userId, timezone = "Asia/Karachi") {
  return {
    userId,
    theme: "light",
    timezone,
    dateFormat: "MMM D, YYYY",
    timeFormat: "12h",
    currency: "Rs.",
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
function createApiRouter(db, scheduler) {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);
  const authLimiter = createRateLimiter({ windowMs: 6e4, maxRequests: 30, message: "Too many authentication attempts. Please wait a minute." });
  router.get("/health", (_req, res) => {
    const fcmAdmin = getAdminDispatcherStatus();
    res.json({
      success: true,
      data: {
        status: "ok",
        adapter: db.name,
        isTemporary: db.isTemporary,
        isPersistent: db.isPersistent,
        notificationProvider: scheduler.providerStatus,
        fcmAdmin: {
          configured: fcmAdmin.configured,
          mode: fcmAdmin.mode,
          projectId: fcmAdmin.projectId
        },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      }
    });
  });
  router.get("/notifications/admin-status", (_req, res) => {
    res.json({
      success: true,
      data: getAdminDispatcherStatus()
    });
  });
  router.post(
    "/cron/dispatch-notifications",
    asyncHandler(async (req, res) => {
      const authCheck = verifyCronBearerToken(req.headers.authorization, process.env.CRON_SECRET);
      if (!authCheck.ok) {
        res.status(authCheck.status).json({
          success: false,
          error: authCheck.error,
          code: authCheck.status === 503 ? "CRON_SECRET_NOT_CONFIGURED" : "UNAUTHORIZED"
        });
        return;
      }
      const result = await dispatchDueFirestoreNotifications(/* @__PURE__ */ new Date());
      if (!result.configured) {
        res.status(503).json({
          success: false,
          error: result.error || "Firebase Admin SDK is not configured.",
          data: result
        });
        return;
      }
      res.json({
        success: true,
        data: result
      });
    })
  );
  router.post(
    "/auth/register",
    authLimiter,
    asyncHandler(async (req, res) => {
      const input = parseBody(registerSchema, req.body);
      const existing = await db.users.findByEmail(input.email);
      if (existing) {
        throw new AppError(409, "An account with this email already exists.", "EMAIL_EXISTS");
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const user = await db.users.create({
        id: generateId(),
        name: input.name,
        email: input.email.toLowerCase().trim(),
        passwordHash: hashPassword(input.password),
        createdAt: now,
        updatedAt: now
      });
      await db.settings.upsert(defaultSettings(user.id, input.timezone || "Asia/Karachi"));
      await db.notifications.upsertPreferences(defaultNotificationPreferences(user.id));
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
          updatedAt: now
        });
      }
      const rawToken = generateOpaqueToken();
      await db.users.createSession({
        id: generateId(),
        tokenHash: hashToken(rawToken),
        userId: user.id,
        createdAt: now,
        expiresAt: new Date(Date.now() + SESSION_DURATION_MS).toISOString(),
        userAgent: req.headers["user-agent"]
      });
      res.status(201).json({
        success: true,
        data: {
          token: rawToken,
          user: toPublicUser(user),
          settings: await db.settings.get(user.id)
        }
      });
    })
  );
  router.post(
    "/auth/login",
    authLimiter,
    asyncHandler(async (req, res) => {
      const input = parseBody(loginSchema, req.body);
      const user = await db.users.findByEmail(input.email);
      if (!user || !verifyPassword(input.password, user.passwordHash)) {
        throw new AppError(401, "Invalid email or password.", "INVALID_CREDENTIALS");
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const rawToken = generateOpaqueToken();
      await db.users.createSession({
        id: generateId(),
        tokenHash: hashToken(rawToken),
        userId: user.id,
        createdAt: now,
        expiresAt: new Date(Date.now() + SESSION_DURATION_MS).toISOString(),
        userAgent: req.headers["user-agent"]
      });
      res.json({
        success: true,
        data: {
          token: rawToken,
          user: toPublicUser(user),
          settings: await db.settings.get(user.id) || defaultSettings(user.id)
        }
      });
    })
  );
  router.post(
    "/auth/logout",
    requireAuth,
    asyncHandler(async (req, res) => {
      if (req.sessionTokenHash) {
        await db.users.deleteSessionByTokenHash(req.sessionTokenHash);
      }
      res.json({ success: true, data: { message: "Logged out successfully." } });
    })
  );
  router.get(
    "/auth/me",
    requireAuth,
    asyncHandler(async (req, res) => {
      const settings = await db.settings.get(req.user.id) || defaultSettings(req.user.id);
      const notifPrefs = await db.notifications.getPreferences(req.user.id) || defaultNotificationPreferences(req.user.id);
      res.json({
        success: true,
        data: {
          user: req.user,
          settings,
          notificationPreferences: notifPrefs
        }
      });
    })
  );
  router.post(
    "/auth/forgot-password",
    authLimiter,
    asyncHandler(async (req, res) => {
      const input = parseBody(forgotPasswordSchema, req.body);
      const user = await db.users.findByEmail(input.email);
      let resetTokenPreview;
      if (user) {
        const raw = generateOpaqueToken();
        await db.users.createResetToken({
          id: generateId(),
          tokenHash: hashToken(raw),
          userId: user.id,
          expiresAt: new Date(Date.now() + RESET_DURATION_MS).toISOString(),
          createdAt: (/* @__PURE__ */ new Date()).toISOString()
        });
        if (process.env.NODE_ENV !== "production") {
          resetTokenPreview = raw;
        }
      }
      res.json({
        success: true,
        data: {
          message: "If an account matches that email, a password reset instruction has been issued.",
          ...resetTokenPreview ? { devResetToken: resetTokenPreview } : {}
        }
      });
    })
  );
  router.post(
    "/auth/reset-password",
    authLimiter,
    asyncHandler(async (req, res) => {
      const input = parseBody(resetPasswordSchema, req.body);
      const record = await db.users.findResetTokenByHash(hashToken(input.token));
      if (!record || record.usedAt || record.expiresAt <= (/* @__PURE__ */ new Date()).toISOString()) {
        throw new AppError(400, "Reset token is invalid or has expired.", "INVALID_RESET_TOKEN");
      }
      await db.users.update(record.userId, {
        passwordHash: hashPassword(input.newPassword),
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      await db.users.markResetTokenUsed(record.id, (/* @__PURE__ */ new Date()).toISOString());
      await db.users.deleteSessionsByUser(record.userId);
      res.json({ success: true, data: { message: "Password updated successfully. Please sign in." } });
    })
  );
  router.use(requireAuth);
  router.patch(
    "/auth/profile",
    asyncHandler(async (req, res) => {
      const input = parseBody(updateProfileSchema, req.body);
      const updated = await db.users.update(req.user.id, {
        ...input.name !== void 0 ? { name: input.name } : {},
        ...input.phone !== void 0 ? { phone: input.phone } : {},
        ...input.bio !== void 0 ? { bio: input.bio } : {},
        ...input.avatarUrl !== void 0 ? { avatarUrl: sanitizeExternalUrl(input.avatarUrl) } : {},
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      if (!updated) throw new AppError(404, "User not found.");
      res.json({ success: true, data: toPublicUser(updated) });
    })
  );
  router.post(
    "/auth/change-password",
    asyncHandler(async (req, res) => {
      const input = parseBody(changePasswordSchema, req.body);
      const user = await db.users.findById(req.user.id);
      if (!user || !verifyPassword(input.currentPassword, user.passwordHash)) {
        throw new AppError(400, "Current password is incorrect.");
      }
      await db.users.update(req.user.id, {
        passwordHash: hashPassword(input.newPassword),
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      res.json({ success: true, data: { message: "Password changed successfully." } });
    })
  );
  router.delete(
    "/auth/account",
    asyncHandler(async (req, res) => {
      const schema = z2.object({ confirmText: z2.literal("DELETE") });
      parseBody(schema, req.body);
      await db.deleteAllUserData(req.user.id);
      res.json({ success: true, data: { message: "Your account and all associated data have been permanently deleted." } });
    })
  );
  router.get(
    "/settings",
    asyncHandler(async (req, res) => {
      const settings = await db.settings.get(req.user.id) || defaultSettings(req.user.id);
      const customCategories = await db.settings.listCategories(req.user.id);
      res.json({
        success: true,
        data: {
          settings,
          categories: {
            income: [...DEFAULT_INCOME_CATEGORIES, ...customCategories.filter((c) => c.scope === "income").map((c) => c.name)],
            expense: [...DEFAULT_EXPENSE_CATEGORIES, ...customCategories.filter((c) => c.scope === "expense").map((c) => c.name)],
            task: [...DEFAULT_TASK_CATEGORIES, ...customCategories.filter((c) => c.scope === "task").map((c) => c.name)],
            custom: customCategories
          }
        }
      });
    })
  );
  router.patch(
    "/settings",
    asyncHandler(async (req, res) => {
      const input = parseBody(settingsSchema, req.body);
      const existing = await db.settings.get(req.user.id) || defaultSettings(req.user.id);
      const saved = await db.settings.upsert({
        ...existing,
        ...input,
        userId: req.user.id,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      res.json({ success: true, data: saved });
    })
  );
  router.post(
    "/settings/categories",
    asyncHandler(async (req, res) => {
      const schema = z2.object({
        scope: z2.enum(["income", "expense", "task", "social"]),
        name: z2.string().trim().min(1).max(40)
      });
      const input = parseBody(schema, req.body);
      const created = await db.settings.createCategory({
        id: generateId(),
        userId: req.user.id,
        scope: input.scope,
        name: input.name,
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      res.status(201).json({ success: true, data: created });
    })
  );
  router.delete(
    "/settings/categories/:id",
    asyncHandler(async (req, res) => {
      const ok = await db.settings.deleteCategory(req.user.id, getParam(req, "id"));
      if (!ok) throw new AppError(404, "Category not found.");
      res.json({ success: true, data: { deleted: true } });
    })
  );
  router.get(
    "/settings/export",
    asyncHandler(async (req, res) => {
      const uid = req.user.id;
      const exportPayload = {
        exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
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
        notificationHistory: await db.notifications.listRecords(uid)
      };
      res.json({ success: true, data: exportPayload });
    })
  );
  router.get(
    "/dashboard",
    asyncHandler(async (req, res) => {
      const uid = req.user.id;
      const settings = await db.settings.get(uid) || defaultSettings(uid);
      const today = typeof req.query.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date) ? req.query.date : todayInTimezone(settings.timezone);
      const [tasks, targets, habits, habitLogs, challenges, checkIns, moneyRecords, moneyPayments, financeTx, savingsGoals, savingsTx, notifications] = await Promise.all([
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
        db.notifications.listRecords(uid, { limit: 6 })
      ]);
      const todayTasks = tasks.filter((t) => t.date === today && t.status !== "cancelled");
      const todayCompletedTasks = todayTasks.filter((t) => t.status === "completed").length;
      const todayTargets = targets.filter((t) => t.date === today);
      const mainTarget = todayTargets.find((t) => t.isMain) || todayTargets[0] || null;
      const targetProgress = todayTargets.length > 0 ? Math.round(todayTargets.reduce((sum, t) => sum + t.progress, 0) / todayTargets.length) : 0;
      const challengeViews = challenges.map((c) => computeChallengeMetrics(c, checkIns, today));
      const challenge7 = challengeViews.find((c) => c.type === "7-day") || null;
      const challenge21 = challengeViews.find((c) => c.type === "21-day") || null;
      const prayerHabits = habits.filter((h) => h.category === "prayer");
      const todayLogsByHabit = new Map(habitLogs.filter((l) => l.date === today).map((l) => [l.habitId, l]));
      const prayersCompleted = prayerHabits.filter((h) => todayLogsByHabit.get(h.id)?.completed).length;
      const islamicHabitsToday = habits.map((h) => ({
        ...h,
        todayCompleted: Boolean(todayLogsByHabit.get(h.id)?.completed),
        todayNote: todayLogsByHabit.get(h.id)?.note || "",
        streak: computeHabitStreak(habitLogs, h.id, today)
      }));
      const moneyViews = moneyRecords.map((r) => enrichMoneyRecord(r, moneyPayments, today));
      const moneySummary = computeMoneySummary(moneyViews);
      const recentPayments = moneyPayments.slice(0, 4).map((p) => {
        const rec = moneyRecords.find((r) => r.id === p.recordId);
        return {
          ...p,
          personName: rec?.personName || "Unknown",
          direction: rec?.direction || "receivable"
        };
      });
      const savingsViews = savingsGoals.map((g) => enrichSavingsGoal(g, savingsTx));
      const totalSaved = roundCurrency(savingsViews.reduce((s, g) => s + g.currentAmount, 0));
      const totalSavingsTarget = roundCurrency(savingsViews.reduce((s, g) => s + g.targetAmount, 0));
      const productivitySeries = buildMonthlyProductivitySeries(tasks, targets, today, 7);
      const monthTasks = tasks.filter((t) => t.date.slice(0, 7) === today.slice(0, 7) && t.status !== "cancelled");
      const monthlyProductivity = monthTasks.length > 0 ? Math.round(monthTasks.filter((t) => t.status === "completed").length / monthTasks.length * 100) : 0;
      const dailyTotalItems = todayTasks.length + todayTargets.length + prayerHabits.length;
      const dailyCompletedItems = todayCompletedTasks + todayTargets.filter((t) => t.status === "achieved").length + prayersCompleted;
      const dailyProgress = dailyTotalItems > 0 ? Math.round(dailyCompletedItems / dailyTotalItems * 100) : 0;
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
            monthlyProductivity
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
            goalCount: savingsViews.length
          },
          productivitySeries,
          notifications,
          unreadNotificationCount: notifications.filter((n) => n.status !== "opened" && n.status !== "cancelled").length
        }
      });
    })
  );
  router.get(
    "/tasks",
    asyncHandler(async (req, res) => {
      const tasks = await db.tasks.list(req.user.id, {
        date: typeof req.query.date === "string" ? req.query.date : void 0,
        from: typeof req.query.from === "string" ? req.query.from : void 0,
        to: typeof req.query.to === "string" ? req.query.to : void 0,
        category: typeof req.query.category === "string" && req.query.category !== "all" ? req.query.category : void 0,
        priority: typeof req.query.priority === "string" && req.query.priority !== "all" ? req.query.priority : void 0,
        status: typeof req.query.status === "string" && req.query.status !== "all" ? req.query.status : void 0,
        search: typeof req.query.search === "string" ? req.query.search : void 0
      });
      const overlappingIds = detectOverlappingTaskIds(tasks);
      const enriched = tasks.map((t) => ({ ...t, hasOverlap: overlappingIds.has(t.id) }));
      const nonCancelled = tasks.filter((t) => t.status !== "cancelled");
      const completedCount = nonCancelled.filter((t) => t.status === "completed").length;
      res.json({
        success: true,
        data: {
          items: enriched,
          summary: {
            total: nonCancelled.length,
            completed: completedCount,
            pending: nonCancelled.filter((t) => t.status === "pending").length,
            inProgress: nonCancelled.filter((t) => t.status === "in_progress").length,
            missed: nonCancelled.filter((t) => t.status === "missed").length,
            completionPercent: nonCancelled.length > 0 ? Math.round(completedCount / nonCancelled.length * 100) : 0,
            overlapCount: overlappingIds.size
          }
        }
      });
    })
  );
  router.post(
    "/tasks",
    asyncHandler(async (req, res) => {
      const input = parseBody(taskCreateSchema, req.body);
      if (input.endTime <= input.startTime) {
        throw new AppError(400, "End time must be after start time.");
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const task = await db.tasks.create({
        id: generateId(),
        userId: req.user.id,
        ...input,
        reminderTime: input.reminderTime || void 0,
        completedAt: input.status === "completed" ? now : void 0,
        createdAt: now,
        updatedAt: now
      });
      if (task.reminderTime) {
        await scheduler.scheduleNotification({
          userId: req.user.id,
          category: "task",
          title: `Task Reminder: ${task.title}`,
          body: `Scheduled for ${task.startTime}\u2013${task.endTime}`,
          url: "/planner",
          scheduledFor: `${task.date}T${task.reminderTime}:00Z`,
          idempotencyKey: `task:${task.id}:${task.date}:${task.reminderTime}`
        });
      }
      res.status(201).json({ success: true, data: task });
    })
  );
  router.patch(
    "/tasks/:id",
    asyncHandler(async (req, res) => {
      const input = parseBody(taskUpdateSchema, req.body);
      const existing = await db.tasks.findById(req.user.id, getParam(req, "id"));
      if (!existing) throw new AppError(404, "Task not found.");
      const startTime = input.startTime ?? existing.startTime;
      const endTime = input.endTime ?? existing.endTime;
      if (endTime <= startTime) {
        throw new AppError(400, "End time must be after start time.");
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const updated = await db.tasks.update(req.user.id, existing.id, {
        ...input,
        reminderTime: input.reminderTime === "" ? void 0 : input.reminderTime ?? existing.reminderTime,
        completedAt: input.status === "completed" ? existing.completedAt || now : input.status ? void 0 : existing.completedAt,
        updatedAt: now
      });
      res.json({ success: true, data: updated });
    })
  );
  router.delete(
    "/tasks/:id",
    asyncHandler(async (req, res) => {
      const deleted = await db.tasks.delete(req.user.id, getParam(req, "id"));
      if (!deleted) throw new AppError(404, "Task not found.");
      res.json({ success: true, data: { deleted: true } });
    })
  );
  router.get(
    "/targets",
    asyncHandler(async (req, res) => {
      const items = await db.targets.list(req.user.id, {
        date: typeof req.query.date === "string" ? req.query.date : void 0,
        from: typeof req.query.from === "string" ? req.query.from : void 0,
        to: typeof req.query.to === "string" ? req.query.to : void 0
      });
      const achieved = items.filter((t) => t.status === "achieved").length;
      const notAchieved = items.filter((t) => t.status === "not_achieved").length;
      res.json({
        success: true,
        data: {
          items,
          report: {
            total: items.length,
            achieved,
            notAchieved,
            pending: items.length - achieved - notAchieved,
            achievementRate: items.length > 0 ? Math.round(achieved / items.length * 100) : 0
          }
        }
      });
    })
  );
  router.post(
    "/targets",
    asyncHandler(async (req, res) => {
      const input = parseBody(targetCreateSchema, req.body);
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const target = await db.targets.create({
        id: generateId(),
        userId: req.user.id,
        title: input.title,
        description: input.description,
        date: input.date,
        isMain: input.isMain,
        priority: input.priority,
        deadline: input.deadline || void 0,
        progress: input.progress,
        status: input.progress >= 100 ? "achieved" : "pending",
        updates: input.progress > 0 ? [{ id: generateId(), progress: input.progress, note: "Initial progress", createdAt: now }] : [],
        createdAt: now,
        updatedAt: now
      });
      res.status(201).json({ success: true, data: target });
    })
  );
  router.patch(
    "/targets/:id",
    asyncHandler(async (req, res) => {
      const input = parseBody(targetCreateSchema.partial(), req.body);
      const existing = await db.targets.findById(req.user.id, getParam(req, "id"));
      if (!existing) throw new AppError(404, "Daily target not found.");
      const updated = await db.targets.update(req.user.id, existing.id, {
        ...input,
        deadline: input.deadline === "" ? void 0 : input.deadline ?? existing.deadline,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      res.json({ success: true, data: updated });
    })
  );
  router.post(
    "/targets/:id/progress",
    asyncHandler(async (req, res) => {
      const input = parseBody(targetProgressSchema, req.body);
      const existing = await db.targets.findById(req.user.id, getParam(req, "id"));
      if (!existing) throw new AppError(404, "Daily target not found.");
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const status = input.status ?? (input.progress >= 100 ? "achieved" : existing.status === "achieved" ? "pending" : existing.status);
      const updated = await db.targets.update(req.user.id, existing.id, {
        progress: input.progress,
        status,
        updates: [...existing.updates, { id: generateId(), progress: input.progress, note: input.note, createdAt: now }],
        updatedAt: now
      });
      res.json({ success: true, data: updated });
    })
  );
  router.delete(
    "/targets/:id",
    asyncHandler(async (req, res) => {
      const ok = await db.targets.delete(req.user.id, getParam(req, "id"));
      if (!ok) throw new AppError(404, "Daily target not found.");
      res.json({ success: true, data: { deleted: true } });
    })
  );
  router.get(
    "/habits",
    asyncHandler(async (req, res) => {
      const uid = req.user.id;
      const settings = await db.settings.get(uid) || defaultSettings(uid);
      const date = typeof req.query.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date) ? req.query.date : todayInTimezone(settings.timezone);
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
          note: todayEntry?.note || "",
          streak: computeHabitStreak(logs, h.id, date),
          weekCompleted,
          monthCompleted
        };
      });
      const prayers = items.filter((h) => h.category === "prayer");
      const prayersCompleted = prayers.filter((p) => p.completed).length;
      res.json({
        success: true,
        data: {
          date,
          items,
          summary: {
            prayersCompleted,
            prayersTotal: prayers.length,
            prayerPercent: prayers.length > 0 ? Math.round(prayersCompleted / prayers.length * 100) : 0,
            totalCompletedToday: items.filter((i) => i.completed).length,
            totalHabits: items.length
          },
          history: logs.filter((l) => l.date >= addDays(date, -29) && l.date <= date)
        }
      });
    })
  );
  router.post(
    "/habits",
    asyncHandler(async (req, res) => {
      const input = parseBody(habitCreateSchema, req.body);
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const habit = await db.habits.createHabit({
        id: generateId(),
        userId: req.user.id,
        name: input.name,
        category: input.category,
        description: input.description,
        isDefault: false,
        reminderTime: input.reminderTime || void 0,
        targetPerDay: input.targetPerDay,
        active: true,
        createdAt: now,
        updatedAt: now
      });
      res.status(201).json({ success: true, data: habit });
    })
  );
  router.post(
    "/habits/:id/log",
    asyncHandler(async (req, res) => {
      const input = parseBody(habitLogSchema, req.body);
      const habit = await db.habits.findHabitById(req.user.id, getParam(req, "id"));
      if (!habit) throw new AppError(404, "Habit not found.");
      const saved = await db.habits.upsertLog({
        id: generateId(),
        userId: req.user.id,
        habitId: habit.id,
        date: input.date,
        completed: input.completed,
        note: input.note,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      res.json({ success: true, data: saved });
    })
  );
  router.delete(
    "/habits/:id",
    asyncHandler(async (req, res) => {
      const ok = await db.habits.deleteHabit(req.user.id, getParam(req, "id"));
      if (!ok) throw new AppError(404, "Habit not found.");
      res.json({ success: true, data: { deleted: true } });
    })
  );
  router.get(
    "/challenges",
    asyncHandler(async (req, res) => {
      const uid = req.user.id;
      const settings = await db.settings.get(uid) || defaultSettings(uid);
      const today = todayInTimezone(settings.timezone);
      const [challenges, checkIns] = await Promise.all([db.challenges.list(uid), db.challenges.listCheckIns(uid)]);
      res.json({
        success: true,
        data: challenges.map((c) => computeChallengeMetrics(c, checkIns, today))
      });
    })
  );
  router.post(
    "/challenges",
    asyncHandler(async (req, res) => {
      const input = parseBody(challengeCreateSchema, req.body);
      const durationDays = input.type === "7-day" ? 7 : input.type === "21-day" ? 21 : input.durationDays;
      const endDate = addDays(input.startDate, durationDays - 1);
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const challenge = await db.challenges.create({
        id: generateId(),
        userId: req.user.id,
        name: input.name,
        description: input.description,
        type: input.type,
        durationDays,
        startDate: input.startDate,
        endDate,
        category: input.category,
        dailyRequirements: input.dailyRequirements,
        reminderTime: input.reminderTime || void 0,
        icon: input.icon,
        color: input.color,
        createdAt: now,
        updatedAt: now
      });
      res.status(201).json({ success: true, data: computeChallengeMetrics(challenge, [], input.startDate) });
    })
  );
  router.post(
    "/challenges/:id/check-in",
    asyncHandler(async (req, res) => {
      const input = parseBody(challengeCheckInSchema, req.body);
      const challenge = await db.challenges.findById(req.user.id, getParam(req, "id"));
      if (!challenge) throw new AppError(404, "Challenge not found.");
      const existing = await db.challenges.findCheckInByDate(req.user.id, challenge.id, input.date);
      if (existing) {
        throw new AppError(409, "A check-in already exists for this challenge and date. Duplicate check-ins are prevented.", "DUPLICATE_CHECKIN");
      }
      const created = await db.challenges.createCheckIn({
        id: generateId(),
        userId: req.user.id,
        challengeId: challenge.id,
        date: input.date,
        status: input.status,
        note: input.note,
        proofUrl: sanitizeExternalUrl(input.proofUrl),
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      const settings = await db.settings.get(req.user.id) || defaultSettings(req.user.id);
      const allCheckIns = await db.challenges.listCheckIns(req.user.id, challenge.id);
      res.status(201).json({
        success: true,
        data: {
          checkIn: created,
          challenge: computeChallengeMetrics(challenge, allCheckIns, todayInTimezone(settings.timezone))
        }
      });
    })
  );
  router.delete(
    "/challenges/:id",
    asyncHandler(async (req, res) => {
      const ok = await db.challenges.delete(req.user.id, getParam(req, "id"));
      if (!ok) throw new AppError(404, "Challenge not found.");
      res.json({ success: true, data: { deleted: true } });
    })
  );
  router.get(
    "/social-posts",
    asyncHandler(async (req, res) => {
      const posts = await db.socialPosts.list(req.user.id, {
        platform: typeof req.query.platform === "string" && req.query.platform !== "all" ? req.query.platform : void 0,
        status: typeof req.query.status === "string" && req.query.status !== "all" ? req.query.status : void 0,
        from: typeof req.query.from === "string" ? req.query.from : void 0,
        to: typeof req.query.to === "string" ? req.query.to : void 0,
        search: typeof req.query.search === "string" ? req.query.search : void 0
      });
      res.json({
        success: true,
        data: {
          items: posts,
          stats: summarizeSocialPosts(posts)
        }
      });
    })
  );
  router.post(
    "/social-posts",
    asyncHandler(async (req, res) => {
      const input = parseBody(socialPostCreateSchema, req.body);
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const post = await db.socialPosts.create({
        id: generateId(),
        userId: req.user.id,
        ...input,
        publishedUrl: sanitizeExternalUrl(input.publishedUrl),
        publishedAt: input.status === "published" ? now : void 0,
        createdAt: now,
        updatedAt: now
      });
      res.status(201).json({ success: true, data: post });
    })
  );
  router.patch(
    "/social-posts/:id",
    asyncHandler(async (req, res) => {
      const input = parseBody(socialPostUpdateSchema, req.body);
      const existing = await db.socialPosts.findById(req.user.id, getParam(req, "id"));
      if (!existing) throw new AppError(404, "Post not found.");
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const updated = await db.socialPosts.update(req.user.id, existing.id, {
        ...input,
        publishedUrl: input.publishedUrl !== void 0 ? sanitizeExternalUrl(input.publishedUrl) : existing.publishedUrl,
        publishedAt: input.status === "published" ? existing.publishedAt || now : existing.publishedAt,
        updatedAt: now
      });
      res.json({ success: true, data: updated });
    })
  );
  router.delete(
    "/social-posts/:id",
    asyncHandler(async (req, res) => {
      const ok = await db.socialPosts.delete(req.user.id, getParam(req, "id"));
      if (!ok) throw new AppError(404, "Post not found.");
      res.json({ success: true, data: { deleted: true } });
    })
  );
  router.get(
    "/money",
    asyncHandler(async (req, res) => {
      const uid = req.user.id;
      const settings = await db.settings.get(uid) || defaultSettings(uid);
      const today = todayInTimezone(settings.timezone);
      const direction = req.query.direction === "receivable" || req.query.direction === "payable" ? req.query.direction : void 0;
      const [records, payments] = await Promise.all([db.money.listRecords(uid, direction), db.money.listPayments(uid)]);
      const views = records.map((r) => enrichMoneyRecord(r, payments, today));
      const allViews = direction ? (await db.money.listRecords(uid)).map((r) => enrichMoneyRecord(r, payments, today)) : views;
      const byPersonMap = /* @__PURE__ */ new Map();
      for (const v of views) {
        const key = v.personName.toLowerCase().trim();
        const entry = byPersonMap.get(key) || {
          personName: v.personName,
          phone: v.phone,
          totalAmount: 0,
          paidAmount: 0,
          remainingAmount: 0,
          records: []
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
          people: [...byPersonMap.values()]
        }
      });
    })
  );
  router.post(
    "/money",
    asyncHandler(async (req, res) => {
      const input = parseBody(moneyRecordCreateSchema, req.body);
      if (input.idempotencyKey) {
        const existing = await db.money.findRecordByIdempotencyKey(req.user.id, input.idempotencyKey);
        if (existing) {
          const settings2 = await db.settings.get(req.user.id) || defaultSettings(req.user.id);
          const payments = await db.money.listPayments(req.user.id, existing.id);
          res.json({ success: true, data: enrichMoneyRecord(existing, payments, todayInTimezone(settings2.timezone)) });
          return;
        }
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const created = await db.money.createRecord({
        id: generateId(),
        userId: req.user.id,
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
        updatedAt: now
      });
      const settings = await db.settings.get(req.user.id) || defaultSettings(req.user.id);
      res.status(201).json({ success: true, data: enrichMoneyRecord(created, [], todayInTimezone(settings.timezone)) });
    })
  );
  router.post(
    "/money/:id/payments",
    asyncHandler(async (req, res) => {
      const input = parseBody(moneyPaymentCreateSchema, req.body);
      const record = await db.money.findRecordById(req.user.id, getParam(req, "id"));
      if (!record) throw new AppError(404, "Money record not found.");
      if (input.idempotencyKey) {
        const dup = await db.money.findPaymentByIdempotencyKey(req.user.id, input.idempotencyKey);
        if (dup) {
          const settings2 = await db.settings.get(req.user.id) || defaultSettings(req.user.id);
          const payments = await db.money.listPayments(req.user.id, record.id);
          res.json({ success: true, data: enrichMoneyRecord(record, payments, todayInTimezone(settings2.timezone)) });
          return;
        }
      }
      const existingPayments = await db.money.listPayments(req.user.id, record.id);
      const paidSoFar = roundCurrency(existingPayments.reduce((s, p) => s + p.amount, 0));
      const remaining = roundCurrency(record.originalAmount - paidSoFar);
      if (remaining <= 0) {
        throw new AppError(400, "This record is already fully paid.");
      }
      if (input.amount > remaining + 1e-3) {
        throw new AppError(400, `Payment exceeds remaining balance of ${remaining}.`);
      }
      await db.money.createPayment({
        id: generateId(),
        userId: req.user.id,
        recordId: record.id,
        amount: roundCurrency(input.amount),
        date: input.date,
        method: input.method,
        note: input.note,
        idempotencyKey: input.idempotencyKey,
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      const updatedPayments = await db.money.listPayments(req.user.id, record.id);
      const settings = await db.settings.get(req.user.id) || defaultSettings(req.user.id);
      res.status(201).json({
        success: true,
        data: enrichMoneyRecord(record, updatedPayments, todayInTimezone(settings.timezone))
      });
    })
  );
  router.delete(
    "/money/:id",
    asyncHandler(async (req, res) => {
      const ok = await db.money.deleteRecord(req.user.id, getParam(req, "id"));
      if (!ok) throw new AppError(404, "Money record not found.");
      res.json({ success: true, data: { deleted: true } });
    })
  );
  router.get(
    "/finance",
    asyncHandler(async (req, res) => {
      const items = await db.finance.list(req.user.id, {
        type: req.query.type === "income" || req.query.type === "expense" ? req.query.type : void 0,
        category: typeof req.query.category === "string" && req.query.category !== "all" ? req.query.category : void 0,
        from: typeof req.query.from === "string" ? req.query.from : void 0,
        to: typeof req.query.to === "string" ? req.query.to : void 0,
        search: typeof req.query.search === "string" ? req.query.search : void 0
      });
      res.json({
        success: true,
        data: {
          items,
          summary: summarizeFinance(items)
        }
      });
    })
  );
  router.post(
    "/finance",
    asyncHandler(async (req, res) => {
      const input = parseBody(financeCreateSchema, req.body);
      if (input.idempotencyKey) {
        const dup = await db.finance.findByIdempotencyKey(req.user.id, input.idempotencyKey);
        if (dup) {
          res.json({ success: true, data: dup });
          return;
        }
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const tx = await db.finance.create({
        id: generateId(),
        userId: req.user.id,
        ...input,
        amount: roundCurrency(input.amount),
        createdAt: now,
        updatedAt: now
      });
      res.status(201).json({ success: true, data: tx });
    })
  );
  router.delete(
    "/finance/:id",
    asyncHandler(async (req, res) => {
      const ok = await db.finance.delete(req.user.id, getParam(req, "id"));
      if (!ok) throw new AppError(404, "Transaction not found.");
      res.json({ success: true, data: { deleted: true } });
    })
  );
  router.get(
    "/savings",
    asyncHandler(async (req, res) => {
      const [goals, txs] = await Promise.all([db.savings.listGoals(req.user.id), db.savings.listTransactions(req.user.id)]);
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
            overallPercent: totalTarget > 0 ? Math.min(100, Math.round(totalSaved / totalTarget * 100)) : 0,
            completedGoals: views.filter((v) => v.isCompleted).length
          }
        }
      });
    })
  );
  router.post(
    "/savings",
    asyncHandler(async (req, res) => {
      const input = parseBody(savingsGoalCreateSchema, req.body);
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const goal = await db.savings.createGoal({
        id: generateId(),
        userId: req.user.id,
        ...input,
        targetAmount: roundCurrency(input.targetAmount),
        createdAt: now,
        updatedAt: now
      });
      res.status(201).json({ success: true, data: enrichSavingsGoal(goal, []) });
    })
  );
  router.post(
    "/savings/:id/transactions",
    asyncHandler(async (req, res) => {
      const input = parseBody(savingsTxCreateSchema, req.body);
      const goal = await db.savings.findGoalById(req.user.id, getParam(req, "id"));
      if (!goal) throw new AppError(404, "Savings goal not found.");
      if (input.idempotencyKey) {
        const dup = await db.savings.findTransactionByIdempotencyKey(req.user.id, input.idempotencyKey);
        if (dup) {
          const txs = await db.savings.listTransactions(req.user.id, goal.id);
          res.json({ success: true, data: enrichSavingsGoal(goal, txs) });
          return;
        }
      }
      const existingTxs = await db.savings.listTransactions(req.user.id, goal.id);
      const currentBalance = roundCurrency(
        existingTxs.reduce((sum, tx) => tx.type === "deposit" ? sum + tx.amount : sum - tx.amount, 0)
      );
      if (input.type === "withdrawal" && input.amount > currentBalance + 1e-3) {
        throw new AppError(400, `Insufficient savings balance. Available balance is ${currentBalance}.`);
      }
      await db.savings.createTransaction({
        id: generateId(),
        userId: req.user.id,
        goalId: goal.id,
        type: input.type,
        amount: roundCurrency(input.amount),
        date: input.date,
        note: input.note,
        idempotencyKey: input.idempotencyKey,
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      const updatedTxs = await db.savings.listTransactions(req.user.id, goal.id);
      res.status(201).json({ success: true, data: enrichSavingsGoal(goal, updatedTxs) });
    })
  );
  router.delete(
    "/savings/:id",
    asyncHandler(async (req, res) => {
      const ok = await db.savings.deleteGoal(req.user.id, getParam(req, "id"));
      if (!ok) throw new AppError(404, "Savings goal not found.");
      res.json({ success: true, data: { deleted: true } });
    })
  );
  router.get(
    "/reminders",
    asyncHandler(async (req, res) => {
      const items = await db.reminders.list(req.user.id, {
        category: typeof req.query.category === "string" && req.query.category !== "all" ? req.query.category : void 0,
        active: req.query.active === "true" ? true : req.query.active === "false" ? false : void 0,
        search: typeof req.query.search === "string" ? req.query.search : void 0
      });
      res.json({ success: true, data: items });
    })
  );
  router.post(
    "/reminders",
    asyncHandler(async (req, res) => {
      const input = parseBody(reminderCreateSchema, req.body);
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const reminder = await db.reminders.create({
        id: generateId(),
        userId: req.user.id,
        ...input,
        createdAt: now,
        updatedAt: now
      });
      if (reminder.active) {
        await scheduler.scheduleNotification({
          userId: req.user.id,
          category: reminder.category,
          title: reminder.title,
          body: reminder.description || `Reminder scheduled for ${reminder.date} at ${reminder.time}`,
          url: "/reminders",
          scheduledFor: `${reminder.date}T${reminder.time}:00Z`,
          idempotencyKey: `reminder:${reminder.id}:${reminder.date}:${reminder.time}`
        });
      }
      res.status(201).json({ success: true, data: reminder });
    })
  );
  router.patch(
    "/reminders/:id",
    asyncHandler(async (req, res) => {
      const input = parseBody(reminderCreateSchema.partial(), req.body);
      const updated = await db.reminders.update(req.user.id, getParam(req, "id"), {
        ...input,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      if (!updated) throw new AppError(404, "Reminder not found.");
      res.json({ success: true, data: updated });
    })
  );
  router.delete(
    "/reminders/:id",
    asyncHandler(async (req, res) => {
      const ok = await db.reminders.delete(req.user.id, getParam(req, "id"));
      if (!ok) throw new AppError(404, "Reminder not found.");
      res.json({ success: true, data: { deleted: true } });
    })
  );
  router.get(
    "/notifications",
    asyncHandler(async (req, res) => {
      const uid = req.user.id;
      const [preferences, subscriptions, history] = await Promise.all([
        db.notifications.getPreferences(uid),
        db.notifications.listSubscriptions(uid),
        db.notifications.listRecords(uid, { limit: 100 })
      ]);
      res.json({
        success: true,
        data: {
          preferences: preferences || defaultNotificationPreferences(uid),
          subscriptions,
          history,
          providerStatus: scheduler.providerStatus
        }
      });
    })
  );
  router.patch(
    "/notifications/preferences",
    asyncHandler(async (req, res) => {
      const input = parseBody(notificationPrefsSchema, req.body);
      const existing = await db.notifications.getPreferences(req.user.id) || defaultNotificationPreferences(req.user.id);
      const saved = await db.notifications.upsertPreferences({
        ...existing,
        ...input,
        categories: input.categories ? { ...existing.categories, ...input.categories } : existing.categories,
        userId: req.user.id,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      res.json({ success: true, data: saved });
    })
  );
  router.post(
    "/notifications/subscriptions",
    asyncHandler(async (req, res) => {
      const input = parseBody(subscriptionSchema, req.body);
      const sub = await db.notifications.upsertSubscription({
        id: generateId(),
        userId: req.user.id,
        ...input,
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      res.status(201).json({ success: true, data: sub });
    })
  );
  router.delete(
    "/notifications/subscriptions/:id",
    asyncHandler(async (req, res) => {
      const ok = await db.notifications.deleteSubscription(req.user.id, getParam(req, "id"));
      if (!ok) throw new AppError(404, "Subscription not found.");
      res.json({ success: true, data: { deleted: true } });
    })
  );
  router.post(
    "/notifications/test",
    asyncHandler(async (req, res) => {
      const record = await scheduler.scheduleNotification({
        userId: req.user.id,
        category: "custom",
        title: "Mera Reminder Test Notification",
        body: "Notification pipeline checked. OS sound and vibration follow device settings.",
        url: "/notifications",
        scheduledFor: (/* @__PURE__ */ new Date()).toISOString(),
        idempotencyKey: `test:${req.user.id}:${Date.now()}`
      });
      const dispatch = await scheduler.processDueNotifications(/* @__PURE__ */ new Date());
      const updated = await db.notifications.findRecordById(req.user.id, record.id);
      res.json({
        success: true,
        data: {
          notification: updated || record,
          dispatch,
          providerStatus: scheduler.providerStatus
        }
      });
    })
  );
  router.post(
    "/notifications/:id/open",
    asyncHandler(async (req, res) => {
      const updated = await db.notifications.updateRecord(req.user.id, getParam(req, "id"), {
        status: "opened",
        openedAt: (/* @__PURE__ */ new Date()).toISOString(),
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      if (!updated) throw new AppError(404, "Notification not found.");
      res.json({ success: true, data: updated });
    })
  );
  router.post(
    "/notifications/:id/snooze",
    asyncHandler(async (req, res) => {
      const schema = z2.object({ minutes: z2.number().int().min(1).max(120).default(10) });
      const { minutes } = parseBody(schema, req.body || {});
      const nextIso = new Date(Date.now() + minutes * 6e4).toISOString();
      const updated = await db.notifications.updateRecord(req.user.id, getParam(req, "id"), {
        status: "scheduled",
        scheduledFor: nextIso,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      if (!updated) throw new AppError(404, "Notification not found.");
      res.json({ success: true, data: updated });
    })
  );
  router.get(
    "/reports",
    asyncHandler(async (req, res) => {
      const uid = req.user.id;
      const settings = await db.settings.get(uid) || defaultSettings(uid);
      const today = todayInTimezone(settings.timezone);
      const [tasks, targets, habits, habitLogs, challenges, checkIns, socialPosts, moneyRecords, moneyPayments, financeTx, savingsGoals, savingsTx] = await Promise.all([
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
        db.savings.listTransactions(uid)
      ]);
      const productivitySeries = buildMonthlyProductivitySeries(tasks, targets, today, 14);
      const nonCancelled = tasks.filter((t) => t.status !== "cancelled");
      const taskBreakdown = {
        completed: nonCancelled.filter((t) => t.status === "completed").length,
        missed: nonCancelled.filter((t) => t.status === "missed").length,
        pending: nonCancelled.filter((t) => t.status === "pending" || t.status === "in_progress").length,
        total: nonCancelled.length
      };
      const targetSuccessRate = targets.length > 0 ? Math.round(targets.filter((t) => t.status === "achieved").length / targets.length * 100) : 0;
      const last30 = addDays(today, -29);
      const prayerIds = new Set(habits.filter((h) => h.category === "prayer").map((h) => h.id));
      const sadqaIds = new Set(habits.filter((h) => h.category === "sadqa").map((h) => h.id));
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
            targetSuccessRate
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
              streak: computeHabitStreak(habitLogs, h.id, today)
            }))
          },
          challenges: challengeStats,
          financial: {
            ...summarizeFinance(financeTx),
            moneySummary: computeMoneySummary(moneyViews),
            savingsSummary: {
              totalSaved: roundCurrency(savingsViews.reduce((s, g) => s + g.currentAmount, 0)),
              totalTarget: roundCurrency(savingsViews.reduce((s, g) => s + g.targetAmount, 0)),
              goals: savingsViews
            }
          },
          social: summarizeSocialPosts(socialPosts)
        }
      });
    })
  );
  router.get(
    "/search",
    asyncHandler(async (req, res) => {
      const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
      if (!q) {
        res.json({ success: true, data: { tasks: [], targets: [], reminders: [], challenges: [], money: [], social: [] } });
        return;
      }
      const uid = req.user.id;
      const [tasks, targets, reminders, challenges, money, social] = await Promise.all([
        db.tasks.list(uid, { search: q }),
        db.targets.list(uid),
        db.reminders.list(uid, { search: q }),
        db.challenges.list(uid),
        db.money.listRecords(uid),
        db.socialPosts.list(uid, { search: q })
      ]);
      res.json({
        success: true,
        data: {
          tasks: tasks.slice(0, 6),
          targets: targets.filter((t) => `${t.title} ${t.description}`.toLowerCase().includes(q)).slice(0, 5),
          reminders: reminders.slice(0, 6),
          challenges: challenges.filter((c) => `${c.name} ${c.description} ${c.category}`.toLowerCase().includes(q)).slice(0, 5),
          money: money.filter((m) => `${m.personName} ${m.reason} ${m.notes || ""}`.toLowerCase().includes(q)).slice(0, 6),
          social: social.slice(0, 5)
        }
      });
    })
  );
  return router;
}

// server/app.ts
function createApp(customAdapter) {
  const db = customAdapter || createDataAdapter();
  const scheduler = new NotificationScheduler(db);
  const app = express();
  app.set("trust proxy", true);
  app.disable("x-powered-by");
  app.use(express.json({ limit: "1mb" }));
  app.use("/api", createApiRouter(db, scheduler));
  app.use("/api", (_req, res) => {
    res.status(404).json({ success: false, error: "API endpoint not found." });
  });
  app.use((err, _req, res, _next) => {
    if (err instanceof AppError) {
      res.status(err.statusCode).json({ success: false, error: err.message, code: err.code });
      return;
    }
    if (err instanceof Error && err.message === "DUPLICATE_EMAIL") {
      res.status(409).json({ success: false, error: "An account with this email already exists.", code: "EMAIL_EXISTS" });
      return;
    }
    if (err instanceof Error && err.message === "DUPLICATE_CHECKIN") {
      res.status(409).json({ success: false, error: "Duplicate check-in prevented for this date.", code: "DUPLICATE_CHECKIN" });
      return;
    }
    console.error("[Mera Reminder API Error]", err);
    res.status(500).json({ success: false, error: "An unexpected server error occurred." });
  });
  return { app, db, scheduler };
}

// server.ts
var __dirname = path.dirname(fileURLToPath(import.meta.url));
var PORT = Number(process.env.PORT || 3e3);
var isProduction = process.env.NODE_ENV === "production";
async function start() {
  const { app, db, scheduler } = createApp();
  const schedulerInterval = setInterval(() => {
    scheduler.processDueNotifications().catch((err) => {
      console.error("[Scheduler Error]", err);
    });
  }, 6e4);
  schedulerInterval.unref?.();
  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "..", "dist");
    app.use(express2.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[Mera Reminder] Server listening on http://localhost:${PORT} (adapter: ${db.name})`);
  });
}
start().catch((err) => {
  console.error("[Mera Reminder] Failed to start server:", err);
  process.exit(1);
});
