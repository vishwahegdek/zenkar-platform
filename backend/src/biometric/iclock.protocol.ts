/**
 * ZKTeco ADMS ("iclock") push protocol, as spoken by the eSSL K21 Pro and other ZKTeco-based
 * black-and-white terminals (push firmware 2.x). Pure functions, no Nest / Prisma, so they can
 * be unit-tested on their own. [BIO-01]
 *
 *   GET  /iclock/cdata?SN=<sn>&options=all&pushver=..   handshake: reply with the push options
 *   POST /iclock/cdata?SN=<sn>&table=ATTLOG&Stamp=<n>   punches, one per line; reply "OK: <n>"
 *   POST /iclock/cdata?SN=<sn>&table=OPERLOG            "USER PIN=..\tName=.." lines (others ignored)
 *   GET  /iclock/getrequest?SN=<sn>[&INFO=..]           poll for commands; reply "OK" (none queued)
 *   POST /iclock/devicecmd?SN=<sn>                       command results; reply "OK"
 *
 * Reference: the community-maintained receivers zk_push (ERPNext; tested on a ZKTeco MB20-VL,
 * firmware Ver 6.60) and s0x90/zkteco-adms. A non-200 reply makes the device keep the data and
 * retry, so anything we can't store must not be acknowledged.
 */

export type Punch = {
  pin: string;
  /** The punch instant (the device clock runs on Indian time) */
  punchedAt: Date;
  /** The Indian-time calendar day, YYYY-MM-DD */
  day: string;
  status: number | null;
  verify: number | null;
  workcode: string | null;
};

export type DeviceUser = { pin: string; name: string | null; isAdmin: boolean };

const SN_RE = /^[A-Za-z0-9]{6,32}$/;
const PIN_RE = /^[A-Za-z0-9_-]{1,32}$/;
const STAMP_RE = /^[0-9]{1,20}$/;
const INT_RE = /^-?[0-9]{1,9}$/;
const LINE_SPLIT_RE = /\r\n|\r|\n/;
const TIME_RE = /^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2}):(\d{2})$/;
// Firmwares that send spaces instead of tabs; the time must end at the seconds.
const LOOSE_LINE_RE = /^\s*(\S+)\s+(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2})((?:\s.*)?)$/;
const MAX_TEXT = 140;
/** A device clock is never a day ahead; older than 2000 is a corrupt record. */
const MAX_AHEAD_MS = 24 * 60 * 60 * 1000;
const MIN_YEAR = 2000;
/** Indian Standard Time, no daylight saving. */
const IST_OFFSET = '+05:30';

export const isValidSerial = (sn: string | undefined | null): sn is string => !!sn && SN_RE.test(sn);
export const isValidStamp = (stamp: string | undefined | null): stamp is string => !!stamp && STAMP_RE.test(stamp);

const toInt = (v: string | undefined) => (v !== undefined && INT_RE.test(v.trim()) ? parseInt(v, 10) : null);
const clean = (v: string | undefined) => {
  const t = (v ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return t ? t.slice(0, MAX_TEXT) : null;
};

/** "2026-11-26 08:01:02" read as Indian time → the instant, or null if it isn't a real time. */
export function parseDeviceTime(text: string, now = new Date()): { at: Date; day: string } | null {
  const m = TIME_RE.exec(text.replace(/\s+/g, ' ').trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m;
  const at = new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}${IST_OFFSET}`);
  if (Number.isNaN(at.getTime())) return null;
  // Reject impossible dates that Date would roll over (e.g. 2026-02-30)
  const back = new Date(at.getTime() + 5.5 * 3600_000);
  if (back.getUTCFullYear() !== +y || back.getUTCMonth() + 1 !== +mo || back.getUTCDate() !== +d) return null;
  if (+y < MIN_YEAR || at.getTime() > now.getTime() + MAX_AHEAD_MS) return null;
  return { at, day: `${y}-${mo}-${d}` };
}

/** One ATTLOG line: PIN \t YYYY-MM-DD HH:MM:SS \t status \t verify \t workcode \t ... */
export function parseAttlogLine(line: string, now = new Date()): Punch | null {
  const raw = line.replace(/[\r\n]+$/, '');
  if (!raw.trim()) return null;
  const candidates: [string, string, string[]][] = [];
  const parts = raw.split('\t');
  if (parts.length >= 2) candidates.push([parts[0].trim(), parts[1].trim(), parts.slice(2).map((p) => p.trim())]);
  const loose = LOOSE_LINE_RE.exec(raw);
  if (loose) candidates.push([loose[1], loose[2], loose[3].trim() ? loose[3].trim().split(/\s+/) : []]);

  for (const [pin, time, rest] of candidates) {
    if (!PIN_RE.test(pin)) continue;
    const t = parseDeviceTime(time, now);
    if (!t) continue;
    return {
      pin,
      punchedAt: t.at,
      day: t.day,
      status: toInt(rest[0]),
      verify: toInt(rest[1]),
      workcode: clean(rest[2]),
    };
  }
  return null;
}

/** An ATTLOG body → the punches and the lines that couldn't be read. */
export function parseAttlog(body: string, now = new Date()): { punches: Punch[]; invalid: string[] } {
  const punches: Punch[] = [];
  const invalid: string[] = [];
  for (const line of (body ?? '').split(LINE_SPLIT_RE)) {
    if (!line.trim()) continue;
    const p = parseAttlogLine(line, now);
    if (p) punches.push(p);
    else invalid.push(line.slice(0, 500));
  }
  return { punches, invalid };
}

/** The USER lines of an OPERLOG body ("USER PIN=1\tName=Ravi\tPri=0\t..."); other lines are skipped. */
export function parseOperlogUsers(body: string): DeviceUser[] {
  const users = new Map<string, DeviceUser>();
  for (const line of (body ?? '').split(LINE_SPLIT_RE)) {
    if (!line.startsWith('USER ')) continue;
    const fields: Record<string, string> = {};
    for (const part of line.slice(5).split('\t')) {
      const i = part.indexOf('=');
      if (i > 0) fields[part.slice(0, i).trim()] = part.slice(i + 1);
    }
    const pin = (fields.PIN ?? '').trim();
    if (!PIN_RE.test(pin)) continue;
    // Passwords and card numbers are never stored
    users.set(pin, { pin, name: clean(fields.Name), isAdmin: (fields.Pri ?? '').trim() === '14' });
  }
  return [...users.values()];
}

/**
 * Options sent back on the handshake. Only attendance logs, in real time; ATTLOGStamp tells
 * the device which punches we already have ("None" = send everything it has).
 */
export function buildHandshake(sn: string, attStamp?: string | null): string {
  return (
    [
      `GET OPTION FROM: ${sn}`,
      `ATTLOGStamp=${isValidStamp(attStamp) ? attStamp : 'None'}`,
      'OPERLOGStamp=9999',
      'ATTPHOTOStamp=None',
      'ErrorDelay=30',
      'Delay=10',
      'TransTimes=00:00;14:05',
      'TransInterval=1',
      'TransFlag=TransData AttLog',
      'Realtime=1',
      'Encrypt=None',
    ].join('\n') + '\n'
  );
}

/** "a=1,b=2" / "a=1\nb=2" / "~a=1" → { a: "1", b: "2" } (device INFO / registry text). */
export function parseKeyValues(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (text ?? '').split(/[,\r\n&]+/)) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    const key = part.slice(0, i).trim().replace(/^~/, '');
    if (!/^[A-Za-z0-9_.-]{1,40}$/.test(key)) continue;
    const value = clean(part.slice(i + 1));
    if (value !== null && Object.keys(out).length < 60) out[key] = value;
  }
  return out;
}

/** Whether `ip` is in the comma / space separated list of addresses (no CIDR needed for a shop). Empty list = any. */
export function ipAllowed(ip: string | null | undefined, allowed: string | null | undefined): boolean {
  const entries = (allowed ?? '').split(/[\s,]+/).filter(Boolean);
  if (entries.length === 0) return true;
  const addr = (ip ?? '').trim().replace(/^::ffff:/, '');
  return entries.includes(addr);
}
