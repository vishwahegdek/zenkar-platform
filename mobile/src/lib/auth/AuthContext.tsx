import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, ApiError, setAuthToken, setUnauthorizedHandler } from '../api';
import { queryClient, queryPersister } from '../queryClient';
import { clearSession, loadSession, saveSession, type SessionUser } from './session';

type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut'; reason?: 'expired' }
  | { status: 'signedIn'; user: SessionUser };

type AuthContextValue = AuthState & {
  signIn: (username: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

type LoginResponse = { access_token: string; user: SessionUser };

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });

  const endSession = useCallback(async (reason?: 'expired') => {
    setAuthToken(null);
    await clearSession();
    // Don't leave the previous user's data on the phone
    queryClient.clear();
    await queryPersister.removeClient();
    setState({ status: 'signedOut', reason });
  }, []);

  // Restore the saved session without a network round-trip, so the app works offline.
  // An expired token is caught by the first API call (401 → signed out).
  useEffect(() => {
    let cancelled = false;
    loadSession().then((session) => {
      if (cancelled) return;
      if (session) {
        setAuthToken(session.token);
        setState({ status: 'signedIn', user: session.user });
      } else {
        setState({ status: 'signedOut' });
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => void endSession('expired'));
    return () => setUnauthorizedHandler(null);
  }, [endSession]);

  const signIn = useCallback(async (username: string, password: string) => {
    try {
      const res = await api.post<LoginResponse>('/auth/login', { username: username.trim(), password });
      await saveSession({ token: res.access_token, user: res.user });
      setAuthToken(res.access_token);
      setState({ status: 'signedIn', user: res.user });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        throw new ApiError('Wrong username or password.', 401);
      }
      throw e;
    }
  }, []);

  const signOut = useCallback(() => endSession(), [endSession]);

  const value = useMemo(() => ({ ...state, signIn, signOut }), [state, signIn, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
