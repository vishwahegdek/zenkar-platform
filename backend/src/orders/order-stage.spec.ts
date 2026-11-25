import { allowedStatusChanges, deriveOrderStage } from './order-stage';

describe('order stage [ORD-06]', () => {
  it.each([
    [{ status: 'CANCELLED', deliveryStatus: 'IN_PRODUCTION' }, 'CANCELLED'],
    [{ status: 'CLOSED', deliveryStatus: 'FULLY_DELIVERED' }, 'CLOSED'],
    [{ status: 'ENQUIRED', deliveryStatus: 'CONFIRMED' }, 'ENQUIRY'],
    [{ status: 'DELIVERED', deliveryStatus: null }, 'DELIVERED'],
    [{ status: 'CONFIRMED', deliveryStatus: 'FULLY_DELIVERED' }, 'DELIVERED'],
    [
      { status: 'CONFIRMED', deliveryStatus: 'PARTIALLY_DELIVERED' },
      'PART_DELIVERED',
    ],
    [{ status: 'CONFIRMED', deliveryStatus: 'READY' }, 'READY'],
    [{ status: 'CONFIRMED', deliveryStatus: 'IN_PRODUCTION' }, 'IN_PRODUCTION'],
    [{ status: 'CONFIRMED', deliveryStatus: 'CONFIRMED' }, 'CONFIRMED'],
    [{ status: 'CONFIRMED', deliveryStatus: null }, 'CONFIRMED'],
    [{ status: 'confirmed', deliveryStatus: 'READY' }, 'READY'], // case-insensitive status
  ])('%j -> %s', (order, stage) => {
    expect(deriveOrderStage(order as any)).toBe(stage);
  });
});

describe('allowed manual status changes [ORD-04]', () => {
  it.each([
    ['ENQUIRED', ['CONFIRMED', 'CANCELLED']],
    ['CONFIRMED', ['DELIVERED', 'CANCELLED', 'ENQUIRED']],
    ['DELIVERED', ['CLOSED']],
    ['CANCELLED', ['ENQUIRED']], // reopen allowed
    ['CLOSED', []], // final: closing wrote off the balance
  ])('%s -> %j', (status, allowed) => {
    expect(allowedStatusChanges(status)).toEqual(allowed);
  });

  it('returns a copy, not the shared rules array', () => {
    allowedStatusChanges('ENQUIRED').push('CLOSED' as any);
    expect(allowedStatusChanges('ENQUIRED')).toEqual([
      'CONFIRMED',
      'CANCELLED',
    ]);
  });
});
