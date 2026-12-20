import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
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
  deleteDoc,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase.ts';
import { OperationType, handleFirestoreError } from '../lib/firebaseErrors.ts';
import type { NotificationCategory, PublicUser, UserSettings } from '../lib/types.ts';
import { DEFAULT_ISLAMIC_HABITS, sanitizeId, tsToIso } from './firestoreHelpers.ts';
import { trackEvent } from './analyticsService.ts';

export function subscribeToAuth(callback: (user: FirebaseUser | null) => void) {
  return onAuthStateChanged(auth, callback);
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

const inFlightEnsures = new Map<string, Promise<{ profile: PublicUser; settings: UserSettings }>>();

export function buildFallbackUserDocuments(
  fbUser: FirebaseUser,
  fallbackName?: string,
  timezone = 'Asia/Karachi'
): { profile: PublicUser; settings: UserSettings } {
  const nowIso = new Date().toISOString();
  const name = (fallbackName || fbUser.displayName || fbUser.email?.split('@')[0] || 'User').slice(0, 80);
  return {
    profile: {
      id: fbUser.uid,
      name,
      email: (fbUser.email || '').toLowerCase(),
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
      const name = (fallbackName || fbUser.displayName || fbUser.email?.split('@')[0] || 'User').slice(0, 80);
      currentOp = OperationType.CREATE;
      currentPath = `users/${uid}`;
      await setDoc(userRef, {
        userId: uid,
        name,
        email: (fbUser.email || '').toLowerCase(),
        phone: '',
        bio: '',
        avatarUrl: fbUser.photoURL || '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      profile = {
        id: uid,
        name,
        email: (fbUser.email || '').toLowerCase(),
        avatarUrl: fbUser.photoURL || undefined,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    } else {
      const d = userSnap.data();
      profile = {
        id: uid,
        name: String(d.name || fbUser.displayName || 'User'),
        email: String(d.email || fbUser.email || ''),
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

    // Sensitive collections (notificationSettings, habits, etc.) require verified email in firestore.rules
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

export async function registerWithEmail(input: { name: string; email: string; password: string; timezone?: string }) {
  const cred = await createUserWithEmailAndPassword(auth, input.email.trim(), input.password);
  await updateProfile(cred.user, { displayName: input.name.trim() });
  sendEmailVerification(cred.user).catch(() => undefined);
  const result = await ensureUserDocuments(cred.user, input.name.trim(), input.timezone || 'Asia/Karachi');
  trackEvent('sign_up', { method: 'email' });
  return result;
}

export async function loginWithEmail(input: { email: string; password: string }) {
  const cred = await signInWithEmailAndPassword(auth, input.email.trim(), input.password);
  const result = await ensureUserDocuments(cred.user);
  trackEvent('login', { method: 'email' });
  return result;
}

export async function logoutFirebase() {
  await signOut(auth);
  trackEvent('logout');
}

export async function sendPasswordReset(email: string) {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function resendVerificationEmail() {
  if (!auth.currentUser) throw new Error('Not signed in.');
  await sendEmailVerification(auth.currentUser);
}

export async function refreshEmailVerification(): Promise<boolean> {
  const user = auth.currentUser;
  if (!user) return false;
  await user.reload();
  // Force ID token refresh so request.auth.token.email_verified updates for Firestore & Storage rules
  await user.getIdToken(true);
  return Boolean(auth.currentUser?.emailVerified);
}

export async function updateUserProfileDoc(patch: { name?: string; phone?: string; bio?: string; avatarUrl?: string }): Promise<PublicUser> {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  const path = `users/${user.uid}`;
  try {
    const cleanPatch: Record<string, unknown> = {
      userId: user.uid,
      email: (user.email || '').toLowerCase(),
      updatedAt: serverTimestamp(),
    };
    if (patch.name !== undefined) cleanPatch.name = patch.name.trim().slice(0, 80);
    if (patch.phone !== undefined) cleanPatch.phone = patch.phone.trim().slice(0, 30);
    if (patch.bio !== undefined) cleanPatch.bio = patch.bio.trim().slice(0, 300);
    if (patch.avatarUrl !== undefined) cleanPatch.avatarUrl = patch.avatarUrl.trim().slice(0, 1000);

    await updateDoc(doc(db, 'users', user.uid), cleanPatch);
    if (patch.name) {
      await updateProfile(user, { displayName: patch.name.trim() });
    }
    const snap = await getDoc(doc(db, 'users', user.uid));
    const d = snap.data() || {};
    return {
      id: user.uid,
      name: String(d.name || user.displayName || ''),
      email: String(d.email || user.email || ''),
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

export async function changeUserPassword(currentPassword: string, newPassword: string) {
  const user = auth.currentUser;
  if (!user || !user.email) throw new Error('Not signed in.');
  const credential = EmailAuthProvider.credential(user.email, currentPassword);
  await reauthenticateWithCredential(user, credential);
  await updatePassword(user, newPassword);
}

export async function deleteCurrentUserAccount() {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  await deleteDoc(doc(db, 'users', user.uid));
  await deleteDoc(doc(db, 'userSettings', user.uid));
  if (user.emailVerified) {
    await deleteDoc(doc(db, 'notificationSettings', user.uid));
  }
  await deleteUser(user);
}
