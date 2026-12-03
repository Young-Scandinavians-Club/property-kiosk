import * as SecureStore from 'expo-secure-store';

import { makeId } from '@/lib/ids';

const KEY = 'kiosk_device_id';
let cached: string | null = null;

/**
 * Stable identifier for this tablet, stored once in secure storage. It is
 * recorded with every signature so the club can tell which kiosk captured it.
 */
export async function getKioskDeviceId(): Promise<string> {
  if (cached) return cached;
  try {
    const stored = await SecureStore.getItemAsync(KEY);
    if (stored) {
      cached = stored;
      return stored;
    }
    const created = makeId('kiosk-');
    await SecureStore.setItemAsync(KEY, created);
    cached = created;
    return created;
  } catch {
    // Secure storage unavailable (e.g. web): fall back to a per-launch id.
    cached = cached ?? makeId('kiosk-');
    return cached;
  }
}
