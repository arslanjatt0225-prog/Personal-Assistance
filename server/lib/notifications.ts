import type {
  NotificationCategory,
  NotificationPreferences,
  NotificationRecord,
  NotificationSubscription,
} from '../types.ts';
import type { IDataAdapter } from '../repositories/interfaces.ts';
import { generateId } from './security.ts';
import { getAdminDispatcherStatus } from './fcmAdminDispatcher.ts';

export interface NotificationDispatchResult {
  success: boolean;
  provider: 'fcm' | 'web_push' | 'unconfigured';
  errorMessage?: string;
}

export interface INotificationProvider {
  readonly name: string;
  readonly isConfigured: boolean;
  send(sub: NotificationSubscription, record: NotificationRecord): Promise<NotificationDispatchResult>;
}

/**
 * Firebase Cloud Messaging (FCM) Admin SDK Status Bridge.
 * Live scheduled delivery runs through server/lib/fcmAdminDispatcher.ts
 * using Application Default Credentials (ADC) or server-side env certs.
 */
export class FCMNotificationProvider implements INotificationProvider {
  readonly name = 'fcm';

  get isConfigured(): boolean {
    return getAdminDispatcherStatus().configured;
  }

  async send(_sub: NotificationSubscription, _record: NotificationRecord): Promise<NotificationDispatchResult> {
    const status = getAdminDispatcherStatus();
    if (!status.configured) {
      return {
        success: false,
        provider: 'unconfigured',
        errorMessage:
          status.reason ||
          'FCM Admin credentials are not configured yet. Configure ADC or set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY on the server.',
      };
    }
    return {
      success: false,
      provider: 'fcm',
      errorMessage: 'Use POST /api/cron/dispatch-notifications for Firestore-backed FCM Admin delivery.',
    };
  }
}

export function defaultNotificationPreferences(userId: string): NotificationPreferences {
  const categories: Record<NotificationCategory, boolean> = {
    task: true,
    daily_target: true,
    prayer: true,
    sadqa: true,
    quran: true,
    challenge: true,
    social_media: true,
    payment: true,
    savings: true,
    custom: true,
  };
  return {
    userId,
    enabled: true,
    soundEnabled: true,
    vibrationEnabled: true,
    quietHoursEnabled: false,
    quietHoursStart: '23:00',
    quietHoursEnd: '04:30',
    defaultSnoozeMinutes: 10,
    repeatReminder: false,
    categories,
    updatedAt: new Date().toISOString(),
  };
}

export function isWithinQuietHours(prefs: NotificationPreferences, date: Date, timezone = 'Asia/Karachi'): boolean {
  if (!prefs.quietHoursEnabled) return false;
  let hhmm = '12:00';
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: timezone,
    }).formatToParts(date);
    const h = parts.find((p) => p.type === 'hour')?.value || '00';
    const m = parts.find((p) => p.type === 'minute')?.value || '00';
    hhmm = `${h}:${m}`;
  } catch {
    hhmm = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }

  const start = prefs.quietHoursStart;
  const end = prefs.quietHoursEnd;
  if (start <= end) {
    return hhmm >= start && hhmm <= end;
  }
  // Overnight quiet window (e.g. 23:00 -> 04:30)
  return hhmm >= start || hhmm <= end;
}

/**
 * Server-side Notification Scheduler with idempotency protection and honest delivery tracking.
 * Never marks a notification "sent" merely because it was queued or requested.
 */
export class NotificationScheduler {
  constructor(
    private readonly db: IDataAdapter,
    private readonly provider: INotificationProvider = new FCMNotificationProvider()
  ) {}

  get providerStatus() {
    return {
      provider: this.provider.name,
      configured: this.provider.isConfigured,
    };
  }

  async scheduleNotification(input: {
    userId: string;
    category: NotificationCategory;
    title: string;
    body: string;
    url?: string;
    scheduledFor: string;
    idempotencyKey: string;
  }): Promise<NotificationRecord> {
    const existing = await this.db.notifications.findRecordByIdempotencyKey(input.userId, input.idempotencyKey);
    if (existing) return existing;

    const prefs = (await this.db.notifications.getPreferences(input.userId)) || defaultNotificationPreferences(input.userId);
    const now = new Date().toISOString();

    const record: NotificationRecord = {
      id: generateId(),
      userId: input.userId,
      category: input.category,
      title: input.title,
      body: input.body,
      url: input.url || '/',
      scheduledFor: input.scheduledFor,
      status: !prefs.enabled || !prefs.categories[input.category] ? 'cancelled' : 'scheduled',
      idempotencyKey: input.idempotencyKey,
      soundEnabled: prefs.soundEnabled,
      vibrationEnabled: prefs.vibrationEnabled,
      createdAt: now,
      updatedAt: now,
    };

    return this.db.notifications.createRecord(record);
  }

  async processDueNotifications(now = new Date()): Promise<{ processed: number; sent: number; failed: number; skippedQuietHours: number }> {
    const due = await this.db.notifications.listDueScheduled(now.toISOString());
    let processed = 0;
    let sent = 0;
    let failed = 0;
    let skippedQuietHours = 0;

    for (const record of due) {
      const prefs = (await this.db.notifications.getPreferences(record.userId)) || defaultNotificationPreferences(record.userId);
      const settings = await this.db.settings.get(record.userId);
      if (!prefs.enabled || !prefs.categories[record.category]) {
        await this.db.notifications.updateRecord(record.userId, record.id, {
          status: 'cancelled',
          updatedAt: new Date().toISOString(),
        });
        continue;
      }

      if (isWithinQuietHours(prefs, now, settings?.timezone || 'Asia/Karachi')) {
        skippedQuietHours++;
        continue;
      }

      await this.db.notifications.updateRecord(record.userId, record.id, {
        status: 'processing',
        updatedAt: new Date().toISOString(),
      });
      processed++;

      const subs = await this.db.notifications.listSubscriptions(record.userId);
      if (subs.length === 0) {
        await this.db.notifications.updateRecord(record.userId, record.id, {
          status: 'failed',
          errorMessage: 'No active push subscription registered on this account.',
          updatedAt: new Date().toISOString(),
        });
        failed++;
        continue;
      }

      let delivered = false;
      let lastError = '';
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
          status: 'sent',
          sentAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
        sent++;
      } else {
        await this.db.notifications.updateRecord(record.userId, record.id, {
          status: 'failed',
          errorMessage: lastError || 'Push delivery provider is not configured.',
          updatedAt: new Date().toISOString(),
        });
        failed++;
      }
    }

    return { processed, sent, failed, skippedQuietHours };
  }
}
