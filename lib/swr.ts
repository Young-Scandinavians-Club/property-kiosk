import NetInfo from '@react-native-community/netinfo';
import { AppState, type AppStateStatus } from 'react-native';
import type { SWRConfiguration } from 'swr';

import { schedulePersist, swrCache } from '@/lib/persistentCache';

/**
 * When a refresh fails but we already have data (e.g. the internet dropped),
 * keep showing that data instead of an error. `isStale` says the data couldn't
 * be refreshed, so a screen can show a small "saved copy" note if it wants.
 */
export function staleFallback<T>(data: T | undefined, error: unknown) {
  const hasData = data !== undefined && data !== null;
  return {
    error: hasData ? undefined : error,
    isStale: hasData && error !== undefined && error !== null,
  };
}

export const defaultFetcher = async (resource: RequestInfo | URL, init?: RequestInit) => {
  const res = await fetch(resource, init);
  if (!res.ok) {
    const err = new Error(`Request failed: ${res.status} ${res.statusText}`);
    (err as any).status = res.status;
    throw err;
  }
  const contentType = res.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) return res.json();
  return res.text();
};

export const swrConfig: SWRConfiguration = {
  fetcher: defaultFetcher as any,
  shouldRetryOnError: false,
  revalidateOnFocus: true,
  revalidateOnReconnect: true,
  dedupingInterval: 2000,
  focusThrottleInterval: 5000,
  // Disk-backed (see lib/persistentCache): data survives restarts and short outages.
  provider: () => swrCache as Map<string, never>,
  onSuccess: () => schedulePersist(),
  initFocus(callback) {
    let currentState = AppState.currentState as AppStateStatus;
    const sub = AppState.addEventListener('change', (nextState) => {
      const wasBackground = currentState === 'inactive' || currentState === 'background';
      const isActive = nextState === 'active';
      if (wasBackground && isActive) callback();
      currentState = nextState;
    });
    return () => sub.remove();
  },
  initReconnect(callback) {
    const unsub = NetInfo.addEventListener((state) => {
      if (state.isConnected) callback();
    });
    return () => unsub();
  },
};
