package expo.modules.kiosklock

import android.app.ActivityManager
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Pins the app in Lock Task Mode (full kiosk: no home/recents, no notification shade)
 * when it has been made Device Owner. On any device where it is NOT Device Owner every
 * lock call is a harmless no-op, so ordinary development builds are unaffected.
 *
 * Independently of that, it keeps the system bars hidden (immersive mode) so no screen
 * is left with a navigation bar or the tablet taskbar eating space at the bottom. A swipe
 * from the edge shows them transiently; they hide again on their own.
 */
class KioskLockModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val dpm: DevicePolicyManager
    get() = context.getSystemService(DevicePolicyManager::class.java)

  private val admin: ComponentName
    get() = ComponentName(context, KioskDeviceAdminReceiver::class.java)

  private val isDeviceOwner: Boolean
    get() = dpm.isDeviceOwnerApp(context.packageName)

  private val isLocked: Boolean
    get() = context.getSystemService(ActivityManager::class.java).lockTaskModeState !=
      ActivityManager.LOCK_TASK_MODE_NONE

  /** Set by an admin exit; cleared when the process restarts (so a relaunch locks again). */
  @Volatile private var suspended = false

  override fun definition() = ModuleDefinition {
    Name("KioskLock")

    // Fires on every Activity onResume, including the first launch.
    OnActivityEntersForeground {
      setSystemBarsHidden(!suspended)
      enterLockTaskIfAllowed()
    }

    Function("getStatus") {
      mapOf(
        "isDeviceOwner" to isDeviceOwner,
        "isLocked" to isLocked,
        "suspended" to suspended,
      )
    }

    /** Leave kiosk mode until the app process restarts (or `resume()` is called). */
    Function("exit") {
      suspended = true
      setSystemBarsHidden(false)
      stopLockTask()
    }

    Function("resume") {
      suspended = false
      setSystemBarsHidden(true)
      enterLockTaskIfAllowed()
    }

    /** Undo provisioning: leave lock mode and give up Device Owner. */
    Function("releaseDeviceOwner") {
      suspended = true
      setSystemBarsHidden(false)
      stopLockTask()
      if (isDeviceOwner) {
        dpm.setLockTaskPackages(admin, emptyArray())
        @Suppress("DEPRECATION")
        dpm.clearDeviceOwnerApp(context.packageName)
      }
    }
  }

  private fun setSystemBarsHidden(hidden: Boolean) {
    val activity = appContext.currentActivity ?: return
    activity.runOnUiThread {
      val window = activity.window
      val controller = WindowCompat.getInsetsController(window, window.decorView)
      if (hidden) {
        controller.systemBarsBehavior =
          WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        controller.hide(WindowInsetsCompat.Type.systemBars())
      } else {
        controller.show(WindowInsetsCompat.Type.systemBars())
      }
    }
  }

  private fun enterLockTaskIfAllowed() {
    if (suspended) return
    val activity = appContext.currentActivity ?: return
    // setLockTaskPackages throws SecurityException unless we are Device Owner.
    if (!isDeviceOwner) return
    val pkg = context.packageName
    dpm.setLockTaskPackages(admin, arrayOf(pkg))
    if (dpm.isLockTaskPermitted(pkg) && !isLocked) {
      activity.runOnUiThread { runCatching { activity.startLockTask() } }
    }
  }

  private fun stopLockTask() {
    val activity = appContext.currentActivity ?: return
    if (isLocked) {
      activity.runOnUiThread { runCatching { activity.stopLockTask() } }
    }
  }
}
