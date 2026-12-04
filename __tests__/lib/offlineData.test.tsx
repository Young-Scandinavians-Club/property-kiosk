import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SWRConfig } from 'swr';

import { hydrateSwrCache, persistSwrCache, swrCache } from '@/lib/persistentCache';
import { staleFallback, swrConfig } from '@/lib/swr';
import { useBookingsCalendar } from '@/lib/useBookingsCalendar';
import { usePropertyInfo } from '@/lib/usePropertyInfo';
import { useUpcomingEvents } from '@/lib/useUpcomingEvents';

const mockPropertyInfo = jest.fn();
const mockBookingsCalendar = jest.fn();
const mockEventsList = jest.fn();

jest.mock('@/api', () => ({
  api: {
    propertyInfo: (...a: unknown[]) => mockPropertyInfo(...a),
    bookingsCalendar: (...a: unknown[]) => mockBookingsCalendar(...a),
    eventsList: (...a: unknown[]) => mockEventsList(...a),
  },
  isApiConfigured: () => true,
}));
jest.mock('@/lib/checkInQueue', () => ({ activeBackend: () => 'https://api.example.test' }));
jest.mock('@/lib/eventDisplay', () => ({ getEventCoverUrl: () => null }));
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { addEventListener: () => () => undefined },
}));

const info = { name: 'Tahoe Cabin', tabs: [], rooms: [] };
const calendar = { data: {}, start_date: '2025-03-20', end_date: '2025-03-21' };
const event = { id: 'e1', title: 'Midsummer', start_date: '2099-06-21', cover_image: null };

const wrapper = ({ children }: { children: ReactNode }) => (
  <SWRConfig value={{ ...swrConfig, dedupingInterval: 0 }}>{children}</SWRConfig>
);

/** Simulates the tablet rebooting: process memory is gone, only disk survives. */
async function restartTablet() {
  await persistSwrCache();
  swrCache.clear();
  await hydrateSwrCache();
}

describe('staleFallback', () => {
  it('hides the error while there is still data to show, and flags the data as stale', () => {
    expect(staleFallback({ a: 1 }, new Error('offline'))).toEqual({
      error: undefined,
      isStale: true,
    });
  });

  it('surfaces the error when there is nothing cached to show', () => {
    const err = new Error('offline');
    expect(staleFallback(undefined, err)).toEqual({ error: err, isStale: false });
  });

  it('is quiet when all is well', () => {
    expect(staleFallback({ a: 1 }, undefined)).toEqual({ error: undefined, isStale: false });
  });
});

describe('everything keeps working when the internet drops', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    swrCache.clear();
    await AsyncStorage.clear();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('keeps showing property info when a refresh fails', async () => {
    mockPropertyInfo.mockResolvedValueOnce({ data: info });
    const { result } = renderHook(() => usePropertyInfo('tahoe'), { wrapper });
    await waitFor(() => expect(result.current.data).toEqual(info));

    mockPropertyInfo.mockRejectedValue(new TypeError('Network request failed'));
    await act(async () => {
      await result.current.mutate().catch(() => undefined);
    });

    await waitFor(() => expect(result.current.isStale).toBe(true));
    expect(result.current.data).toEqual(info);
    expect(result.current.error).toBeUndefined(); // so screens don't swap to an error page
  });

  it('has property info, calendar and events on screen immediately after a restart while offline', async () => {
    // Online: everything loads once.
    mockPropertyInfo.mockResolvedValue({ data: info });
    mockBookingsCalendar.mockResolvedValue(calendar);
    mockEventsList.mockResolvedValue({ data: [event] });
    const online = renderHook(
      () => ({
        info: usePropertyInfo('tahoe'),
        calendar: useBookingsCalendar('tahoe', '2025-03-20', '2025-03-21'),
        events: useUpcomingEvents(),
      }),
      { wrapper }
    );
    await waitFor(() => {
      expect(online.result.current.info.data).toBeDefined();
      expect(online.result.current.calendar.data).toBeDefined();
      expect(online.result.current.events.data).toHaveLength(1);
    });
    online.unmount();

    // The tablet restarts, and the internet is still down.
    await restartTablet();
    const offlineError = new TypeError('Network request failed');
    mockPropertyInfo.mockRejectedValue(offlineError);
    mockBookingsCalendar.mockRejectedValue(offlineError);
    mockEventsList.mockRejectedValue(offlineError);

    const offline = renderHook(
      () => ({
        info: usePropertyInfo('tahoe'),
        calendar: useBookingsCalendar('tahoe', '2025-03-20', '2025-03-21'),
        events: useUpcomingEvents(),
      }),
      { wrapper }
    );

    // Data is there on the very first render — no loading spinner, no error.
    expect(offline.result.current.info.data).toEqual(info);
    expect(offline.result.current.info.isLoading).toBe(false);
    expect(offline.result.current.calendar.data).toEqual(calendar);
    expect(offline.result.current.events.data).toEqual([event]);

    // ...and it stays that way once the failed refreshes come back.
    await waitFor(() => expect(mockPropertyInfo).toHaveBeenCalled());
    await waitFor(() => expect(offline.result.current.info.isStale).toBe(true));
    expect(offline.result.current.info.error).toBeUndefined();
    expect(offline.result.current.info.data).toEqual(info);
    expect(offline.result.current.calendar.error).toBeUndefined();
    expect(offline.result.current.events.error).toBeUndefined();
    expect(offline.result.current.events.data).toEqual([event]);
  });

  it('still reports the error when offline with nothing ever cached', async () => {
    const offlineError = new TypeError('Network request failed');
    mockPropertyInfo.mockRejectedValue(offlineError);
    const { result } = renderHook(() => usePropertyInfo('tahoe'), { wrapper });

    await waitFor(() => expect(result.current.error).toBe(offlineError));
    expect(result.current.data).toBeUndefined();
    expect(result.current.isStale).toBe(false);
  });
});
