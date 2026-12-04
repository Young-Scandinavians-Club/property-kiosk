import type * as DeviceId from '@/lib/deviceId';

const store = new Map<string, string>();
const mockGet = jest.fn(async (k: string) => store.get(k) ?? null);
const mockSet = jest.fn(async (k: string, v: string) => {
  store.set(k, v);
});

jest.mock('expo-secure-store', () => ({
  getItemAsync: (k: string) => mockGet(k),
  setItemAsync: (k: string, v: string) => mockSet(k, v),
}));

function freshModule(): typeof DeviceId {
  let mod!: typeof DeviceId;
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    mod = require('@/lib/deviceId');
  });
  return mod;
}

describe('getKioskDeviceId', () => {
  beforeEach(() => {
    store.clear();
    mockGet.mockClear();
    mockSet.mockClear();
  });

  it('creates and persists one id', async () => {
    const { getKioskDeviceId } = freshModule();
    const id = await getKioskDeviceId();
    expect(id).toMatch(/^kiosk-/);
    expect(store.get('kiosk_device_id')).toBe(id);
    expect(await getKioskDeviceId()).toBe(id);
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  it('concurrent first calls share one initialization (no two ids)', async () => {
    const { getKioskDeviceId } = freshModule();
    const [a, b, c] = await Promise.all([
      getKioskDeviceId(),
      getKioskDeviceId(),
      getKioskDeviceId(),
    ]);
    expect(a).toBe(b);
    expect(b).toBe(c);
    expect(mockSet).toHaveBeenCalledTimes(1);
  });

  it('keeps the existing id', async () => {
    store.set('kiosk_device_id', 'kiosk-original');
    const { getKioskDeviceId } = freshModule();
    expect(await getKioskDeviceId()).toBe('kiosk-original');
    expect(mockSet).not.toHaveBeenCalled();
  });

  it('does not treat a temporary fallback as the tablet id once storage recovers', async () => {
    store.set('kiosk_device_id', 'kiosk-original');
    const { getKioskDeviceId } = freshModule();

    mockGet.mockRejectedValueOnce(new Error('keychain locked'));
    const temp = await getKioskDeviceId();
    expect(temp).not.toBe('kiosk-original');

    // Still unavailable: reuse the same temporary id.
    mockGet.mockRejectedValueOnce(new Error('keychain locked'));
    expect(await getKioskDeviceId()).toBe(temp);

    // Recovered: the real id wins and sticks.
    expect(await getKioskDeviceId()).toBe('kiosk-original');
    expect(await getKioskDeviceId()).toBe('kiosk-original');
  });
});
