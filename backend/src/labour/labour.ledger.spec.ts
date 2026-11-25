import { Test, TestingModule } from '@nestjs/testing';
import { LabourService } from './labour.service';
import { PrismaService } from '../prisma/prisma.service';
import { LedgerService } from '../ledger/ledger.service';

/**
 * Ledger guarantees for labour [BE-12] [LAB-01]:
 * payments and daily entries are written with their ledger entries in one transaction,
 * unknown payment accounts are rejected, and settled-period skips are reported back.
 */
describe('LabourService ledger', () => {
  let service: LabourService;

  const tx = {
    labourer: { findUnique: jest.fn() },
    ledgerAccount: { findUnique: jest.fn() },
    labourPayment: {
      create: jest.fn(),
      findMany: jest.fn(),
      deleteMany: jest.fn(),
    },
    attendance: {
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn(),
    },
  };
  const prisma = {
    ...tx,
    labourSettlement: { findMany: jest.fn() },
    $transaction: jest.fn((cb: (t: typeof tx) => unknown) => cb(tx)),
  };
  const ledger = {
    recordDoubleEntry: jest.fn(),
    deleteEntriesForSource: jest.fn(),
    getSystemAccount: jest.fn(),
    getOrCreateAccountForEntity: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    tx.labourer.findUnique.mockResolvedValue({ id: 3, name: 'Manju' });
    tx.labourPayment.create.mockImplementation(async ({ data }) => ({
      id: 70,
      date: new Date('2026-11-24'),
      amount: data.amount,
    }));
    tx.labourPayment.findMany.mockResolvedValue([]);
    ledger.getSystemAccount.mockResolvedValue({ id: 1 }); // cash
    ledger.getOrCreateAccountForEntity.mockResolvedValue({ id: 40 }); // labourer
    ledger.recordDoubleEntry.mockResolvedValue(null);
    prisma.labourSettlement.findMany.mockResolvedValue([]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LabourService,
        { provide: PrismaService, useValue: prisma },
        { provide: LedgerService, useValue: ledger },
      ],
    }).compile();
    service = module.get(LabourService);
  });

  describe('recordPayment', () => {
    it('writes the payment and its ledger entry in one transaction', async () => {
      await service.recordPayment(3, 500, new Date('2026-11-24'));

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(ledger.recordDoubleEntry).toHaveBeenCalledWith(
        expect.objectContaining({
          sourceType: 'LABOUR_PAYMENT',
          sourceId: 70,
          debitAccountId: 40,
          creditAccountId: 1,
          amount: 500,
        }),
        tx,
      );
    });

    it('rejects an unknown payment account instead of saving a payment missing from the books', async () => {
      tx.ledgerAccount.findUnique.mockResolvedValue(null);

      await expect(
        service.recordPayment(3, 500, new Date(), undefined, 1, 999),
      ).rejects.toThrow('Payment account #999 not found');
      expect(tx.labourPayment.create).not.toHaveBeenCalled();
    });
  });

  describe('updateDailyView', () => {
    it('writes attendance, payment and ledger for the day in one transaction', async () => {
      tx.attendance.findFirst.mockResolvedValue(null);

      const result = await service.updateDailyView(1, '2026-11-24', [
        { contactId: 3, attendance: 1, amount: 400 },
      ]);

      expect(result).toEqual({ success: true, skipped: [] });
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(tx.attendance.create).toHaveBeenCalled();
      expect(ledger.recordDoubleEntry).toHaveBeenCalledWith(
        expect.objectContaining({ sourceType: 'LABOUR_PAYMENT', amount: 400 }),
        tx,
      );
    });

    it('reports labourers skipped because the date is inside a settled period [LAB-01]', async () => {
      prisma.labourSettlement.findMany.mockResolvedValue([
        { labourerId: 3, settlementDate: new Date('2026-11-30') },
      ]);

      const result = await service.updateDailyView(1, '2026-11-24', [
        { contactId: 3, attendance: 1, amount: 400 },
      ]);

      expect(result).toEqual({ success: true, skipped: [3] });
      expect(tx.attendance.create).not.toHaveBeenCalled();
      expect(ledger.recordDoubleEntry).not.toHaveBeenCalled();
    });

    it('fails the whole day when a ledger write fails', async () => {
      tx.attendance.findFirst.mockResolvedValue(null);
      ledger.recordDoubleEntry.mockRejectedValue(new Error('ledger down'));

      await expect(
        service.updateDailyView(1, '2026-11-24', [
          { contactId: 3, attendance: 1, amount: 400 },
        ]),
      ).rejects.toThrow('ledger down');
    });
  });
});
