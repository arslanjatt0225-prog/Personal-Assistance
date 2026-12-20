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
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase.ts';
import { OperationType, handleFirestoreError } from '../lib/firebaseErrors.ts';
import type { DailyTargetItem } from '../lib/types.ts';

const COL = 'dailyTargets';

function mapTarget(id: string, d: Record<string, unknown>): DailyTargetItem {
  return {
    id,
    title: String(d.title || ''),
    description: String(d.description || ''),
    date: String(d.date || ''),
    isMain: Boolean(d.isMain),
    priority: (d.priority as DailyTargetItem['priority']) || 'high',
    deadline: d.deadline ? String(d.deadline) : undefined,
    progress: Number(d.progress || 0),
    status: (d.status as DailyTargetItem['status']) || 'pending',
    updates: Array.isArray(d.updates) ? (d.updates as DailyTargetItem['updates']) : [],
  };
}

export async function listTargets(uid: string, date?: string): Promise<{
  items: DailyTargetItem[];
  report: { total: number; achieved: number; notAchieved: number; pending: number; achievementRate: number };
}> {
  try {
    const q = query(collection(db, COL), where('userId', '==', uid), limit(200));
    const snap = await getDocs(q);
    let items = snap.docs.map((d) => mapTarget(d.id, d.data()));
    if (date) items = items.filter((t) => t.date === date);
    items.sort((a, b) => (b.date === a.date ? Number(b.isMain) - Number(a.isMain) : b.date.localeCompare(a.date)));

    const achieved = items.filter((t) => t.status === 'achieved').length;
    const notAchieved = items.filter((t) => t.status === 'not_achieved').length;
    return {
      items,
      report: {
        total: items.length,
        achieved,
        notAchieved,
        pending: items.length - achieved - notAchieved,
        achievementRate: items.length > 0 ? Math.round((achieved / items.length) * 100) : 0,
      },
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, COL, auth.currentUser);
  }
}

export async function createTarget(input: {
  title: string;
  description: string;
  date: string;
  isMain: boolean;
  priority: DailyTargetItem['priority'];
  deadline?: string;
}) {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  try {
    await addDoc(collection(db, COL), {
      userId: user.uid,
      title: input.title.trim().slice(0, 140),
      description: input.description.trim().slice(0, 1000),
      date: input.date,
      isMain: input.isMain,
      priority: input.priority,
      deadline: input.deadline || '',
      progress: 0,
      status: 'pending',
      updates: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, COL, user);
  }
}

export async function logTargetProgress(
  id: string,
  progress: number,
  note: string,
  explicitStatus?: DailyTargetItem['status']
) {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  try {
    const ref = doc(db, COL, id);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error('Target not found.');
    const existing = snap.data();
    const prevUpdates = Array.isArray(existing.updates) ? (existing.updates as DailyTargetItem['updates']) : [];
    const safeProgress = Math.max(0, Math.min(100, Number(progress)));
    const status = explicitStatus ?? (safeProgress >= 100 ? 'achieved' : existing.status === 'achieved' ? 'pending' : existing.status);

    await updateDoc(ref, {
      progress: safeProgress,
      status,
      updates: [
        ...prevUpdates.slice(-19),
        { id: `${Date.now()}`, progress: safeProgress, note: note.slice(0, 300), createdAt: new Date().toISOString() },
      ],
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${COL}/${id}`, user);
  }
}

export async function deleteTarget(id: string) {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  try {
    await deleteDoc(doc(db, COL, id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${COL}/${id}`, user);
  }
}
