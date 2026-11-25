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
});
