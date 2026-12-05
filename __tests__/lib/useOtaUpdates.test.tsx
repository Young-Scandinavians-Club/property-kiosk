import { act, renderHook } from '@testing-library/react-native';

import { OTA_CHECK_INTERVAL_MS, useOtaUpdates } from '@/lib/useOtaUpdates';

const mockUpdates = {
  isEnabled: true,
  isUpdatePending: false,
  checkForUpdateAsync: jest.fn(),
  fetchUpdateAsync: jest.fn(),
  reloadAsync: jest.fn(),
};

jest.mock('expo-updates', () => ({
  get isEnabled() {
    return mockUpdates.isEnabled;
  },
  useUpdates: () => ({ isUpdatePending: mockUpdates.isUpdatePending }),
  checkForUpdateAsync: (...args: unknown[]) => mockUpdates.checkForUpdateAsync(...args),
  fetchUpdateAsync: (...args: unknown[]) => mockUpdates.fetchUpdateAsync(...args),
  reloadAsync: (...args: unknown[]) => mockUpdates.reloadAsync(...args),
}));

describe('useOtaUpdates', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockUpdates.isEnabled = true;
    mockUpdates.isUpdatePending = false;
    mockUpdates.checkForUpdateAsync.mockReset().mockResolvedValue({ isAvailable: false });
    mockUpdates.fetchUpdateAsync.mockReset().mockResolvedValue({ isNew: true });
    mockUpdates.reloadAsync.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('checks on mount and downloads an available update', async () => {
    mockUpdates.checkForUpdateAsync.mockResolvedValue({ isAvailable: true });
    renderHook(() => useOtaUpdates(false));
    await act(async () => {});

    expect(mockUpdates.checkForUpdateAsync).toHaveBeenCalledTimes(1);
    expect(mockUpdates.fetchUpdateAsync).toHaveBeenCalledTimes(1);
  });

  it('does not download when nothing new is published', async () => {
    renderHook(() => useOtaUpdates(false));
    await act(async () => {});

    expect(mockUpdates.fetchUpdateAsync).not.toHaveBeenCalled();
  });

  it('keeps checking on an interval', async () => {
    renderHook(() => useOtaUpdates(false));
    await act(async () => {});
    await act(async () => {
      jest.advanceTimersByTime(OTA_CHECK_INTERVAL_MS);
    });

    expect(mockUpdates.checkForUpdateAsync).toHaveBeenCalledTimes(2);
  });

  it('survives a failed check and tries again next interval', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockUpdates.checkForUpdateAsync.mockRejectedValueOnce(new Error('offline'));
    renderHook(() => useOtaUpdates(false));
    await act(async () => {});
    await act(async () => {
      jest.advanceTimersByTime(OTA_CHECK_INTERVAL_MS);
    });

    expect(mockUpdates.checkForUpdateAsync).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });

  it('does not reload a pending update until it is safe to', async () => {
    mockUpdates.isUpdatePending = true;
    const { rerender } = renderHook(({ safe }: { safe: boolean }) => useOtaUpdates(safe), {
      initialProps: { safe: false },
    });
    await act(async () => {});
    expect(mockUpdates.reloadAsync).not.toHaveBeenCalled();

    rerender({ safe: true });
    await act(async () => {});
    expect(mockUpdates.reloadAsync).toHaveBeenCalledTimes(1);
  });

  it('does not reload when no update is pending', async () => {
    renderHook(() => useOtaUpdates(true));
    await act(async () => {});

    expect(mockUpdates.reloadAsync).not.toHaveBeenCalled();
  });

  it('does nothing when updates are disabled (dev builds)', async () => {
    mockUpdates.isEnabled = false;
    mockUpdates.isUpdatePending = true;
    renderHook(() => useOtaUpdates(true));
    await act(async () => {});

    expect(mockUpdates.checkForUpdateAsync).not.toHaveBeenCalled();
    expect(mockUpdates.reloadAsync).not.toHaveBeenCalled();
  });
});
