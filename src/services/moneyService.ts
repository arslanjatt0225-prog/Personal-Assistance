import { apiRequest } from '../lib/api.ts';
import type { FinanceTxItem, MoneyRecordItem, MoneySummary } from '../lib/types.ts';

export async function listMoneyRecords(
  _uid: string,
  direction: 'receivable' | 'payable',
  _today: string
): Promise<{ items: MoneyRecordItem[]; summary: MoneySummary }> {
  const data = await apiRequest<{ items: MoneyRecordItem[]; summary: MoneySummary }>('/money');
  return {
    items: (data.items || []).filter((i) => i.direction === direction),
    summary: data.summary,
  };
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
  const created = await apiRequest<MoneyRecordItem>('/money', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return created.id;
}

export async function recordMoneyPayment(
  recordId: string,
  _direction: 'receivable' | 'payable',
  input: { amount: number; date: string; method: string; note?: string },
  _today?: string
) {
  return apiRequest<MoneyRecordItem>(`/money/${encodeURIComponent(recordId)}/payments`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function deleteMoneyRecord(recordId: string, _direction?: 'receivable' | 'payable') {
  return apiRequest<{ deletedId: string }>(`/money/${encodeURIComponent(recordId)}`, {
    method: 'DELETE',
  });
}

export async function listFinanceEntries(_uid?: string): Promise<{
  items: FinanceTxItem[];
  summary: {
    totalIncome: number;
    totalExpenses: number;
    netBalance: number;
    byCategory: Record<string, number>;
    monthly: Array<{ month: string; income: number; expense: number }>;
  };
}> {
  return apiRequest('/finance');
}

export async function createFinanceEntry(input: Omit<FinanceTxItem, 'id'>): Promise<string> {
  const created = await apiRequest<FinanceTxItem>('/finance', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return created.id;
}

export async function deleteFinanceEntry(id: string, _type?: 'income' | 'expense') {
  return apiRequest<{ deletedId: string }>(`/finance/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
