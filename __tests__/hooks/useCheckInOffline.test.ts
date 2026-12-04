import { act, renderHook } from '@testing-library/react-native';

import { ApiClientError } from '@/api/client';
import { useCheckIn } from '@/hooks/useCheckIn';

const mockBookingsLookup = jest.fn();
const mockSearchSaved = jest.fn();

jest.mock('@/api', () => ({
  api: {
    bookingsLookup: (...args: unknown[]) => mockBookingsLookup(...args),
    checkIn: jest.fn(),
    addSignatures: jest.fn(),
    waiverLookup: jest.fn(),
  },
}));

jest.mock('@/lib/bookingsSnapshot', () => ({
  searchSavedBookings: (...args: unknown[]) => mockSearchSaved(...args),
}));

jest.mock('@/lib/deviceId', () => ({
  getKioskDeviceId: () => Promise.resolve('kiosk-test'),
}));

const booking = {
  id: '1',
  reference_id: 'BK-ABC123',
  property: 'tahoe' as const,
  status: 'confirmed',
  checkin_date: '2025-03-20',
  checkout_date: '2025-03-22',
  guests_count: 1,
  children_count: 0,
  checked_in: false,
  booking_mode: 'direct',
  member: { id: 'm1', first_name: 'Jane', last_name: 'Smith', most_connected_country: 'SE' },
  rooms: [{ id: 'r1', name: 'Cabin A' }],
  guests: [],
  check_ins: [],
};

async function search(result: { current: ReturnType<typeof useCheckIn> }, name = 'Smith') {
  act(() => {
    result.current.actions.setLastName(name);
  });
  await act(async () => {
    await result.current.actions.handleSearch();
  });
}

describe('check-in lookup when the internet is down', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('uses the copy saved on the tablet when the network request fails', async () => {
    mockBookingsLookup.mockRejectedValue(new TypeError('Network request failed'));
    mockSearchSaved.mockResolvedValue({ bookings: [booking], savedAt: Date.now() });
    const { result } = renderHook(() => useCheckIn());

    await search(result);

    expect(mockSearchSaved).toHaveBeenCalledWith('Smith');
    expect(result.current.state.step).toBe('results');
    expect(result.current.state.bookings).toEqual([booking]);
    expect(result.current.state.resultsFromSavedCopy).toBe(true);
    expect(result.current.state.searchError).toBeNull();
  });

  it('also falls back when the server is erroring (5xx)', async () => {
    mockBookingsLookup.mockRejectedValue(new ApiClientError('Bad gateway', 502));
    mockSearchSaved.mockResolvedValue({ bookings: [booking], savedAt: Date.now() });
    const { result } = renderHook(() => useCheckIn());

    await search(result);

    expect(result.current.state.step).toBe('results');
    expect(result.current.state.resultsFromSavedCopy).toBe(true);
  });

  it('does not wait forever on a connection that is up but not working', async () => {
    jest.useFakeTimers();
    try {
      mockBookingsLookup.mockReturnValue(new Promise(() => undefined)); // never settles
      mockSearchSaved.mockResolvedValue({ bookings: [booking], savedAt: Date.now() });
      const { result } = renderHook(() => useCheckIn());

      act(() => {
        result.current.actions.setLastName('Smith');
      });
      let pending!: Promise<void>;
      act(() => {
        pending = result.current.actions.handleSearch();
      });
      expect(result.current.state.isSearching).toBe(true);

      await act(async () => {
        jest.advanceTimersByTime(10_000);
        await pending;
      });

      expect(result.current.state.isSearching).toBe(false);
      expect(result.current.state.step).toBe('results');
      expect(result.current.state.resultsFromSavedCopy).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  it('explains clearly when nothing saved matches', async () => {
    mockBookingsLookup.mockRejectedValue(new TypeError('Network request failed'));
    mockSearchSaved.mockResolvedValue({ bookings: [], savedAt: Date.now() });
    const { result } = renderHook(() => useCheckIn());

    await search(result, 'Nobody');

    expect(result.current.state.step).toBe('search');
    expect(result.current.state.searchError).toMatch(/can't reach the club/i);
    expect(result.current.state.resultsFromSavedCopy).toBe(false);
  });

  it('shows the original error when there is no usable saved copy', async () => {
    mockBookingsLookup.mockRejectedValue(new TypeError('Network request failed'));
    mockSearchSaved.mockResolvedValue(null);
    const { result } = renderHook(() => useCheckIn());

    await search(result);

    expect(result.current.state.step).toBe('search');
    expect(result.current.state.searchError).toBe('Network request failed');
  });

  it('does not use saved data when the server rejects the request itself', async () => {
    mockBookingsLookup.mockRejectedValue(new ApiClientError('Unauthorized', 401));
    const { result } = renderHook(() => useCheckIn());

    await search(result);

    expect(mockSearchSaved).not.toHaveBeenCalled();
    expect(result.current.state.searchError).toBe('Unauthorized');
    expect(result.current.state.step).toBe('search');
  });

  it('clears the saved-copy flag after a successful live search and when starting over', async () => {
    mockBookingsLookup.mockRejectedValueOnce(new TypeError('Network request failed'));
    mockSearchSaved.mockResolvedValue({ bookings: [booking], savedAt: Date.now() });
    const { result } = renderHook(() => useCheckIn());

    await search(result);
    expect(result.current.state.resultsFromSavedCopy).toBe(true);

    mockBookingsLookup.mockResolvedValueOnce({ data: [booking] });
    await search(result);
    expect(result.current.state.resultsFromSavedCopy).toBe(false);

    mockBookingsLookup.mockRejectedValueOnce(new TypeError('Network request failed'));
    await search(result);
    expect(result.current.state.resultsFromSavedCopy).toBe(true);
    act(() => {
      result.current.actions.handleStartOver();
    });
    expect(result.current.state.resultsFromSavedCopy).toBe(false);
  });
});
