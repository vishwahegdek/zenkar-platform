import { BadRequestException } from '@nestjs/common';
import { DeliveryStatus, OrderStatus, Prisma } from '@prisma/client';

/**
 * Order list "chip" filters, applied on the server so they work across all pages. [ORD-01]
 * Rules are identical to the web's former client-side filter in
 * frontend/src/pages/OrdersList.jsx (`filteredOrders`), so results don't change for users.
 */
export const ORDER_FILTERS = {
  Enquired: { status: OrderStatus.ENQUIRED },
  Confirmed: { status: OrderStatus.CONFIRMED },
  Production: { deliveryStatus: DeliveryStatus.IN_PRODUCTION },
  Ready: { deliveryStatus: DeliveryStatus.READY },
  Delivered: {
    OR: [
      {
        deliveryStatus: {
          in: [
            DeliveryStatus.FULLY_DELIVERED,
            DeliveryStatus.PARTIALLY_DELIVERED,
          ],
        },
      },
      { status: OrderStatus.DELIVERED },
    ],
  },
  Closed: { status: OrderStatus.CLOSED },
  Cancelled: { status: OrderStatus.CANCELLED },
} satisfies Record<string, Prisma.OrderWhereInput>;

export type OrderFilterKey = keyof typeof ORDER_FILTERS;

/** Chips shown per view (same lists as the web). */
export const FILTERS_BY_VIEW: Record<'active' | 'history', OrderFilterKey[]> = {
  active: ['Enquired', 'Confirmed', 'Production', 'Ready', 'Delivered'],
  history: ['Closed', 'Cancelled'],
};

/** Case-insensitive lookup. Empty / "All" → no filter. Unknown → 400. */
export function resolveOrderFilter(
  filter?: string | null,
): OrderFilterKey | null {
  const f = filter?.trim();
  if (!f || f.toLowerCase() === 'all') return null;
  const key = (Object.keys(ORDER_FILTERS) as OrderFilterKey[]).find(
    (k) => k.toLowerCase() === f.toLowerCase(),
  );
  if (!key) {
    throw new BadRequestException(
      `Unknown order filter "${filter}". Use one of: All, ${Object.keys(ORDER_FILTERS).join(', ')}`,
    );
  }
  return key;
}

/** Same predicate as ORDER_FILTERS, for counting grouped rows in memory. */
function matches(
  key: OrderFilterKey,
  o: { status: OrderStatus; deliveryStatus: DeliveryStatus | null },
): boolean {
  switch (key) {
    case 'Enquired':
      return o.status === OrderStatus.ENQUIRED;
    case 'Confirmed':
      return o.status === OrderStatus.CONFIRMED;
    case 'Production':
      return o.deliveryStatus === DeliveryStatus.IN_PRODUCTION;
    case 'Ready':
      return o.deliveryStatus === DeliveryStatus.READY;
    case 'Delivered':
      return (
        o.deliveryStatus === DeliveryStatus.FULLY_DELIVERED ||
        o.deliveryStatus === DeliveryStatus.PARTIALLY_DELIVERED ||
        o.status === OrderStatus.DELIVERED
      );
    case 'Closed':
      return o.status === OrderStatus.CLOSED;
    case 'Cancelled':
      return o.status === OrderStatus.CANCELLED;
  }
}

/** `{ All, <chip>: n, ... }` for the chips of the current view. */
export function countOrdersByFilter(
  groups: {
    status: OrderStatus;
    deliveryStatus: DeliveryStatus | null;
    count: number;
  }[],
  isHistory: boolean,
): Record<string, number> {
  const counts: Record<string, number> = {
    All: groups.reduce((sum, g) => sum + g.count, 0),
  };
  for (const key of FILTERS_BY_VIEW[isHistory ? 'history' : 'active']) {
    counts[key] = groups
      .filter((g) => matches(key, g))
      .reduce((sum, g) => sum + g.count, 0);
  }
  return counts;
}
