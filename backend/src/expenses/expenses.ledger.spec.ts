import { Test, TestingModule } from '@nestjs/testing';
import { ExpensesService } from './expenses.service';
import { PrismaService } from '../prisma/prisma.service';
import { LedgerService } from '../ledger/ledger.service';

/**
 * Ledger guarantees for expenses [BE-12] [EXP-01]:
 * the expense and its ledger entry are written in one transaction, failures roll back,
 * and editing an expense keeps the account it was paid from.
 */
describe('ExpensesService ledger', () => {
  let service: ExpensesService;

  const expenseRow = {
    id: 5,
    date: new Date('2026-11-20'),
    amount: 750,
    description: 'Diesel',
    category: { name: 'Transport' },
  };

  const tx = {
    expense: {
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    ledgerAccount: {
      findFirst: jest.fn(),
      create: jest.fn(),
    },
    ledgerEntry: {
      findFirst: jest.fn(),
    },
  };
  const prisma = {
    ...tx,
    $transaction: jest.fn((cb: (t: typeof tx) => unknown) => cb(tx)),
    recipient: { findFirst: jest.fn(), create: jest.fn() },
  };
  const ledger = {
    recordDoubleEntry: jest.fn(),
    deleteEntriesForSource: jest.fn(),
    getSystemAccount: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    tx.expense.create.mockResolvedValue(expenseRow);
    tx.expense.update.mockResolvedValue(expenseRow);
    tx.expense.delete.mockResolvedValue(expenseRow);
    tx.ledgerAccount.findFirst.mockResolvedValue({ id: 30 }); // expense-category account
    ledger.getSystemAccount.mockResolvedValue({ id: 1 }); // cash
    ledger.recordDoubleEntry.mockResolvedValue(null);
    ledger.deleteEntriesForSource.mockResolvedValue({ count: 2 });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ExpensesService,
        { provide: PrismaService, useValue: prisma },
        { provide: LedgerService, useValue: ledger },
      ],
    }).compile();
    service = module.get(ExpensesService);
  });

  it('writes the expense and its ledger entry in one transaction', async () => {
    await service.createExpense(1, {
      amount: 750,
      categoryId: 2,
      paymentAccountId: 8,
    } as any);

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(ledger.recordDoubleEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceType: 'EXPENSE',
        sourceId: 5,
        debitAccountId: 30,
        creditAccountId: 8,
        amount: 750,
      }),
      tx,
    );
  });

  it('fails the create when the ledger write fails', async () => {
    ledger.recordDoubleEntry.mockRejectedValue(new Error('books closed'));

    await expect(
      service.createExpense(1, { amount: 750, categoryId: 2 } as any),
    ).rejects.toThrow('books closed');
  });

  it('keeps the original payment account when an edit does not send one [EXP-01]', async () => {
    tx.ledgerEntry.findFirst.mockResolvedValue({ accountId: 8 }); // was paid from bank #8

    await service.updateExpense(5, { description: 'Diesel (corrected)' }, 1);

    expect(ledger.deleteEntriesForSource).toHaveBeenCalledWith(
      'EXPENSE',
      5,
      tx,
    );
    expect(ledger.recordDoubleEntry).toHaveBeenCalledWith(
      expect.objectContaining({ creditAccountId: 8 }),
      tx,
    );
    expect(ledger.getSystemAccount).not.toHaveBeenCalled(); // did not fall back to Cash
  });

  it('uses the new payment account when an edit sends one', async () => {
    tx.ledgerEntry.findFirst.mockResolvedValue({ accountId: 8 });

    await service.updateExpense(5, { paymentAccountId: 9 }, 1);

    expect(ledger.recordDoubleEntry).toHaveBeenCalledWith(
      expect.objectContaining({ creditAccountId: 9 }),
      tx,
    );
  });

  it('does not delete the expense if its ledger entries cannot be removed', async () => {
    ledger.deleteEntriesForSource.mockRejectedValue(
      new Error('closed accounting period'),
    );

    await expect(service.removeExpense(5)).rejects.toThrow(
      'closed accounting period',
    );
    expect(tx.expense.delete).not.toHaveBeenCalled();
  });

  it('returns the payment account with findOne so edit forms can preload it [EXP-01]', async () => {
    (prisma as any).expense.findUnique = jest.fn().mockResolvedValue({ id: 5 });
    tx.ledgerEntry.findFirst.mockResolvedValue({ accountId: 8 });

    expect(await service.findOne(5)).toEqual({ id: 5, paymentAccountId: 8 });
  });
});
