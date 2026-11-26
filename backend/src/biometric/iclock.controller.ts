import { All, Controller, Logger, Param, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Public } from '../auth/public.decorator';
import { BiometricService } from './biometric.service';
import { buildHandshake, isValidSerial, isValidStamp, ipAllowed, parseAttlog, parseKeyValues, parseOperlogUsers } from './iclock.protocol';

/**
 * Endpoints the fingerprint device calls (ZKTeco ADMS push, "Cloud Server" setting on the K21 Pro).
 * The device sends plain HTTP to http://<server>/iclock/...; nginx forwards /iclock/ to /api/iclock/.
 * No login: devices identify by serial number; a device must be enabled (and may be locked to an
 * address) before anything it sends is accepted. Replies are plain text; a non-200 reply makes the
 * device keep its data and retry. [BIO-01]
 */
@ApiExcludeController()
@Public()
@Controller('iclock')
export class IclockController {
  private readonly logger = new Logger('Iclock');

  constructor(private biometric: BiometricService) {}

  // cdata, getrequest, devicecmd, registry, ping...; some firmwares add ".aspx"
  @All(':endpoint')
  async handle(@Param('endpoint') endpointRaw: string, @Req() req: Request, @Res() res: Response) {
    const endpoint = endpointRaw.toLowerCase().replace(/\.aspx$/, '');
    const sn = String(req.query.SN ?? '').trim();
    const ip = clientIp(req);
    const reply = (status: number, body: string, note?: string) => {
      if (isValidSerial(sn)) {
        // getrequest polls every few seconds: only log it when something is wrong
        if (endpoint !== 'getrequest' || status !== 200) {
          this.biometric.recordExchange(sn, {
            at: new Date().toISOString(),
            method: req.method,
            path: `${endpoint}${req.query.table ? `?table=${String(req.query.table)}` : ''}`,
            status,
            reply: body.slice(0, 120),
            note,
          });
        }
      }
      res.status(status).type('text/plain').send(body);
    };

    try {
      if (!isValidSerial(sn)) return reply(400, 'ERROR: invalid SN');
      const device = await this.biometric.getOrRegister(sn, ip);
      if (!device) return reply(403, 'ERROR: unknown device', 'too many devices waiting to be enabled');
      if (!ipAllowed(ip, device.allowedIps)) return reply(403, 'ERROR: address not allowed', `from ${ip}`);

      await this.biometric.touch(device, ip, typeof req.query.pushver === 'string' ? req.query.pushver : null);
      if (!device.enabled) return reply(403, 'ERROR: device not enabled', 'enable it on the Fingerprint page');

      const body = typeof req.body === 'string' ? req.body : '';

      if (endpoint === 'cdata' && req.method === 'GET') {
        return reply(200, buildHandshake(sn, device.attStamp), 'handshake');
      }

      if (endpoint === 'cdata' && req.method === 'POST') {
        const table = String(req.query.table ?? '').toUpperCase();
        if (table === 'ATTLOG') {
          const { punches, invalid } = parseAttlog(body);
          const created = await this.biometric.storePunches(device, punches);
          const stamp = String(req.query.Stamp ?? '');
          if (isValidStamp(stamp)) await this.biometric.saveAttStamp(device, stamp);
          if (invalid.length) this.logger.warn(`${sn}: ${invalid.length} unreadable ATTLOG line(s): ${invalid.slice(0, 3).join(' | ')}`);
          // Acknowledge every readable line (duplicates included) so the device moves on
          return reply(200, `OK: ${punches.length}`, `${punches.length} punch(es), ${created} new${invalid.length ? `, ${invalid.length} unreadable` : ''}`);
        }
        if (table === 'OPERLOG') {
          const users = parseOperlogUsers(body);
          await this.biometric.storeUsers(device, users);
          return reply(200, 'OK', `${users.length} user(s)`);
        }
        if (!table) {
          // Device info posted without a table
          await this.biometric.saveInfo(device, parseKeyValues(body));
        }
        // ATTPHOTO, BIODATA, options...: not needed; acknowledge so the device moves on
        return reply(200, 'OK', table ? `ignored ${table}` : 'info');
      }

      if (endpoint === 'getrequest') {
        if (typeof req.query.INFO === 'string') await this.biometric.saveInfo(device, parseInfoParam(req.query.INFO));
        return reply(200, 'OK');
      }

      if (endpoint === 'registry') {
        await this.biometric.saveInfo(device, parseKeyValues(body));
        return reply(200, 'OK', 'registry');
      }

      // devicecmd results, ping, ...
      return reply(200, 'OK');
    } catch (e) {
      this.logger.error(`${sn || '?'} /iclock/${endpoint} failed: ${(e as Error).message}`);
      // Non-200: the device keeps the data and retries
      return reply(500, 'ERROR', (e as Error).message.slice(0, 120));
    }
  }
}

/** The device's address as nginx saw it. */
function clientIp(req: Request): string | null {
  const real = req.headers['x-real-ip'];
  if (typeof real === 'string' && real) return real.trim();
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd) return fwd.split(',')[0].trim();
  return (req.socket.remoteAddress ?? '').replace(/^::ffff:/, '') || null;
}

/** getrequest?INFO=Ver 6.60,3,5,120,... (firmware, users, fingerprints, punches, IP, ...) */
function parseInfoParam(info: string): Record<string, string> {
  const parts = info.split(',').map((p) => p.trim());
  const keys = ['firmware', 'userCount', 'fingerprintCount', 'punchCount', 'ipAddress', 'fingerprintVersion', 'faceVersion', 'faceEnrollCount', 'faceCount', 'functions'];
  const out: Record<string, string> = {};
  keys.forEach((k, i) => {
    if (parts[i]) out[k] = parts[i].slice(0, 60);
  });
  return out;
}
