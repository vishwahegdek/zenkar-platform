import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { Expense, ExpenseCategory } from './types';

export const expensesKeys = {
  all: ['expenses'] as const,
  list: (from: string, to: string) => ['expenses', 'list', from, to] as const,
  detail: (id: number | string) => ['expenses', 'detail', String(id)] as const,
  categories: ['expenses', 'categories'] as const,
};

/** Every expense in a period (the API doesn't page; a busy month is ~100 rows). Category and search filter on the phone. */
export function useExpenses(from: string, to: string) {
  return useQuery({
    queryKey: expensesKeys.list(from, to),
    queryFn: ({ signal }) => api.get<Expense[]>('/expenses', { params: { from, to }, signal }),
    placeholderData: keepPreviousData,
  });
}

export function useExpense(id: string) {
  return useQuery({
    queryKey: expensesKeys.detail(id),
    queryFn: ({ signal }) => api.get<Expense>(`/expenses/${encodeURIComponent(id)}`, { signal }),
  });
}

export function useExpenseCategories() {
  return useQuery({
    queryKey: expensesKeys.categories,
    queryFn: ({ signal }) => api.get<ExpenseCategory[]>('/expenses/categories', { signal }),
    staleTime: 10 * 60 * 1000,
  });
}

/** Body for POST/PATCH /expenses, the same fields the web's ExpenseForm sends. */
export type ExpenseBody = {
  amount: number;
  categoryId: number;
  date: string;
  description?: string;
  recipientId: number | null;
  recipientName?: string;
  contactId: number | null;
  paymentAccountId: number;
};

/** Any change refreshes every list, the edited expense and the category counts. */
function useInvalidateExpenses() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: expensesKeys.all });
}

/** One Idempotency-Key per form: a retry or double tap never saves twice (EXP-04). */
export function useCreateExpense() {
  const invalidate = useInvalidateExpenses();
  return useMutation({
    mutationFn: ({ body, idempotencyKey }: { body: ExpenseBody; idempotencyKey: string }) =>
      api.post<Expense>('/expenses', body, { headers: { 'Idempotency-Key': idempotencyKey } }),
    onSuccess: invalidate,
  });
}

export function useUpdateExpense(id: string) {
  const invalidate = useInvalidateExpenses();
  return useMutation({
    mutationFn: (body: ExpenseBody) => api.patch<Expense>(`/expenses/${id}`, body),
    onSuccess: invalidate,
  });
}

export function useDeleteExpense(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.delete(`/expenses/${id}`),
    onSuccess: async () => {
      qc.removeQueries({ queryKey: expensesKeys.detail(id) });
      await qc.invalidateQueries({ queryKey: expensesKeys.all });
    },
  });
}

export function useCreateCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => api.post<ExpenseCategory>('/expenses/categories', { name }),
    onSuccess: () => qc.invalidateQueries({ queryKey: expensesKeys.categories }),
  });
}
