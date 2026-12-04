import NetInfo from '@react-native-community/netinfo';
import { useEffect } from 'react';

import { refreshBookingsSnapshot } from '@/lib/bookingsSnapshot';

const REFRESH_INTERVAL_MS = 5 * 60_000;

/**
 * Mount once at the app root. Keeps the saved copy of today's bookings fresh —
 * on launch, every few minutes, and whenever connectivity returns — so the
 * last-name lookup still works if the internet drops. Failures are silent: the
 * previous snapshot simply stays in place.
 */
export function useBookingsSnapshotSync(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;

    const run = () => {
      refreshBookingsSnapshot().catch(() => undefined);
    };

    run();
    const unsubscribeNet = NetInfo.addEventListener((state) => {
      if (state.isConnected && state.isInternetReachable !== false) run();
    });
    const timer = setInterval(run, REFRESH_INTERVAL_MS);

    return () => {
      unsubscribeNet();
      clearInterval(timer);
    };
  }, [enabled]);
}
