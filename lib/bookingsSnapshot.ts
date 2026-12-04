import AsyncStorage from '@react-native-async-storage/async-storage';

import { api, getSelectedProperty } from '@/api';
import type { Booking, PropertySlug } from '@/api';
import { activeBackend } from '@/lib/checkInQueue';
import { getTodayInTimeZone } from '@/lib/dateOnly';

/**
 * A saved copy of the property's current bookings, so a guest can still find
 * their reservation by last name when the internet is down.
 *
 * The server's lookup (`Bookings.search_bookings_by_last_name`) returns bookings
 * at the property whose *member's* last name matches case-insensitively and who
 * are staying today (check-in <= today < check-out, Pacific time). The list
 * endpoint's default window (a week back to a month ahead) contains every such
 * booking, so we save that and apply the same rules locally.
 */

const STORAGE_KEY = 'bookings-snapshot:v1';
/** A snapshot older than this is too stale to trust for check-in (who's already checked in, etc.). */
export const MAX_SNAPSHOT_AGE_MS = 3 * 24 * 60 * 60 * 1000;

type Stored = {
  backend: string | null;
  property: PropertySlug;
  savedAt: number;
  bookings: Booking[];
};

/** Same matching rules as the server's last-name lookup. `today` is "YYYY-MM-DD" in Pacific time. */
export function matchStayingBookings(
  bookings: readonly Booking[],
  lastName: string,
  today: string
): Booking[] {
  const wanted = lastName.trim().toLowerCase();
  if (wanted === '') return [];

  return bookings
    .filter(
      (b) =>
        b.member !== null &&
        b.member.last_name.trim().toLowerCase() === wanted &&
        b.checkin_date <= today &&
        b.checkout_date > today
    )
    .sort((a, b) =>
      a.checkin_date < b.checkin_date ? 1 : a.checkin_date > b.checkin_date ? -1 : 0
    );
}

/** Fetch the current bookings and save them. Throws if the fetch fails (the old snapshot is kept). */
export async function refreshBookingsSnapshot(now = Date.now()): Promise<void> {
  const property = getSelectedProperty();
  const res = await api.bookingsList({ property });
  const stored: Stored = {
    backend: activeBackend(),
    property,
    savedAt: now,
    bookings: [...res.data],
  };
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
}

async function loadSnapshot(now: number): Promise<Stored | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const stored = JSON.parse(raw) as Partial<Stored>;
    if (!Array.isArray(stored.bookings) || typeof stored.savedAt !== 'number') return null;
    if (stored.backend !== activeBackend() || stored.property !== getSelectedProperty())
      return null;
    if (now - stored.savedAt > MAX_SNAPSHOT_AGE_MS) return null;
    return stored as Stored;
  } catch {
    return null;
  }
}

export interface SavedLookup {
  bookings: Booking[];
  /** When the saved copy was taken (ms since epoch). */
  savedAt: number;
}

/**
 * Look a last name up in the saved copy. Returns null when there is no usable
 * snapshot (never saved, other backend/property, or too old) — as opposed to an
 * empty `bookings` list, which means "we looked, and nobody matched".
 */
export async function searchSavedBookings(
  lastName: string,
  now = Date.now()
): Promise<SavedLookup | null> {
  const stored = await loadSnapshot(now);
  if (!stored) return null;
  return {
    bookings: matchStayingBookings(stored.bookings, lastName, getTodayInTimeZone()),
    savedAt: stored.savedAt,
  };
}

export async function clearBookingsSnapshot(): Promise<void> {
  try {
    await AsyncStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing useful to do.
  }
}
