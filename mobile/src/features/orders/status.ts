import type { DeliveryStatus, ItemStatus, Order, OrderStatus, PaymentStatus } from './types';

// Labels and colours copied from the web (OrdersList.jsx / OrderDetails.jsx StatusBadge,
// ProductionPage.jsx) so the app reads the same. Tailwind shades → hex.
export type BadgeStyle = { label: string; bg: string; fg: string; border: string };

const blue = { bg: '#eff6ff', fg: '#1d4ed8', border: '#bfdbfe' };
const orange = { bg: '#fff7ed', fg: '#c2410c', border: '#fed7aa' };
const green = { bg: '#f0fdf4', fg: '#15803d', border: '#bbf7d0' };
const red = { bg: '#fef2f2', fg: '#b91c1c', border: '#fecaca' };
const gray = { bg: '#f3f4f6', fg: '#374151', border: '#e5e7eb' };
const purple = { bg: '#faf5ff', fg: '#7e22ce', border: '#f3e8ff' };
const yellow = { bg: '#fefce8', fg: '#a16207', border: '#fef08a' };
const cyan = { bg: '#ecfeff', fg: '#0e7490', border: '#cffafe' };

export const ORDER_STATUS: Record<OrderStatus, BadgeStyle> = {
  ENQUIRED: { label: 'Enquired', ...orange },
  CONFIRMED: { label: 'Confirmed', ...blue },
  DELIVERED: { label: 'Delivered', ...green },
  CLOSED: { label: 'Closed', ...gray },
  CANCELLED: { label: 'Cancelled', ...red },
};

export const DELIVERY_STATUS: Record<DeliveryStatus, BadgeStyle> = {
  CONFIRMED: { label: 'Queue', ...gray },
  IN_PRODUCTION: { label: 'In Prod', ...purple },
  READY: { label: 'Ready', ...yellow },
  PARTIALLY_DELIVERED: { label: 'Part. Del', ...cyan },
  FULLY_DELIVERED: { label: 'Delivered', ...green },
};

export const PAYMENT_STATUS: Record<PaymentStatus, BadgeStyle> = {
  UNPAID: { label: 'Unpaid', ...red },
  PARTIALLY_PAID: { label: 'Part Paid', ...orange },
  FULLY_PAID: { label: 'Paid', ...green },
};

export const ITEM_STATUS: Record<ItemStatus, BadgeStyle> = {
  CONFIRMED: { label: 'Confirmed', ...gray },
  IN_PRODUCTION: { label: 'In Production', ...blue },
  READY: { label: 'Ready', ...yellow },
  DELIVERED: { label: 'Delivered', ...green },
};

/**
 * The stored `paymentStatus` is never recalculated by the backend (every order stays UNPAID;
 * ORD-18), so derive it from the amounts, with the same rule as the backend's own
 * calculatePaymentStatusLogic: nothing owed → Paid; something paid → Part Paid; else Unpaid.
 */
export function derivePaymentStatus(order: Pick<Order, 'totalAmount' | 'paidAmount' | 'remainingBalance'>): PaymentStatus {
  const total = Number(order.totalAmount || 0);
  if (total > 0 && Number(order.remainingBalance) <= 0) return 'FULLY_PAID';
  if (Number(order.paidAmount || 0) > 0) return 'PARTIALLY_PAID';
  return 'UNPAID';
}
