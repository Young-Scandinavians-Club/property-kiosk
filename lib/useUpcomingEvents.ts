import { useEffect } from 'react';
import { Image } from 'react-native';
import useSWR from 'swr';

import { api, isApiConfigured } from '@/api';
import type { Event } from '@/api';
import { parseDateOnly } from '@/lib/dateOnly';
import { getEventCoverUrl } from '@/lib/eventDisplay';
import { staleFallback } from '@/lib/swr';

const MAX_UPCOMING = 5;

const RETRY_INTERVAL_MS = 15_000;

/**
 * Ask the OS image cache to hold the event covers now, while we're online, so
 * they still draw if the internet drops later. Best effort; failures are fine.
 */
function prefetchCovers(events: readonly Event[]) {
  for (const event of events) {
    const url = getEventCoverUrl(event);
    if (!url) continue;
    try {
      Promise.resolve(Image.prefetch?.(url)).catch(() => undefined);
    } catch {
      // Prefetch isn't supported everywhere (e.g. some web builds).
    }
  }
}

export function useUpcomingEvents() {
  const { data, error, isLoading } = useSWR(
    isApiConfigured() ? 'upcomingEvents' : null,
    () => api.eventsList({ page: 1, page_size: 20 }).then((res) => res.data),
    {
      refreshInterval: 60_000,
      revalidateOnFocus: true,
      onError: (err) => console.error('[useUpcomingEvents] fetch error:', err),
      // Retry indefinitely with a fixed delay. SWR's default caps at 5 retries;
      // a custom handler with no count-check runs forever.
      onErrorRetry: (_err, _key, _config, revalidate, { retryCount }) => {
        setTimeout(() => revalidate({ retryCount }), RETRY_INTERVAL_MS);
      },
    }
  );

  const now = new Date();

  const upcoming = data
    ? [...data]
        .filter((e) => e.start_date != null && parseDateOnly(e.start_date) >= now)
        .sort(
          (a, b) => parseDateOnly(a.start_date!).getTime() - parseDateOnly(b.start_date!).getTime()
        )
        .slice(0, MAX_UPCOMING)
    : undefined;

  useEffect(() => {
    if (upcoming && upcoming.length > 0) prefetchCovers(upcoming);
    // Re-run only when the fetched list changes, not on every render's fresh `upcoming` array.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  return {
    data: upcoming as readonly Event[] | undefined,
    // Saved events keep showing if a refresh fails (e.g. the internet drops).
    ...staleFallback(data, error),
    // SWR reports "loading" on the first render even when cached data is already there;
    // only show a spinner/skeleton when there is genuinely nothing to display.
    isLoading: isLoading && data === undefined,
  };
}
