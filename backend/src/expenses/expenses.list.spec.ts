import { Test } from '@nestjs/testing';
import { ExpensesService } from './expenses.service';
import { PrismaService } from '../prisma/prisma.service';
import { LedgerService } from '../ledger/ledger.service';

/** The list carries each expense's payment account; categories carry a usage count. */
describe('ExpensesService list extras', () => {
  const prisma = {
    expense: { findMany: jest.fn() },
    ledgerEntry: { findMany: jest.fn() },
    expenseCategory: { findMany: jest.fn() },
  };
  let service: ExpensesService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        ExpensesService,
        { provide: PrismaService, useValue: prisma },
        { provide: LedgerService, useValue: {} },
      ],
    }).compile();
    service = module.get(ExpensesService);
  });

  it('adds paymentAccountId from the ledger credit entries in one query', async () => {
    prisma.expense.findMany.mockResolvedValue([{ id: 1 }, { id: 2 }]);
    prisma.ledgerEntry.findMany.mockResolvedValue([{ sourceId: 1, accountId: 30 }]);
    const rows = await service.findAllExpenses({ where: {} });
    expect(rows).toEqual([
      { id: 1, paymentAccountId: 30 },
      { id: 2, paymentAccountId: null },
    ]);
    expect(prisma.ledgerEntry.findMany).toHaveBeenCalledTimes(1);
  });

  it('skips the ledger query for an empty period', async () => {
    prisma.expense.findMany.mockResolvedValue([]);
    expect(await service.findAllExpenses()).toEqual([]);
    expect(prisma.ledgerEntry.findMany).not.toHaveBeenCalled();
  });

  it('returns categories with expenseCount and no _count', async () => {
    prisma.expenseCategory.findMany.mockResolvedValue([{ id: 1, name: 'Fuel', _count: { expenses: 80 } }]);
    expect(await service.findAllCategories()).toEqual([{ id: 1, name: 'Fuel', expenseCount: 80 }]);
  });
});

describe('ExpensesService update payee', () => {
  const tx = {
    expense: { update: jest.fn() },
    recipient: { findFirst: jest.fn(), create: jest.fn() },
    ledgerEntry: { findFirst: jest.fn().mockResolvedValue({ accountId: 5 }) },
    ledgerAccount: { findFirst: jest.fn().mockResolvedValue({ id: 20 }) },
  };
  const prisma = { $transaction: jest.fn((cb: (t: typeof tx) => unknown) => cb(tx)) };
  const ledger = { deleteEntriesForSource: jest.fn(), recordDoubleEntry: jest.fn() };
  let service: ExpensesService;

  beforeEach(async () => {
    jest.clearAllMocks();
    tx.expense.update.mockResolvedValue({ id: 3, date: new Date(), amount: 10, description: null, category: { name: 'Fuel' } });
    const module = await Test.createTestingModule({
      providers: [
        ExpensesService,
        { provide: PrismaService, useValue: prisma },
        { provide: LedgerService, useValue: ledger },
      ],
    }).compile();
    service = module.get(ExpensesService);
  });

  const sentData = () => tx.expense.update.mock.calls[0][0].data;

  it('removes the payee when recipientId is null and no name is sent', async () => {
    await service.updateExpense(3, { amount: 10, recipientId: null }, 1);
    expect(sentData().recipient).toEqual({ disconnect: true });
  });

  it('keeps the payee when the field is not sent', async () => {
    await service.updateExpense(3, { amount: 10 }, 1);
    expect(sentData().recipient).toBeUndefined();
  });

  it('connects the payee found by name', async () => {
    tx.recipient.findFirst.mockResolvedValue({ id: 8 });
    await service.updateExpense(3, { recipientId: null, recipientName: 'Raju' }, 1);
    expect(sentData().recipient).toEqual({ connect: { id: 8 } });
  });
});
