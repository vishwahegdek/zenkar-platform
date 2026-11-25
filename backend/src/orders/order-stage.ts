import { DeliveryStatus, OrderStatus } from '@prisma/client';

/**
 * One status per order for clients (the Android app), derived from the two stored fields:
 * the manual order `status` and the item-driven `deliveryStatus`. [ORD-06]
 * Decided 2026-11-25: these 8 stages, in this order.
 */
export const ORDER_STAGES = [
  { key: 'ENQUIRY', label: 'Enquiry' },
  { key: 'CONFIRMED', label: 'Confirmed' },
  { key: 'IN_PRODUCTION', label: 'In production' },
  { key: 'READY', label: 'Ready' },
  { key: 'PART_DELIVERED', label: 'Part delivered' },
  { key: 'DELIVERED', label: 'Delivered' },
  { key: 'CLOSED', label: 'Closed' },
  { key: 'CANCELLED', label: 'Cancelled' },
] as const;

export type OrderStageKey = (typeof ORDER_STAGES)[number]['key'];

type StageInput = {
  status: OrderStatus | string;
  deliveryStatus?: DeliveryStatus | string | null;
};

export function deriveOrderStage(order: StageInput): OrderStageKey {
  const s = String(order.status).toUpperCase();
  const d = order.deliveryStatus ? String(order.deliveryStatus) : null;

  if (s === OrderStatus.CANCELLED) return 'CANCELLED';
  if (s === OrderStatus.CLOSED) return 'CLOSED';
  if (s === OrderStatus.ENQUIRED) return 'ENQUIRY';
  if (s === OrderStatus.DELIVERED || d === DeliveryStatus.FULLY_DELIVERED)
    return 'DELIVERED';
  if (d === DeliveryStatus.PARTIALLY_DELIVERED) return 'PART_DELIVERED';
  if (d === DeliveryStatus.READY) return 'READY';
  if (d === DeliveryStatus.IN_PRODUCTION) return 'IN_PRODUCTION';
  return 'CONFIRMED';
}

/**
 * Manual order-status changes a client should OFFER for an order. [ORD-04]
 * Decided 2026-11-25: guide in the app now, enforce on the server later (so the web,
 * which allows any change today, keeps working exactly as before).
 * Closed is final (closing writes off the balance in the books); Cancelled can be reopened.
 */
const ALLOWED_STATUS_CHANGES: Record<OrderStatus, OrderStatus[]> = {
  ENQUIRED: [OrderStatus.CONFIRMED, OrderStatus.CANCELLED],
  CONFIRMED: [
    OrderStatus.DELIVERED,
    OrderStatus.CANCELLED,
    OrderStatus.ENQUIRED,
  ],
  DELIVERED: [OrderStatus.CLOSED],
  CANCELLED: [OrderStatus.ENQUIRED],
  CLOSED: [],
};

export function allowedStatusChanges(
  status: OrderStatus | string,
): OrderStatus[] {
  const s = String(status).toUpperCase() as OrderStatus;
  return [...(ALLOWED_STATUS_CHANGES[s] ?? [])];
}
