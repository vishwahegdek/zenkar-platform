import { OrdersService } from './orders.service';

/** Who owes me money (O-1): which orders count, and how they group and sort. */
describe('OrdersService.findDues', () => {
  const d = (s: string) => new Date(s);
  const ravi = { id: 1, name: 'Ravi', phone: '98450', address: 'Sirsi' };
  const geeta = { id: 2, name: 'Geeta ', phone: null, address: null };
  const order = (id: number, extra: any) => ({
    id, orderNo: `ORD-${id}`, orderDate: d('2026-11-01'), dueDate: null, status: 'CONFIRMED', deliveryStatus: 'CONFIRMED',
    totalAmount: 1000, discount: 0, isQuickSale: false, customer: ravi, ...extra,
  });
  const prisma = {
    order: { findMany: jest.fn() },
    payment: { groupBy: jest.fn() },
  };
  const service = new OrdersService(prisma as any, {} as any, {} as any, {} as any, {} as any, {} as any);

  it('splits delivered (due now) from not delivered (on delivery), biggest first', async () => {
    prisma.order.findMany.mockResolvedValue([
      order(1, { status: 'DELIVERED', deliveryStatus: 'FULLY_DELIVERED', totalAmount: 5000 }), // due 3000
      order(2, { deliveryStatus: 'IN_PRODUCTION', totalAmount: 2000 }),                        // on delivery 2000
      order(3, { deliveryStatus: 'PARTIALLY_DELIVERED', totalAmount: 800, customer: geeta }),  // due 800
      order(4, { status: 'DELIVERED', totalAmount: 1000, discount: 100 }),                     // fully paid: 900 paid
      order(5, { totalAmount: 1000.4 }),                                                       // 0.40 left: ignored
      order(6, { customer: null, isQuickSale: true, deliveryStatus: 'FULLY_DELIVERED', totalAmount: 300 }),
    ]);
    prisma.payment.groupBy.mockResolvedValue([
      { orderId: 1, _sum: { amount: 2000 } },
      { orderId: 4, _sum: { amount: 900 } },
      { orderId: 5, _sum: { amount: 1000 } },
    ]);
    const res = await service.findDues();

    // Enquiries, cancelled and closed orders are not even fetched
    expect(prisma.order.findMany.mock.calls[0][0].where).toEqual({
      isDeleted: false,
      status: { notIn: ['ENQUIRED', 'CANCELLED', 'CLOSED'] },
    });
    expect(res.totals).toEqual({ due: 4100, onDelivery: 2000 });
    expect(res.customers.map((c) => [c.name, c.due, c.onDelivery])).toEqual([
      ['Ravi', 3000, 2000],
      ['Geeta', 800, 0],
      ['Walk-In', 300, 0],
    ]);
    expect(res.customers[0].orders.map((o) => [o.id, o.balance, o.bucket])).toEqual([
      [1, 3000, 'due'],
      [2, 2000, 'onDelivery'],
    ]);
  });

  it('returns empty totals when nobody owes anything', async () => {
    prisma.order.findMany.mockResolvedValue([]);
    prisma.payment.groupBy.mockResolvedValue([]);
    expect(await service.findDues()).toEqual({ totals: { due: 0, onDelivery: 0 }, customers: [] });
  });
});
