import { getJwtSecret, MIN_JWT_SECRET_LENGTH } from './jwt-secret';

describe('getJwtSecret [BE-04]', () => {
  const strong = 'x'.repeat(MIN_JWT_SECRET_LENGTH);

  it('returns a strong secret', () => {
    expect(getJwtSecret({ JWT_SECRET: strong })).toBe(strong);
  });

  it('trims surrounding whitespace', () => {
    expect(getJwtSecret({ JWT_SECRET: `  ${strong}\n` })).toBe(strong);
  });

  it.each([undefined, '', '   '])('refuses a missing secret (%p)', (value) => {
    expect(() => getJwtSecret({ JWT_SECRET: value })).toThrow(
      'JWT_SECRET is not set',
    );
  });

  it('refuses the publicly known default that used to be the code fallback', () => {
    expect(() =>
      getJwtSecret({ JWT_SECRET: 'dev_secret_key_change_me' }),
    ).toThrow('publicly known default');
  });

  it('refuses a short secret', () => {
    expect(() => getJwtSecret({ JWT_SECRET: 'short-secret' })).toThrow(
      'too short',
    );
  });
});
