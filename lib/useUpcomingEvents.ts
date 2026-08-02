import useSWR from 'swr';

import { api, isApiConfigured } from '@/api';
import type { Event } from '@/api';
import { parseDateOnly } from '@/lib/dateOnly';

const MAX_UPCOMING = 5;

const RETRY_INTERVAL_MS = 15_000;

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

  return {
    data: upcoming as readonly Event[] | undefined,
    error,
    isLoading,
  };
}
