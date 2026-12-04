import * as SecureStore from 'expo-secure-store';

import { makeId } from '@/lib/ids';

const KEY = 'kiosk_device_id';

/** The tablet's persisted id, once we have read or written it. */
let durable: string | null = null;
/** Used only while secure storage is unavailable; never treated as the tablet's id. */
let fallback: string | null = null;
let inFlight: Promise<string> | null = null;

async function load(): Promise<string> {
  try {
    const stored = await SecureStore.getItemAsync(KEY);
    if (stored) {
      durable = stored;
      return stored;
    }
    const created = makeId('kiosk-');
    await SecureStore.setItemAsync(KEY, created);
    durable = created;
    return created;
  } catch {
    // Secure storage unavailable (e.g. web): keep one temporary id for now and
    // try storage again on the next call.
    fallback = fallback ?? makeId('kiosk-');
    return fallback;
  }
}

/**
 * Stable identifier for this tablet, stored once in secure storage. It is
 * recorded with every signature so the club can tell which kiosk captured it.
 * Concurrent first calls share one initialization so they cannot mint two ids.
 */
export function getKioskDeviceId(): Promise<string> {
  if (durable) return Promise.resolve(durable);
  inFlight ??= load().finally(() => {
    inFlight = null;
  });
  return inFlight;
}
