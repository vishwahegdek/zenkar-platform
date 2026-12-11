import { Test, TestingModule } from '@nestjs/testing';
import { OrdersService } from './orders.service';
import { PrismaService } from '../prisma/prisma.service';
import { mockPrismaService } from '../prisma/prisma.service.mock';
import { ProductsService } from '../products/products.service';
import { CustomersService } from '../customers/customers.service';
import { AuditService } from '../audit/audit.service';
import { InventoryService } from '../inventory/inventory.service';
import { LedgerService } from '../ledger/ledger.service';

// The mock prisma client doubles as the transaction client: `$transaction(cb)` calls `cb(mockPrismaService)`.
const tx = mockPrismaService;

describe('OrdersService', () => {
  let service: OrdersService;

  const mockProductsService = {
    create: jest.fn(),
    findFirst: jest.fn(),
  };
  const mockCustomersService = {
    create: jest.fn(),
  };
  const mockAuditService = {
    log: jest.fn(),
  };
  const mockInventoryService = {
    adjustStock: jest.fn(),
  };
  const mockLedgerService = {
    getOrCreateAccountForEntity: jest.fn(),
    getSystemAccount: jest.fn(),
    recordDoubleEntry: jest.fn(),
    deleteEntriesForSource: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    // Supports both the interactive form ($transaction(cb)) and the array form ($transaction([...])).
    mockPrismaService.$transaction.mockImplementation(async (arg) =>
      typeof arg === 'function' ? arg(mockPrismaService) : Promise.all(arg),
    );
    mockPrismaService.payment.groupBy.mockResolvedValue([]);
    mockLedgerService.getOrCreateAccountForEntity.mockResolvedValue({
      id: 500,
    });
    mockLedgerService.getSystemAccount.mockImplementation(async (subType) => ({
      id: subType === 'CASH' ? 1 : 2,
    }));
    mockLedgerService.recordDoubleEntry.mockResolvedValue(null);
    mockLedgerService.deleteEntriesForSource.mockResolvedValue({ count: 0 });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrdersService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: ProductsService, useValue: mockProductsService },
        { provide: CustomersService, useValue: mockCustomersService },
        { provide: AuditService, useValue: mockAuditService },
        { provide: InventoryService, useValue: mockInventoryService },
        { provide: LedgerService, useValue: mockLedgerService },
      ],
    }).compile();

    service = module.get<OrdersService>(OrdersService);
  });

  describe('findAll', () => {
    it('should return an array of orders', async () => {
      const result = [
        {
          id: 1,
          orderNo: 'ORD-001',
          customer: { name: 'Test Customer' },
          items: [],
          totalAmount: 100,
          advanceAmount: 0,
        },
      ];
      mockPrismaService.order.findMany.mockResolvedValue(result);
      mockPrismaService.order.count.mockResolvedValue(1);
      mockPrismaService.order.groupBy.mockResolvedValue([
        { status: 'CONFIRMED', deliveryStatus: 'READY', _count: { _all: 1 } },
      ]);

      const expected = result.map((o) => ({
        ...o,
        remainingBalance: 100,
        paidAmount: 0,
        advanceAmount: 0,
        paymentStatus: 'UNPAID',
      }));
      expect(await service.findAll('')).toEqual(
        expect.objectContaining({ data: expected }),
      );
      expect(mockPrismaService.order.findMany).toHaveBeenCalled();
    });

    it('applies the chip filter on the server and returns chip counts [ORD-01]', async () => {
      mockPrismaService.order.findMany.mockResolvedValue([]);
      mockPrismaService.order.count.mockResolvedValue(0);
      mockPrismaService.order.groupBy.mockResolvedValue([
        { status: 'CONFIRMED', deliveryStatus: 'READY', _count: { _all: 4 } },
        { status: 'ENQUIRED', deliveryStatus: null, _count: { _all: 2 } },
      ]);

      const res = await service.findAll('active', 2, 20, 'ravi', 'ready');

      expect(mockPrismaService.order.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: [
              expect.objectContaining({
                isDeleted: false,
                // Name, phone or order number [O-9]
                OR: [
                  { customer: { name: { contains: 'ravi', mode: 'insensitive' } } },
                  { customer: { phone: { contains: 'ravi' } } },
                  { orderNo: { contains: 'ravi', mode: 'insensitive' } },
                ],
              }),
              { deliveryStatus: 'READY' },
            ],
          },
          skip: 20,
        }),
      );
      // Counts use view + search only, not the chip filter
      expect(mockPrismaService.order.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.not.objectContaining({ AND: expect.anything() }),
        }),
      );
      expect(res.meta).toEqual(
        expect.objectContaining({
          filter: 'Ready',
          counts: {
            All: 6,
            Enquired: 2,
            Confirmed: 4,
            Production: 0,
            Ready: 4,
            Delivered: 0,
          },
        }),
      );
    });
  });

  describe('payment status derived from the amounts [ORD-18]', () => {
    it.each([
      [{ totalAmount: 1000, discount: 0, payments: [] }, 'UNPAID'],
      [
        { totalAmount: 1000, discount: 0, payments: [{ amount: 300 }] },
        'PARTIALLY_PAID',
      ],
      [
        {
          totalAmount: 1000,
          discount: 0,
          payments: [{ amount: 600 }, { amount: 400 }],
        },
        'FULLY_PAID',
      ],
      [
        { totalAmount: 1000, discount: 700, payments: [{ amount: 300 }] },
        'FULLY_PAID',
      ], // closed with write-off
      [
        { totalAmount: 1000, discount: 0, payments: [{ amount: 1200 }] },
        'FULLY_PAID',
      ], // overpaid
      [{ totalAmount: 0, discount: 0, payments: [] }, 'UNPAID'],
    ])('%j -> %s', async (order, expected) => {
      // stored value is always UNPAID on real data; it must be ignored
      mockPrismaService.order.findFirst.mockResolvedValue({
        id: 1,
        paymentStatus: 'UNPAID',
        ...order,
      });
      expect((await service.findOne(1))?.paymentStatus).toBe(expected);
    });
  });

  describe('outstanding total [ORD-10]', () => {
    it('sums positive balances across all matching orders, ignoring overpaid ones', async () => {
      mockPrismaService.order.findMany
        .mockResolvedValueOnce([]) // the page of orders
        .mockResolvedValueOnce([
          { id: 1, totalAmount: 1000, discount: 0 }, // paid 300 -> owes 700
          { id: 2, totalAmount: 500, discount: 100 }, // paid 0   -> owes 400
          { id: 3, totalAmount: 200, discount: 0 }, // paid 250 -> overpaid, counts 0
        ]);
      mockPrismaService.order.count.mockResolvedValue(3);
      mockPrismaService.order.groupBy.mockResolvedValue([]);
      mockPrismaService.payment.groupBy.mockResolvedValue([
        { orderId: 1, _sum: { amount: 300 } },
        { orderId: 3, _sum: { amount: 250 } },
      ]);

      const res = await service.findAll('active', 1, 20);

      expect(res.meta.outstanding).toBe(1100);
      // payments are restricted to the same orders as the list
      expect(mockPrismaService.payment.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            order: {
              AND: [
                expect.objectContaining({ isDeleted: false }),
                { status: { not: 'ENQUIRED' } },
              ],
            },
          },
        }),
      );
    });
  });

  describe('create', () => {
    it('should create an order successfully', async () => {
      const dto = { customerId: 1, items: [], totalAmount: 100 };
      const createdOrder = { id: 1, ...dto, payments: [] };

      mockPrismaService.order.create.mockResolvedValue(createdOrder);
      mockPrismaService.order.findUnique.mockResolvedValue(createdOrder);

      expect(await service.create(dto as any)).toEqual(createdOrder);
    });

    it('should create a new customer if customerId is 0', async () => {
      const dto = { customerId: 0, contactId: 101, items: [] };
      const newCustomer = { id: 99, name: 'New User' };
      const createdOrder = { id: 2, customerId: 99, payments: [] };

      mockPrismaService.contact.findUnique.mockResolvedValue({
        id: 101,
        name: 'Contact Name',
        phone: '1234567890',
      });
      mockPrismaService.customer.create.mockResolvedValue(newCustomer);
      mockPrismaService.order.create.mockResolvedValue(createdOrder);
      mockPrismaService.order.findUnique.mockResolvedValue(createdOrder);

      expect(await service.create(dto as any)).toEqual(createdOrder);
      expect(mockPrismaService.customer.create).toHaveBeenCalledWith({
        data: {
          name: 'Contact Name',
          phone: '1234567890',
          contactId: 101,
          userId: undefined,
        },
      });
    });

    it('rejects an unknown product name with a clear 400 instead of crashing [BE-11]', async () => {
      mockPrismaService.product.findFirst.mockResolvedValue(null);

      await expect(
        service.create({
          customerId: 1,
          items: [{ productId: 0, productName: 'New Prod', unitPrice: 100 }],
        } as any),
      ).rejects.toThrow(
        'Product "New Prod" does not exist. Select it from the list or create it first.',
      );
      expect(mockPrismaService.product.create).not.toHaveBeenCalled();
      expect(mockPrismaService.order.create).not.toHaveBeenCalled();
    });

    it('uses the existing product when only a matching name is sent', async () => {
      const createdOrder = { id: 3, payments: [] };
      mockPrismaService.product.findFirst.mockResolvedValue({
        id: 88,
        name: 'Teak Door',
      });
      mockPrismaService.order.create.mockResolvedValue(createdOrder);
      mockPrismaService.order.findUnique.mockResolvedValue(createdOrder);

      await service.create({
        customerId: 1,
        items: [{ productName: 'teak door', unitPrice: 100, quantity: 1 }],
      } as any);

      expect(mockPrismaService.order.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            items: {
              create: [expect.objectContaining({ productId: 88 })],
            },
          }),
        }),
      );
    });

    it('records revenue and advance payment ledger entries inside the order transaction [BE-01]', async () => {
      const payment = {
        id: 77,
        date: new Date('2026-11-25'),
        amount: 300,
        accountId: null,
        note: null,
      };
      const createdOrder = {
        id: 4,
        customerId: 1,
        customer: { name: 'Ravi', contactId: null },
        status: 'CONFIRMED',
        orderDate: new Date('2026-11-25'),
        totalAmount: 1000,
        discount: 100,
        payments: [payment],
      };
      mockPrismaService.order.create.mockResolvedValue(createdOrder);
      mockPrismaService.order.findUnique.mockResolvedValue(createdOrder);

      await service.create({ customerId: 1, items: [] } as any);

      expect(mockLedgerService.deleteEntriesForSource).toHaveBeenCalledWith(
        'ORDER',
        4,
        tx,
      );
      expect(mockLedgerService.recordDoubleEntry).toHaveBeenCalledWith(
        expect.objectContaining({
          sourceType: 'ORDER',
          sourceId: 4,
          debitAccountId: 500, // customer
          creditAccountId: 2, // sales revenue
          amount: 900, // total - discount
        }),
        tx,
      );
      expect(mockLedgerService.recordDoubleEntry).toHaveBeenCalledWith(
        expect.objectContaining({
          sourceType: 'PAYMENT',
          sourceId: 77,
          debitAccountId: 1, // cash (no account chosen)
          creditAccountId: 500, // customer
          amount: 300,
        }),
        tx,
      );
    });

    it('does not record revenue for an ENQUIRED order', async () => {
      const createdOrder = {
        id: 5,
        customerId: 1,
        customer: { name: 'Ravi', contactId: null },
        status: 'ENQUIRED',
        orderDate: new Date(),
        totalAmount: 1000,
        discount: 0,
        payments: [],
      };
      mockPrismaService.order.create.mockResolvedValue(createdOrder);
      mockPrismaService.order.findUnique.mockResolvedValue(createdOrder);

      await service.create({
        customerId: 1,
        items: [],
        status: 'enquired',
      } as any);

      expect(mockLedgerService.recordDoubleEntry).not.toHaveBeenCalled();
    });

    it('fails the whole create when the ledger write fails, instead of silently drifting [BE-01]', async () => {
      const createdOrder = {
        id: 6,
        customerId: 1,
        customer: { name: 'Ravi', contactId: null },
        status: 'CONFIRMED',
        orderDate: new Date(),
        totalAmount: 1000,
        discount: 0,
        payments: [],
      };
      mockPrismaService.order.create.mockResolvedValue(createdOrder);
      mockPrismaService.order.findUnique.mockResolvedValue(createdOrder);
      mockLedgerService.recordDoubleEntry.mockRejectedValue(
        new Error('ledger down'),
      );

      await expect(
        service.create({ customerId: 1, items: [] } as any),
      ).rejects.toThrow('ledger down');
      expect(mockAuditService.log).not.toHaveBeenCalled();
    });

    it('creates a new quick-sale customer before (outside) the order transaction [BE-03]', async () => {
      const callOrder: string[] = [];
      mockCustomersService.create.mockImplementation(async () => {
        callOrder.push('customer');
        return { id: 42 };
      });
      mockPrismaService.$transaction.mockImplementation(async (cb) => {
        callOrder.push('transaction');
        return cb(mockPrismaService);
      });
      const createdOrder = { id: 7, customerId: 42, payments: [] };
      mockPrismaService.order.create.mockResolvedValue(createdOrder);
      mockPrismaService.order.findUnique.mockResolvedValue(createdOrder);

      await service.create(
        {
          isQuickSale: true,
          customerName: 'Suresh',
          customerPhone: '9876543210',
          items: [],
        } as any,
        1,
      );

      expect(callOrder).toEqual(['customer', 'transaction']);
      expect(mockPrismaService.order.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ customer: { connect: { id: 42 } } }),
        }),
      );
    });
  });

  describe('idempotent create [ORD-03]', () => {
    const dto = { customerId: 1, items: [] } as any;

    it('returns the existing order for a repeated key without creating anything', async () => {
      const existing = { id: 50, idempotencyKey: 'k-1', payments: [] };
      mockPrismaService.order.findUnique.mockResolvedValueOnce(existing);

      const res = await service.createIdempotent(dto, 1, ' k-1 ');

      expect(res).toBe(existing);
      expect(mockPrismaService.order.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { idempotencyKey: 'k-1' } }),
      );
      expect(mockPrismaService.$transaction).not.toHaveBeenCalled();
      expect(mockAuditService.log).not.toHaveBeenCalled();
    });

    it('stores the key on a new order', async () => {
      const created = { id: 51, payments: [] };
      mockPrismaService.order.findUnique
        .mockResolvedValueOnce(null) // key not seen yet
        .mockResolvedValue(created); // re-fetch inside the transaction
      mockPrismaService.order.create.mockResolvedValue(created);

      await service.createIdempotent(dto, 1, 'k-2');

      expect(mockPrismaService.order.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ idempotencyKey: 'k-2' }),
        }),
      );
    });

    it('without a key behaves exactly as before (no lookup, key stored as null)', async () => {
      const created = { id: 52, payments: [] };
      mockPrismaService.order.create.mockResolvedValue(created);
      mockPrismaService.order.findUnique.mockResolvedValue(created);

      await service.createIdempotent(dto, 1, undefined);

      expect(mockPrismaService.order.findUnique).not.toHaveBeenCalledWith(
        expect.objectContaining({
          where: { idempotencyKey: expect.anything() },
        }),
      );
      expect(mockPrismaService.order.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ idempotencyKey: null }),
        }),
      );
    });

    it('returns the first order when a same-instant duplicate hits the unique index', async () => {
      const { Prisma } = jest.requireActual('@prisma/client');
      const first = { id: 53, idempotencyKey: 'k-3' };
      mockPrismaService.order.findUnique
        .mockResolvedValueOnce(null) // check passes (race)
        .mockResolvedValueOnce(first); // lookup after the unique violation
      mockPrismaService.$transaction.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: 'test',
          meta: { target: ['idempotency_key'] },
        }),
      );

      expect(await service.createIdempotent(dto, 1, 'k-3')).toBe(first);
    });

    it('does not swallow other errors', async () => {
      mockPrismaService.order.findUnique.mockResolvedValueOnce(null);
      mockPrismaService.$transaction.mockRejectedValueOnce(
        new Error('db down'),
      );

      await expect(service.createIdempotent(dto, 1, 'k-4')).rejects.toThrow(
        'db down',
      );
    });

    it('rejects an absurdly long key', async () => {
      await expect(
        service.createIdempotent(dto, 1, 'x'.repeat(201)),
      ).rejects.toThrow('at most 200 characters');
    });
  });

  describe('findOne', () => {
    it('should return a single order', async () => {
      const order = {
        id: 1,
        orderNo: 'ORD-001',
        totalAmount: 100,
        advanceAmount: 0,
      };
      mockPrismaService.order.findFirst.mockResolvedValue(order);

      const expected = {
        ...order,
        remainingBalance: 100,
        paidAmount: 0,
        advanceAmount: 0,
        paymentStatus: 'UNPAID',
      };
      expect(await service.findOne(1)).toEqual(expected);
    });

    it('should return null if order not found', async () => {
      mockPrismaService.order.findFirst.mockResolvedValue(null);
      expect(await service.findOne(999)).toBeNull();
    });
  });

  describe('update', () => {
    it('should update order status and rewrite the ledger in the same transaction', async () => {
      const id = 1;
      const updatedOrder = { id, status: 'CONFIRMED' };

      mockPrismaService.order.update.mockResolvedValue(updatedOrder);
      mockPrismaService.order.findUnique.mockResolvedValue(updatedOrder);

      expect(await service.update(id, { status: 'confirmed' } as any)).toEqual(
        expect.objectContaining({ status: 'CONFIRMED' }),
      );
      expect(mockPrismaService.order.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id },
          data: expect.objectContaining({ status: 'CONFIRMED' }),
        }),
      );
      expect(mockLedgerService.deleteEntriesForSource).toHaveBeenCalledWith(
        'ORDER',
        id,
        tx,
      );
    });

    it.each(['CLOSED', 'closed'])(
      'writes off the remaining balance as discount when status is %s [ORD-15]',
      async (status) => {
        const id = 1;
        mockPrismaService.order.findUnique.mockResolvedValue({
          id,
          status: 'CLOSED',
          totalAmount: 1000,
          payments: [{ amount: 600 }],
        });
        mockPrismaService.order.update.mockResolvedValue({});
        mockPrismaService.orderItem.findMany.mockResolvedValue([]);

        await service.update(id, { status } as any);

        expect(mockPrismaService.order.update).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({ status: 'CLOSED', discount: 400 }),
          }),
        );
      },
    );
  });

  describe('editing items keeps their history [ORD-20]', () => {
    const id = 7;
    const line = (over: any = {}) => ({
      id: 11, orderId: id, productId: 1, productName: 'Door', quantity: 2, unitPrice: 100,
      lineTotal: 200, status: 'CONFIRMED', _count: { images: 0 }, ...over,
    });
    const send = (lines: any[]) => service.update(id, { items: lines } as any);
    const dto = (over: any = {}) => ({ id: 11, productId: 1, productName: 'Door', quantity: 2, unitPrice: 100, lineTotal: 200, ...over });

    beforeEach(() => {
      mockPrismaService.order.update.mockResolvedValue({});
      mockPrismaService.order.findUnique.mockResolvedValue({ id, items: [], payments: [] });
    });

    it('updates a sent line in place instead of deleting and recreating it', async () => {
      mockPrismaService.orderItem.findMany.mockResolvedValue([line({ status: 'DELIVERED' })]);
      await send([dto({ unitPrice: 120, lineTotal: 240 })]);
      expect(mockPrismaService.orderItem.deleteMany).not.toHaveBeenCalled();
      expect(mockPrismaService.orderItem.create).not.toHaveBeenCalled();
      const call = mockPrismaService.orderItem.update.mock.calls[0][0];
      expect(call.where).toEqual({ id: 11 });
      expect(call.data).toEqual(expect.objectContaining({ unitPrice: 120 }));
      expect(call.data.status).toBeUndefined(); // delivery status is kept
      expect(mockInventoryService.adjustStock).not.toHaveBeenCalled();
    });

    it('adds lines without an id as new Confirmed lines and removes lines left out', async () => {
      mockPrismaService.orderItem.findMany.mockResolvedValue([line(), line({ id: 12, productName: 'Frame' })]);
      await send([dto(), dto({ id: undefined, productId: 2, productName: 'Window' })]);
      expect(mockPrismaService.orderItem.deleteMany).toHaveBeenCalledWith({ where: { orderId: id, id: { notIn: [11] } } });
      expect(mockPrismaService.orderItem.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ orderId: id, productId: 2, status: 'CONFIRMED' }),
      });
    });

    it('refuses to remove a delivered line', async () => {
      mockPrismaService.orderItem.findMany.mockResolvedValue([line(), line({ id: 12, productName: 'Frame', status: 'DELIVERED' })]);
      await expect(send([dto()])).rejects.toThrow(/"Frame" is already delivered/);
      expect(mockPrismaService.orderItem.deleteMany).not.toHaveBeenCalled();
    });

    it('refuses to remove a line with photos', async () => {
      mockPrismaService.orderItem.findMany.mockResolvedValue([line(), line({ id: 12, productName: 'Frame', _count: { images: 2 } })]);
      await expect(send([dto()])).rejects.toThrow(/"Frame" has photos/);
    });

    it('moves stock by the difference when a delivered quantity changes', async () => {
      mockPrismaService.orderItem.findMany.mockResolvedValue([line({ status: 'DELIVERED', quantity: 5 })]);
      await send([dto({ quantity: 3 })]);
      expect(mockInventoryService.adjustStock).toHaveBeenCalledWith(1, 2, 'ADJUSTMENT', id, expect.any(String), tx);
    });

    it('returns the old product and takes the new one when a delivered line changes product', async () => {
      mockPrismaService.orderItem.findMany.mockResolvedValue([line({ status: 'DELIVERED', quantity: 2 })]);
      await send([dto({ productId: 3, productName: 'Shutter', quantity: 2 })]);
      expect(mockInventoryService.adjustStock).toHaveBeenCalledWith(1, 2, 'ADJUSTMENT', id, expect.any(String), tx);
      expect(mockInventoryService.adjustStock).toHaveBeenCalledWith(3, -2, 'SALE', id, expect.any(String), tx);
    });

    it('does not touch stock for undelivered lines', async () => {
      mockPrismaService.orderItem.findMany.mockResolvedValue([line({ quantity: 5 })]);
      await send([dto({ quantity: 1, productId: 3 })]);
      expect(mockInventoryService.adjustStock).not.toHaveBeenCalled();
    });

    it('recalculates the delivery status after the edit', async () => {
      mockPrismaService.orderItem.findMany.mockResolvedValue([line({ status: 'DELIVERED' }), line({ id: 12 })]);
      await send([dto(), dto({ id: 12 })]);
      expect(mockPrismaService.order.update).toHaveBeenCalledWith({ where: { id }, data: { deliveryStatus: 'PARTIALLY_DELIVERED' } });
    });

    it('delivers lines added in the same save that marks the order Delivered', async () => {
      mockPrismaService.orderItem.findMany.mockResolvedValue([line()]);
      await service.update(id, { status: 'DELIVERED', items: [dto(), dto({ id: undefined, productId: 2 })] } as any);
      const createOrder = mockPrismaService.orderItem.create.mock.invocationCallOrder[0];
      const markAll = mockPrismaService.orderItem.updateMany.mock.invocationCallOrder[0];
      expect(createOrder).toBeLessThan(markAll);
    });
  });

  describe('addPayment', () => {
    const order = {
      id: 1,
      customerId: 9,
      customer: { name: 'Ravi', contactId: null },
    };

    it('should add a payment and its ledger entry in one transaction', async () => {
      const paymentData = {
        amount: 50,
        method: 'CASH',
        date: new Date(),
        note: 'Partial',
      };
      const createdPayment = {
        id: 101,
        orderId: 1,
        accountId: null,
        ...paymentData,
      };
      mockPrismaService.payment.create.mockResolvedValue(createdPayment);
      mockPrismaService.order.findUnique.mockResolvedValue(order);

      const result = await service.addPayment(
        1,
        paymentData.amount,
        paymentData.method,
        paymentData.date,
        paymentData.note,
      );

      expect(result).toEqual(createdPayment);
      expect(mockPrismaService.payment.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ orderId: 1, amount: 50 }),
      });
      expect(mockLedgerService.recordDoubleEntry).toHaveBeenCalledWith(
        expect.objectContaining({
          sourceType: 'PAYMENT',
          sourceId: 101,
          amount: 50,
        }),
        tx,
      );
    });

    it('rejects a payment for an order that does not exist', async () => {
      mockPrismaService.payment.create.mockResolvedValue({ id: 102 });
      mockPrismaService.order.findUnique.mockResolvedValue(null);

      await expect(
        service.addPayment(999, 50, 'CASH', new Date()),
      ).rejects.toThrow('Order #999 not found');
    });
  });
});
