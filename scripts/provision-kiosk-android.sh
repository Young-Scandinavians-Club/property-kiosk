#!/usr/bin/env bash
# Makes the installed kiosk app Device Owner, so MainActivity pins itself in Lock Task Mode
# (see modules/kiosk-lock). Safe to run any time and as often as you like:
#   - waits until the app is installed on the connected device/emulator
#   - does nothing if the app is already Device Owner (reinstalling keeps that status)
#   - never fails the caller: if provisioning is refused it prints why and exits 0
#
# Android only allows adb to set a Device Owner on a device with no accounts and a single
# user. A fresh emulator qualifies; a physical tablet usually needs a factory reset first.
#
# Used by scripts/run-android.sh (in the background). Skip it with KIOSK_LOCK=0.
# Wait budget for the first install (seconds): KIOSK_LOCK_WAIT_SECONDS (default 1200).
set -uo pipefail

PKG="com.anonymous.ysc_property_kiosk"
ADMIN="$PKG/expo.modules.kiosklock.KioskDeviceAdminReceiver"
ACTIVITY="$PKG/.MainActivity"
WAIT_SECONDS="${KIOSK_LOCK_WAIT_SECONDS:-1200}"

say() { echo "[kiosk-lock] $*"; }

if [[ "${KIOSK_LOCK:-1}" == "0" ]]; then
  say "KIOSK_LOCK=0 — skipping Lock Task Mode provisioning."
  exit 0
fi

ANDROID_SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
ADB="adb"
[[ -n "$ANDROID_SDK" && -x "$ANDROID_SDK/platform-tools/adb" ]] && ADB="$ANDROID_SDK/platform-tools/adb"
if ! command -v "$ADB" >/dev/null 2>&1; then
  say "adb not found — cannot provision Lock Task Mode."
  exit 0
fi

is_installed() { "$ADB" shell pm list packages "$PKG" 2>/dev/null | tr -d '\r' | grep -qx "package:$PKG"; }
is_device_owner() { "$ADB" shell dpm list-owners 2>/dev/null | tr -d '\r' | grep -q "admin=$PKG/"; }

"$ADB" wait-for-device

waited=0
until is_installed; do
  if (( waited >= WAIT_SECONDS )); then
    say "Gave up waiting for $PKG to be installed."
    exit 0
  fi
  sleep 3
  waited=$((waited + 3))
done

if is_device_owner; then
  say "Already Device Owner — the app will lock itself when it is in the foreground."
  exit 0
fi

out="$("$ADB" shell dpm set-device-owner "$ADMIN" 2>&1 | tr -d '\r')"
if is_device_owner; then
  say "Provisioned as Device Owner. Relaunching so it enters Lock Task Mode."
  # The lock engages when the activity comes to the foreground, so bounce it once.
  "$ADB" shell input keyevent KEYCODE_HOME >/dev/null 2>&1
  sleep 1
  "$ADB" shell am start -n "$ACTIVITY" >/dev/null 2>&1
else
  say "Could not set Device Owner, so the app will run WITHOUT Lock Task Mode:"
  echo "$out" | sed 's/^/[kiosk-lock]   /'
  say "Usually this means the device already has an account or extra user. Use a fresh"
  say "emulator (wipe data) or factory-reset the tablet, then run: scripts/provision-kiosk-android.sh"
fi
exit 0
