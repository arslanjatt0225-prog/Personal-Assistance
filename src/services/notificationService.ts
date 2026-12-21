import { apiRequest } from '../lib/api.ts';
import type { NotificationPreferences, NotificationRecordItem } from '../lib/types.ts';

export interface PushSubscriptionItem {
  id: string;
  endpointPreview: string;
  deviceName: string;
  createdAt: string;
}

export interface NotificationsOverview {
  preferences: NotificationPreferences;
  history: NotificationRecordItem[];
  subscriptions: PushSubscriptionItem[];
  webPush: {
    configured: boolean;
    publicKey: string;
  };
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function getNotificationsOverview(): Promise<NotificationsOverview> {
  return apiRequest<NotificationsOverview>('/notifications');
}

export async function getNotificationSettings(_uid?: string): Promise<NotificationPreferences> {
  const data = await getNotificationsOverview();
  return data.preferences;
}

export async function updateNotificationSettings(
  _uid: string,
  patch: Partial<Omit<NotificationPreferences, 'userId'>>
) {
  return apiRequest<NotificationPreferences>('/notifications/settings', {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
}

export async function listPushSubscriptions(_uid?: string): Promise<PushSubscriptionItem[]> {
  const data = await getNotificationsOverview();
  return data.subscriptions || [];
}

export async function removePushSubscription(subId: string) {
  return apiRequest<{ deletedId: string }>(`/notifications/subscriptions/${encodeURIComponent(subId)}`, {
    method: 'DELETE',
  });
}

export async function registerWebPushDevice(
  publicKey: string
): Promise<{ ok: boolean; message: string; endpointPreview?: string }> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { ok: false, message: 'This browser does not support Web Push notifications.' };
  }
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    return { ok: false, message: 'Service Worker Push API is unavailable in this browser context.' };
  }
  if (!publicKey) {
    return {
      ok: false,
      message: 'Web Push VAPID keys are not configured on the backend server yet (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY).',
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { ok: false, message: 'Notification permission was denied or dismissed.' };
  }

  let registration: ServiceWorkerRegistration;
  try {
    registration = await navigator.serviceWorker.ready;
  } catch {
    registration = await navigator.serviceWorker.register('/sw-push.js', { scope: '/' });
  }

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }

  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    return { ok: false, message: 'Browser returned an incomplete push subscription.' };
  }

  const ua = navigator.userAgent || 'Browser';
  const deviceName = /Mobile|Android|iPhone|iPad/i.test(ua) ? 'Mobile Browser' : 'Desktop Browser';

  await apiRequest('/notifications/subscriptions', {
    method: 'POST',
    body: JSON.stringify({
      endpoint: json.endpoint,
      keys: {
        p256dh: json.keys.p256dh,
        auth: json.keys.auth,
      },
      deviceName,
      userAgent: ua.slice(0, 240),
    }),
  });

  return {
    ok: true,
    message: 'Web Push enabled for this device.',
    endpointPreview: `${json.endpoint.slice(0, 40)}…`,
  };
}

export async function listNotificationHistory(_uid?: string): Promise<NotificationRecordItem[]> {
  const data = await getNotificationsOverview();
  return data.history || [];
}

export async function queueTestNotification(_uid?: string): Promise<{ status: 'scheduled' | 'sent' | 'failed'; message: string }> {
  const res = await apiRequest<{ notification: NotificationRecordItem }>('/notifications/test', {
    method: 'POST',
  });
  const n = res.notification;
  if (n.status === 'sent') {
    return { status: 'sent', message: 'Test push notification dispatched to your registered device(s).' };
  }
  if (n.status === 'failed') {
    return { status: 'failed', message: n.errorMessage || 'Test notification could not be delivered.' };
  }
  return { status: 'scheduled', message: 'Test notification recorded in history. Enable Web Push with VAPID keys for background delivery.' };
}

export async function markNotificationOpened(id: string) {
  return apiRequest(`/notifications/${encodeURIComponent(id)}/open`, { method: 'POST' });
}

export async function snoozeNotification(id: string, minutes = 10) {
  return apiRequest(`/notifications/${encodeURIComponent(id)}/snooze`, {
    method: 'POST',
    body: JSON.stringify({ minutes }),
  });
}
