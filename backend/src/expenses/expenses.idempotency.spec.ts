import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { ExpensesService } from './expenses.service';
import { ExpensesController } from './expenses.controller';
import { PrismaService } from '../prisma/prisma.service';
import { LedgerService } from '../ledger/ledger.service';

/**
 * Duplicate protection for POST /expenses [EXP-04], payee resolution inside the save
 * transaction, and the creator id reaching the service [EXP-03].
 */
describe('ExpensesService idempotent create', () => {
  let service: ExpensesService;

  const created = {
    id: 9,
    date: new Date('2026-11-25T00:00:00.000Z'),
    amount: new Prisma.Decimal(300),
    description: 'Tea',
    category: { name: 'Food' },
  };

  const tx = {
    expense: { create: jest.fn() },
    recipient: { findFirst: jest.fn(), create: jest.fn() },
    ledgerAccount: { findFirst: jest.fn(), create: jest.fn() },
  };
  const prisma = {
    expense: { findUnique: jest.fn() },
    $transaction: jest.fn((cb: (t: typeof tx) => unknown) => cb(tx)),
  };
  const ledger = {
    recordDoubleEntry: jest.fn(),
    deleteEntriesForSource: jest.fn(),
    getSystemAccount: jest.fn().mockResolvedValue({ id: 1 }),
  };

  const dto = { amount: 300, categoryId: 2, description: 'Tea', recipientName: 'Raju' };

  beforeEach(async () => {
    jest.clearAllMocks();
    tx.expense.create.mockResolvedValue(created);
    tx.recipient.findFirst.mockResolvedValue(null);
    tx.recipient.create.mockResolvedValue({ id: 4 });
    tx.ledgerAccount.findFirst.mockResolvedValue({ id: 20 });
    prisma.expense.findUnique.mockResolvedValue(null);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ExpensesService,
        { provide: PrismaService, useValue: prisma },
        { provide: LedgerService, useValue: ledger },
      ],
    }).compile();
    service = module.get(ExpensesService);
  });

  it('returns the earlier expense for a repeated key without writing anything', async () => {
    prisma.expense.findUnique.mockResolvedValue({ ...created, id: 7 });
    const result = await service.createExpense(1, dto, 'key-1');
    expect(result.id).toBe(7);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.recipient.create).not.toHaveBeenCalled();
    expect(ledger.recordDoubleEntry).not.toHaveBeenCalled();
  });

  it('stores the key and creator, and creates the payee inside the transaction', async () => {
    await service.createExpense(1, dto, '  key-2 ');
    expect(tx.recipient.create).toHaveBeenCalled();
    expect(tx.expense.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ idempotencyKey: 'key-2', createdById: 1, recipientId: 4 }),
      }),
    );
    expect(ledger.recordDoubleEntry).toHaveBeenCalledTimes(1);
  });

  it('returns the winner when a same-instant duplicate hits the unique index', async () => {
    const unique = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: 'test',
      meta: { target: ['idempotency_key'] },
    });
    tx.expense.create.mockRejectedValue(unique);
    prisma.expense.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ ...created, id: 8 });
    const result = await service.createExpense(1, dto, 'key-3');
    expect(result.id).toBe(8);
  });

  it('works without a key, as the web sends today', async () => {
    await service.createExpense(1, dto);
    expect(prisma.expense.findUnique).not.toHaveBeenCalled();
    expect(tx.expense.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ idempotencyKey: null }) }),
    );
  });
});

describe('ExpensesController user id', () => {
  it('passes the logged-in user (req.user.userId) and the key to the service', async () => {
    const svc = { createExpense: jest.fn(), updateExpense: jest.fn(), removeExpense: jest.fn() };
    const module = await Test.createTestingModule({
      controllers: [ExpensesController],
      providers: [{ provide: ExpensesService, useValue: svc }],
    }).compile();
    const controller = module.get(ExpensesController);
    const req = { user: { userId: 3, username: 'owner' } };
    await controller.create(req, { amount: 1, categoryId: 1 }, 'k');
    expect(svc.createExpense).toHaveBeenCalledWith(3, { amount: 1, categoryId: 1 }, 'k');
    await controller.update('5', {}, req);
    expect(svc.updateExpense).toHaveBeenCalledWith(5, {}, 3);
  });
});
