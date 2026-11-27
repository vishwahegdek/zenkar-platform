import { OrdersService, paymentChanged } from './orders.service';

/** Only the person who recorded a payment (or the owner) may change or remove it. [A-5] */
describe('Order payments: who may change them', () => {
  const stored = [
    // Ganapati's payment (user 2), into his own bank account 340
    {
      id: 11,
      amount: 5000,
      date: new Date('2026-11-12T00:00:00Z'),
      note: 'advance',
      accountId: 340,
      createdById: 2,
      createdBy: { username: 'Ganapati' },
    },
    // Gayatri's payment (user 4), cash
    {
      id: 12,
      amount: 2000,
      date: new Date('2026-11-20T00:00:00Z'),
      note: null,
      accountId: 1,
      createdById: 4,
      createdBy: { username: 'Gayatri' },
    },
  ];

  const tx = {
    payment: {
      findMany: jest.fn(),
      deleteMany: jest.fn(),
      update: jest.fn(),
      create: jest.fn(),
    },
    user: { findUnique: jest.fn() },
    order: { findUnique: jest.fn().mockResolvedValue(null) },
  };
  const prisma = {
    $transaction: jest.fn((cb: (t: typeof tx) => unknown) => cb(tx)),
  };
  const ledger = { deleteEntriesForSource: jest.fn() };
  const audit = { log: jest.fn() };
  const service = new OrdersService(
    prisma as any,
    {} as any,
    {} as any,
    audit as any,
    {} as any,
    ledger as any,
  );

  const asUser = (id: number, role = 'member') =>
    tx.user.findUnique.mockResolvedValue({ id, role });
  const keep = (p: (typeof stored)[number]) => ({
    id: p.id,
    amount: p.amount,
    date: p.date.toISOString(),
    note: p.note ?? undefined,
    accountId: p.accountId,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    tx.payment.findMany.mockResolvedValue(stored);
  });

  it("lets Gayatri edit her own payment and leaves Ganapati's untouched", async () => {
    asUser(4);
    await service.syncPayments(
      1,
      [keep(stored[0]), { ...keep(stored[1]), amount: 2500 }],
      4,
    );
    expect(tx.payment.update).toHaveBeenCalledTimes(1);
    expect(tx.payment.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 12 } }),
    );
    expect(tx.payment.deleteMany).not.toHaveBeenCalled();
  });

  it("refuses to change someone else's payment", async () => {
    asUser(4);
    await expect(
      service.syncPayments(
        1,
        [{ ...keep(stored[0]), amount: 4000 }, keep(stored[1])],
        4,
      ),
    ).rejects.toThrow(
      'This payment was recorded by Ganapati. Only Ganapati or the owner can change it.',
    );
    expect(tx.payment.update).not.toHaveBeenCalled();
  });

  it("refuses to remove someone else's payment", async () => {
    asUser(4);
    await expect(service.syncPayments(1, [keep(stored[1])], 4)).rejects.toThrow(
      'recorded by Ganapati',
    );
    expect(tx.payment.deleteMany).not.toHaveBeenCalled();
  });

  it('lets a member add a new payment next to others', async () => {
    asUser(4);
    await service.syncPayments(
      1,
      [
        keep(stored[0]),
        keep(stored[1]),
        { amount: 100, date: '2026-11-27T00:00:00.000Z', accountId: 1 },
      ],
      4,
    );
    expect(tx.payment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ amount: 100, createdById: 4 }),
      }),
    );
  });

  it("lets the owner change and remove anyone's payment", async () => {
    asUser(3, 'owner');
    await service.syncPayments(1, [{ ...keep(stored[0]), amount: 4000 }], 3);
    expect(tx.payment.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 11 } }),
    );
    expect(tx.payment.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: [12] } },
    });
  });

  describe('paymentChanged', () => {
    const s = {
      amount: '5000.00',
      date: new Date('2026-11-12T00:00:00Z'),
      note: 'advance',
      accountId: 340,
    };
    it('is false when sent back untouched, even with the date a day off or as a string', () => {
      expect(
        paymentChanged(s, {
          amount: 5000,
          date: '2026-11-12',
          note: 'advance ',
          accountId: 340,
        }),
      ).toBe(false);
      expect(
        paymentChanged(s, {
          amount: 5000,
          date: '2026-11-12T18:30:00.000Z',
          note: 'advance',
          accountId: 340,
        }),
      ).toBe(false);
    });
    it('is false when a payment stored without an account comes back as Cash', () => {
      expect(
        paymentChanged(
          { ...s, accountId: null },
          { amount: 5000, date: '2026-11-12', note: 'advance', accountId: 1 },
        ),
      ).toBe(false);
    });
    it('is true for a different amount, account, note or a date moved by days', () => {
      expect(
        paymentChanged(s, {
          amount: 4999,
          date: '2026-11-12',
          note: 'advance',
          accountId: 340,
        }),
      ).toBe(true);
      expect(
        paymentChanged(s, {
          amount: 5000,
          date: '2026-11-12',
          note: 'advance',
          accountId: 1,
        }),
      ).toBe(true);
      expect(
        paymentChanged(s, {
          amount: 5000,
          date: '2026-11-12',
          note: '',
          accountId: 340,
        }),
      ).toBe(true);
      expect(
        paymentChanged(s, {
          amount: 5000,
          date: '2026-11-15',
          note: 'advance',
          accountId: 340,
        }),
      ).toBe(true);
    });
  });
});
