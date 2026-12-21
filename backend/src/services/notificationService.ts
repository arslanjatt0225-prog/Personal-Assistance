import * as webpush from 'web-push';
import { isMongoConnected } from '../config/database.ts';
import {
  NotificationHistoryModel,
  NotificationSettingModel,
  PushSubscriptionModel,
  UserSettingModel,
} from '../models/index.ts';
import { DEFAULT_NOTIFICATION_CATEGORIES, isWithinQuietHours } from '../utils/businessLogic.ts';
import { sanitizeNotificationUrl } from '../utils/validation.ts';

let vapidInitialized = false;

export interface NotificationPrefsPayload {
  userId: string;
  enabled: boolean;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  defaultSnoozeMinutes: number;
  repeatReminder: boolean;
  categories: Record<string, boolean>;
}

export function getWebPushStatus() {
  const pub = process.env.VAPID_PUBLIC_KEY?.trim() || '';
  const priv = process.env.VAPID_PRIVATE_KEY?.trim() || '';
  const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:arslanjatt0225@gmail.com';
  return {
    configured: Boolean(pub && priv),
    publicKey: pub,
    subject,
  };
}

function ensureVapid(): boolean {
  const { configured, publicKey, subject } = getWebPushStatus();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() || '';
  if (!configured || !privateKey) return false;
  if (!vapidInitialized) {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    vapidInitialized = true;
  }
  return true;
}

export async function getOrCreateNotificationPrefs(ownerKey = 'owner'): Promise<NotificationPrefsPayload> {
  let doc = await NotificationSettingModel.findOne({ key: ownerKey });
  if (!doc) {
    doc = await NotificationSettingModel.create({
      key: ownerKey,
      enabled: true,
      soundEnabled: true,
      vibrationEnabled: true,
      quietHoursEnabled: false,
      quietHoursStart: '23:00',
      quietHoursEnd: '04:30',
      defaultSnoozeMinutes: 10,
      repeatReminder: false,
      categories: DEFAULT_NOTIFICATION_CATEGORIES,
    });
  }
  const obj = doc.toJSON() as Record<string, unknown>;
  const cats = obj.categories instanceof Map ? Object.fromEntries(obj.categories) : obj.categories || DEFAULT_NOTIFICATION_CATEGORIES;
  return {
    userId: ownerKey,
    enabled: obj.enabled !== false,
    soundEnabled: obj.soundEnabled !== false,
    vibrationEnabled: obj.vibrationEnabled !== false,
    quietHoursEnabled: Boolean(obj.quietHoursEnabled),
    quietHoursStart: String(obj.quietHoursStart || '23:00'),
    quietHoursEnd: String(obj.quietHoursEnd || '04:30'),
    defaultSnoozeMinutes: Number(obj.defaultSnoozeMinutes || 10),
    repeatReminder: Boolean(obj.repeatReminder),
    categories: { ...DEFAULT_NOTIFICATION_CATEGORIES, ...(cats as Record<string, boolean>) },
  };
}

export async function dispatchDueNotifications(now = new Date()) {
  const summary = {
    configured: getWebPushStatus().configured,
    scanned: 0,
    sent: 0,
    failed: 0,
    cancelled: 0,
    skippedQuietHours: 0,
    cleanedSubscriptions: 0,
  };

  if (!isMongoConnected()) return summary;

  const due = await NotificationHistoryModel.find({
    status: 'scheduled',
    scheduledFor: { $lte: now },
  })
    .sort({ scheduledFor: 1 })
    .limit(50);

  summary.scanned = due.length;
  if (due.length === 0) return summary;

  const pushReady = ensureVapid();

  for (const item of due) {
    const claimed = await NotificationHistoryModel.findOneAndUpdate(
      { _id: item._id, status: 'scheduled' },
      { $set: { status: 'processing' } },
      { new: true }
    );
    if (!claimed) continue;

    const ownerKey = String(claimed.ownerKey || 'owner');
    const [prefs, userSetting, subscriptions] = await Promise.all([
      getOrCreateNotificationPrefs(ownerKey),
      UserSettingModel.findOne({ key: ownerKey }).lean(),
      PushSubscriptionModel.find({ ownerKey }),
    ]);
    const timezone = userSetting?.timezone || 'Asia/Karachi';

    if (!prefs.enabled) {
      await NotificationHistoryModel.updateOne(
        { _id: claimed._id },
        { $set: { status: 'cancelled', errorMessage: 'Notifications disabled in settings.' } }
      );
      summary.cancelled++;
      continue;
    }

    const catMap = (prefs.categories || {}) as Record<string, boolean>;
    if (catMap[claimed.category] === false) {
      await NotificationHistoryModel.updateOne(
        { _id: claimed._id },
        { $set: { status: 'cancelled', errorMessage: `Category "${claimed.category}" is muted.` } }
      );
      summary.cancelled++;
      continue;
    }

    if (
      prefs.quietHoursEnabled &&
      isWithinQuietHours(now, timezone, String(prefs.quietHoursStart || '23:00'), String(prefs.quietHoursEnd || '04:30'))
    ) {
      await NotificationHistoryModel.updateOne({ _id: claimed._id }, { $set: { status: 'scheduled' } });
      summary.skippedQuietHours++;
      continue;
    }

    if (!pushReady) {
      await NotificationHistoryModel.updateOne(
        { _id: claimed._id },
        {
          $set: {
            status: 'failed',
            errorMessage: 'Web Push VAPID keys are not configured on the backend server yet.',
          },
        }
      );
      summary.failed++;
      continue;
    }

    if (subscriptions.length === 0) {
      await NotificationHistoryModel.updateOne(
        { _id: claimed._id },
        {
          $set: {
            status: 'failed',
            errorMessage: 'No browser push subscriptions registered for this account yet.',
          },
        }
      );
      summary.failed++;
      continue;
    }

    const payload = JSON.stringify({
      title: claimed.title,
      body: claimed.body,
      url: sanitizeNotificationUrl(claimed.url),
      notificationId: String(claimed._id),
      tag: claimed.idempotencyKey || String(claimed._id),
      silent: !(claimed.soundEnabled && prefs.soundEnabled),
      vibrate: claimed.vibrationEnabled && prefs.vibrationEnabled ? [200, 100, 200] : false,
    });

    let delivered = 0;
    let firstErr = '';
    for (const sub of subscriptions) {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } },
          payload
        );
        delivered++;
      } catch (err) {
        const statusCode = (err as { statusCode?: number }).statusCode;
        firstErr = firstErr || (err instanceof Error ? err.message : 'Push delivery failed.');
        if (statusCode === 404 || statusCode === 410) {
          await PushSubscriptionModel.deleteOne({ _id: sub._id });
          summary.cleanedSubscriptions++;
        }
      }
    }

    if (delivered > 0) {
      await NotificationHistoryModel.updateOne(
        { _id: claimed._id },
        { $set: { status: 'sent', sentAt: new Date(), errorMessage: '' } }
      );
      summary.sent++;
    } else {
      await NotificationHistoryModel.updateOne(
        { _id: claimed._id },
        { $set: { status: 'failed', errorMessage: firstErr || 'All push deliveries failed.' } }
      );
      summary.failed++;
    }
  }

  return summary;
}

export async function sendTestWebPush(
  ownerKey: string,
  title = 'Mera Reminder Test',
  body = 'Your Web Push notification channel is active.'
) {
  const scheduled = await NotificationHistoryModel.create({
    ownerKey,
    category: 'custom',
    title,
    body,
    url: '/notifications',
    scheduledFor: new Date(),
    status: 'scheduled',
    soundEnabled: true,
    vibrationEnabled: true,
  });
  await dispatchDueNotifications(new Date(Date.now() + 1000));
  const updated = await NotificationHistoryModel.findById(scheduled._id);
  return updated ? updated.toJSON() : scheduled.toJSON();
}
