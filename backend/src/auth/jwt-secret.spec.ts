import {
  checkJwtSecret,
  getJwtSecret,
  LEGACY_DEFAULT_SECRET,
  MIN_JWT_SECRET_LENGTH,
} from './jwt-secret';

describe('JWT secret [BE-04]', () => {
  const strong = 'x'.repeat(MIN_JWT_SECRET_LENGTH);

  describe('checkJwtSecret', () => {
    it('accepts a strong secret', () => {
      expect(checkJwtSecret(strong)).toBeNull();
    });
    it.each([undefined, '', '   '])('flags a missing secret (%p)', (v) => {
      expect(checkJwtSecret(v)).toBe('missing');
    });
    it('flags the public default', () => {
      expect(checkJwtSecret(LEGACY_DEFAULT_SECRET)).toBe('public-default');
    });
    it('flags a short secret', () => {
      expect(checkJwtSecret('short-secret')).toBe('too-short');
    });
  });

  describe('getJwtSecret never blocks startup (deployments must keep running)', () => {
    it('returns the configured secret, trimmed', () => {
      expect(getJwtSecret({ JWT_SECRET: `  ${strong}\n` })).toBe(strong);
    });
    it('falls back to the legacy default when unset, exactly as before', () => {
      expect(getJwtSecret({})).toBe(LEGACY_DEFAULT_SECRET);
    });
    it('does not throw for an insecure secret', () => {
      expect(() =>
        getJwtSecret({ JWT_SECRET: LEGACY_DEFAULT_SECRET }),
      ).not.toThrow();
      expect(() => getJwtSecret({ JWT_SECRET: 'short' })).not.toThrow();
    });
  });
});
