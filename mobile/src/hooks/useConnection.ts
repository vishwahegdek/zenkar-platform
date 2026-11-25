import { useNetInfo } from '@react-native-community/netinfo';
import { useQuery } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';

export type ConnectionState = 'online' | 'offline' | 'server-down';

/**
 * "offline" = the phone has no internet; "server-down" = internet works but the Zenkar API
 * doesn't answer (GET /api/health). Lets screens say which one it is.
 */
export function useConnection(): ConnectionState {
  const net = useNetInfo();
  const deviceOffline = net.isConnected === false;

  const health = useQuery({
    queryKey: ['health'],
    queryFn: async () => {
      try {
        return await api.get<{ status: string }>('/health', { timeoutMs: 8000 });
      } catch (e) {
        // An older backend without /health still answered → it's up
        if (e instanceof ApiError && e.status === 404) return { status: 'ok' };
        throw e;
      }
    },
    enabled: !deviceOffline,
    refetchInterval: 60_000,
    retry: 1,
    gcTime: 0, // never persist health results
  });

  if (deviceOffline) return 'offline';
  if (health.isError) return 'server-down';
  return 'online';
}
