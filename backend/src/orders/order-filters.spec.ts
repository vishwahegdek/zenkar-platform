import { BadRequestException } from '@nestjs/common';
import { DeliveryStatus, OrderStatus } from '@prisma/client';
import {
  ORDER_FILTERS,
  countOrdersByFilter,
  resolveOrderFilter,
} from './order-filters';

describe('order filters [ORD-01]', () => {
  describe('resolveOrderFilter', () => {
    it.each([undefined, null, '', 'All', 'all', ' ALL '])(
      'treats %p as no filter',
      (f) => {
        expect(resolveOrderFilter(f as any)).toBeNull();
      },
    );

    it('is case-insensitive', () => {
      expect(resolveOrderFilter('ready')).toBe('Ready');
      expect(resolveOrderFilter('PRODUCTION')).toBe('Production');
    });

    it('rejects unknown filters with 400', () => {
      expect(() => resolveOrderFilter('Shipped')).toThrow(BadRequestException);
    });
  });

  it('Delivered matches either delivery status or the legacy DELIVERED order status', () => {
    expect(ORDER_FILTERS.Delivered).toEqual({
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
    });
  });

  describe('countOrdersByFilter', () => {
    const groups = [
      {
        status: OrderStatus.ENQUIRED,
        deliveryStatus: DeliveryStatus.CONFIRMED,
        count: 2,
      },
      {
        status: OrderStatus.CONFIRMED,
        deliveryStatus: DeliveryStatus.IN_PRODUCTION,
        count: 3,
      },
      {
        status: OrderStatus.CONFIRMED,
        deliveryStatus: DeliveryStatus.READY,
        count: 1,
      },
      {
        status: OrderStatus.DELIVERED,
        deliveryStatus: null,
        count: 4,
      },
      {
        status: OrderStatus.CONFIRMED,
        deliveryStatus: DeliveryStatus.PARTIALLY_DELIVERED,
        count: 5,
      },
    ];

    it('counts each active chip; an order can count under more than one chip', () => {
      expect(countOrdersByFilter(groups, false)).toEqual({
        All: 15,
        Enquired: 2,
        Confirmed: 9, // 3 + 1 + 5
        Production: 3,
        Ready: 1,
        Delivered: 9, // 4 (status) + 5 (partial)
      });
    });

    it('counts history chips', () => {
      expect(
        countOrdersByFilter(
          [
            {
              status: OrderStatus.CLOSED,
              deliveryStatus: DeliveryStatus.FULLY_DELIVERED,
              count: 7,
            },
            {
              status: OrderStatus.CANCELLED,
              deliveryStatus: null,
              count: 2,
            },
          ],
          true,
        ),
      ).toEqual({ All: 9, Closed: 7, Cancelled: 2 });
    });
  });
});
