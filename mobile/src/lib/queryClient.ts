import AsyncStorage from '@react-native-async-storage/async-storage';
import { SERVER_KEY } from './config';
import NetInfo from '@react-native-community/netinfo';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { QueryClient, onlineManager } from '@tanstack/react-query';
import { ApiError } from './api';

const DAY = 24 * 60 * 60 * 1000;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      gcTime: 7 * DAY, // keep data around so it can be persisted and shown offline
      staleTime: 30 * 1000,
      // Don't retry client errors (validation, auth, not found); retry network/server errors twice
      retry: (failureCount, error) =>
        !(error instanceof ApiError && error.status >= 400 && error.status < 500) && failureCount < 2,
    },
  },
});

/** Cached query data survives app restarts, so screens open instantly and work offline. */
export const queryPersister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: `zenkar.query-cache.${SERVER_KEY}`, // per server: never show one server's data on another
});

export const PERSIST_MAX_AGE = 7 * DAY;

// React Query pauses and resumes requests based on real connectivity
onlineManager.setEventListener((setOnline) =>
  NetInfo.addEventListener((state) => setOnline(state.isConnected !== false)),
);
