import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase.ts';
import { OperationType, handleFirestoreError } from '../lib/firebaseErrors.ts';
import type { TaskItem } from '../lib/types.ts';
import { detectOverlappingTaskIds, tsToIso } from './firestoreHelpers.ts';

const COL = 'tasks';

function mapTask(id: string, d: Record<string, unknown>): TaskItem {
  return {
    id,
    title: String(d.title || ''),
    description: String(d.description || ''),
    date: String(d.date || ''),
    startTime: String(d.startTime || '09:00'),
    endTime: String(d.endTime || '10:00'),
    category: String(d.category || 'General'),
    priority: (d.priority as TaskItem['priority']) || 'medium',
    status: (d.status as TaskItem['status']) || 'pending',
    reminderTime: d.reminderTime ? String(d.reminderTime) : undefined,
    repeat: (d.repeat as TaskItem['repeat']) || 'once',
    completedAt: d.completedAt ? tsToIso(d.completedAt) : undefined,
  };
}

export async function listTasks(uid: string): Promise<{
  items: TaskItem[];
  summary: { total: number; completed: number; pending: number; inProgress: number; missed: number; completionPercent: number; overlapCount: number };
}> {
  try {
    const q = query(collection(db, COL), where('userId', '==', uid), limit(300));
    const snap = await getDocs(q);
    const items = snap.docs
      .map((d) => mapTask(d.id, d.data()))
      .sort((a, b) => (a.date === b.date ? a.startTime.localeCompare(b.startTime) : a.date.localeCompare(b.date)));

    const overlaps = detectOverlappingTaskIds(items);
    const enriched = items.map((t) => ({ ...t, hasOverlap: overlaps.has(t.id) }));
    const active = enriched.filter((t) => t.status !== 'cancelled');
    const completed = active.filter((t) => t.status === 'completed').length;

    return {
      items: enriched,
      summary: {
        total: active.length,
        completed,
        pending: active.filter((t) => t.status === 'pending').length,
        inProgress: active.filter((t) => t.status === 'in_progress').length,
        missed: active.filter((t) => t.status === 'missed').length,
        completionPercent: active.length > 0 ? Math.round((completed / active.length) * 100) : 0,
        overlapCount: overlaps.size,
      },
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, COL, auth.currentUser);
  }
}

export function subscribeTasks(uid: string, onChange: (items: TaskItem[]) => void) {
  const q = query(collection(db, COL), where('userId', '==', uid), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => mapTask(d.id, d.data()))
        .sort((a, b) => (a.date === b.date ? a.startTime.localeCompare(b.startTime) : a.date.localeCompare(b.date)));
      onChange(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, COL, auth.currentUser)
  );
}

export async function createTask(input: Omit<TaskItem, 'id' | 'hasOverlap' | 'completedAt'>): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  if (input.endTime <= input.startTime) throw new Error('End time must be after start time.');
  try {
    const ref = await addDoc(collection(db, COL), {
      userId: user.uid,
      title: input.title.trim().slice(0, 140),
      description: input.description.trim().slice(0, 1000),
      date: input.date,
      startTime: input.startTime,
      endTime: input.endTime,
      category: input.category.trim().slice(0, 40),
      priority: input.priority,
      status: input.status,
      reminderTime: input.reminderTime || '',
      repeat: input.repeat,
      completedAt: input.status === 'completed' ? serverTimestamp() : null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, COL, user);
  }
}

export async function updateTask(id: string, patch: Partial<Omit<TaskItem, 'id' | 'hasOverlap'>>) {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  try {
    const data: Record<string, unknown> = { ...patch, updatedAt: serverTimestamp() };
    if (patch.status === 'completed') data.completedAt = serverTimestamp();
    await updateDoc(doc(db, COL, id), data);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${COL}/${id}`, user);
  }
}

export async function deleteTask(id: string) {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  try {
    await deleteDoc(doc(db, COL, id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${COL}/${id}`, user);
  }
}
