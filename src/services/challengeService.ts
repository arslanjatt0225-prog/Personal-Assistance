import {
  addDoc,
  collection,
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
import type { ChallengeCheckIn, ChallengeItem } from '../lib/types.ts';
import { addDays, computeChallengeView, sanitizeId, sanitizeUrl, tsToIso } from './firestoreHelpers.ts';

const CHALLENGES_COL = 'challenges';
const ENTRIES_COL = 'challengeEntries';

export async function listChallengesWithEntries(uid: string, today: string): Promise<ChallengeItem[]> {
  try {
    const [chSnap, entriesSnap] = await Promise.all([
      getDocs(query(collection(db, CHALLENGES_COL), where('userId', '==', uid), limit(100))),
      getDocs(query(collection(db, ENTRIES_COL), where('userId', '==', uid), limit(800))),
    ]);

    const checkIns: ChallengeCheckIn[] = entriesSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        challengeId: String(data.challengeId || ''),
        date: String(data.date || ''),
        status: (data.status as ChallengeCheckIn['status']) || 'completed',
        note: data.note ? String(data.note) : undefined,
        proofUrl: data.proofUrl ? String(data.proofUrl) : undefined,
        createdAt: tsToIso(data.createdAt),
      };
    });

    return chSnap.docs
      .map((d) => {
        const data = d.data();
        const durationDays = Number(data.durationDays || 7);
        const startDate = String(data.startDate || today);
        return computeChallengeView(
          {
            id: d.id,
            name: String(data.name || ''),
            description: String(data.description || ''),
            type: (data.type as ChallengeItem['type']) || '7-day',
            durationDays,
            startDate,
            endDate: String(data.endDate || addDays(startDate, Math.max(0, durationDays - 1))),
            category: String(data.category || 'Personal'),
            dailyRequirements: String(data.dailyRequirements || ''),
            reminderTime: data.reminderTime ? String(data.reminderTime) : undefined,
            icon: String(data.icon || 'trophy'),
            color: String(data.color || '#7c3aed'),
          },
          checkIns,
          today
        );
      })
      .sort((a, b) => Number(a.isCompleted) - Number(b.isCompleted) || b.startDate.localeCompare(a.startDate));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, CHALLENGES_COL, auth.currentUser);
  }
}

export async function createChallenge(input: {
  name: string;
  description: string;
  type: ChallengeItem['type'];
  durationDays: number;
  startDate: string;
  category: string;
  dailyRequirements: string;
  reminderTime?: string;
  icon: string;
  color: string;
}): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  const durationDays = input.type === '7-day' ? 7 : input.type === '21-day' ? 21 : Math.max(1, Math.min(365, Math.round(input.durationDays)));
  const endDate = addDays(input.startDate, durationDays - 1);

  try {
    const ref = await addDoc(collection(db, CHALLENGES_COL), {
      userId: user.uid,
      name: input.name.trim().slice(0, 120),
      description: input.description.trim().slice(0, 600),
      type: input.type,
      durationDays,
      startDate: input.startDate,
      endDate,
      category: input.category.trim().slice(0, 50),
      dailyRequirements: input.dailyRequirements.trim().slice(0, 400),
      reminderTime: input.reminderTime || '',
      icon: input.icon || 'trophy',
      color: input.color || '#7c3aed',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, CHALLENGES_COL, user);
  }
}

export async function recordChallengeCheckIn(
  challengeId: string,
  input: { date: string; status: 'completed' | 'missed'; note?: string; proofUrl?: string }
) {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  const entryId = sanitizeId(`${user.uid}_${challengeId}_${input.date}`);
  const ref = doc(db, ENTRIES_COL, entryId);

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      throw new Error(`A check-in for ${input.date} is already recorded for this challenge.`);
    }
    const safeProof = sanitizeUrl(input.proofUrl);
    await setDoc(ref, {
      userId: user.uid,
      challengeId,
      date: input.date,
      status: input.status,
      note: (input.note || '').trim().slice(0, 500),
      proofUrl: safeProof || '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes('already recorded')) throw err;
    handleFirestoreError(err, OperationType.CREATE, `${ENTRIES_COL}/${entryId}`, user);
  }
}

export async function deleteChallenge(challengeId: string) {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  try {
    const entriesSnap = await getDocs(
      query(collection(db, ENTRIES_COL), where('userId', '==', user.uid), where('challengeId', '==', challengeId), limit(370))
    );
    const batch = writeBatch(db);
    entriesSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, CHALLENGES_COL, challengeId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${CHALLENGES_COL}/${challengeId}`, user);
  }
}
