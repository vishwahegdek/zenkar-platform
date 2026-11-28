import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { DeliveryStatus, OrderStatus } from './types';

export type DueBucket = 'due' | 'onDelivery';
export type DueOrder = {
  id: number;
  orderNo: string | null;
  orderDate: string;
  dueDate: string | null;
  status: OrderStatus;
  deliveryStatus: DeliveryStatus | null;
  total: number;
  paid: number;
  balance: number;
  bucket: DueBucket;
};
export type DueCustomer = {
  customerId: number | null;
  name: string;
  phone: string | null;
  address: string | null;
  due: number;
  onDelivery: number;
  orders: DueOrder[];
};
export type Dues = { totals: { due: number; onDelivery: number }; customers: DueCustomer[] };

/** Who owes me money (O-1): GET /orders/dues. Part of the orders cache, so any order change refreshes it. */
export function useDues() {
  return useQuery({
    queryKey: ['orders', 'dues'],
    queryFn: ({ signal }) => api.get<Dues>('/orders/dues', { signal }),
  });
}
