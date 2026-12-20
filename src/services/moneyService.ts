import {
  addDoc,
  collection,
  deleteDoc,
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
import type { FinanceTxItem, MoneyPayment, MoneyRecordItem, MoneySummary } from '../lib/types.ts';
import { computeMoneySummary, enrichMoneyRecord, roundCurrency, tsToIso } from './firestoreHelpers.ts';

const RECEIVABLES_COL = 'receivables';
const PAYABLES_COL = 'payables';
const PAYMENTS_COL = 'paymentTransactions';
const INCOME_COL = 'income';
const EXPENSES_COL = 'expenses';

function colFor(direction: 'receivable' | 'payable') {
  return direction === 'receivable' ? RECEIVABLES_COL : PAYABLES_COL;
}

export async function listMoneyRecords(
  uid: string,
  direction: 'receivable' | 'payable',
  today: string
): Promise<{ items: MoneyRecordItem[]; summary: MoneySummary }> {
  try {
    const [recSnap, paySnap, txSnap] = await Promise.all([
      getDocs(query(collection(db, RECEIVABLES_COL), where('userId', '==', uid), limit(250))),
      getDocs(query(collection(db, PAYABLES_COL), where('userId', '==', uid), limit(250))),
      getDocs(query(collection(db, PAYMENTS_COL), where('userId', '==', uid), limit(600))),
    ]);

    const payments: MoneyPayment[] = txSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        recordId: String(data.recordId || ''),
        amount: Number(data.amount || 0),
        date: String(data.date || ''),
        method: String(data.method || 'Cash'),
        note: data.note ? String(data.note) : undefined,
        createdAt: tsToIso(data.createdAt),
      };
    });

    const mapRaw = (d: { id: string; data: () => Record<string, unknown> }, dir: 'receivable' | 'payable') => {
      const data = d.data();
      return enrichMoneyRecord(
        {
          id: d.id,
          direction: dir,
          personName: String(data.personName || ''),
          phone: data.phone ? String(data.phone) : undefined,
          originalAmount: Number(data.originalAmount || 0),
          reason: String(data.reason || ''),
          transactionDate: String(data.transactionDate || ''),
          dueDate: String(data.dueDate || ''),
          notes: data.notes ? String(data.notes) : undefined,
        },
        payments,
        today
      );
    };

    const allReceivables = recSnap.docs.map((d) => mapRaw(d, 'receivable'));
    const allPayables = paySnap.docs.map((d) => mapRaw(d, 'payable'));
    const all = [...allReceivables, ...allPayables];
    const items = (direction === 'receivable' ? allReceivables : allPayables).sort((a, b) =>
      a.dueDate.localeCompare(b.dueDate)
    );

    return { items, summary: computeMoneySummary(all) };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, colFor(direction), auth.currentUser);
  }
}

export async function createMoneyRecord(input: {
  direction: 'receivable' | 'payable';
  personName: string;
  phone?: string;
  originalAmount: number;
  reason: string;
  transactionDate: string;
  dueDate: string;
  notes?: string;
}): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  const amount = roundCurrency(Number(input.originalAmount));
  if (!(amount > 0)) throw new Error('Amount must be greater than zero.');

  try {
    const ref = await addDoc(collection(db, colFor(input.direction)), {
      userId: user.uid,
      personName: input.personName.trim().slice(0, 100),
      phone: (input.phone || '').trim().slice(0, 30),
      originalAmount: amount,
      paidAmount: 0,
      remainingAmount: amount,
      status: 'unpaid',
      reason: input.reason.trim().slice(0, 200),
      transactionDate: input.transactionDate,
      dueDate: input.dueDate,
      notes: (input.notes || '').trim().slice(0, 500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, colFor(input.direction), user);
  }
}

export async function recordMoneyPayment(
  recordId: string,
  direction: 'receivable' | 'payable',
  input: { amount: number; date: string; method: string; note?: string },
  today: string
) {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  const amount = roundCurrency(Number(input.amount));
  if (!(amount > 0)) throw new Error('Payment amount must be greater than zero.');

  const parentCol = colFor(direction);
  const parentRef = doc(db, parentCol, recordId);

  try {
    // Query existing payments before transaction so remaining balance check is exact
    const existingTxSnap = await getDocs(
      query(collection(db, PAYMENTS_COL), where('userId', '==', user.uid), where('recordId', '==', recordId), limit(200))
    );
    const alreadyPaid = roundCurrency(existingTxSnap.docs.reduce((s, d) => s + Number(d.data().amount || 0), 0));

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(parentRef);
      if (!snap.exists()) throw new Error('Record not found.');
      const data = snap.data();
      const originalAmount = roundCurrency(Number(data.originalAmount || 0));
      const currentRemaining = roundCurrency(Math.max(0, originalAmount - alreadyPaid));
      if (amount > currentRemaining + 0.001) {
        throw new Error(`Payment (${amount}) exceeds remaining balance (${currentRemaining}).`);
      }

      const nextPaid = roundCurrency(alreadyPaid + amount);
      const nextRemaining = roundCurrency(Math.max(0, originalAmount - nextPaid));
      const dueDate = String(data.dueDate || '');
      const status =
        nextRemaining <= 0 ? 'fully_paid' : dueDate < today ? 'overdue' : nextPaid > 0 ? 'partially_paid' : 'unpaid';

      // Append immutable payment transaction
      const txRef = doc(collection(db, PAYMENTS_COL));
      tx.set(txRef, {
        userId: user.uid,
        recordId,
        direction,
        amount,
        date: input.date,
        method: input.method.trim().slice(0, 40) || 'Cash',
        note: (input.note || '').trim().slice(0, 300),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Update parent summary fields while preserving originalAmount & createdAt
      tx.update(parentRef, {
        paidAmount: nextPaid,
        remainingAmount: nextRemaining,
        status,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && (err.message.includes('exceeds remaining') || err.message.includes('not found'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `${parentCol}/${recordId}`, user);
  }
}

export async function deleteMoneyRecord(recordId: string, direction: 'receivable' | 'payable') {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  try {
    const txSnap = await getDocs(
      query(collection(db, PAYMENTS_COL), where('userId', '==', user.uid), where('recordId', '==', recordId), limit(200))
    );
    const batch = writeBatch(db);
    txSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, colFor(direction), recordId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${colFor(direction)}/${recordId}`, user);
  }
}

export async function listFinanceEntries(uid: string): Promise<{
  items: FinanceTxItem[];
  summary: {
    totalIncome: number;
    totalExpenses: number;
    netBalance: number;
    byCategory: Record<string, number>;
    monthly: Array<{ month: string; income: number; expense: number }>;
  };
}> {
  try {
    const [incSnap, expSnap] = await Promise.all([
      getDocs(query(collection(db, INCOME_COL), where('userId', '==', uid), limit(300))),
      getDocs(query(collection(db, EXPENSES_COL), where('userId', '==', uid), limit(300))),
    ]);

    const mapEntry = (d: { id: string; data: () => Record<string, unknown> }, type: 'income' | 'expense'): FinanceTxItem => {
      const data = d.data();
      return {
        id: d.id,
        type,
        amount: Number(data.amount || 0),
        category: String(data.category || 'Other'),
        description: String(data.description || ''),
        date: String(data.date || ''),
        paymentMethod: String(data.paymentMethod || 'Cash'),
        attachmentRef: data.attachmentRef ? String(data.attachmentRef) : undefined,
      };
    };

    const incomes = incSnap.docs.map((d) => mapEntry(d, 'income'));
    const expenses = expSnap.docs.map((d) => mapEntry(d, 'expense'));
    const items = [...incomes, ...expenses].sort((a, b) => b.date.localeCompare(a.date));

    const totalIncome = roundCurrency(incomes.reduce((s, e) => s + e.amount, 0));
    const totalExpenses = roundCurrency(expenses.reduce((s, e) => s + e.amount, 0));
    const byCategory: Record<string, number> = {};
    const monthMap = new Map<string, { month: string; income: number; expense: number }>();

    for (const e of items) {
      if (e.type === 'expense') {
        byCategory[e.category] = roundCurrency((byCategory[e.category] || 0) + e.amount);
      }
      const m = e.date.slice(0, 7);
      const cur = monthMap.get(m) || { month: m, income: 0, expense: 0 };
      if (e.type === 'income') cur.income = roundCurrency(cur.income + e.amount);
      else cur.expense = roundCurrency(cur.expense + e.amount);
      monthMap.set(m, cur);
    }

    return {
      items,
      summary: {
        totalIncome,
        totalExpenses,
        netBalance: roundCurrency(totalIncome - totalExpenses),
        byCategory,
        monthly: [...monthMap.values()].sort((a, b) => a.month.localeCompare(b.month)),
      },
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, INCOME_COL, auth.currentUser);
  }
}

export async function createFinanceEntry(input: Omit<FinanceTxItem, 'id'>): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  const amount = roundCurrency(Number(input.amount));
  if (!(amount > 0)) throw new Error('Amount must be greater than zero.');
  const col = input.type === 'income' ? INCOME_COL : EXPENSES_COL;

  try {
    const ref = await addDoc(collection(db, col), {
      userId: user.uid,
      amount,
      category: input.category.trim().slice(0, 50),
      description: input.description.trim().slice(0, 240),
      date: input.date,
      paymentMethod: input.paymentMethod.trim().slice(0, 40) || 'Cash',
      attachmentRef: (input.attachmentRef || '').trim().slice(0, 500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, col, user);
  }
}

export async function deleteFinanceEntry(id: string, type: 'income' | 'expense') {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  const col = type === 'income' ? INCOME_COL : EXPENSES_COL;
  try {
    await deleteDoc(doc(db, col, id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${col}/${id}`, user);
  }
}
