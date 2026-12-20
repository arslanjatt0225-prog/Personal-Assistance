import {
  arrayRemove,
  arrayUnion,
  collection,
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
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { auth, db, storage } from '../lib/firebase.ts';
import { OperationType, handleFirestoreError } from '../lib/firebaseErrors.ts';
import type { UserSettings } from '../lib/types.ts';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  DEFAULT_TASK_CATEGORIES,
  tsToIso,
} from './firestoreHelpers.ts';

export async function getUserSettingsWithCategories(uid: string): Promise<{
  settings: UserSettings;
  categories: { income: string[]; expense: string[]; task: string[] };
}> {
  const path = `userSettings/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'userSettings', uid));
    const d = snap.data() || {};
    const customInc = Array.isArray(d.customIncomeCategories) ? (d.customIncomeCategories as string[]) : [];
    const customExp = Array.isArray(d.customExpenseCategories) ? (d.customExpenseCategories as string[]) : [];
    const customTask = Array.isArray(d.customTaskCategories) ? (d.customTaskCategories as string[]) : [];

    return {
      settings: {
        userId: uid,
        theme: (d.theme as UserSettings['theme']) || 'light',
        timezone: String(d.timezone || 'Asia/Karachi'),
        dateFormat: (d.dateFormat as UserSettings['dateFormat']) || 'MMM D, YYYY',
        timeFormat: (d.timeFormat as UserSettings['timeFormat']) || '12h',
        currency: String(d.currency || 'Rs.'),
        updatedAt: tsToIso(d.updatedAt),
      },
      categories: {
        income: [...new Set([...DEFAULT_INCOME_CATEGORIES, ...customInc])],
        expense: [...new Set([...DEFAULT_EXPENSE_CATEGORIES, ...customExp])],
        task: [...new Set([...DEFAULT_TASK_CATEGORIES, ...customTask])],
      },
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path, auth.currentUser);
  }
}

export async function updateUserSettingsDoc(patch: Partial<Omit<UserSettings, 'userId' | 'updatedAt'>>): Promise<UserSettings> {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  const path = `userSettings/${user.uid}`;
  try {
    const refDoc = doc(db, 'userSettings', user.uid);
    const snap = await getDoc(refDoc);
    if (!snap.exists()) {
      await setDoc(refDoc, {
        userId: user.uid,
        theme: patch.theme || 'light',
        timezone: patch.timezone || 'Asia/Karachi',
        dateFormat: patch.dateFormat || 'MMM D, YYYY',
        timeFormat: patch.timeFormat || '12h',
        currency: patch.currency || 'Rs.',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(refDoc, { ...patch, updatedAt: serverTimestamp() });
    }
    return (await getUserSettingsWithCategories(user.uid)).settings;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path, user);
  }
}

export async function addCustomCategory(scope: 'income' | 'expense' | 'task', name: string) {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  const field =
    scope === 'income' ? 'customIncomeCategories' : scope === 'expense' ? 'customExpenseCategories' : 'customTaskCategories';
  await updateDoc(doc(db, 'userSettings', user.uid), {
    [field]: arrayUnion(name.trim().slice(0, 40)),
    updatedAt: serverTimestamp(),
  });
}

export async function removeCustomCategory(scope: 'income' | 'expense' | 'task', name: string) {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  const field =
    scope === 'income' ? 'customIncomeCategories' : scope === 'expense' ? 'customExpenseCategories' : 'customTaskCategories';
  await updateDoc(doc(db, 'userSettings', user.uid), {
    [field]: arrayRemove(name),
    updatedAt: serverTimestamp(),
  });
}

export async function uploadAvatarToStorage(file: File): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  if (!file.type.startsWith('image/')) {
    throw new Error('Please select an image file.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Image must be smaller than 5 MB.');
  }
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storageRef = ref(storage, `users/${user.uid}/avatars/${Date.now()}_${safeName}`);
  const snap = await uploadBytes(storageRef, file, { contentType: file.type });
  return getDownloadURL(snap.ref);
}

export async function exportAllUserFirestoreData(uid: string) {
  const collections = [
    'tasks',
    'dailyTargets',
    'habits',
    'habitEntries',
    'challenges',
    'challengeEntries',
    'socialMediaPosts',
    'receivables',
    'payables',
    'paymentTransactions',
    'income',
    'expenses',
    'savingsGoals',
    'savingsTransactions',
    'reminders',
    'notificationHistory',
  ];

  const payload: Record<string, unknown> = {
    exportedAt: new Date().toISOString(),
    firebaseProjectId: 'personal-assistance-f3959',
    userId: uid,
  };

  for (const name of collections) {
    try {
      const q = query(collection(db, name), where('userId', '==', uid), limit(500));
      const snap = await getDocs(q);
      payload[name] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, name, auth.currentUser);
    }
  }

  return payload;
}
