import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, type BiometricDevice } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { DeviceUser, Punch } from './iclock.protocol';
import { attendanceFromHours, countedPunches, workedHours } from './attendance-rule';

/** Devices not yet enabled that may wait for approval (random internet traffic can't flood the table). */
const MAX_PENDING_DEVICES = 20;
/** last_seen is refreshed at most this often (devices poll every few seconds). */
const TOUCH_INTERVAL_MS = 60_000;
/** A device is "online" if heard from within this time. */
const ONLINE_WINDOW_MS = 2 * 60_000;
/** Recent device exchanges kept in memory for troubleshooting (per device). */
const EXCHANGE_LOG_SIZE = 40;

export type Exchange = { at: string; method: string; path: string; status: number; reply: string; note?: string };

@Injectable()
export class BiometricService {
  private readonly logger = new Logger('Biometric');
  private readonly exchanges = new Map<string, Exchange[]>();

  constructor(private prisma: PrismaService) {}

  // ---------- device side (ADMS) ----------

  /** The device with this serial; a new serial is registered as disabled (up to a cap). */
  async getOrRegister(serialNumber: string, ip: string | null): Promise<BiometricDevice | null> {
    const existing = await this.prisma.biometricDevice.findUnique({ where: { serialNumber } });
    if (existing) return existing;
    const pending = await this.prisma.biometricDevice.count({ where: { enabled: false } });
    if (pending >= MAX_PENDING_DEVICES) return null;
    try {
      const created = await this.prisma.biometricDevice.create({ data: { serialNumber, lastIp: ip, lastSeenAt: new Date() } });
      this.logger.log(`New device ${serialNumber} registered (disabled) from ${ip ?? 'unknown address'}`);
      return created;
    } catch (e) {
      // Two first requests at the same instant: the other one created it
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        return this.prisma.biometricDevice.findUnique({ where: { serialNumber } });
      }
      throw e;
    }
  }

  /** Record that the device is alive (throttled), its address and push version. */
  async touch(device: BiometricDevice, ip: string | null, pushVersion?: string | null) {
    const stale = !device.lastSeenAt || Date.now() - device.lastSeenAt.getTime() > TOUCH_INTERVAL_MS;
    const changed = (ip && ip !== device.lastIp) || (pushVersion && pushVersion !== device.pushVersion);
    if (!stale && !changed) return;
    await this.prisma.biometricDevice.update({
      where: { id: device.id },
      data: { lastSeenAt: new Date(), ...(ip ? { lastIp: ip } : {}), ...(pushVersion ? { pushVersion: pushVersion.slice(0, 40) } : {}) },
    });
  }

  async saveInfo(device: BiometricDevice, info: Record<string, string>) {
    if (Object.keys(info).length === 0) return;
    const merged = { ...((device.info as Record<string, string> | null) ?? {}), ...info };
    await this.prisma.biometricDevice.update({ where: { id: device.id }, data: { info: merged } });
  }

  async saveAttStamp(device: BiometricDevice, stamp: string) {
    if (stamp === device.attStamp) return;
    await this.prisma.biometricDevice.update({ where: { id: device.id }, data: { attStamp: stamp } });
  }

  /** Store punches once each (device + user + time); returns how many were new. */
  async storePunches(device: BiometricDevice, punches: Punch[]): Promise<number> {
    if (punches.length === 0) return 0;
    const pins = [...new Set(punches.map((p) => p.pin))];
    const labourers = await this.prisma.labourer.findMany({
      where: { biometricPin: { in: pins } },
      select: { id: true, biometricPin: true },
    });
    const byPin = new Map(labourers.map((l) => [l.biometricPin!, l.id]));
    let created = 0;
    // Batches keep one huge history upload from becoming one giant statement
    for (let i = 0; i < punches.length; i += 1000) {
      const batch = punches.slice(i, i + 1000);
      const res = await this.prisma.biometricPunch.createMany({
        data: batch.map((p) => ({
          deviceId: device.id,
          pin: p.pin,
          punchedAt: p.punchedAt,
          punchDate: new Date(`${p.day}T00:00:00.000Z`),
          status: p.status,
          verify: p.verify,
          workcode: p.workcode,
          labourerId: byPin.get(p.pin) ?? null,
        })),
        skipDuplicates: true,
      });
      created += res.count;
    }
    // Attendance for every matched labourer + day in this upload [BIO-02]
    const days = new Set(punches.filter((p) => byPin.has(p.pin)).map((p) => `${byPin.get(p.pin)}|${p.day}`));
    for (const key of days) {
      const [labourerId, day] = key.split('|');
      await this.applyAttendance(Number(labourerId), day);
    }
    return created;
  }

  /**
   * Set a labourer's attendance for one (Indian-time) day from their punches, by the owner's rule.
   * Never touches a day set by hand in Labour Entry, nor a settled period (LAB-01). [BIO-02]
   */
  async applyAttendance(labourerId: number, day: string): Promise<'set' | 'unchanged' | 'manual' | 'settled' | 'none'> {
    const date = new Date(`${day}T00:00:00.000Z`);
    const punches = await this.prisma.biometricPunch.findMany({ where: { labourerId, punchDate: date }, select: { punchedAt: true } });
    const value = attendanceFromHours(workedHours(punches.map((p) => p.punchedAt)));

    const settlement = await this.prisma.labourSettlement.findFirst({ where: { labourerId }, orderBy: { settlementDate: 'desc' } });
    if (settlement && date <= settlement.settlementDate) return 'settled';

    const existing = await this.prisma.attendance.findUnique({ where: { labourerId_date: { labourerId, date } } });
    if (existing?.source === 'manual') return 'manual';
    if (value === 0) {
      if (existing) await this.prisma.attendance.delete({ where: { id: existing.id } });
      return existing ? 'set' : 'none';
    }
    if (existing && Number(existing.value) === value) return 'unchanged';
    await this.prisma.attendance.upsert({
      where: { labourerId_date: { labourerId, date } },
      create: { labourerId, date, value, source: 'device' },
      update: { value, source: 'device' },
    });
    return 'set';
  }

  async storeUsers(device: BiometricDevice, users: DeviceUser[]) {
    for (const u of users.slice(0, 5000)) {
      await this.prisma.biometricDeviceUser.upsert({
        where: { deviceId_pin: { deviceId: device.id, pin: u.pin } },
        create: { deviceId: device.id, pin: u.pin, name: u.name, isAdmin: u.isAdmin },
        update: { name: u.name, isAdmin: u.isAdmin },
      });
    }
  }

  recordExchange(serialNumber: string, ex: Exchange) {
    const list = this.exchanges.get(serialNumber) ?? [];
    list.unshift(ex);
    if (list.length > EXCHANGE_LOG_SIZE) list.length = EXCHANGE_LOG_SIZE;
    this.exchanges.set(serialNumber, list);
  }

  // ---------- admin side ----------

  async listDevices() {
    const devices = await this.prisma.biometricDevice.findMany({ orderBy: { createdAt: 'asc' } });
    const counts = await this.prisma.biometricPunch.groupBy({ by: ['deviceId'], _count: { _all: true }, _max: { punchedAt: true } });
    const unmatched = await this.prisma.biometricPunch.groupBy({ by: ['deviceId', 'pin'], where: { labourerId: null } });
    return devices.map((d) => {
      const c = counts.find((x) => x.deviceId === d.id);
      return {
        ...d,
        online: !!d.lastSeenAt && Date.now() - d.lastSeenAt.getTime() < ONLINE_WINDOW_MS,
        punchCount: c?._count._all ?? 0,
        lastPunchAt: c?._max.punchedAt ?? null,
        unmatchedUsers: unmatched.filter((u) => u.deviceId === d.id).length,
        recentExchanges: this.exchanges.get(d.serialNumber) ?? [],
      };
    });
  }

  async updateDevice(id: number, data: { name?: string | null; enabled?: boolean; allowedIps?: string | null }) {
    const device = await this.prisma.biometricDevice.findUnique({ where: { id } });
    if (!device) throw new NotFoundException('Device not found');
    return this.prisma.biometricDevice.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name?.trim() || null } : {}),
        ...(data.enabled !== undefined ? { enabled: data.enabled } : {}),
        ...(data.allowedIps !== undefined ? { allowedIps: data.allowedIps?.trim() || null } : {}),
      },
    });
  }

  /**
   * Everyone who has punched or is enrolled on a device, with the labourer they're matched to,
   * plus labourers without a device ID, so the screen can match them.
   */
  async people() {
    const [punchPins, deviceUsers, labourers] = await Promise.all([
      this.prisma.biometricPunch.groupBy({ by: ['pin'], _count: { _all: true }, _max: { punchedAt: true } }),
      this.prisma.biometricDeviceUser.findMany(),
      this.prisma.labourer.findMany({ where: { isDeleted: false }, select: { id: true, name: true, biometricPin: true }, orderBy: { name: 'asc' } }),
    ]);
    const pins = new Set([...punchPins.map((p) => p.pin), ...deviceUsers.map((u) => u.pin)]);
    const users = [...pins]
      .map((pin) => {
        const p = punchPins.find((x) => x.pin === pin);
        const labourer = labourers.find((l) => l.biometricPin === pin) ?? null;
        return {
          pin,
          deviceName: deviceUsers.find((u) => u.pin === pin)?.name ?? null,
          punchCount: p?._count._all ?? 0,
          lastPunchAt: p?._max.punchedAt ?? null,
          labourer: labourer ? { id: labourer.id, name: labourer.name } : null,
        };
      })
      .sort((a, b) => (Number(a.pin) || 0) - (Number(b.pin) || 0) || a.pin.localeCompare(b.pin));
    return { users, labourers };
  }

  /** Match a labourer to a device user ID (or clear it). Their punches, past and future, follow. */
  async setLabourerPin(labourerId: number, pin: string | null) {
    const value = pin?.trim() || null;
    if (value !== null && !/^[A-Za-z0-9_-]{1,32}$/.test(value)) throw new BadRequestException('Device user ID: letters or digits only');
    const labourer = await this.prisma.labourer.findUnique({ where: { id: labourerId } });
    if (!labourer || labourer.isDeleted) throw new NotFoundException('Labourer not found');
    if (value) {
      const taken = await this.prisma.labourer.findFirst({ where: { biometricPin: value, id: { not: labourerId } } });
      if (taken) throw new ConflictException(`Device user ${value} is already ${taken.name}`);
    }
    const result = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.labourer.update({ where: { id: labourerId }, data: { biometricPin: value } });
      // Punches follow the device user ID
      await tx.biometricPunch.updateMany({ where: { labourerId, ...(value ? { pin: { not: value } } : {}) }, data: { labourerId: null } });
      if (value) await tx.biometricPunch.updateMany({ where: { pin: value }, data: { labourerId } });
      return { id: updated.id, name: updated.name, biometricPin: updated.biometricPin };
    });
    // Their punches (earlier ones too) now count as attendance [BIO-02]
    if (value) {
      const days = await this.prisma.biometricPunch.findMany({ where: { labourerId }, distinct: ['punchDate'], select: { punchDate: true } });
      for (const d of days) await this.applyAttendance(labourerId, d.punchDate.toISOString().slice(0, 10));
    }
    return result;
  }

  /**
   * One day's punches per person (Indian-time day): first in, last out, hours between, every punch.
   * Unmatched device users are listed too, so nobody's punches go unseen.
   */
  async day(date: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new BadRequestException('date must be YYYY-MM-DD');
    const punches = await this.prisma.biometricPunch.findMany({
      where: { punchDate: new Date(`${date}T00:00:00.000Z`) },
      include: { labourer: { select: { id: true, name: true } } },
      orderBy: { punchedAt: 'asc' },
    });
    const groups = new Map<string, typeof punches>();
    for (const p of punches) {
      const key = p.labourerId ? `l${p.labourerId}` : `p${p.pin}`;
      groups.set(key, [...(groups.get(key) ?? []), p]);
    }
    const stored = await this.prisma.attendance.findMany({
      where: { date: new Date(`${date}T00:00:00.000Z`), labourerId: { in: punches.map((p) => p.labourerId).filter((x): x is number => x !== null) } },
    });
    const rows = [...groups.values()].map((list) => {
      const first = list[0];
      // Repeat taps (within 5 min of the previous counted punch) don't count as check-out [BIO-03]
      const counted = new Set(countedPunches(list.map((p) => p.punchedAt)).map((d) => d.getTime()));
      const countedList = list.filter((p) => counted.has(p.punchedAt.getTime()));
      const last = countedList[countedList.length - 1];
      const att = first.labourerId ? stored.find((a) => a.labourerId === first.labourerId) : undefined;
      return {
        /** What the rule gives for these punches */
        ruleAttendance: attendanceFromHours(workedHours(list.map((p) => p.punchedAt))),
        /** What's saved for the day (manual or device), if anything */
        attendance: att ? { value: Number(att.value), source: att.source } : null,
        labourer: first.labourer,
        pin: first.pin,
        punches: list.map((p) => ({ at: p.punchedAt, status: p.status, verify: p.verify, repeat: !counted.has(p.punchedAt.getTime()) })),
        firstIn: first.punchedAt,
        lastOut: countedList.length > 1 ? last.punchedAt : null,
        hours: countedList.length > 1 ? Math.round(((last.punchedAt.getTime() - first.punchedAt.getTime()) / 3600_000) * 100) / 100 : null,
      };
    });
    rows.sort((a, b) => (a.labourer ? 0 : 1) - (b.labourer ? 0 : 1) || (a.labourer?.name ?? a.pin).localeCompare(b.labourer?.name ?? b.pin));
    return { date, rows };
  }
}
