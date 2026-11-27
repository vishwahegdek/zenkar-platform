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
      findUnique: jest.fn(),
    },
    ledgerAccount: {
      findFirst: jest.fn(),
      create: jest.fn(),
      findUnique: jest.fn(),
    },
    user: { findUnique: jest.fn() },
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
    // Recorded by user 1, who is the one editing [A-5]
    tx.expense.findUnique.mockResolvedValue({ createdById: 1, createdBy: { username: 'Vishwa' } });
    tx.user.findUnique.mockResolvedValue({ id: 1, role: 'member' });
    tx.ledgerAccount.findUnique.mockResolvedValue(null);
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

    await expect(service.removeExpense(5, 1)).rejects.toThrow(
      'closed accounting period',
    );
    expect(tx.expense.delete).not.toHaveBeenCalled();
  });

  it('returns the payment account with findOne so edit forms can preload it [EXP-01]', async () => {
    tx.expense.findUnique.mockResolvedValue({ id: 5, createdById: 1, createdBy: { username: 'Vishwa' } });
    tx.ledgerEntry.findFirst.mockResolvedValue({ accountId: 8 });
    tx.ledgerAccount.findUnique.mockResolvedValue({ id: 8, name: 'Ganapati SBI Current Account', subType: 'BANK', userId: 2, user: { username: 'Ganapati' } });

    expect(await service.findOne(5, 1)).toEqual({
      id: 5,
      createdById: 1,
      paymentAccountId: 8,
      paymentAccount: { id: 8, name: 'Ganapati SBI Current Account', label: 'Ganapati SBI Current Account', subType: 'BANK', ownerId: 2, ownerName: 'Ganapati' },
      recordedBy: 'Vishwa',
      canEdit: true,
    });
  });

  describe('who may change it [A-5]', () => {
    it('refuses an edit by someone who did not record it', async () => {
      tx.user.findUnique.mockResolvedValue({ id: 3, role: 'member' });
      await expect(service.updateExpense(5, { description: 'x' }, 3)).rejects.toThrow(
        'This expense was recorded by Vishwa. Only Vishwa or the owner can change it.',
      );
      expect(tx.expense.update).not.toHaveBeenCalled();
    });

    it('refuses a delete by someone who did not record it', async () => {
      tx.user.findUnique.mockResolvedValue({ id: 3, role: 'member' });
      await expect(service.removeExpense(5, 3)).rejects.toThrow('recorded by Vishwa');
      expect(tx.expense.delete).not.toHaveBeenCalled();
    });

    it('lets the owner change anyone\'s expense', async () => {
      tx.user.findUnique.mockResolvedValue({ id: 9, role: 'owner' });
      tx.ledgerEntry.findFirst.mockResolvedValue({ accountId: 4 });
      await service.updateExpense(5, { description: 'fixed' }, 9);
      expect(tx.expense.update).toHaveBeenCalled();
    });

    it('says canEdit false to another member', async () => {
      tx.expense.findUnique.mockResolvedValue({ id: 5, createdById: 1, createdBy: { username: 'Vishwa' } });
      tx.ledgerEntry.findFirst.mockResolvedValue(null);
      tx.user.findUnique.mockResolvedValue({ id: 3, role: 'member' });
      expect(await service.findOne(5, 3)).toEqual(expect.objectContaining({ recordedBy: 'Vishwa', canEdit: false }));
    });
  });
});
