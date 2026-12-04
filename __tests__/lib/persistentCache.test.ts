import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  buildSnapshot,
  clearSwrCache,
  hydrateSwrCache,
  persistSwrCache,
  schedulePersist,
  swrCache,
} from '@/lib/persistentCache';

let mockBackend: string | null = 'https://api.example.test';
jest.mock('@/lib/checkInQueue', () => ({ activeBackend: () => mockBackend }));

const KEY = 'swr-cache:v1';

describe('persistent SWR cache', () => {
  beforeEach(async () => {
    mockBackend = 'https://api.example.test';
    swrCache.clear();
    await AsyncStorage.clear();
  });

  it('round-trips cached data across a "restart"', async () => {
    swrCache.set('upcomingEvents', { data: [{ id: 'e1', title: 'Midsummer' }] });
    swrCache.set('@"propertyInfo","tahoe",', { data: { name: 'Tahoe Cabin' } });
    await persistSwrCache();

    swrCache.clear(); // new process: memory is empty
    const loaded = await hydrateSwrCache();

    expect(loaded).toBe(2);
    expect(swrCache.get('upcomingEvents')).toEqual({ data: [{ id: 'e1', title: 'Midsummer' }] });
    expect(swrCache.get('@"propertyInfo","tahoe",')).toEqual({ data: { name: 'Tahoe Cabin' } });
  });

  it('saves only data: never SWR bookkeeping, errors or loading flags', () => {
    swrCache.set('upcomingEvents', { data: ['x'], error: new Error('offline'), isLoading: true });
    swrCache.set('$req$upcomingEvents', { anything: true });
    swrCache.set('failedOnly', { error: new Error('nope') });
    swrCache.set('empty', { data: undefined });

    expect(buildSnapshot().entries).toEqual([['upcomingEvents', { data: ['x'] }]]);
  });

  it('does not overwrite fresher in-memory data with the older saved copy', async () => {
    swrCache.set('upcomingEvents', { data: ['old'] });
    await persistSwrCache();

    swrCache.set('upcomingEvents', { data: ['fresh'] });
    await hydrateSwrCache();

    expect(swrCache.get('upcomingEvents')).toEqual({ data: ['fresh'] });
  });

  it('ignores a snapshot saved for a different backend', async () => {
    swrCache.set('upcomingEvents', { data: ['sandbox data'] });
    await persistSwrCache();
    swrCache.clear();

    mockBackend = 'https://prod.example.test';
    expect(await hydrateSwrCache()).toBe(0);
    expect(swrCache.size).toBe(0);
  });

  it('ignores a snapshot older than two weeks', async () => {
    swrCache.set('upcomingEvents', { data: ['stale'] });
    await persistSwrCache();
    swrCache.clear();

    const fifteenDays = 15 * 24 * 60 * 60 * 1000;
    expect(await hydrateSwrCache(Date.now() + fifteenDays)).toBe(0);
    expect(await hydrateSwrCache(Date.now() + 60_000)).toBe(1);
  });

  it.each([
    ['not JSON', '{oops'],
    ['wrong shape', JSON.stringify({ hello: 'world' })],
    [
      'bad entries',
      JSON.stringify({
        backend: 'https://api.example.test',
        savedAt: Date.now(),
        entries: [1, null, ['k']],
      }),
    ],
  ])('survives corrupt storage (%s)', async (_label, raw) => {
    await AsyncStorage.setItem(KEY, raw);
    await expect(hydrateSwrCache()).resolves.toBe(0);
    expect(swrCache.size).toBe(0);
  });

  it('returns 0 when nothing has been saved yet', async () => {
    await expect(hydrateSwrCache()).resolves.toBe(0);
  });

  it('still works in memory if the disk write fails', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const setItem = jest.spyOn(AsyncStorage, 'setItem');
    setItem.mockRejectedValueOnce(new Error('disk full'));
    swrCache.set('upcomingEvents', { data: ['x'] });

    await expect(persistSwrCache()).resolves.toBeUndefined();

    expect(swrCache.get('upcomingEvents')).toEqual({ data: ['x'] });
    warn.mockRestore();
  });

  it('clears memory and disk', async () => {
    swrCache.set('upcomingEvents', { data: ['x'] });
    await persistSwrCache();

    await clearSwrCache();

    expect(swrCache.size).toBe(0);
    expect(await AsyncStorage.getItem(KEY)).toBeNull();
  });

  describe('schedulePersist', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('coalesces a burst of fetches into a single write', async () => {
      const setItem = jest.spyOn(AsyncStorage, 'setItem');
      setItem.mockClear(); // the AsyncStorage mock is a shared jest.fn: drop earlier tests' calls
      swrCache.set('upcomingEvents', { data: ['x'] });

      schedulePersist();
      schedulePersist();
      schedulePersist();
      expect(setItem).not.toHaveBeenCalled();

      await jest.advanceTimersByTimeAsync(2_000);

      expect(setItem).toHaveBeenCalledTimes(1);
      expect(setItem.mock.calls[0]?.[0]).toBe(KEY);
    });
  });
});
