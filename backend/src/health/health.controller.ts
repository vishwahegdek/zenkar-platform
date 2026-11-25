import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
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
}
