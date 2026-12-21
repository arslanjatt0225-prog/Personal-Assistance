import mongoose from 'mongoose';
import type { Request, Response } from 'express';
import { getOwnerKey } from '../middleware/accessControl.ts';
import { supportsTransactions } from '../config/database.ts';
import {
  ExpenseModel,
  IncomeModel,
  PayableModel,
  PaymentTransactionModel,
  ReceivableModel,
  SavingsGoalModel,
  SavingsTransactionModel,
  UserSettingModel,
} from '../models/index.ts';
import { computeMoneyStatus, computeMoneySummary, roundCurrency, summarizeFinance, todayInTimezone } from '../utils/businessLogic.ts';
import {
  AppError,
  assertValidObjectId,
  financeCreateSchema,
  moneyCreateSchema,
  moneyPaymentSchema,
  parseBody,
  savingsGoalCreateSchema,
  savingsTxSchema,
} from '../utils/validation.ts';

async function getOwnerTimezone(ownerKey: string): Promise<string> {
  const s = await UserSettingModel.findOne({ key: ownerKey }).select('timezone').lean();
  return s?.timezone || 'Asia/Karachi';
}

// ---------- RECEIVABLES & PAYABLES + PAYMENT TRANSACTIONS ----------
export async function listMoneyRecords(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const tz = await getOwnerTimezone(ownerKey);
  const today = todayInTimezone(tz);
  const [receivables, payables, payments] = await Promise.all([
    ReceivableModel.find({ ownerKey }).sort({ dueDate: 1 }),
    PayableModel.find({ ownerKey }).sort({ dueDate: 1 }),
    PaymentTransactionModel.find({ ownerKey }).sort({ date: -1, createdAt: -1 }),
  ]);

  const payMap = new Map<string, Array<Record<string, unknown>>>();
  for (const p of payments) {
    const obj = p.toJSON() as Record<string, unknown> & { recordId: unknown };
    const key = String(obj.recordId);
    const list = payMap.get(key) || [];
    list.push({ ...obj, recordId: key });
    payMap.set(key, list);
  }

  const enrich = (doc: { toJSON: () => unknown }, direction: 'receivable' | 'payable') => {
    const obj = doc.toJSON() as { id: string; originalAmount: number; dueDate: string };
    const recPayments = payMap.get(obj.id) || [];
    const paidAmount = roundCurrency(recPayments.reduce((s, p) => s + Number(p.amount || 0), 0));
    const { remainingAmount, status } = computeMoneyStatus(obj.originalAmount, paidAmount, obj.dueDate, today);
    return { ...obj, direction, paidAmount, remainingAmount, status, payments: recPayments };
  };

  const items = [
    ...receivables.map((r) => enrich(r, 'receivable')),
    ...payables.map((p) => enrich(p, 'payable')),
  ];

  res.json({
    success: true,
    data: {
      items,
      summary: computeMoneySummary(items),
    },
  });
}

export async function createMoneyRecord(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const data = parseBody(moneyCreateSchema, req.body);
  const Model = data.direction === 'receivable' ? ReceivableModel : PayableModel;

  if (data.idempotencyKey) {
    const existing = await Model.findOne({ ownerKey, idempotencyKey: data.idempotencyKey });
    if (existing) {
      const tz = await getOwnerTimezone(ownerKey);
      const obj = existing.toJSON() as { originalAmount: number; paidAmount: number; dueDate: string };
      const { remainingAmount, status } = computeMoneyStatus(obj.originalAmount, obj.paidAmount || 0, obj.dueDate, todayInTimezone(tz));
      res.status(200).json({ success: true, data: { ...obj, direction: data.direction, remainingAmount, status, payments: [] } });
      return;
    }
  }

  const created = await Model.create({
    ownerKey,
    personName: data.personName,
    phone: data.phone,
    originalAmount: data.originalAmount,
    paidAmount: 0,
    remainingAmount: data.originalAmount,
    reason: data.reason,
    transactionDate: data.transactionDate,
    dueDate: data.dueDate,
    notes: data.notes,
    idempotencyKey: data.idempotencyKey,
  });

  const tz = await getOwnerTimezone(ownerKey);
  const { remainingAmount, status } = computeMoneyStatus(data.originalAmount, 0, data.dueDate, todayInTimezone(tz));
  res.status(201).json({
    success: true,
    data: { ...created.toJSON(), direction: data.direction, paidAmount: 0, remainingAmount, status, payments: [] },
  });
}

export async function addMoneyPayment(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const recordId = assertValidObjectId(String(req.params.id), 'record ID');
  const data = parseBody(moneyPaymentSchema, req.body);
  const tz = await getOwnerTimezone(ownerKey);
  const today = todayInTimezone(tz);

  const useTx = await supportsTransactions();
  const run = async (session: mongoose.ClientSession | null) => {
    let direction: 'receivable' | 'payable' = 'receivable';
    let parent = await ReceivableModel.findOne({ _id: recordId, ownerKey }).session(session);
    if (!parent) {
      parent = await PayableModel.findOne({ _id: recordId, ownerKey }).session(session);
      direction = 'payable';
    }
    if (!parent) throw new AppError(404, 'Money record not found.', 'NOT_FOUND');

    if (data.idempotencyKey) {
      const dup = await PaymentTransactionModel.findOne({ recordId: parent._id, ownerKey, idempotencyKey: data.idempotencyKey }).session(session);
      if (dup) {
        const allPayments = await PaymentTransactionModel.find({ recordId: parent._id, ownerKey }).sort({ date: -1 }).session(session);
        const paidAmount = roundCurrency(allPayments.reduce((s, p) => s + p.amount, 0));
        const { remainingAmount, status } = computeMoneyStatus(parent.originalAmount, paidAmount, parent.dueDate, today);
        return {
          status: 200,
          data: { ...parent.toJSON(), direction, paidAmount, remainingAmount, status, payments: allPayments.map((p) => p.toJSON()) },
        };
      }
    }

    const existingPayments = await PaymentTransactionModel.find({ recordId: parent._id, ownerKey }).session(session);
    const alreadyPaid = roundCurrency(existingPayments.reduce((s, p) => s + p.amount, 0));
    const remainingBefore = roundCurrency(Math.max(0, parent.originalAmount - alreadyPaid));

    if (data.amount > remainingBefore + 0.001) {
      throw new AppError(400, `Payment exceeds remaining balance (${remainingBefore}).`, 'OVERPAYMENT_BLOCKED');
    }

    await PaymentTransactionModel.create(
      [
        {
          ownerKey,
          recordId: parent._id,
          direction,
          amount: data.amount,
          date: data.date,
          method: data.method,
          note: data.note,
          idempotencyKey: data.idempotencyKey,
        },
      ],
      session ? { session } : undefined
    );

    const nextPaid = roundCurrency(alreadyPaid + data.amount);
    const { remainingAmount, status } = computeMoneyStatus(parent.originalAmount, nextPaid, parent.dueDate, today);
    parent.paidAmount = nextPaid;
    parent.remainingAmount = remainingAmount;
    await parent.save(session ? { session } : undefined);

    const updatedPayments = await PaymentTransactionModel.find({ recordId: parent._id, ownerKey }).sort({ date: -1 }).session(session);
    return {
      status: 201,
      data: {
        ...parent.toJSON(),
        direction,
        paidAmount: nextPaid,
        remainingAmount,
        status,
        payments: updatedPayments.map((p) => p.toJSON()),
      },
    };
  };

  if (useTx) {
    const session = await mongoose.startSession();
    try {
      let result: { status: number; data: unknown } | null = null;
      await session.withTransaction(async () => {
        result = await run(session);
      });
      res.status(result!.status).json({ success: true, data: result!.data });
    } finally {
      await session.endSession();
    }
  } else {
    const result = await run(null);
    res.status(result.status).json({ success: true, data: result.data });
  }
}

export async function deleteMoneyRecord(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const id = assertValidObjectId(String(req.params.id), 'record ID');
  const delRec = await ReceivableModel.findOneAndDelete({ _id: id, ownerKey });
  const delPay = delRec ? null : await PayableModel.findOneAndDelete({ _id: id, ownerKey });
  if (!delRec && !delPay) throw new AppError(404, 'Money record not found.', 'NOT_FOUND');
  await PaymentTransactionModel.deleteMany({ recordId: id, ownerKey });
  res.json({ success: true, data: { deletedId: id } });
}

// ---------- INCOME & EXPENSES ----------
export async function listFinance(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const typeFilter = typeof req.query.type === 'string' ? req.query.type : undefined;
  const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
  const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
  const category = typeof req.query.category === 'string' ? req.query.category : undefined;

  const filter: Record<string, unknown> = { ownerKey };
  if (category) filter.category = category;
  if (startDate || endDate) {
    const range: Record<string, string> = {};
    if (startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) range.$gte = startDate;
    if (endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate)) range.$lte = endDate;
    if (Object.keys(range).length > 0) filter.date = range;
  }

  const [incomes, expenses] = await Promise.all([
    typeFilter === 'expense' ? Promise.resolve([]) : IncomeModel.find(filter).sort({ date: -1, createdAt: -1 }),
    typeFilter === 'income' ? Promise.resolve([]) : ExpenseModel.find(filter).sort({ date: -1, createdAt: -1 }),
  ]);

  const items = [
    ...incomes.map((i) => ({ ...(i.toJSON() as Record<string, unknown>), type: 'income' as const })),
    ...expenses.map((e) => ({ ...(e.toJSON() as Record<string, unknown>), type: 'expense' as const })),
  ].sort((a, b) => String((b as { date?: string }).date || '').localeCompare(String((a as { date?: string }).date || '')));

  res.json({
    success: true,
    data: {
      items,
      summary: summarizeFinance(items as Array<{ type: 'income' | 'expense'; category: string; amount: number }>),
    },
  });
}

export async function createFinanceEntry(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const data = parseBody(financeCreateSchema, req.body);
  const Model = data.type === 'income' ? IncomeModel : ExpenseModel;
  const created = await Model.create({
    ownerKey,
    amount: data.amount,
    category: data.category,
    description: data.description,
    date: data.date,
    paymentMethod: data.paymentMethod,
    attachmentRef: data.attachmentRef,
  });
  res.status(201).json({ success: true, data: { ...created.toJSON(), type: data.type } });
}

export async function deleteFinanceEntry(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const id = assertValidObjectId(String(req.params.id), 'transaction ID');
  const delInc = await IncomeModel.findOneAndDelete({ _id: id, ownerKey });
  const delExp = delInc ? null : await ExpenseModel.findOneAndDelete({ _id: id, ownerKey });
  if (!delInc && !delExp) throw new AppError(404, 'Transaction not found.', 'NOT_FOUND');
  res.json({ success: true, data: { deletedId: id } });
}

// ---------- SAVINGS GOALS & TRANSACTIONS ----------
export async function listSavingsGoals(_req: Request, res: Response) {
  const ownerKey = getOwnerKey(_req);
  const [goals, txs] = await Promise.all([
    SavingsGoalModel.find({ ownerKey }).sort({ createdAt: -1 }),
    SavingsTransactionModel.find({ ownerKey }).sort({ date: -1, createdAt: -1 }),
  ]);

  const txMap = new Map<string, Array<Record<string, unknown>>>();
  for (const tx of txs) {
    const obj = tx.toJSON() as Record<string, unknown> & { goalId: unknown };
    const key = String(obj.goalId);
    const list = txMap.get(key) || [];
    list.push({ ...obj, goalId: key });
    txMap.set(key, list);
  }

  const items = goals.map((g) => {
    const obj = g.toJSON() as { id: string; targetAmount: number };
    const goalTxs = txMap.get(obj.id) || [];
    const currentAmount = Math.max(
      0,
      roundCurrency(goalTxs.reduce((s, t) => (t.type === 'deposit' ? s + Number(t.amount || 0) : s - Number(t.amount || 0)), 0))
    );
    const remainingAmount = roundCurrency(Math.max(0, obj.targetAmount - currentAmount));
    const progressPercent = obj.targetAmount > 0 ? Math.min(100, Math.round((currentAmount / obj.targetAmount) * 100)) : 0;
    return {
      ...obj,
      currentAmount,
      remainingAmount,
      progressPercent,
      isCompleted: currentAmount >= obj.targetAmount,
      transactions: goalTxs,
    };
  });

  res.json({
    success: true,
    data: {
      items,
      summary: {
        goalCount: items.length,
        totalSaved: roundCurrency(items.reduce((s, g) => s + g.currentAmount, 0)),
        totalTarget: roundCurrency(items.reduce((s, g) => s + g.targetAmount, 0)),
      },
    },
  });
}

export async function createSavingsGoal(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const data = parseBody(savingsGoalCreateSchema, req.body);
  const created = await SavingsGoalModel.create({ ownerKey, ...data, currentAmount: 0 });
  res.status(201).json({
    success: true,
    data: {
      ...created.toJSON(),
      currentAmount: 0,
      remainingAmount: data.targetAmount,
      progressPercent: 0,
      isCompleted: false,
      transactions: [],
    },
  });
}

export async function addSavingsTransaction(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const goalId = assertValidObjectId(String(req.params.id), 'savings goal ID');
  const data = parseBody(savingsTxSchema, req.body);

  const useTx = await supportsTransactions();
  const run = async (session: mongoose.ClientSession | null) => {
    const goal = await SavingsGoalModel.findOne({ _id: goalId, ownerKey }).session(session);
    if (!goal) throw new AppError(404, 'Savings goal not found.', 'NOT_FOUND');

    const existingTxs = await SavingsTransactionModel.find({ goalId: goal._id, ownerKey }).session(session);
    const current = Math.max(
      0,
      roundCurrency(existingTxs.reduce((s, t) => (t.type === 'deposit' ? s + t.amount : s - t.amount), 0))
    );

    if (data.type === 'withdrawal' && data.amount > current + 0.001) {
      throw new AppError(400, `Insufficient savings balance (${current}) for withdrawal.`, 'INSUFFICIENT_BALANCE');
    }

    await SavingsTransactionModel.create(
      [
        {
          ownerKey,
          goalId: goal._id,
          type: data.type,
          amount: data.amount,
          date: data.date,
          note: data.note,
        },
      ],
      session ? { session } : undefined
    );

    const nextAmount = roundCurrency(data.type === 'deposit' ? current + data.amount : current - data.amount);
    goal.currentAmount = nextAmount;
    await goal.save(session ? { session } : undefined);

    const updatedTxs = await SavingsTransactionModel.find({ goalId: goal._id, ownerKey }).sort({ date: -1 }).session(session);
    const remainingAmount = roundCurrency(Math.max(0, goal.targetAmount - nextAmount));
    const progressPercent = goal.targetAmount > 0 ? Math.min(100, Math.round((nextAmount / goal.targetAmount) * 100)) : 0;

    return {
      ...goal.toJSON(),
      currentAmount: nextAmount,
      remainingAmount,
      progressPercent,
      isCompleted: nextAmount >= goal.targetAmount,
      transactions: updatedTxs.map((t) => t.toJSON()),
    };
  };

  if (useTx) {
    const session = await mongoose.startSession();
    try {
      let result: unknown;
      await session.withTransaction(async () => {
        result = await run(session);
      });
      res.status(201).json({ success: true, data: result });
    } finally {
      await session.endSession();
    }
  } else {
    const result = await run(null);
    res.status(201).json({ success: true, data: result });
  }
}

export async function deleteSavingsGoal(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const id = assertValidObjectId(String(req.params.id), 'savings goal ID');
  const deleted = await SavingsGoalModel.findOneAndDelete({ _id: id, ownerKey });
  if (!deleted) throw new AppError(404, 'Savings goal not found.', 'NOT_FOUND');
  await SavingsTransactionModel.deleteMany({ goalId: id, ownerKey });
  res.json({ success: true, data: { deletedId: id } });
}
