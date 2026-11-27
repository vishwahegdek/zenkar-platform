import type { AccountView } from '@/features/accounts/types';
export type ExpenseCategory = { id: number; name: string; expenseCount?: number };

export type Recipient = { id: number; name: string; contactId?: number | null };

/** As served by GET /expenses (list) and GET /expenses/:id. Amounts are Prisma decimals (strings). */
export type Expense = {
  id: number;
  amount: string | number;
  date: string; // date-only, UTC midnight
  description: string | null;
  categoryId: number;
  category?: ExpenseCategory | null;
  recipientId: number | null;
  recipient?: Recipient | null;
  paymentAccountId?: number | null;
  /** The account with its owner, who recorded it, and whether I may change it [A-4, A-5] */
  paymentAccount?: AccountView | null;
  recordedBy?: string | null;
  canEdit?: boolean;
  createdAt: string;
  updatedAt: string;
};

/** A payee chosen in the form: a saved payee, a phone contact, or a new typed name. */
export type PickedPayee = { id: number | null; name: string; contactId: number | null };

/** Category names in the data can carry stray spaces ("Wood "). */
export const categoryName = (c?: { name: string } | null) => c?.name.trim() ?? '';

export const amountOf = (e: Pick<Expense, 'amount'>) => Number(e.amount) || 0;
