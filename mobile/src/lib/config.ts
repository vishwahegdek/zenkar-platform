/**
 * Backend base URL, ending in /api.
 * - Default: staging (orderdemo.zenkar.in), so development never touches real data.
 * - Production builds set EXPO_PUBLIC_API_URL in eas.json → order.zenkar.in.
 * - Local backend: put EXPO_PUBLIC_API_URL=http://<your-PC-LAN-IP>:3000/api in mobile/.env.local
 *   (gitignored). The phone must be on the same Wi-Fi; `localhost` won't work from a phone.
 */
const STAGING_API_URL = 'https://orderdemo.zenkar.in/api';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL || STAGING_API_URL).replace(/\/+$/, '');
