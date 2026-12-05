import * as Updates from 'expo-updates';
import { useEffect } from 'react';

/** How often the kiosk looks for a published update. It never restarts on its own, so
 *  expo-updates' check-on-launch alone would miss everything after the first boot. */
export const OTA_CHECK_INTERVAL_MS = 15 * 60_000;

/**
 * Keeps the kiosk on the latest published EAS Update without anyone touching it.
 *
 * - Checks on mount and every {@link OTA_CHECK_INTERVAL_MS}, downloading in the background.
 * - Only restarts into the new version while `safeToReload` is true (the screensaver is
 *   showing), so a guest mid check-in never sees the app reload under them.
 * - Does nothing in dev builds, Expo Go, or builds without an update URL
 *   (`Updates.isEnabled` is false there).
 */
export function useOtaUpdates(safeToReload: boolean): void {
  const { isUpdatePending } = Updates.useUpdates();

  useEffect(() => {
    if (!Updates.isEnabled) return;

    let checking = false;
    const check = async () => {
      if (checking) return;
      checking = true;
      try {
        const result = await Updates.checkForUpdateAsync();
        if (result.isAvailable) await Updates.fetchUpdateAsync();
      } catch (err) {
        // Offline, server hiccup, etc. — try again on the next interval.
        console.warn('[OTA] update check failed', err);
      } finally {
        checking = false;
      }
    };

    void check();
    const id = setInterval(() => void check(), OTA_CHECK_INTERVAL_MS);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (Updates.isEnabled && isUpdatePending && safeToReload) {
      Updates.reloadAsync().catch((err) => console.warn('[OTA] reload failed', err));
    }
  }, [isUpdatePending, safeToReload]);
}
