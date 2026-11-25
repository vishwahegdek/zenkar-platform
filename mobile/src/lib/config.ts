import * as Updates from 'expo-updates';

/**
 * Backend base URL, ending in /api, chosen by the build's update channel (eas.json):
 * - "production" (or "production-…") builds always use order.zenkar.in. Fixed by channel rather than an env var,
 *   because an over-the-air update is bundled on the developer's machine and would otherwise
 *   pick up whatever EXPO_PUBLIC_API_URL / .env.local happens to be there.
 * - "preview" builds use staging (orderdemo.zenkar.in).
 * - Development (Expo Go / dev client, no channel): EXPO_PUBLIC_API_URL if set, else staging,
 *   so development never touches real data. Local backend: put
 *   EXPO_PUBLIC_API_URL=http://<your-PC-LAN-IP>:3000/api in mobile/.env.local (gitignored);
 *   the phone must be on the same Wi-Fi.
 */
const PRODUCTION_API_URL = 'https://order.zenkar.in/api';
const STAGING_API_URL = 'https://orderdemo.zenkar.in/api';

function pickApiUrl(): string {
  const channel = Updates.channel;
  // Any production channel (eas.json "production", or a "production-…" one EAS tooling may add)
  if (channel?.startsWith('production')) return PRODUCTION_API_URL;
  if (channel === 'preview') return STAGING_API_URL;
  return process.env.EXPO_PUBLIC_API_URL || STAGING_API_URL;
}

export const API_URL = pickApiUrl().replace(/\/+$/, '');

