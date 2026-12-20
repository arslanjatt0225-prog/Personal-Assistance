import {
  addDoc,
  collection,
  doc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase.ts';
import { OperationType, handleFirestoreError } from '../lib/firebaseErrors.ts';
import type { SavingsGoalItem } from '../lib/types.ts';
import { enrichSavingsGoal, roundCurrency, tsToIso } from './firestoreHelpers.ts';

const GOALS_COL = 'savingsGoals';
const TX_COL = 'savingsTransactions';

export async function listSavingsGoals(uid: string): Promise<{
  items: SavingsGoalItem[];
  summary: { totalSaved: number; totalTarget: number; goalCount: number; completedCount: number };
}> {
  try {
    const [goalsSnap, txSnap] = await Promise.all([
      getDocs(query(collection(db, GOALS_COL), where('userId', '==', uid), limit(100))),
      getDocs(query(collection(db, TX_COL), where('userId', '==', uid), limit(600))),
    ]);

    const txs: SavingsGoalItem['transactions'] = txSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        goalId: String(data.goalId || ''),
        type: data.type === 'withdrawal' ? 'withdrawal' : 'deposit',
        amount: Number(data.amount || 0),
        date: String(data.date || ''),
        note: data.note ? String(data.note) : undefined,
        createdAt: tsToIso(data.createdAt),
      };
    });

    const items = goalsSnap.docs
      .map((d) => {
        const data = d.data();
        return enrichSavingsGoal(
          {
            id: d.id,
            title: String(data.title || ''),
            targetAmount: Number(data.targetAmount || 0),
            startDate: String(data.startDate || ''),
            targetDate: String(data.targetDate || ''),
            description: String(data.description || ''),
            icon: String(data.icon || 'piggy-bank'),
            color: String(data.color || '#10b981'),
          },
          txs
        );
      })
      .sort((a, b) => Number(a.isCompleted) - Number(b.isCompleted) || a.targetDate.localeCompare(b.targetDate));

    return {
      items,
      summary: {
        totalSaved: roundCurrency(items.reduce((s, g) => s + g.currentAmount, 0)),
        totalTarget: roundCurrency(items.reduce((s, g) => s + g.targetAmount, 0)),
        goalCount: items.length,
        completedCount: items.filter((g) => g.isCompleted).length,
      },
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, GOALS_COL, auth.currentUser);
  }
}

export async function createSavingsGoal(input: {
  title: string;
  targetAmount: number;
  startDate: string;
  targetDate: string;
  description: string;
  icon: string;
  color: string;
}): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  const targetAmount = roundCurrency(Number(input.targetAmount));
  if (!(targetAmount > 0)) throw new Error('Target amount must be greater than zero.');

  try {
    const ref = await addDoc(collection(db, GOALS_COL), {
      userId: user.uid,
      title: input.title.trim().slice(0, 100),
      targetAmount,
      currentAmount: 0,
      startDate: input.startDate,
      targetDate: input.targetDate,
      description: input.description.trim().slice(0, 400),
      icon: input.icon || 'piggy-bank',
      color: input.color || '#10b981',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, GOALS_COL, user);
  }
}

export async function recordSavingsTransaction(
  goalId: string,
  input: { type: 'deposit' | 'withdrawal'; amount: number; date: string; note?: string }
) {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  const amount = roundCurrency(Number(input.amount));
  if (!(amount > 0)) throw new Error('Amount must be greater than zero.');

  const goalRef = doc(db, GOALS_COL, goalId);

  try {
    const existingTxSnap = await getDocs(
      query(collection(db, TX_COL), where('userId', '==', user.uid), where('goalId', '==', goalId), limit(300))
    );
    const currentBalance = roundCurrency(
      existingTxSnap.docs.reduce((s, d) => {
        const data = d.data();
        const a = Number(data.amount || 0);
        return data.type === 'withdrawal' ? s - a : s + a;
      }, 0)
    );

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(goalRef);
      if (!snap.exists()) throw new Error('Savings goal not found.');

      if (input.type === 'withdrawal' && amount > currentBalance + 0.001) {
        throw new Error(`Insufficient balance (${Math.max(0, currentBalance)}) for withdrawal.`);
      }

      const nextBalance = Math.max(
        0,
        roundCurrency(input.type === 'deposit' ? currentBalance + amount : currentBalance - amount)
      );

      const newTxRef = doc(collection(db, TX_COL));
      tx.set(newTxRef, {
        userId: user.uid,
        goalId,
        type: input.type,
        amount,
        date: input.date,
        note: (input.note || '').trim().slice(0, 300),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.update(goalRef, {
        currentAmount: nextBalance,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && (err.message.includes('Insufficient balance') || err.message.includes('not found'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `${GOALS_COL}/${goalId}`, user);
  }
}

export async function deleteSavingsGoal(goalId: string) {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  try {
    const txSnap = await getDocs(
      query(collection(db, TX_COL), where('userId', '==', user.uid), where('goalId', '==', goalId), limit(300))
    );
    const batch = writeBatch(db);
    txSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, GOALS_COL, goalId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${GOALS_COL}/${goalId}`, user);
  }
}
