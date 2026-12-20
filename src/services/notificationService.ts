import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { getToken, onMessage } from 'firebase/messaging';
import { auth, db, firebaseVapidKey, getMessagingInstance } from '../lib/firebase.ts';
import { OperationType, handleFirestoreError } from '../lib/firebaseErrors.ts';
import type { NotificationCategory, NotificationPreferences, NotificationRecordItem } from '../lib/types.ts';
import { sanitizeId, tsToIso } from './firestoreHelpers.ts';

const SETTINGS_COL = 'notificationSettings';
const SUBS_COL = 'pushSubscriptions';
const HISTORY_COL = 'notificationHistory';

export interface PushSubscriptionItem {
  id: string;
  tokenPreview: string;
  deviceName: string;
  platform: string;
  createdAt: string;
  updatedAt: string;
}

const DEFAULT_CATEGORIES: Record<NotificationCategory, boolean> = {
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

export async function getNotificationSettings(uid: string): Promise<NotificationPreferences> {
  try {
    const snap = await getDoc(doc(db, SETTINGS_COL, uid));
    if (!snap.exists()) {
      return {
        userId: uid,
        enabled: true,
        soundEnabled: true,
        vibrationEnabled: true,
        quietHoursEnabled: false,
        quietHoursStart: '22:30',
        quietHoursEnd: '05:00',
        defaultSnoozeMinutes: 10,
        repeatReminder: true,
        categories: { ...DEFAULT_CATEGORIES },
      };
    }
    const d = snap.data();
    return {
      userId: uid,
      enabled: d.enabled !== false,
      soundEnabled: d.soundEnabled !== false,
      vibrationEnabled: d.vibrationEnabled !== false,
      quietHoursEnabled: Boolean(d.quietHoursEnabled),
      quietHoursStart: String(d.quietHoursStart || '22:30'),
      quietHoursEnd: String(d.quietHoursEnd || '05:00'),
      defaultSnoozeMinutes: Number(d.defaultSnoozeMinutes || 10),
      repeatReminder: d.repeatReminder !== false,
      categories: { ...DEFAULT_CATEGORIES, ...((d.categories as Partial<Record<NotificationCategory, boolean>>) || {}) },
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `${SETTINGS_COL}/${uid}`, auth.currentUser);
  }
}

export async function updateNotificationSettings(uid: string, patch: Partial<Omit<NotificationPreferences, 'userId'>>) {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  try {
    await setDoc(
      doc(db, SETTINGS_COL, uid),
      {
        userId: uid,
        ...patch,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${SETTINGS_COL}/${uid}`, user);
  }
}

export async function listPushSubscriptions(uid: string): Promise<PushSubscriptionItem[]> {
  try {
    const snap = await getDocs(query(collection(db, SUBS_COL), where('userId', '==', uid), limit(30)));
    return snap.docs.map((d) => {
      const data = d.data();
      const rawToken = String(data.token || '');
      return {
        id: d.id,
        tokenPreview: rawToken.length > 16 ? `${rawToken.slice(0, 8)}…${rawToken.slice(-6)}` : rawToken,
        deviceName: String(data.deviceName || 'Web Device'),
        platform: String(data.platform || 'browser'),
        createdAt: tsToIso(data.createdAt),
        updatedAt: tsToIso(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, SUBS_COL, auth.currentUser);
  }
}

export async function removePushSubscription(subId: string) {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  try {
    await deleteDoc(doc(db, SUBS_COL, subId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${SUBS_COL}/${subId}`, user);
  }
}

export async function registerFCMDeviceToken(uid: string): Promise<{ ok: boolean; message: string; tokenPreview?: string }> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { ok: false, message: 'This browser does not support Web Push notifications.' };
  }
  if (!firebaseVapidKey) {
    return {
      ok: false,
      message: 'Missing VITE_FIREBASE_VAPID_KEY in environment. Generate a Web Push certificate key in Firebase Console → Project Settings → Cloud Messaging.',
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { ok: false, message: 'Notification permission was denied or dismissed.' };
  }

  const messaging = await getMessagingInstance();
  if (!messaging) {
    return { ok: false, message: 'Firebase Cloud Messaging is not supported in this browser context (requires HTTPS or localhost).' };
  }

  try {
    let swReg: ServiceWorkerRegistration | undefined;
    if ('serviceWorker' in navigator) {
      swReg = await navigator.serviceWorker.register('/firebase-messaging-sw.js', { scope: '/' });
    }

    const token = await getToken(messaging, {
      vapidKey: firebaseVapidKey,
      serviceWorkerRegistration: swReg,
    });

    if (!token) {
      return { ok: false, message: 'Unable to retrieve FCM registration token. Check VAPID key and service worker registration.' };
    }

    const subId = sanitizeId(`${uid}_${token.slice(-24)}`);
    const userAgent = navigator.userAgent || '';
    const deviceName = /Mobile|Android|iPhone/i.test(userAgent) ? 'Mobile Browser' : 'Desktop Browser';

    const subRef = doc(db, SUBS_COL, subId);
    const existingSub = await getDoc(subRef);
    if (existingSub.exists()) {
      await updateDoc(subRef, {
        token,
        deviceName,
        platform: navigator.platform || 'web',
        userAgent: userAgent.slice(0, 200),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(subRef, {
        userId: uid,
        token,
        deviceName,
        platform: navigator.platform || 'web',
        userAgent: userAgent.slice(0, 200),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    return {
      ok: true,
      message: 'FCM device token registered in Cloud Firestore for this device.',
      tokenPreview: `${token.slice(0, 8)}…${token.slice(-6)}`,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Failed to register FCM device token.',
    };
  }
}

export async function subscribeForegroundMessages(
  onPayload: (payload: { title: string; body: string; url?: string }) => void
): Promise<() => void> {
  const messaging = await getMessagingInstance();
  if (!messaging) return () => {};
  return onMessage(messaging, (msg) => {
    const title = msg.notification?.title || msg.data?.title || 'Mera Reminder';
    const body = msg.notification?.body || msg.data?.body || 'You have a scheduled reminder.';
    const url = msg.data?.url || '/';
    onPayload({ title, body, url });
  });
}

export async function listNotificationHistory(uid: string): Promise<NotificationRecordItem[]> {
  try {
    const snap = await getDocs(query(collection(db, HISTORY_COL), where('userId', '==', uid), limit(150)));
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          category: (data.category as NotificationCategory) || 'custom',
          title: String(data.title || ''),
          body: String(data.body || ''),
          url: String(data.url || '/'),
          scheduledFor: String(data.scheduledFor || ''),
          status: (data.status as NotificationRecordItem['status']) || 'scheduled',
          soundEnabled: data.soundEnabled !== false,
          vibrationEnabled: data.vibrationEnabled !== false,
          errorMessage: data.errorMessage ? String(data.errorMessage) : undefined,
          sentAt: data.sentAt ? tsToIso(data.sentAt) : undefined,
          openedAt: data.openedAt ? tsToIso(data.openedAt) : undefined,
          createdAt: tsToIso(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, HISTORY_COL, auth.currentUser);
  }
}

export async function queueTestNotification(uid: string): Promise<{ status: 'scheduled' | 'failed'; message: string }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  const subs = await listPushSubscriptions(uid);
  const canDeliver = Boolean(firebaseVapidKey && subs.length > 0);
  const status: 'scheduled' | 'failed' = canDeliver ? 'scheduled' : 'failed';
  const errorMessage = canDeliver
    ? ''
    : !firebaseVapidKey
      ? 'VITE_FIREBASE_VAPID_KEY is not configured. Add it from Firebase Console Cloud Messaging.'
      : 'No FCM device token is registered yet. Enable push notifications on this device first.';

  try {
    await addDoc(collection(db, HISTORY_COL), {
      userId: user.uid,
      category: 'custom',
      title: 'Mera Reminder Test',
      body: canDeliver
        ? 'Queued for backend FCM delivery (requires Firebase Admin SDK credentials on server).'
        : errorMessage,
      url: '/?module=notifications',
      scheduledFor: new Date().toISOString(),
      status,
      soundEnabled: true,
      vibrationEnabled: true,
      errorMessage,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (canDeliver) {
      return {
        status: 'scheduled',
        message: 'Notification queued in Firestore notificationHistory. Note: closed-app push delivery requires the server-side Firebase Admin SDK dispatcher.',
      };
    }
    return { status: 'failed', message: errorMessage };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, HISTORY_COL, user);
  }
}

export async function markNotificationOpened(id: string) {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  try {
    await updateDoc(doc(db, HISTORY_COL, id), {
      status: 'opened',
      openedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${HISTORY_COL}/${id}`, user);
  }
}

export async function snoozeNotification(id: string, minutes = 10) {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  try {
    const nextTime = new Date(Date.now() + minutes * 60_000).toISOString();
    await updateDoc(doc(db, HISTORY_COL, id), {
      status: 'scheduled',
      scheduledFor: nextTime,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${HISTORY_COL}/${id}`, user);
  }
}
