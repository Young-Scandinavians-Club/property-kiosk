import { Platform } from 'react-native';

import { getApiConfig } from '@/api';

/**
 * Rewrites a `localhost` URL so it's reachable from the running device.
 *
 * The backend can return absolute `localhost` URLs for assets hosted on a
 * different port than the API itself (e.g. MinIO in local dev, typically on
 * :9000 while the API is on :4000). Only the hostname is swapped — the port
 * is left untouched, since assuming the asset shares the API's port breaks
 * URLs that don't.
 *
 * - Android emulator: `localhost` refers to the emulator itself, not the
 *   host machine, so it's swapped for `10.0.2.2`.
 * - Physical device pointed at a custom (non-localhost) API base URL: the
 *   API's configured hostname is reused, since that's presumably the dev
 *   machine's reachable LAN IP.
 * - Otherwise (iOS Simulator, web, or no rewrite target found): returned
 *   unchanged, since `localhost` already resolves correctly there.
 */
export function resolveLocalhostForDevice(url: string): string {
  if (!url.includes('localhost')) return url;

  try {
    const apiHost = new URL(getApiConfig().baseUrl).hostname;
    if (apiHost !== 'localhost') {
      return url.replace(/localhost/g, apiHost);
    }
  } catch {
    // getApiConfig() not configured yet, or an unparseable URL — fall through.
  }

  return Platform.OS === 'android' ? url.replace(/localhost/g, '10.0.2.2') : url;
}
