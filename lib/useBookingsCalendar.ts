import useSWR from 'swr';

import { api } from '@/api';
import type { BookingsCalendarResponse, IsoDateString, PropertySlug } from '@/api';
import { staleFallback } from '@/lib/swr';

/** Who's staying changes through the day, and a kiosk never regains "focus", so poll. */
const REFRESH_MS = 2 * 60_000;

export function useBookingsCalendar(
  property: PropertySlug,
  startDate: IsoDateString,
  endDate: IsoDateString
) {
  const { data, error, isLoading, mutate } = useSWR(
    ['bookingsCalendar', property, startDate, endDate],
    () => api.bookingsCalendar({ property, start_date: startDate, end_date: endDate }),
    { refreshInterval: REFRESH_MS }
  );

  return {
    data: data as BookingsCalendarResponse | undefined,
    // The last calendar keeps showing if a refresh fails (e.g. the internet drops).
    ...staleFallback(data, error),
    // SWR reports "loading" on the first render even when cached data is already there;
    // only show a spinner/skeleton when there is genuinely nothing to display.
    isLoading: isLoading && data === undefined,
    mutate,
  };
}
