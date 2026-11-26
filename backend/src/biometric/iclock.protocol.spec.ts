import { buildHandshake, ipAllowed, isValidSerial, parseAttlog, parseAttlogLine, parseDeviceTime, parseKeyValues, parseOperlogUsers } from './iclock.protocol';

/** ZKTeco ADMS push protocol helpers [BIO-01] */
describe('iclock protocol', () => {
  const now = new Date('2026-11-26T12:00:00Z');

  it('reads a device time as Indian time and keeps the Indian day', () => {
    const t = parseDeviceTime('2026-11-26 08:30:00', now)!;
    expect(t.at.toISOString()).toBe('2026-11-26T03:00:00.000Z');
    expect(t.day).toBe('2026-11-26');
    // 00:30 IST is still the previous day in UTC, but the punch belongs to the 26th
    expect(parseDeviceTime('2026-11-26 00:30:00', now)!.day).toBe('2026-11-26');
  });

  it('rejects impossible, ancient and far-future times', () => {
    expect(parseDeviceTime('2026-02-30 08:00:00', now)).toBeNull();
    expect(parseDeviceTime('1999-12-31 08:00:00', now)).toBeNull();
    expect(parseDeviceTime('2026-11-28 08:00:00', now)).toBeNull();
    expect(parseDeviceTime('2026-11-26 8:00', now)).toBeNull();
  });

  it('parses tab-separated ATTLOG lines (pin, time, status, verify, workcode)', () => {
    const p = parseAttlogLine('7\t2026-11-26 08:01:02\t0\t1\t0\t0\t0', now)!;
    expect(p).toMatchObject({ pin: '7', day: '2026-11-26', status: 0, verify: 1, workcode: '0' });
    expect(p.punchedAt.toISOString()).toBe('2026-11-26T02:31:02.000Z');
  });

  it('parses space-separated lines from firmwares that send spaces', () => {
    expect(parseAttlogLine('12 2026-11-26 18:05:00 1 1', now)).toMatchObject({ pin: '12', status: 1, verify: 1 });
  });

  it('splits a body into punches and unreadable lines', () => {
    const body = '1\t2026-11-26 08:00:00\t0\t1\r\n\r\n2\t2026-11-26 08:02:00\t0\t1\ngarbage line\n3\t2026-13-01 08:00:00\t0\t1\n';
    const { punches, invalid } = parseAttlog(body, now);
    expect(punches.map((p) => p.pin)).toEqual(['1', '2']);
    expect(invalid).toEqual(['garbage line', '3\t2026-13-01 08:00:00\t0\t1']);
  });

  it('reads USER lines from OPERLOG and never keeps passwords or cards', () => {
    const users = parseOperlogUsers('OPLOG 4\t0\t2026-11-26 08:00:00\t0\t0\t0\t0\nUSER PIN=1\tName=Ravi\tPri=0\tPasswd=1234\tCard=999\nUSER PIN=2\tName=Owner\tPri=14\n');
    expect(users).toEqual([
      { pin: '1', name: 'Ravi', isAdmin: false },
      { pin: '2', name: 'Owner', isAdmin: true },
    ]);
    expect(JSON.stringify(users)).not.toMatch(/1234|999/);
  });

  it('builds the handshake: attendance only, real time, stamp echoed only when numeric', () => {
    const h = buildHandshake('CQZ7224460123', '9999');
    expect(h.startsWith('GET OPTION FROM: CQZ7224460123\n')).toBe(true);
    expect(h).toContain('ATTLOGStamp=9999\n');
    expect(h).toContain('TransFlag=TransData AttLog\n');
    expect(h).toContain('Realtime=1\n');
    expect(buildHandshake('CQZ7224460123', '1\nTransFlag=None')).toContain('ATTLOGStamp=None\n');
    expect(buildHandshake('CQZ7224460123', null).match(/TransFlag=/g)).toHaveLength(1);
  });

  it('validates serials, key=value info and allowed addresses', () => {
    expect(isValidSerial('CQZ7224460123')).toBe(true);
    expect(isValidSerial('a b')).toBe(false);
    expect(parseKeyValues('~DeviceName=K21 Pro,FirmVer=Ver 6.60\nUserCount=12')).toEqual({ DeviceName: 'K21 Pro', FirmVer: 'Ver 6.60', UserCount: '12' });
    expect(ipAllowed('49.37.1.2', '')).toBe(true);
    expect(ipAllowed('::ffff:49.37.1.2', '49.37.1.2, 10.0.0.1')).toBe(true);
    expect(ipAllowed('1.2.3.4', '49.37.1.2')).toBe(false);
  });
});
