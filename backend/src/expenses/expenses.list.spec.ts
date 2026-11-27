import { Test } from '@nestjs/testing';
import { ExpensesService } from './expenses.service';
import { PrismaService } from '../prisma/prisma.service';
import { LedgerService } from '../ledger/ledger.service';

/** The list carries each expense's payment account; categories carry a usage count. */
describe('ExpensesService list extras', () => {
  const prisma = {
    expense: { findMany: jest.fn() },
    ledgerEntry: { findMany: jest.fn() },
    ledgerAccount: { findMany: jest.fn() },
    user: { findUnique: jest.fn() },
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
    prisma.expense.findMany.mockResolvedValue([
      { id: 1, createdById: 2, createdBy: { username: 'Ganapati' } },
      { id: 2, createdById: 3, createdBy: { username: 'Gayatri' } },
    ]);
    prisma.ledgerEntry.findMany.mockResolvedValue([{ sourceId: 1, accountId: 30 }]);
    prisma.ledgerAccount.findMany.mockResolvedValue([
      { id: 30, name: 'Canara Current', subType: 'BANK', userId: 2, user: { username: 'Ganapati' } },
    ]);
    prisma.user.findUnique.mockResolvedValue({ id: 3, role: 'member' });
    const rows = await service.findAllExpenses({ where: {} }, 3);
    expect(rows).toEqual([
      {
        id: 1,
        createdById: 2,
        paymentAccountId: 30,
        // Gayatri sees Ganapati's account, with the owner added because the name doesn't say it [A-4]
        paymentAccount: { id: 30, name: 'Canara Current', label: 'Canara Current · Ganapati', subType: 'BANK', ownerId: 2, ownerName: 'Ganapati' },
        recordedBy: 'Ganapati',
        canEdit: false,
      },
      { id: 2, createdById: 3, paymentAccountId: null, paymentAccount: null, recordedBy: 'Gayatri', canEdit: true },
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
  const prisma = {
    $transaction: jest.fn((cb: (t: typeof tx) => unknown) => cb(tx)),
    expense: { findUnique: jest.fn().mockResolvedValue({ createdById: 1, createdBy: { username: 'Vishwa' } }) },
    user: { findUnique: jest.fn().mockResolvedValue({ id: 1, role: 'member' }) },
  };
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
