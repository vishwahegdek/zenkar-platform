import { Controller, Get, HttpStatus, Query, Res } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../auth/public.decorator';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Liveness + database check for uptime monitoring (Uptime Kuma) and for the Android app,
 * which uses it to tell "server down" apart from "no internet". Public, no data exposed.
 */
@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Health check (API + database)' })
  @ApiResponse({ status: 200, description: 'API and database are up' })
  @ApiResponse({ status: 503, description: 'Database unreachable' })
  async check(@Res({ passthrough: true }) res: Response) {
    const startedAt = Date.now();
    let db: 'ok' | 'down' = 'ok';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      db = 'down';
      res.status(HttpStatus.SERVICE_UNAVAILABLE);
    }
    return {
      status: db === 'ok' ? 'ok' : 'degraded',
      db,
      dbLatencyMs: Date.now() - startedAt,
      version: process.env.npm_package_version ?? null,
      uptimeSeconds: Math.round(process.uptime()),
      time: new Date().toISOString(),
    };
  }

  /**
   * Fingerprint devices for Uptime Kuma (OPS-04 / BIO-01): 503 when an enabled device has not
   * been heard from within `maxMinutes` (default 10). Devices poll every few seconds, and
   * last_seen is refreshed once a minute. Public, so it exposes only names and minutes:
   * no serials or addresses.
   */
  @Public()
  @Get('devices')
  @ApiOperation({ summary: 'Fingerprint devices heard from recently' })
  @ApiResponse({ status: 200, description: 'Every enabled device was heard from recently' })
  @ApiResponse({ status: 503, description: 'An enabled device is silent (or none is enabled)' })
  async devices(@Res({ passthrough: true }) res: Response, @Query('maxMinutes') maxMinutes?: string) {
    const parsed = Number.parseInt(maxMinutes ?? '', 10);
    const limit = Number.isFinite(parsed) ? Math.min(Math.max(parsed, 1), 1440) : 10;
    const now = Date.now();
    const rows = await this.prisma.biometricDevice.findMany({
      where: { enabled: true },
      select: { id: true, name: true, lastSeenAt: true },
      orderBy: { id: 'asc' },
    });
    const devices = rows.map((d) => {
      const minutes = d.lastSeenAt ? Math.floor((now - d.lastSeenAt.getTime()) / 60_000) : null;
      return { name: d.name || `Device ${d.id}`, minutesSinceSeen: minutes, ok: minutes !== null && minutes < limit };
    });
    const ok = devices.length > 0 && devices.every((d) => d.ok);
    if (!ok) res.status(HttpStatus.SERVICE_UNAVAILABLE);
    return { status: ok ? 'ok' : 'silent', maxMinutes: limit, devices, time: new Date(now).toISOString() };
  }
}
