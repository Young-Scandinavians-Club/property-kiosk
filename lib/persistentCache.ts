import AsyncStorage from '@react-native-async-storage/async-storage';

import { activeBackend } from '@/lib/checkInQueue';

/**
 * Disk-backed cache for SWR, so the kiosk still has events, rules, wifi info
 * and the calendar after a restart that happens while the internet is down.
 *
 * - One shared in-memory Map is handed to SWR as its cache provider.
 * - Every successful fetch schedules a (debounced) snapshot of that Map to disk.
 * - On launch the snapshot is loaded back into the Map *before* any screen
 *   renders, so cached data shows instantly and SWR revalidates behind it.
 *
 * The snapshot is tagged with the backend it came from and is ignored if the
 * tablet has since been pointed at a different one.
 */

const STORAGE_KEY = 'swr-cache:v1';
/** Don't trust a snapshot older than this; better to show a loading state than very old rules. */
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const PERSIST_DEBOUNCE_MS = 1_500;

/** The cache provider handed to SWR. Entries look like `{ data, error?, ... }`. */
export const swrCache = new Map<string, unknown>();

type Snapshot = {
  backend: string | null;
  savedAt: number;
  entries: [string, unknown][];
};

/** SWR keeps its own bookkeeping ("$req$…", "$err$…") in the same Map; only data is worth saving. */
function isPersistableKey(key: string): boolean {
  return !key.startsWith('$');
}

function hasData(value: unknown): value is { data: unknown } {
  return (
    typeof value === 'object' && value !== null && (value as { data?: unknown }).data !== undefined
  );
}

/** Serializable snapshot of everything useful in the cache: just the data, never errors or loading flags. */
export function buildSnapshot(now = Date.now()): Snapshot {
  const entries: [string, unknown][] = [];
  for (const [key, value] of swrCache) {
    if (isPersistableKey(key) && hasData(value)) entries.push([key, { data: value.data }]);
  }
  return { backend: activeBackend(), savedAt: now, entries };
}

export async function persistSwrCache(): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(buildSnapshot()));
  } catch (err) {
    // Disk full or storage unavailable — the in-memory cache still works.
    console.warn('[persistentCache] could not save cache:', err);
  }
}

let persistTimer: ReturnType<typeof setTimeout> | undefined;

/** Save soon, coalescing bursts of fetches (e.g. several hooks resolving at once) into one write. */
export function schedulePersist(): void {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = undefined;
    void persistSwrCache();
  }, PERSIST_DEBOUNCE_MS);
}

/**
 * Load the saved snapshot into the cache. Never throws; a missing, corrupt,
 * expired or other-backend snapshot is simply ignored. Entries already in
 * memory (fresher than disk) win.
 */
export async function hydrateSwrCache(now = Date.now()): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return 0;

    const snapshot = JSON.parse(raw) as Partial<Snapshot>;
    if (!Array.isArray(snapshot.entries) || typeof snapshot.savedAt !== 'number') return 0;
    if (snapshot.backend !== activeBackend()) return 0;
    if (now - snapshot.savedAt > MAX_AGE_MS) return 0;

    let loaded = 0;
    for (const entry of snapshot.entries) {
      if (!Array.isArray(entry) || typeof entry[0] !== 'string') continue;
      const [key, value] = entry;
      if (!isPersistableKey(key) || !hasData(value) || swrCache.has(key)) continue;
      swrCache.set(key, value);
      loaded++;
    }
    return loaded;
  } catch {
    return 0;
  }
}

/** Forget everything, in memory and on disk (e.g. when the tablet is re-pointed at another backend). */
export async function clearSwrCache(): Promise<void> {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = undefined;
  swrCache.clear();
  try {
    await AsyncStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing useful to do.
  }
}
