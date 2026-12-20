import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase.ts';
import { OperationType, handleFirestoreError } from '../lib/firebaseErrors.ts';
import type { ReminderItem } from '../lib/types.ts';
import { localDateTimeToUtcIso } from './firestoreHelpers.ts';

const COL = 'reminders';
const HISTORY_COL = 'notificationHistory';

function mapReminder(id: string, d: Record<string, unknown>): ReminderItem {
  return {
    id,
    title: String(d.title || ''),
    description: String(d.description || ''),
    date: String(d.date || ''),
    time: String(d.time || '09:00'),
    category: (d.category as ReminderItem['category']) || 'custom',
    priority: (d.priority as ReminderItem['priority']) || 'medium',
    repeat: (d.repeat as ReminderItem['repeat']) || 'once',
    soundEnabled: d.soundEnabled !== false,
    vibrationEnabled: d.vibrationEnabled !== false,
    snoozeMinutes: Number(d.snoozeMinutes || 10),
    active: d.active !== false,
  };
}

export async function listReminders(uid: string): Promise<ReminderItem[]> {
  try {
    const snap = await getDocs(query(collection(db, COL), where('userId', '==', uid), limit(250)));
    return snap.docs
      .map((d) => mapReminder(d.id, d.data()))
      .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, COL, auth.currentUser);
  }
}

export async function createReminder(input: Omit<ReminderItem, 'id'>, timezone = 'Asia/Karachi'): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  try {
    const ref = await addDoc(collection(db, COL), {
      userId: user.uid,
      title: input.title.trim().slice(0, 140),
      description: input.description.trim().slice(0, 500),
      date: input.date,
      time: input.time,
      category: input.category,
      priority: input.priority,
      repeat: input.repeat,
      soundEnabled: input.soundEnabled,
      vibrationEnabled: input.vibrationEnabled,
      snoozeMinutes: Math.max(1, Math.min(180, Math.round(input.snoozeMinutes || 10))),
      active: input.active,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (input.active) {
      await addDoc(collection(db, HISTORY_COL), {
        userId: user.uid,
        category: input.category,
        title: input.title.trim().slice(0, 140),
        body: input.description.trim().slice(0, 300) || `Scheduled reminder at ${input.time}`,
        url: '/?module=reminders',
        scheduledFor: localDateTimeToUtcIso(input.date, input.time, timezone),
        status: 'scheduled',
        soundEnabled: input.soundEnabled,
        vibrationEnabled: input.vibrationEnabled,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, COL, user);
  }
}

export async function updateReminder(id: string, patch: Partial<Omit<ReminderItem, 'id'>>) {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  try {
    await updateDoc(doc(db, COL, id), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${COL}/${id}`, user);
  }
}

export async function deleteReminder(id: string) {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  try {
    await deleteDoc(doc(db, COL, id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${COL}/${id}`, user);
  }
}
