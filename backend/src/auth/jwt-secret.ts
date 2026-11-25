/**
 * The JWT signing secret. There is deliberately no fallback: a missing or guessable secret
 * lets anyone forge a login token, so the app refuses to start instead. [BE-04]
 *
 * Generate one with:  openssl rand -base64 48
 */
export const MIN_JWT_SECRET_LENGTH = 32;

// Values that have appeared in this repo (code fallbacks / sample .env). Never valid.
const KNOWN_PUBLIC_SECRETS = new Set(['dev_secret_key_change_me']);

export function getJwtSecret(env: NodeJS.ProcessEnv = process.env): string {
  const secret = env.JWT_SECRET?.trim();
  const fix =
    'Set JWT_SECRET in the .env file (generate one with: openssl rand -base64 48).';

  if (!secret) {
    throw new Error(`JWT_SECRET is not set. ${fix}`);
  }
  if (KNOWN_PUBLIC_SECRETS.has(secret)) {
    throw new Error(
      `JWT_SECRET is set to a publicly known default value, so anyone could forge login tokens. ${fix}`,
    );
  }
  if (secret.length < MIN_JWT_SECRET_LENGTH) {
    throw new Error(
      `JWT_SECRET is too short (${secret.length} characters, minimum ${MIN_JWT_SECRET_LENGTH}). ${fix}`,
    );
  }
  return secret;
}
