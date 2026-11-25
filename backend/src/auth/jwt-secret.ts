import { Logger } from '@nestjs/common';

/**
 * The JWT signing secret. [BE-04]
 *
 * Deliberately does NOT block startup: deployments must keep running exactly as before
 * (decision 2026-11-25). A missing, public-default or short secret is accepted but logged
 * as a loud warning on every boot until it is fixed on the server (OPS-01).
 * The old fallback value is kept so a server without JWT_SECRET behaves as it always did.
 *
 * Generate a proper one with:  openssl rand -base64 48
 */
export const MIN_JWT_SECRET_LENGTH = 32;

// The value the code used to fall back to (also in the sample .env). Public, so insecure.
export const LEGACY_DEFAULT_SECRET = 'dev_secret_key_change_me';

export type JwtSecretProblem = 'missing' | 'public-default' | 'too-short';

/** What is wrong with a secret value, or null if it is fine. */
export function checkJwtSecret(
  secret: string | undefined,
): JwtSecretProblem | null {
  const s = secret?.trim();
  if (!s) return 'missing';
  if (s === LEGACY_DEFAULT_SECRET) return 'public-default';
  if (s.length < MIN_JWT_SECRET_LENGTH) return 'too-short';
  return null;
}

const MESSAGES: Record<JwtSecretProblem, string> = {
  missing: `JWT_SECRET is not set; using the legacy public default. Anyone who knows it can forge login tokens.`,
  'public-default': `JWT_SECRET is the legacy public default. Anyone who knows it can forge login tokens.`,
  'too-short': `JWT_SECRET is shorter than ${MIN_JWT_SECRET_LENGTH} characters and may be guessable.`,
};

let warned = false;

export function getJwtSecret(env: NodeJS.ProcessEnv = process.env): string {
  const problem = checkJwtSecret(env.JWT_SECRET);
  if (problem && !warned) {
    warned = true;
    new Logger('JwtSecret').warn(
      `⚠️  INSECURE: ${MESSAGES[problem]} Fix: set JWT_SECRET in .env (openssl rand -base64 48). See OPS-01 in docs/TECH_DEBT.md.`,
    );
  }
  return env.JWT_SECRET?.trim() || LEGACY_DEFAULT_SECRET;
}
