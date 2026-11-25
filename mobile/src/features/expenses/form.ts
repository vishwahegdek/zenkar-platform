import { ymdToApi } from '@/lib/dates';
import type { ExpenseBody } from './api';
import type { PickedPayee } from './types';

export type ExpenseFormValues = {
  amount: string;
  categoryId: number | null;
  accountId: number | null;
  payee: PickedPayee | null;
  description: string;
  date: string; // YYYY-MM-DD
};

export const parseAmount = (s: string) => Number(s.replace(/,/g, '')) || 0;

export function expenseErrors(v: ExpenseFormValues) {
  return { amount: parseAmount(v.amount) <= 0, category: v.categoryId === null, account: v.accountId === null };
}

/** Same fields the web's ExpenseForm sends. Description is always sent so an edit can clear it. */
export function toExpenseBody(v: ExpenseFormValues): ExpenseBody {
  return {
    amount: parseAmount(v.amount),
    categoryId: v.categoryId!,
    date: ymdToApi(v.date),
    description: v.description.trim(),
    recipientId: v.payee?.id ?? null,
    recipientName: v.payee?.name,
    contactId: v.payee?.contactId ?? null,
    paymentAccountId: v.accountId!,
  };
}
