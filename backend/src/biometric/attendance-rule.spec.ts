import { Test } from '@nestjs/testing';
import { attendanceFromHours, countedPunches, workedHours } from './attendance-rule';
import { BiometricService } from './biometric.service';
import { PrismaService } from '../prisma/prisma.service';

const at = (hhmm: string) => new Date(`2026-11-26T${hhmm}:00+05:30`);

/** Owner's rule: > 6 h full day, > 3 h half day, otherwise nothing [BIO-02] */
describe('attendance rule', () => {
  it('uses first to last punch, in any order and with punches in between', () => {
    expect(workedHours([at('18:30'), at('09:00'), at('13:00')])).toBe(9.5);
    expect(workedHours([at('09:00')])).toBeNull();
    expect(workedHours([])).toBeNull();
  });

  it('a punch within 5 minutes of the previous counted one is a repeat tap, not a check-out', () => {
    expect(workedHours([at('09:00'), at('09:03')])).toBeNull();
    expect(workedHours([at('09:00'), at('09:05')])).toBeNull(); // exactly 5 min: still a repeat
    expect(workedHours([at('09:00'), at('09:06')])).toBeCloseTo(0.1);
    // chain: 09:04 is a repeat of 09:00; 09:08 is 8 min after the counted 09:00, so it counts
    expect(countedPunches([at('09:08'), at('09:00'), at('09:04')]).map((d) => d.toISOString())).toEqual([at('09:00').toISOString(), at('09:08').toISOString()]);
    // in, double tap, out: hours from 09:00 to 18:00
    expect(workedHours([at('09:00'), at('09:02'), at('18:00'), at('18:01')])).toBe(9);
  });

  it('more than 6 hours is a full day; exactly 6 is half', () => {
    expect(attendanceFromHours(6.01)).toBe(1);
    expect(attendanceFromHours(6)).toBe(0.5);
  });

  it('more than 3 hours is a half day; exactly 3 or less is nothing', () => {
    expect(attendanceFromHours(3.5)).toBe(0.5);
    expect(attendanceFromHours(3)).toBe(0);
    expect(attendanceFromHours(0.02)).toBe(0);
    expect(attendanceFromHours(null)).toBe(0);
  });
});

describe('BiometricService.applyAttendance', () => {
  const prisma = {
    biometricPunch: { findMany: jest.fn() },
    labourSettlement: { findFirst: jest.fn() },
    attendance: { findUnique: jest.fn(), upsert: jest.fn(), delete: jest.fn() },
  };
  let service: BiometricService;

  beforeEach(async () => {
    jest.clearAllMocks();
    prisma.biometricPunch.findMany.mockResolvedValue([{ punchedAt: at('09:00') }, { punchedAt: at('18:00') }]);
    prisma.labourSettlement.findFirst.mockResolvedValue(null);
    prisma.attendance.findUnique.mockResolvedValue(null);
    const module = await Test.createTestingModule({ providers: [BiometricService, { provide: PrismaService, useValue: prisma }] }).compile();
    service = module.get(BiometricService);
  });

  it('sets a full day from punches, marked as device', async () => {
    expect(await service.applyAttendance(5, '2026-11-26')).toBe('set');
    expect(prisma.attendance.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: expect.objectContaining({ labourerId: 5, value: 1, source: 'device' }) }),
    );
  });

  it('never changes a day set by hand', async () => {
    prisma.attendance.findUnique.mockResolvedValue({ id: 1, value: 0.5, source: 'manual' });
    expect(await service.applyAttendance(5, '2026-11-26')).toBe('manual');
    expect(prisma.attendance.upsert).not.toHaveBeenCalled();
  });

  it('never touches a settled period', async () => {
    prisma.labourSettlement.findFirst.mockResolvedValue({ settlementDate: new Date('2026-11-30T00:00:00Z') });
    expect(await service.applyAttendance(5, '2026-11-26')).toBe('settled');
    expect(prisma.attendance.upsert).not.toHaveBeenCalled();
  });

  it('updates its own earlier value (half day → full day after the out punch)', async () => {
    prisma.attendance.findUnique.mockResolvedValue({ id: 1, value: 0.5, source: 'device' });
    expect(await service.applyAttendance(5, '2026-11-26')).toBe('set');
    expect(prisma.attendance.upsert).toHaveBeenCalledWith(expect.objectContaining({ update: { value: 1, source: 'device' } }));
  });

  it('a single punch gives nothing', async () => {
    prisma.biometricPunch.findMany.mockResolvedValue([{ punchedAt: at('09:00') }]);
    expect(await service.applyAttendance(5, '2026-11-26')).toBe('none');
    expect(prisma.attendance.upsert).not.toHaveBeenCalled();
  });
});
