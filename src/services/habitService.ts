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
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase.ts';
import { OperationType, handleFirestoreError } from '../lib/firebaseErrors.ts';
import type { HabitItem } from '../lib/types.ts';
import { addDays, computeHabitStreak, sanitizeId } from './firestoreHelpers.ts';

const HABITS_COL = 'habits';
const ENTRIES_COL = 'habitEntries';

interface HabitEntryRow {
  id: string;
  habitId: string;
  date: string;
  completed: boolean;
  note?: string;
}

export async function listHabitsAndEntries(uid: string, date: string): Promise<{
  items: HabitItem[];
  summary: {
    date: string;
    total: number;
    completed: number;
    completionPercent: number;
    prayersCompleted: number;
    prayersTotal: number;
    weeklyTotal: number;
    monthlyTotal: number;
  };
}> {
  try {
    const [habitsSnap, entriesSnap] = await Promise.all([
      getDocs(query(collection(db, HABITS_COL), where('userId', '==', uid), limit(100))),
      getDocs(query(collection(db, ENTRIES_COL), where('userId', '==', uid), limit(600))),
    ]);

    const entries: HabitEntryRow[] = entriesSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        habitId: String(data.habitId || ''),
        date: String(data.date || ''),
        completed: Boolean(data.completed),
        note: data.note ? String(data.note) : undefined,
      };
    });

    const weekStart = addDays(date, -6);
    const monthPrefix = date.slice(0, 7);

    const items: HabitItem[] = habitsSnap.docs
      .map((d) => {
        const data = d.data();
        const habitId = d.id;
        const todayEntry = entries.find((e) => e.habitId === habitId && e.date === date);
        const habitEntries = entries.filter((e) => e.habitId === habitId && e.completed);
        const weekCompleted = habitEntries.filter((e) => e.date >= weekStart && e.date <= date).length;
        const monthCompleted = habitEntries.filter((e) => e.date.startsWith(monthPrefix)).length;

        return {
          id: habitId,
          name: String(data.name || ''),
          category: (data.category as HabitItem['category']) || 'custom',
          description: data.description ? String(data.description) : undefined,
          isDefault: Boolean(data.isDefault),
          reminderTime: data.reminderTime ? String(data.reminderTime) : undefined,
          completed: Boolean(todayEntry?.completed),
          todayCompleted: Boolean(todayEntry?.completed),
          note: todayEntry?.note,
          todayNote: todayEntry?.note,
          streak: computeHabitStreak(entries, habitId, date),
          weekCompleted,
          monthCompleted,
        };
      })
      .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name));

    const prayers = items.filter((h) => h.category === 'prayer');
    const completed = items.filter((h) => h.completed).length;

    return {
      items,
      summary: {
        date,
        total: items.length,
        completed,
        completionPercent: items.length > 0 ? Math.round((completed / items.length) * 100) : 0,
        prayersCompleted: prayers.filter((h) => h.completed).length,
        prayersTotal: prayers.length,
        weeklyTotal: items.reduce((s, h) => s + (h.weekCompleted || 0), 0),
        monthlyTotal: items.reduce((s, h) => s + (h.monthCompleted || 0), 0),
      },
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, HABITS_COL, auth.currentUser);
  }
}

export async function createHabit(input: {
  name: string;
  category: HabitItem['category'];
  description?: string;
  reminderTime?: string;
}): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  try {
    const ref = await addDoc(collection(db, HABITS_COL), {
      userId: user.uid,
      name: input.name.trim().slice(0, 80),
      category: input.category,
      description: (input.description || '').trim().slice(0, 300),
      isDefault: false,
      reminderTime: input.reminderTime || '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, HABITS_COL, user);
  }
}

export async function logHabitEntry(habitId: string, date: string, completed: boolean, note?: string) {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  const entryId = sanitizeId(`${user.uid}_${habitId}_${date}`);
  const ref = doc(db, ENTRIES_COL, entryId);

  try {
    // Direct lookup by deterministic ID avoids requiring an extra composite index
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await setDoc(
        ref,
        {
          completed,
          note: (note || '').trim().slice(0, 400),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } else {
      await setDoc(ref, {
        userId: user.uid,
        habitId,
        date,
        completed,
        note: (note || '').trim().slice(0, 400),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${ENTRIES_COL}/${entryId}`, user);
  }
}

export async function deleteHabit(habitId: string) {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  try {
    const entriesSnap = await getDocs(
      query(collection(db, ENTRIES_COL), where('userId', '==', user.uid), where('habitId', '==', habitId), limit(200))
    );
    const batch = writeBatch(db);
    entriesSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, HABITS_COL, habitId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${HABITS_COL}/${habitId}`, user);
  }
}
