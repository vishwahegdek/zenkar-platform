import * as SecureStore from 'expo-secure-store';
import { API_URL } from '@/lib/config';

export type SessionUser = { id: number; username: string };
export type Session = { token: string; user: SessionUser };

// Android Keystore-backed storage (expo-secure-store). Keys: alphanumerics, '.', '-', '_'.
const TOKEN_KEY = 'zenkar.token';
const USER_KEY = 'zenkar.user';
/** The server the saved login belongs to; a login from another server is dropped. */
const SERVER_KEY = 'zenkar.server';

export async function loadSession(): Promise<Session | null> {
  try {
    const [token, userJson, server] = await Promise.all([
      SecureStore.getItemAsync(TOKEN_KEY),
      SecureStore.getItemAsync(USER_KEY),
      SecureStore.getItemAsync(SERVER_KEY),
    ]);
    if (!token || !userJson) return null;
    if (server !== API_URL) {
      // Signed in to a different server (or before this check existed): sign in again
      await clearSession();
      return null;
    }
    return { token, user: JSON.parse(userJson) as SessionUser };
  } catch {
    return null; // unreadable (e.g. keystore reset) → sign in again
  }
}

export async function saveSession(session: Session) {
  await SecureStore.setItemAsync(TOKEN_KEY, session.token);
  await SecureStore.setItemAsync(USER_KEY, JSON.stringify(session.user));
  await SecureStore.setItemAsync(SERVER_KEY, API_URL);
}

export async function clearSession() {
  await Promise.all([SecureStore.deleteItemAsync(TOKEN_KEY), SecureStore.deleteItemAsync(USER_KEY), SecureStore.deleteItemAsync(SERVER_KEY)]);
}
