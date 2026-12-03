import NetInfo from '@react-native-community/netinfo';
import { useEffect } from 'react';

import { api } from '@/api';
import { flushQueue, type QueuedItem } from '@/lib/checkInQueue';

/** Replay one queued record against the API. */
export function sendQueuedItem(item: QueuedItem): Promise<unknown> {
  return item.kind === 'check_in' ? api.checkIn(item.payload) : api.addSignatures(item.payload);
}

export function flushPending() {
  return flushQueue(sendQueuedItem);
}

const RETRY_INTERVAL_MS = 60_000;

/**
 * Mount once at the app root. Flushes the offline queue on launch, whenever
 * connectivity returns, and periodically while records are still waiting.
 */
export function useQueueSync(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;

    const run = () => {
      flushPending().catch(() => undefined);
    };

    run();
    const unsubscribeNet = NetInfo.addEventListener((state) => {
      if (state.isConnected && state.isInternetReachable !== false) run();
    });
    const timer = setInterval(run, RETRY_INTERVAL_MS);

    return () => {
      unsubscribeNet();
      clearInterval(timer);
    };
  }, [enabled]);
}
