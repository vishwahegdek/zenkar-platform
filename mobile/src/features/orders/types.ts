import type { AccountView } from '@/features/accounts/types';
// Shapes returned by the backend's /orders endpoints (only the fields the app uses).

export type OrderStatus = 'ENQUIRED' | 'CONFIRMED' | 'DELIVERED' | 'CLOSED' | 'CANCELLED';
export type DeliveryStatus = 'CONFIRMED' | 'IN_PRODUCTION' | 'READY' | 'PARTIALLY_DELIVERED' | 'FULLY_DELIVERED';
export type PaymentStatus = 'UNPAID' | 'PARTIALLY_PAID' | 'FULLY_PAID';
export type ItemStatus = 'CONFIRMED' | 'IN_PRODUCTION' | 'READY' | 'DELIVERED';

/** Decimal columns come back from Prisma as strings. */
export type Money = number | string;

export type OrderCustomer = {
  id: number;
  name: string;
  phone?: string | null;
  address?: string | null;
  contactId?: number | null;
};

export type OrderItem = {
  id: number;
  productId: number | null;
  productName: string;
  description?: string | null;
  quantity: Money;
  unitPrice: Money;
  lineTotal: Money;
  status: ItemStatus;
  estimateData?: Record<string, unknown> | null;
  savedEstimateId?: number | null;
  product?: { id: number; name: string; category?: { name: string } | null } | null;
};

export type Payment = {
  id: number;
  amount: Money;
  date: string;
  note?: string | null;
  method?: string | null;
  accountId?: number | null;
  /** Who recorded it, the account with its owner, and whether I may change it [A-4, A-5] */
  recordedBy?: string | null;
  account?: AccountView | null;
  canEdit?: boolean;
};

export type Order = {
  id: number;
  orderNo?: string | null;
  orderDate: string;
  dueDate?: string | null;
  createdAt: string;
  status: OrderStatus;
  deliveryStatus?: DeliveryStatus | null;
  paymentStatus?: PaymentStatus | null;
  isQuickSale: boolean;
  totalAmount: Money;
  discount?: Money | null;
  notes?: string | null;
  customer?: OrderCustomer | null;
  items?: OrderItem[];
  payments?: Payment[];
  // Added by the API (calculateOrderTotals)
  paidAmount: number;
  remainingBalance: number;
};

export type OrderView = 'active' | 'history';

export const ORDER_FILTERS: Record<OrderView, string[]> = {
  active: ['All', 'Enquired', 'Confirmed', 'Production', 'Ready', 'Delivered'],
  history: ['All', 'Closed', 'Cancelled'],
};

export type OrdersPage = {
  data: Order[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    filter?: string;
    counts?: Record<string, number>;
    outstanding?: number;
  };
};
