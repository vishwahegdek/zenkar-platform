import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { ItemStatus, Order, OrdersPage, OrderStatus, OrderView } from './types';

export const ordersKeys = {
  all: ['orders'] as const,
  list: (view: OrderView, filter: string, search: string) => ['orders', 'list', view, filter, search] as const,
  detail: (id: number | string) => ['orders', 'detail', String(id)] as const,
};

const PAGE_SIZE = 20;

/** Orders list with server-side chip filter + counts + outstanding total; pages of 20. */
export function useOrdersList(view: OrderView, filter: string, search: string) {
  return useInfiniteQuery({
    queryKey: ordersKeys.list(view, filter, search),
    queryFn: ({ pageParam, signal }) =>
      api.get<OrdersPage>('/orders', {
        params: { view, filter, search: search.trim() || null, page: pageParam, limit: PAGE_SIZE },
        signal,
      }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.meta.page < last.meta.totalPages ? last.meta.page + 1 : undefined),
  });
}

// ---------- Order details + changes ----------

export function useOrder(id: string) {
  return useQuery({
    queryKey: ordersKeys.detail(id),
    queryFn: ({ signal }) => api.get<Order>(`/orders/${encodeURIComponent(id)}`, { signal }),
  });
}

/** After any change: refresh this order and every orders list (counts, balances). */
function useInvalidateOrder(id: string) {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ordersKeys.detail(id) }),
      qc.invalidateQueries({ queryKey: ['orders', 'list'] }),
    ]);
}

export function useUpdateOrderStatus(id: string) {
  const invalidate = useInvalidateOrder(id);
  return useMutation({
    mutationFn: (status: OrderStatus) => api.patch<Order>(`/orders/${id}`, { status }),
    onSuccess: invalidate,
  });
}

export function useUpdateItemStatus(orderId: string) {
  const invalidate = useInvalidateOrder(orderId);
  return useMutation({
    mutationFn: ({ itemId, status }: { itemId: number; status: ItemStatus }) =>
      api.patch(`/orders/items/${itemId}/status`, { status }),
    onSuccess: invalidate,
  });
}

export type NewPayment = { amount: number; date: string; note?: string; accountId: number };

export function useAddPayment(orderId: string) {
  const invalidate = useInvalidateOrder(orderId);
  return useMutation({
    mutationFn: (p: NewPayment) => api.post(`/orders/${orderId}/payments`, p),
    onSuccess: invalidate,
  });
}

export function useUpdateDiscount(orderId: string) {
  const invalidate = useInvalidateOrder(orderId);
  return useMutation({
    mutationFn: (discount: number) => api.patch(`/orders/${orderId}`, { discount }),
    onSuccess: invalidate,
  });
}

/** Create an order (New order or Quick Sale). One Idempotency-Key per form: retries never duplicate. */
export function useCreateOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ body, idempotencyKey }: { body: Record<string, unknown>; idempotencyKey: string }) =>
      api.post<Order>('/orders', body, { headers: { 'Idempotency-Key': idempotencyKey } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['orders', 'list'] }),
  });
}

/** Edit an order (customer, dates, notes, and items only when they changed). Same endpoint as the web's Edit Order. */
export function useUpdateOrder(id: string) {
  const invalidate = useInvalidateOrder(id);
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => api.patch<Order>(`/orders/${id}`, body),
    onSuccess: invalidate,
  });
}

export type PaymentEdit = { id?: number; amount: number; date: string; note?: string; accountId: number };

/** Replace all of an order's payments (the web's "Manage Payments"); ledger rewritten server-side in one transaction. */
export function useSyncPayments(id: string) {
  const invalidate = useInvalidateOrder(id);
  return useMutation({
    mutationFn: (payments: PaymentEdit[]) => api.patch(`/orders/${id}/payments`, { payments }),
    onSuccess: invalidate,
  });
}
