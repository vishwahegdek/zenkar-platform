import { useInfiniteQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { OrdersPage, OrderView } from './types';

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
