import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Booking } from '@/api';
import { activeBackend } from '@/lib/checkInQueue';

/**
 * Vehicles a guest has registered on this tablet before, so a returning guest
 * can tap their car instead of re-entering it.
 *
 * Stored per booking holder (member id, or the primary guest's name when the
 * booking has no member account). Only type / color / make are kept, never a
 * plate, and entries expire after a year. The store is tagged with the backend
 * it came from and ignored if the tablet is re-pointed elsewhere.
 */

const STORAGE_KEY = 'saved-vehicles:v1';
/** Per holder; the oldest fall off first. */
const MAX_PER_OWNER = 6;
/** Forget cars not used for this long. */
const MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;

export interface VehicleDetails {
  type: string;
  color: string;
  make: string;
}

export interface SavedVehicle extends VehicleDetails {
  /** Stable for a given type/color/make, so re-saving the same car updates it. */
  id: string;
  /** Epoch ms of the last check-in this car was registered on. */
  lastUsedAt: number;
}

type Store = {
  backend: string | null;
  owners: Record<string, SavedVehicle[]>;
};

function normalize(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

/** Identity of a car for de-duplication (case-insensitive). */
export function vehicleKey(v: VehicleDetails): string {
  return [v.type, v.color, v.make].map((p) => normalize(p).toLowerCase()).join('|');
}

/** True when there is nothing worth registering. */
export function isBlankVehicle(v: VehicleDetails): boolean {
  return !normalize(v.type) && !normalize(v.color) && !normalize(v.make);
}

/**
 * Who a saved car belongs to. Null when the booking gives us nothing stable to
 * key on (then nothing is remembered).
 */
export function vehicleOwnerKey(booking: Booking): string | null {
  if (booking.member?.id) return `member:${booking.member.id}`;
  const primary = booking.guests.find((g) => g.is_primary);
  const name = primary ? normalize(`${primary.first_name} ${primary.last_name}`).toLowerCase() : '';
  return name ? `guest:${name}` : null;
}

function isSavedVehicle(value: unknown): value is SavedVehicle {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === 'string' &&
    typeof v.type === 'string' &&
    typeof v.color === 'string' &&
    typeof v.make === 'string' &&
    typeof v.lastUsedAt === 'number'
  );
}

async function readStore(): Promise<Store> {
  const empty: Store = { backend: activeBackend(), owners: {} };
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<Store>;
    if (parsed.backend !== activeBackend() || typeof parsed.owners !== 'object' || !parsed.owners) {
      return empty;
    }
    const owners: Record<string, SavedVehicle[]> = {};
    for (const [key, list] of Object.entries(parsed.owners)) {
      if (Array.isArray(list)) owners[key] = list.filter(isSavedVehicle);
    }
    return { backend: empty.backend, owners };
  } catch {
    return empty;
  }
}

function fresh(list: SavedVehicle[], now: number): SavedVehicle[] {
  return list
    .filter((v) => now - v.lastUsedAt <= MAX_AGE_MS)
    .sort((a, b) => b.lastUsedAt - a.lastUsedAt);
}

/** Saved cars for one holder, most recently used first. Never throws. */
export async function loadSavedVehicles(
  ownerKey: string | null,
  now = Date.now()
): Promise<SavedVehicle[]> {
  if (!ownerKey) return [];
  const store = await readStore();
  return fresh(store.owners[ownerKey] ?? [], now);
}

/** Ids of the cars from the holder's most recent check-in: sensible ones to preselect. */
export function mostRecentIds(saved: readonly SavedVehicle[]): string[] {
  const newest = Math.max(0, ...saved.map((v) => v.lastUsedAt));
  return saved.filter((v) => v.lastUsedAt === newest).map((v) => v.id);
}

/**
 * Remember the cars registered on a check-in. Merges with what is already
 * saved (same car just gets a new "last used" time). Never throws: failing to
 * remember a car must not affect the check-in.
 */
export async function rememberVehicles(
  ownerKey: string | null,
  vehicles: readonly VehicleDetails[],
  now = Date.now()
): Promise<void> {
  if (!ownerKey) return;
  const used = vehicles.filter((v) => !isBlankVehicle(v));
  if (used.length === 0) return;

  try {
    const store = await readStore();
    const byKey = new Map<string, SavedVehicle>();
    for (const v of store.owners[ownerKey] ?? []) byKey.set(v.id, v);
    for (const v of used) {
      const id = vehicleKey(v);
      byKey.set(id, {
        id,
        type: normalize(v.type),
        color: normalize(v.color),
        make: normalize(v.make),
        lastUsedAt: now,
      });
    }
    store.owners[ownerKey] = fresh([...byKey.values()], now).slice(0, MAX_PER_OWNER);

    // Drop other holders' expired cars so the store doesn't grow forever.
    for (const [key, list] of Object.entries(store.owners)) {
      const kept = fresh(list, now);
      if (kept.length === 0) delete store.owners[key];
      else store.owners[key] = kept;
    }

    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch (err) {
    console.warn('[savedVehicles] could not save vehicles:', err);
  }
}

/** Forget every saved car (e.g. when the tablet is re-pointed at another backend). */
export async function clearSavedVehicles(): Promise<void> {
  try {
    await AsyncStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing useful to do.
  }
}
