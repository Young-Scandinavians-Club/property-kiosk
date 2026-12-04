import useSWR from 'swr';

import { api } from '@/api';
import type { PropertyInfo, PropertySlug } from '@/api';
import { staleFallback } from '@/lib/swr';

/** An always-on kiosk never regains "focus", so poll to pick up rule / wifi / door-code changes. */
const REFRESH_MS = 10 * 60_000;

export function usePropertyInfo(property: PropertySlug = 'tahoe') {
  const { data, error, isLoading, mutate } = useSWR(
    ['propertyInfo', property],
    () => api.propertyInfo(property).then((res) => res.data),
    { refreshInterval: REFRESH_MS }
  );

  return {
    data: data as PropertyInfo | undefined,
    // Cached info keeps showing if a refresh fails (e.g. the internet drops).
    ...staleFallback(data, error),
    // SWR reports "loading" on the first render even when cached data is already there;
    // only show a spinner/skeleton when there is genuinely nothing to display.
    isLoading: isLoading && data === undefined,
    mutate,
  };
}
