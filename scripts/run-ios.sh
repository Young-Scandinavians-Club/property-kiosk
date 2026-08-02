#!/usr/bin/env bash
# Runs the app in the iOS Simulator, checking and installing prerequisites first.
# Defaults to an iPad (this is a kiosk app that runs on tablets, not phones).
# Override with: IOS_SIMULATOR_DEVICE="iPhone 15" make ios
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ "$(uname)" != "Darwin" ]]; then
  echo "error: the iOS Simulator only runs on macOS (you're on $(uname))." >&2
  exit 1
fi

echo "==> Checking Xcode command line tools..."
if ! xcode-select -p >/dev/null 2>&1; then
  echo "error: Xcode command line tools not found." >&2
  echo "  Install Xcode from the App Store, then run: xcode-select --install" >&2
  exit 1
fi

echo "==> Checking CocoaPods..."
if ! command -v pod >/dev/null 2>&1; then
  echo "  CocoaPods not found — installing via gem (you may be prompted for your password)..."
  sudo gem install cocoapods
fi

echo "==> Checking node_modules..."
if [[ ! -d node_modules ]]; then
  echo "  node_modules missing — running npm install..."
  npm install
fi

# ios/ is gitignored and regenerated on demand (managed workflow — nothing in
# it should be hand-edited). Regenerating on every run guarantees it always
# matches whatever's actually in node_modules; otherwise a leftover project
# from before a dependency bump can reference symbols that no longer exist
# in the currently installed native packages, failing the build with a
# confusing compiler error instead of an obvious "stale project" message.
echo "==> Regenerating native iOS project (expo prebuild --clean)..."
npx expo prebuild --clean --platform ios

echo "==> Checking for an iPad simulator..."
IPAD_DEVICE="${IOS_SIMULATOR_DEVICE:-}"

if [[ -z "$IPAD_DEVICE" ]]; then
  # Look for an already-created iPad simulator instance first.
  IPAD_DEVICE="$(
    xcrun simctl list devices available 2>/dev/null \
      | grep -E "^\s+iPad" \
      | sed -E 's/^[[:space:]]+//; s/ \([A-F0-9-]+\).*$//' \
      | head -n1 || true
  )"
fi

if [[ -z "$IPAD_DEVICE" ]]; then
  echo "  No iPad simulator found — creating one..."
  DEVICETYPE_LINE="$(xcrun simctl list devicetypes 2>/dev/null | grep "iPad" | head -n1 || true)"
  RUNTIME_ID="$(
    xcrun simctl list runtimes available 2>/dev/null \
      | grep "iOS" \
      | grep -oE 'com\.apple\.CoreSimulator\.SimRuntime\.iOS-[0-9-]+' \
      | head -n1 || true
  )"

  if [[ -z "$DEVICETYPE_LINE" || -z "$RUNTIME_ID" ]]; then
    echo "error: no iPad device type or iOS runtime available to create a simulator from." >&2
    echo "  Open Xcode > Settings > Platforms and install an iOS simulator runtime." >&2
    exit 1
  fi

  DEVICETYPE_ID="$(echo "$DEVICETYPE_LINE" | grep -oE '\(com\.apple\.CoreSimulator\.SimDeviceType\.[^)]+\)' | tr -d '()')"
  DEVICETYPE_NAME="$(echo "$DEVICETYPE_LINE" | sed -E 's/ \(com\.apple\.CoreSimulator\.SimDeviceType\.[^)]+\)$//')"

  xcrun simctl create "$DEVICETYPE_NAME" "$DEVICETYPE_ID" "$RUNTIME_ID" >/dev/null
  IPAD_DEVICE="$DEVICETYPE_NAME"
fi

echo "  Using: $IPAD_DEVICE"

echo "==> Opening Simulator..."
open -a Simulator

echo "==> Building and launching the app (npx expo run:ios --device \"$IPAD_DEVICE\")..."
exec npx expo run:ios --device "$IPAD_DEVICE"
