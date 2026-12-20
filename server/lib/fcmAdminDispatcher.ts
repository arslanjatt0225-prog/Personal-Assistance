import crypto from 'node:crypto';
import {
  applicationDefault,
  cert,
  getApp,
  getApps,
  initializeApp,
  type App,
} from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getMessaging, type Messaging } from 'firebase-admin/messaging';
import { defaultNotificationPreferences, isWithinQuietHours } from './notifications.ts';
import type { NotificationCategory, NotificationPreferences } from '../types.ts';

export type AdminInitMode = 'env_cert' | 'adc' | 'unconfigured';

export interface AdminDispatcherStatus {
  initialized: boolean;
  configured: boolean;
  mode: AdminInitMode;
  projectId: string;
  reason?: string;
}

export interface DispatchSummary {
  configured: boolean;
  mode: AdminInitMode;
  scanned: number;
  claimed: number;
  sent: number;
  failed: number;
  cancelled: number;
  skippedQuietHours: number;
  skippedAlreadyClaimed: number;
  cleanedTokens: number;
  error?: string;
}

const STALE_TOKEN_ERROR_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

let cachedApp: App | null = null;
let cachedMode: AdminInitMode = 'unconfigured';
let cachedError: string | undefined;

function resolveProjectId(): string {
  return (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    'personal-assistance-f3959'
  ).trim();
}

function hasExplicitCertEnv(): boolean {
  return Boolean(
    process.env.FIREBASE_PROJECT_ID?.trim() &&
      process.env.FIREBASE_CLIENT_EMAIL?.trim() &&
      process.env.FIREBASE_PRIVATE_KEY?.trim()
  );
}

function hasAdcRuntime(): boolean {
  return Boolean(
    process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim() ||
      process.env.K_SERVICE?.trim() ||
      process.env.FUNCTION_TARGET?.trim() ||
      process.env.GAE_ENV?.trim()
  );
}

export function initializeFirebaseAdmin(): AdminDispatcherStatus {
  const projectId = resolveProjectId();

  if (cachedApp) {
    return {
      initialized: true,
      configured: true,
      mode: cachedMode,
      projectId,
    };
  }

  if (getApps().length > 0) {
    cachedApp = getApp();
    cachedMode = hasExplicitCertEnv() ? 'env_cert' : 'adc';
    return {
      initialized: true,
      configured: true,
      mode: cachedMode,
      projectId,
    };
  }

  try {
    if (hasExplicitCertEnv()) {
      const privateKey = process.env.FIREBASE_PRIVATE_KEY!.replace(/\\n/g, '\n');
      cachedApp = initializeApp({
        credential: cert({
          projectId,
          clientEmail: process.env.FIREBASE_CLIENT_EMAIL!.trim(),
          privateKey,
        }),
        projectId,
      });
      cachedMode = 'env_cert';
      cachedError = undefined;
      return { initialized: true, configured: true, mode: cachedMode, projectId };
    }

    if (hasAdcRuntime()) {
      cachedApp = initializeApp({
        credential: applicationDefault(),
        projectId,
      });
      cachedMode = 'adc';
      cachedError = undefined;
      return { initialized: true, configured: true, mode: cachedMode, projectId };
    }

    cachedMode = 'unconfigured';
    return {
      initialized: false,
      configured: false,
      mode: 'unconfigured',
      projectId,
      reason:
        'Firebase Admin SDK credentials not detected. Configure Application Default Credentials (Cloud Run/GCP IAM) or set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY on the server.',
    };
  } catch (err) {
    cachedMode = 'unconfigured';
    cachedError = err instanceof Error ? err.message : 'Failed to initialize Firebase Admin SDK.';
    return {
      initialized: false,
      configured: false,
      mode: 'unconfigured',
      projectId,
      reason: cachedError,
    };
  }
}

export function getAdminDispatcherStatus(): AdminDispatcherStatus {
  const status = initializeFirebaseAdmin();
  return status;
}

const DEFAULT_OWNER_UID = 'VEdi1CyB4cW96nwPgo2Z7h3VXM63';

/**
 * Mints a Firebase Custom Token strictly for the configured single-user owner UID.
 * Must only be called behind a verified OWNER_ACCESS_KEY server-side secret check.
 */
export async function mintOwnerCustomToken(): Promise<{ ok: true; customToken: string; uid: string } | { ok: false; status: 500 | 503; error: string }> {
  const status = initializeFirebaseAdmin();
  if (!status.configured || !cachedApp) {
    return {
      ok: false,
      status: 503,
      error: status.reason || 'Firebase Admin SDK is not configured on this server.',
    };
  }

  const uid = (process.env.OWNER_FIREBASE_UID || DEFAULT_OWNER_UID).trim();
  try {
    const customToken = await getAuth(cachedApp).createCustomToken(uid);
    return { ok: true, customToken, uid };
  } catch (err) {
    return {
      ok: false,
      status: 500,
      error: err instanceof Error ? err.message : 'Failed to create owner custom token.',
    };
  }
}

/**
 * Constant-time bearer secret check for server-to-server cron triggers.
 * Hashes both values with SHA-256 so timingSafeEqual always receives 32-byte buffers.
 */
export function verifyCronBearerToken(
  authHeader: string | undefined,
  expectedSecret: string | undefined
): { ok: true } | { ok: false; status: 401 | 503; error: string } {
  const secret = expectedSecret?.trim() || '';
  if (!secret) {
    return {
      ok: false,
      status: 503,
      error: 'CRON_SECRET is not configured on the server.',
    };
  }

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return {
      ok: false,
      status: 401,
      error: 'Missing or malformed Authorization bearer token.',
    };
  }

  const provided = authHeader.slice('Bearer '.length).trim();
  if (!provided) {
    return {
      ok: false,
      status: 401,
      error: 'Empty bearer token.',
    };
  }

  const expectedDigest = crypto.createHash('sha256').update(secret).digest();
  const providedDigest = crypto.createHash('sha256').update(provided).digest();

  if (!crypto.timingSafeEqual(expectedDigest, providedDigest)) {
    return {
      ok: false,
      status: 401,
      error: 'Invalid cron bearer token.',
    };
  }

  return { ok: true };
}

/**
 * Restrict notification click URLs to safe relative paths or https:// URLs.
 */
export function sanitizeNotificationUrl(rawUrl: unknown): string {
  const str = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!str) return '/';
  if (str.startsWith('/') && !str.startsWith('//')) return str.slice(0, 300);
  try {
    const parsed = new URL(str);
    if (parsed.protocol === 'https:') {
      return parsed.toString().slice(0, 500);
    }
  } catch {
    // Fall through to root path
  }
  return '/';
}

function normalizePrefs(userId: string, raw: Record<string, unknown> | undefined): NotificationPreferences {
  const base = defaultNotificationPreferences(userId);
  if (!raw) return base;
  const rawCats = (raw.categories && typeof raw.categories === 'object' ? raw.categories : {}) as Partial<
    Record<NotificationCategory, boolean>
  >;
  return {
    ...base,
    enabled: raw.enabled !== false,
    soundEnabled: raw.soundEnabled !== false,
    vibrationEnabled: raw.vibrationEnabled !== false,
    quietHoursEnabled: Boolean(raw.quietHoursEnabled),
    quietHoursStart: typeof raw.quietHoursStart === 'string' ? raw.quietHoursStart : base.quietHoursStart,
    quietHoursEnd: typeof raw.quietHoursEnd === 'string' ? raw.quietHoursEnd : base.quietHoursEnd,
    defaultSnoozeMinutes: Number(raw.defaultSnoozeMinutes || base.defaultSnoozeMinutes),
    repeatReminder: Boolean(raw.repeatReminder),
    categories: { ...base.categories, ...rawCats },
  };
}

export interface DispatcherDeps {
  db?: Firestore;
  messaging?: Pick<Messaging, 'sendEachForMulticast'>;
  batchLimit?: number;
}

/**
 * Queries due notifications from Firestore (`notificationHistory`), atomically claims each document
 * inside a transaction to prevent duplicate sends across concurrent cron runs, respects quiet hours
 * and category toggles, dispatches via FCM Admin SDK with sound/vibration options, and removes
 * invalid/unregistered device tokens from `pushSubscriptions`.
 */
export async function dispatchDueFirestoreNotifications(
  now = new Date(),
  deps: DispatcherDeps = {}
): Promise<DispatchSummary> {
  const usingInjectedDeps = Boolean(deps.db && deps.messaging);
  let db: Firestore;
  let messaging: Pick<Messaging, 'sendEachForMulticast'>;
  let mode: AdminInitMode = 'adc';

  if (usingInjectedDeps) {
    db = deps.db!;
    messaging = deps.messaging!;
    mode = 'adc';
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
        error: status.reason || 'Firebase Admin SDK is not configured.',
      };
    }
    db = getFirestore(cachedApp);
    messaging = getMessaging(cachedApp);
    mode = status.mode;
  }

  const batchLimit = Math.min(Math.max(deps.batchLimit || 50, 1), 100);
  const nowIso = now.toISOString();

  const summary: DispatchSummary = {
    configured: true,
    mode,
    scanned: 0,
    claimed: 0,
    sent: 0,
    failed: 0,
    cancelled: 0,
    skippedQuietHours: 0,
    skippedAlreadyClaimed: 0,
    cleanedTokens: 0,
  };

  try {
    const dueSnap = await db
      .collection('notificationHistory')
      .where('status', '==', 'scheduled')
      .where('scheduledFor', '<=', nowIso)
      .limit(batchLimit)
      .get();

    summary.scanned = dueSnap.size;

    for (const docSnap of dueSnap.docs) {
      const docRef = docSnap.ref;

      // Transactional claim prevents duplicate delivery across overlapping scheduler ticks
      const claimedData = await db.runTransaction(async (tx) => {
        const fresh = await tx.get(docRef);
        if (!fresh.exists) return null;
        const data = fresh.data() as Record<string, unknown>;
        if (data.status !== 'scheduled') return null;

        tx.update(docRef, {
          status: 'processing',
          claimedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        return data;
      });

      if (!claimedData) {
        summary.skippedAlreadyClaimed++;
        continue;
      }
      summary.claimed++;

      const userId = typeof claimedData.userId === 'string' ? claimedData.userId : '';
      if (!userId) {
        await docRef.update({
          status: 'failed',
          errorMessage: 'Notification record missing userId.',
          updatedAt: FieldValue.serverTimestamp(),
        });
        summary.failed++;
        continue;
      }

      const [prefsSnap, userSettingsSnap] = await Promise.all([
        db.collection('notificationSettings').doc(userId).get(),
        db.collection('userSettings').doc(userId).get(),
      ]);

      const prefs = normalizePrefs(userId, prefsSnap.exists ? (prefsSnap.data() as Record<string, unknown>) : undefined);
      const timezone =
        userSettingsSnap.exists && typeof userSettingsSnap.data()?.timezone === 'string'
          ? String(userSettingsSnap.data()?.timezone)
          : 'Asia/Karachi';
      const category = (typeof claimedData.category === 'string' ? claimedData.category : 'custom') as NotificationCategory;

      if (!prefs.enabled || prefs.categories[category] === false) {
        await docRef.update({
          status: 'cancelled',
          errorMessage: 'Notification disabled by user preferences.',
          updatedAt: FieldValue.serverTimestamp(),
        });
        summary.cancelled++;
        continue;
      }

      if (isWithinQuietHours(prefs, now, timezone)) {
        // Release back to scheduled so it delivers after quiet hours end
        await docRef.update({
          status: 'scheduled',
          updatedAt: FieldValue.serverTimestamp(),
        });
        summary.skippedQuietHours++;
        continue;
      }

      const subsSnap = await db.collection('pushSubscriptions').where('userId', '==', userId).limit(30).get();
      const targets: Array<{ id: string; token: string }> = [];
      for (const s of subsSnap.docs) {
        const sData = s.data() as Record<string, unknown>;
        const token = typeof sData.token === 'string' ? sData.token.trim() : '';
        if (token) targets.push({ id: s.id, token });
      }

      if (targets.length === 0) {
        await docRef.update({
          status: 'failed',
          errorMessage: 'No active FCM device token registered for this account.',
          updatedAt: FieldValue.serverTimestamp(),
        });
        summary.failed++;
        continue;
      }

      const title = typeof claimedData.title === 'string' ? claimedData.title : 'Mera Reminder';
      const body = typeof claimedData.body === 'string' ? claimedData.body : 'You have a scheduled reminder.';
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
            vibrationEnabled: String(vibrationEnabled),
          },
          android: {
            priority: 'high',
            notification: {
              channelId: 'mera_reminder_alerts',
              defaultSound: soundEnabled,
              sound: soundEnabled ? 'default' : undefined,
              defaultVibrateTimings: vibrationEnabled,
            },
          },
          webpush: {
            headers: { Urgency: 'high' },
            notification: {
              title,
              body,
              icon: '/icon.svg',
              badge: '/icon.svg',
              silent: !soundEnabled,
              vibrate: vibrationEnabled ? [200, 100, 200] : undefined,
              requireInteraction: true,
              tag: docSnap.id,
            },
            fcmOptions: {
              link: safeUrl,
            },
          },
        });

        const staleDocIds: string[] = [];
        let firstError = '';
        result.responses.forEach((resp, idx) => {
          if (!resp.success) {
            const code = resp.error?.code || '';
            if (!firstError) {
              firstError = resp.error?.message || code || 'FCM send error';
            }
            if (STALE_TOKEN_ERROR_CODES.has(code)) {
              staleDocIds.push(targets[idx].id);
            }
          }
        });

        if (staleDocIds.length > 0) {
          const batch = db.batch();
          for (const subId of staleDocIds) {
            batch.delete(db.collection('pushSubscriptions').doc(subId));
          }
          await batch.commit();
          summary.cleanedTokens += staleDocIds.length;
        }

        if (result.successCount > 0) {
          await docRef.update({
            status: 'sent',
            sentAt: FieldValue.serverTimestamp(),
            successCount: result.successCount,
            failureCount: result.failureCount,
            cleanedTokens: staleDocIds.length,
            errorMessage: result.failureCount > 0 ? firstError : '',
            updatedAt: FieldValue.serverTimestamp(),
          });
          summary.sent++;
        } else {
          await docRef.update({
            status: 'failed',
            successCount: 0,
            failureCount: result.failureCount,
            cleanedTokens: staleDocIds.length,
            errorMessage: firstError || 'All FCM device deliveries failed.',
            updatedAt: FieldValue.serverTimestamp(),
          });
          summary.failed++;
        }
      } catch (sendErr) {
        await docRef.update({
          status: 'failed',
          errorMessage: sendErr instanceof Error ? sendErr.message : 'Unexpected FCM send error.',
          updatedAt: FieldValue.serverTimestamp(),
        });
        summary.failed++;
      }
    }

    return summary;
  } catch (err) {
    return {
      ...summary,
      error: err instanceof Error ? err.message : 'Failed to query or dispatch due notifications.',
    };
  }
}
