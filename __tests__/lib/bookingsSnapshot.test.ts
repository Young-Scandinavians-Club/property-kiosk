import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Booking } from '@/api';
import {
  MAX_SNAPSHOT_AGE_MS,
  clearBookingsSnapshot,
  matchStayingBookings,
  refreshBookingsSnapshot,
  searchSavedBookings,
} from '@/lib/bookingsSnapshot';

const mockBookingsList = jest.fn();
let mockBackend: string | null = 'https://api.example.test';
let mockProperty: 'tahoe' | 'clear_lake' = 'tahoe';

jest.mock('@/api', () => ({
  api: { bookingsList: (...args: unknown[]) => mockBookingsList(...args) },
  getSelectedProperty: () => mockProperty,
}));
jest.mock('@/lib/checkInQueue', () => ({ activeBackend: () => mockBackend }));
jest.mock('@/lib/dateOnly', () => ({ getTodayInTimeZone: () => '2025-03-21' }));

function booking(overrides: Partial<Booking> & { last?: string | null } = {}): Booking {
  const { last = 'Smith', ...rest } = overrides;
  return {
    id: 'b1',
    reference_id: 'BK-1',
    property: 'tahoe',
    status: 'confirmed',
    checkin_date: '2025-03-20',
    checkout_date: '2025-03-23',
    guests_count: 2,
    children_count: 0,
    checked_in: false,
    booking_mode: 'direct',
    member:
      last === null
        ? null
        : { id: 'm1', first_name: 'Jane', last_name: last, most_connected_country: 'SE' },
    rooms: [],
    guests: [],
    check_ins: [],
    ...rest,
  };
}

describe('matchStayingBookings (mirrors the server lookup)', () => {
  const today = '2025-03-21';

  it('matches the member last name case-insensitively, ignoring surrounding spaces', () => {
    const list = [booking()];
    expect(matchStayingBookings(list, 'smith', today)).toHaveLength(1);
    expect(matchStayingBookings(list, '  SMITH ', today)).toHaveLength(1);
    expect(matchStayingBookings(list, 'Smyth', today)).toHaveLength(0);
  });

  it('requires an exact last name, not a prefix', () => {
    expect(matchStayingBookings([booking({ last: 'Smithson' })], 'Smith', today)).toHaveLength(0);
  });

  it('only returns stays that include today: check-in inclusive, check-out exclusive', () => {
    const arrivesToday = booking({
      id: 'a',
      checkin_date: '2025-03-21',
      checkout_date: '2025-03-24',
    });
    const leavesToday = booking({
      id: 'b',
      checkin_date: '2025-03-18',
      checkout_date: '2025-03-21',
    });
    const tomorrow = booking({ id: 'c', checkin_date: '2025-03-22', checkout_date: '2025-03-25' });
    const past = booking({ id: 'd', checkin_date: '2025-03-10', checkout_date: '2025-03-12' });

    const ids = matchStayingBookings(
      [arrivesToday, leavesToday, tomorrow, past],
      'Smith',
      today
    ).map((b) => b.id);
    expect(ids).toEqual(['a']);
  });

  it('skips bookings with no linked member, like the server join does', () => {
    expect(matchStayingBookings([booking({ last: null })], 'Smith', today)).toHaveLength(0);
  });

  it('returns the most recent check-in first', () => {
    const older = booking({ id: 'old', checkin_date: '2025-03-15', checkout_date: '2025-03-25' });
    const newer = booking({ id: 'new', checkin_date: '2025-03-20', checkout_date: '2025-03-25' });
    expect(matchStayingBookings([older, newer], 'Smith', today).map((b) => b.id)).toEqual([
      'new',
      'old',
    ]);
  });

  it('matches nothing for a blank name', () => {
    expect(matchStayingBookings([booking()], '   ', today)).toEqual([]);
  });
});

describe('saved bookings snapshot', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    mockBackend = 'https://api.example.test';
    mockProperty = 'tahoe';
    await AsyncStorage.clear();
  });

  it('saves the current bookings and finds a guest from them later', async () => {
    mockBookingsList.mockResolvedValue({ data: [booking(), booking({ id: 'b2', last: 'Jones' })] });

    await refreshBookingsSnapshot(1_000);
    const result = await searchSavedBookings('jones', 2_000);

    expect(mockBookingsList).toHaveBeenCalledWith({ property: 'tahoe' });
    expect(result?.savedAt).toBe(1_000);
    expect(result?.bookings.map((b) => b.id)).toEqual(['b2']);
  });

  it('distinguishes "nobody matched" (empty list) from "nothing saved" (null)', async () => {
    expect(await searchSavedBookings('Smith')).toBeNull();

    mockBookingsList.mockResolvedValue({ data: [booking()] });
    await refreshBookingsSnapshot();
    expect((await searchSavedBookings('Nobody'))?.bookings).toEqual([]);
  });

  it('keeps the previous snapshot when a refresh fails', async () => {
    mockBookingsList.mockResolvedValueOnce({ data: [booking()] });
    await refreshBookingsSnapshot(1_000);

    mockBookingsList.mockRejectedValueOnce(new TypeError('Network request failed'));
    await expect(refreshBookingsSnapshot(2_000)).rejects.toThrow();

    expect((await searchSavedBookings('Smith', 3_000))?.bookings).toHaveLength(1);
  });

  it('ignores a snapshot that is too old to trust', async () => {
    mockBookingsList.mockResolvedValue({ data: [booking()] });
    await refreshBookingsSnapshot(1_000);

    expect(await searchSavedBookings('Smith', 1_000 + MAX_SNAPSHOT_AGE_MS - 1)).not.toBeNull();
    expect(await searchSavedBookings('Smith', 1_000 + MAX_SNAPSHOT_AGE_MS + 1)).toBeNull();
  });

  it('ignores a snapshot taken from another backend or property', async () => {
    mockBookingsList.mockResolvedValue({ data: [booking()] });
    await refreshBookingsSnapshot();

    mockBackend = 'https://other.example.test';
    expect(await searchSavedBookings('Smith')).toBeNull();

    mockBackend = 'https://api.example.test';
    mockProperty = 'clear_lake';
    expect(await searchSavedBookings('Smith')).toBeNull();
  });

  it('treats corrupt storage as nothing saved', async () => {
    await AsyncStorage.setItem('bookings-snapshot:v1', '{not json');
    expect(await searchSavedBookings('Smith')).toBeNull();
  });

  it('can be cleared', async () => {
    mockBookingsList.mockResolvedValue({ data: [booking()] });
    await refreshBookingsSnapshot();
    await clearBookingsSnapshot();
    expect(await searchSavedBookings('Smith')).toBeNull();
  });
});
