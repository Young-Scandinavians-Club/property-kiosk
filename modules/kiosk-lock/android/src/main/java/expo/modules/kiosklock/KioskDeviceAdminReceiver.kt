package expo.modules.kiosklock

import android.app.admin.DeviceAdminReceiver

/**
 * Admin component for the kiosk. It needs no callbacks; it only has to exist so the
 * app can be made Device Owner:
 *
 *   adb shell dpm set-device-owner com.anonymous.ysc_property_kiosk/expo.modules.kiosklock.KioskDeviceAdminReceiver
 */
class KioskDeviceAdminReceiver : DeviceAdminReceiver()
