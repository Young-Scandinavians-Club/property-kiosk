import { requireOptionalNativeModule } from 'expo';

export interface KioskStatus {
  /** The app has been provisioned as Device Owner (via `dpm set-device-owner`). */
  isDeviceOwner: boolean;
  /** The screen is currently pinned in Lock Task Mode. */
  isLocked: boolean;
  /** An admin left kiosk mode; it stays off until the app process restarts. */
  suspended: boolean;
}

interface KioskLockNative {
  getStatus(): KioskStatus;
  exit(): void;
  resume(): void;
  releaseDeviceOwner(): void;
}

// Only present in Android builds that include this module (not iOS, web or jest).
const native = requireOptionalNativeModule<KioskLockNative>('KioskLock');

const UNAVAILABLE: KioskStatus = { isDeviceOwner: false, isLocked: false, suspended: false };

export const isKioskLockAvailable = native != null;

export function getKioskStatus(): KioskStatus {
  return native?.getStatus() ?? UNAVAILABLE;
}

/** Leave kiosk mode until the app restarts. */
export function exitKioskMode(): void {
  native?.exit();
}

export function resumeKioskMode(): void {
  native?.resume();
}

/** Leave kiosk mode and give up Device Owner (re-provision with adb to lock again). */
export function releaseDeviceOwner(): void {
  native?.releaseDeviceOwner();
}
