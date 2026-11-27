import { HealthController } from './health.controller';

describe('HealthController', () => {
  const res = () => ({ status: jest.fn() }) as any;

  it('reports ok when the database answers', async () => {
    const prisma = {
      $queryRaw: jest.fn().mockResolvedValue([{ 1: 1 }]),
    } as any;
    const r = res();
    const body = await new HealthController(prisma).check(r);
    expect(body).toEqual(expect.objectContaining({ status: 'ok', db: 'ok' }));
    expect(r.status).not.toHaveBeenCalled();
  });

  it('returns 503 when the database is down', async () => {
    const prisma = {
      $queryRaw: jest.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    } as any;
    const r = res();
    const body = await new HealthController(prisma).check(r);
    expect(body).toEqual(
      expect.objectContaining({ status: 'degraded', db: 'down' }),
    );
    expect(r.status).toHaveBeenCalledWith(503);
  });

  describe('devices', () => {
    const at = (minAgo: number) => new Date(Date.now() - minAgo * 60_000);
    const prismaWith = (rows: any[]) =>
      ({ biometricDevice: { findMany: jest.fn().mockResolvedValue(rows) } }) as any;

    it('is ok when every enabled device was seen recently', async () => {
      const r = res();
      const body = await new HealthController(prismaWith([{ id: 1, name: 'Shop', lastSeenAt: at(2) }])).devices(r);
      expect(body.status).toBe('ok');
      expect(body.devices).toEqual([{ name: 'Shop', minutesSinceSeen: 2, ok: true }]);
      expect(r.status).not.toHaveBeenCalled();
    });

    it('returns 503 when a device is silent longer than maxMinutes', async () => {
      const r = res();
      const body = await new HealthController(
        prismaWith([{ id: 1, name: null, lastSeenAt: at(12) }]),
      ).devices(r);
      expect(body.status).toBe('silent');
      expect(body.devices[0]).toEqual({ name: 'Device 1', minutesSinceSeen: 12, ok: false });
      expect(r.status).toHaveBeenCalledWith(503);
      const r2 = res();
      expect((await new HealthController(prismaWith([{ id: 1, name: null, lastSeenAt: at(12) }])).devices(r2, '30')).status).toBe('ok');
    });

    it('returns 503 when no device is enabled or one was never seen', async () => {
      const r = res();
      expect((await new HealthController(prismaWith([])).devices(r)).status).toBe('silent');
      expect(r.status).toHaveBeenCalledWith(503);
      const r2 = res();
      expect((await new HealthController(prismaWith([{ id: 2, name: 'X', lastSeenAt: null }])).devices(r2)).status).toBe('silent');
    });
  });
});
