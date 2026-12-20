import {
  onAuthStateChanged,
  signInWithCustomToken,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase.ts';
import { OperationType, handleFirestoreError } from '../lib/firebaseErrors.ts';
import type { NotificationCategory, PublicUser, UserSettings } from '../lib/types.ts';
import { DEFAULT_ISLAMIC_HABITS, sanitizeId, sanitizeUrl, tsToIso } from './firestoreHelpers.ts';

export const OWNER_UID = 'VEdi1CyB4cW96nwPgo2Z7h3VXM63';
export const OWNER_EMAIL = 'arslanjatt0225@gmail.com';
export const OWNER_DEFAULT_NAME = 'Arslan Jutt';

export function subscribeToAuth(callback: (user: FirebaseUser | null) => void) {
  return onAuthStateChanged(auth, callback);
}

export function isAuthorizedOwner(fbUser: FirebaseUser | null | undefined): fbUser is FirebaseUser {
  return Boolean(fbUser && fbUser.uid === OWNER_UID);
}

function defaultNotifCategories(): Record<NotificationCategory, boolean> {
  return {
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
}

export function buildOwnerShell(timezone = 'Asia/Karachi'): {
  profile: PublicUser;
  settings: UserSettings;
} {
  const nowIso = new Date().toISOString();
  return {
    profile: {
      id: OWNER_UID,
      name: OWNER_DEFAULT_NAME,
      email: OWNER_EMAIL,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    settings: {
      userId: OWNER_UID,
      theme: 'light',
      timezone,
      dateFormat: 'MMM D, YYYY',
      timeFormat: '12h',
      currency: 'Rs.',
      updatedAt: nowIso,
    },
  };
}

export function buildFallbackUserDocuments(
  fbUser: FirebaseUser,
  fallbackName?: string,
  timezone = 'Asia/Karachi'
): { profile: PublicUser; settings: UserSettings } {
  const nowIso = new Date().toISOString();
  const name = (fallbackName || fbUser.displayName || fbUser.email?.split('@')[0] || OWNER_DEFAULT_NAME).slice(0, 80);
  return {
    profile: {
      id: fbUser.uid,
      name,
      email: (fbUser.email || OWNER_EMAIL).toLowerCase(),
      avatarUrl: fbUser.photoURL || undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    settings: {
      userId: fbUser.uid,
      theme: 'light',
      timezone,
      dateFormat: 'MMM D, YYYY',
      timeFormat: '12h',
      currency: 'Rs.',
      updatedAt: nowIso,
    },
  };
}

/**
 * Silent background session link for a new device using a one-time URL hash fragment (#unlock=<secret>).
 * Hash fragments are never sent to servers or logged in HTTP Referer headers, and the hash is stripped immediately.
 * Exchanges the secret with POST /api/auth/owner-token for a real Firebase Custom Token scoped strictly to OWNER_UID.
 */
export async function exchangeOwnerUnlockHash(): Promise<{ attempted: boolean; ok: boolean; error?: string }> {
  if (typeof window === 'undefined') return { attempted: false, ok: false };
  const rawHash = window.location.hash || '';
  if (!rawHash.includes('unlock=')) return { attempted: false, ok: false };

  const params = new URLSearchParams(rawHash.replace(/^#/, ''));
  const accessKey = params.get('unlock')?.trim() || '';

  // Remove the secret from the address bar immediately regardless of outcome
  try {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  } catch {
    // Ignore restricted history contexts
  }

  if (!accessKey) return { attempted: false, ok: false };

  try {
    const res = await fetch('/api/auth/owner-token', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessKey}`,
        'Content-Type': 'application/json',
      },
    });
    const json = (await res.json().catch(() => ({}))) as { success?: boolean; data?: { customToken?: string }; error?: string };
    if (!res.ok || !json.success || !json.data?.customToken) {
      return { attempted: true, ok: false, error: json.error || 'Owner session bootstrap rejected.' };
    }
    await signInWithCustomToken(auth, json.data.customToken);
    return { attempted: true, ok: true };
  } catch (err) {
    return {
      attempted: true,
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to establish owner session.',
    };
  }
}

const inFlightEnsures = new Map<string, Promise<{ profile: PublicUser; settings: UserSettings }>>();

export async function ensureUserDocuments(
  fbUser: FirebaseUser,
  fallbackName?: string,
  timezone = 'Asia/Karachi'
): Promise<{
  profile: PublicUser;
  settings: UserSettings;
}> {
  const uid = fbUser.uid;
  const existing = inFlightEnsures.get(uid);
  if (existing) return existing;

  const task = runEnsureUserDocuments(fbUser, fallbackName, timezone).finally(() => {
    inFlightEnsures.delete(uid);
  });
  inFlightEnsures.set(uid, task);
  return task;
}

async function runEnsureUserDocuments(
  fbUser: FirebaseUser,
  fallbackName?: string,
  timezone = 'Asia/Karachi'
): Promise<{
  profile: PublicUser;
  settings: UserSettings;
}> {
  const uid = fbUser.uid;
  const userRef = doc(db, 'users', uid);
  const settingsRef = doc(db, 'userSettings', uid);
  const notifRef = doc(db, 'notificationSettings', uid);

  let currentOp: OperationType = OperationType.GET;
  let currentPath = `users/${uid}`;

  try {
    const userSnap = await getDoc(userRef);
    let profile: PublicUser;

    if (!userSnap.exists()) {
      const name = (fallbackName || fbUser.displayName || fbUser.email?.split('@')[0] || OWNER_DEFAULT_NAME).slice(0, 80);
      currentOp = OperationType.CREATE;
      currentPath = `users/${uid}`;
      await setDoc(userRef, {
        userId: uid,
        name,
        email: (fbUser.email || OWNER_EMAIL).toLowerCase(),
        phone: '',
        bio: '',
        avatarUrl: fbUser.photoURL || '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      profile = {
        id: uid,
        name,
        email: (fbUser.email || OWNER_EMAIL).toLowerCase(),
        avatarUrl: fbUser.photoURL || undefined,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    } else {
      const d = userSnap.data();
      profile = {
        id: uid,
        name: String(d.name || fbUser.displayName || OWNER_DEFAULT_NAME),
        email: String(d.email || fbUser.email || OWNER_EMAIL),
        phone: d.phone ? String(d.phone) : undefined,
        bio: d.bio ? String(d.bio) : undefined,
        avatarUrl: d.avatarUrl ? String(d.avatarUrl) : undefined,
        createdAt: tsToIso(d.createdAt),
        updatedAt: tsToIso(d.updatedAt),
      };
    }

    currentOp = OperationType.GET;
    currentPath = `userSettings/${uid}`;
    const settingsSnap = await getDoc(settingsRef);
    let settings: UserSettings;
    if (!settingsSnap.exists()) {
      currentOp = OperationType.CREATE;
      currentPath = `userSettings/${uid}`;
      await setDoc(settingsRef, {
        userId: uid,
        theme: 'light',
        timezone,
        dateFormat: 'MMM D, YYYY',
        timeFormat: '12h',
        currency: 'Rs.',
        customIncomeCategories: [],
        customExpenseCategories: [],
        customTaskCategories: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      settings = {
        userId: uid,
        theme: 'light',
        timezone,
        dateFormat: 'MMM D, YYYY',
        timeFormat: '12h',
        currency: 'Rs.',
        updatedAt: new Date().toISOString(),
      };
    } else {
      const s = settingsSnap.data();
      settings = {
        userId: uid,
        theme: (s.theme as UserSettings['theme']) || 'light',
        timezone: String(s.timezone || 'Asia/Karachi'),
        dateFormat: (s.dateFormat as UserSettings['dateFormat']) || 'MMM D, YYYY',
        timeFormat: (s.timeFormat as UserSettings['timeFormat']) || '12h',
        currency: String(s.currency || 'Rs.'),
        updatedAt: tsToIso(s.updatedAt),
      };
    }

    if (fbUser.emailVerified) {
      currentOp = OperationType.GET;
      currentPath = `notificationSettings/${uid}`;
      const notifSnap = await getDoc(notifRef);
      if (!notifSnap.exists()) {
        currentOp = OperationType.CREATE;
        currentPath = `notificationSettings/${uid}`;
        await setDoc(notifRef, {
          userId: uid,
          enabled: true,
          soundEnabled: true,
          vibrationEnabled: true,
          quietHoursEnabled: false,
          quietHoursStart: '23:00',
          quietHoursEnd: '04:30',
          defaultSnoozeMinutes: 10,
          repeatReminder: false,
          categories: defaultNotifCategories(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      // Initialize default Islamic habit definitions ONLY once (deterministic IDs, zero auto-completed logs)
      const firstHabitId = sanitizeId(`${uid}_fajr`);
      currentOp = OperationType.GET;
      currentPath = `habits/${firstHabitId}`;
      const firstHabitRef = doc(db, 'habits', firstHabitId);
      const firstHabitSnap = await getDoc(firstHabitRef);
      if (!firstHabitSnap.exists()) {
        currentOp = OperationType.WRITE;
        currentPath = 'habits';
        const batch = writeBatch(db);
        for (const h of DEFAULT_ISLAMIC_HABITS) {
          const ref = doc(db, 'habits', sanitizeId(`${uid}_${h.key}`));
          batch.set(ref, {
            userId: uid,
            name: h.name,
            category: h.category,
            description: h.description,
            reminderTime: h.reminderTime || '',
            isDefault: true,
            active: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
    }

    return { profile, settings };
  } catch (err) {
    handleFirestoreError(err, currentOp, currentPath, fbUser);
  }
}

export async function updateUserProfileDoc(patch: { name?: string; phone?: string; bio?: string; avatarUrl?: string }): Promise<PublicUser> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authorized owner session is not active on this device yet.');
  const path = `users/${user.uid}`;
  try {
    const cleanPatch: Record<string, unknown> = {
      userId: user.uid,
      email: (user.email || OWNER_EMAIL).toLowerCase(),
      updatedAt: serverTimestamp(),
    };
    if (patch.name !== undefined) cleanPatch.name = patch.name.trim().slice(0, 80);
    if (patch.phone !== undefined) cleanPatch.phone = patch.phone.trim().slice(0, 30);
    if (patch.bio !== undefined) cleanPatch.bio = patch.bio.trim().slice(0, 300);
    if (patch.avatarUrl !== undefined) {
      const trimmed = patch.avatarUrl.trim();
      if (!trimmed) {
        cleanPatch.avatarUrl = '';
      } else {
        const safe = sanitizeUrl(trimmed);
        if (!safe) throw new Error('Profile picture URL must start with https:// or http://.');
        cleanPatch.avatarUrl = safe.slice(0, 1000);
      }
    }

    await updateDoc(doc(db, 'users', user.uid), cleanPatch);
    if (patch.name) {
      await updateProfile(user, { displayName: patch.name.trim() });
    }
    const snap = await getDoc(doc(db, 'users', user.uid));
    const d = snap.data() || {};
    return {
      id: user.uid,
      name: String(d.name || user.displayName || OWNER_DEFAULT_NAME),
      email: String(d.email || user.email || OWNER_EMAIL),
      phone: d.phone ? String(d.phone) : undefined,
      bio: d.bio ? String(d.bio) : undefined,
      avatarUrl: d.avatarUrl ? String(d.avatarUrl) : undefined,
      createdAt: tsToIso(d.createdAt),
      updatedAt: tsToIso(d.updatedAt),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path, user);
  }
}
