# YSC Property Kiosk

A React Native (Expo) kiosk app for property check-in at Young Scandinavians Club (YSC) locations. Guests use the kiosk to check in, view rules, and manage group bookings for Tahoe and Clear Lake properties.

The kiosk **replaces the paper sign-in book**: every adult signs for themselves on the tablet, parents/legal guardians sign for children, and each signature is stored with the exact rules text they saw. See [docs/COMPLIANCE.md](docs/COMPLIANCE.md) for how this maps to California e-signature and waiver requirements and what the club still has to do (attorney review, paper binder, etc.).

## Prerequisites

- **Node.js** 22.13+ or 24.3+ (LTS recommended; required by the Expo SDK 58 tooling)
- **npm** or **yarn**
- **Expo Go** (for quick testing on a physical device) or **Xcode** / **Android Studio** (for simulators and native builds)
- **iOS Simulator** or **Android Emulator** (optional, for local development)

## Getting Started

### 1. Clone and install

```bash
git clone <repository-url>
cd property-kiosk
npm install
```

### 2. Configure the API

The app needs an API key to talk to the YSC booking backend. You can configure it in one of two ways:

**Option A: Environment variables** (recommended for development)

Create a `.env` file in the project root (or export these in your shell):

```bash
EXPO_PUBLIC_KIOSK_API_KEY=dev-kiosk-key
EXPO_PUBLIC_API_ENVIRONMENT=local   # or: sandbox | prod
```

- `EXPO_PUBLIC_KIOSK_API_KEY` (or `KIOSK_API_KEY`) — required
- `EXPO_PUBLIC_API_ENVIRONMENT` — `local` | `sandbox` | `prod` (default: `local`)
- `EXPO_PUBLIC_API_BASE_URL` — optional override for a custom base URL

**Option B: In-app setup**

If no API key is set, the app shows an **ApiKeySetupScreen** on first launch. Enter the API key, choose environment (Local / Sandbox / Production), and property (Tahoe / Clear Lake). Config is stored securely via `expo-secure-store`.

**Dev API key:** Use `dev-kiosk-key` for sandbox, local, or prod testing. See [docs/API_TESTING.md](docs/API_TESTING.md).

### 3. Start the app

```bash
npm start
```

Then:

- Press **`a`** for Android emulator
- Press **`i`** for iOS simulator
- Press **`w`** for web
- Scan the QR code with Expo Go on a physical device

### 4. Local backend (optional)

For `local` environment, the app expects the backend at:

- **iOS Simulator:** `http://localhost:4000`
- **Android Emulator:** `http://10.0.2.2:4000` (host machine)

Run the YSC backend locally on port 4000 if you want to test against it.

## Project Structure

```
property-kiosk/
├── api/                 # API client, config, types
├── components/
│   ├── navigation/      # App navigator, screens
│   ├── screens/         # Landing, CheckIn, RulesInfo, Group, ApiKeySetup
│   ├── screensaver/     # Idle event-showcase screensaver + camera motion wake
│   ├── SignFlow.tsx     # Read rules → sign (per person) and review
│   └── SignaturePad.tsx # Finger/stylus signature capture (vector strokes)
├── lib/                 # Hooks, storage, utils (usePropertyInfo, apiStorage, etc.)
│   ├── waiver.ts        # Waiver/consent/release text + version + SHA-256
│   ├── signers.ts       # Who must sign; sign-in validation
│   └── checkInQueue.ts  # Offline queue for signed check-ins (replayed when online)
├── assets/              # Images, icons, vehicle SVGs
├── docs/                # API_TESTING.md, VEHICLE_DATA_DEBUG.md
├── __tests__/           # Jest tests
└── App.tsx              # Entry point
```

**Path alias:** `@/` maps to the project root (e.g. `@/components/screens/LandingScreen`).

## Scripts

| Command | Description |
|---------|-------------|
| `npm start` | Start Expo dev server |
| `npm run web` | Run in web browser |
| `npm run android` | Run on Android (native build) |
| `npm run ios` | Run on iOS (native build) |
| `npm run prebuild` | Generate native `ios/` and `android/` folders |
| `npm run lint` | Run ESLint + Prettier check |
| `npm run format` | Fix ESLint + Prettier |
| `npm run typecheck` | TypeScript check (`tsc --noEmit`) |
| `npm test` | Run Jest tests |
| `npm run test:watch` | Jest in watch mode |
| `npm run test:ci` | Jest for CI |

## Testing

```bash
npm test
```

Tests use Jest with `jest-expo` and `@testing-library/react-native`. See `__tests__/` for screen, navigation, and API tests.

## Build

For native builds:

```bash
npm run prebuild   # Generates ios/ and android/
npm run ios        # Build and run on iOS
npm run android    # Build and run on Android
```

## Over-the-air updates (EAS Update)

The kiosk updates itself, so you don't need to visit the tablet for JS, styling, copy or asset changes.

- `expo-updates` is configured in `app.json` (`runtimeVersion` uses the `fingerprint` policy; the build's channel is `production`).
- `lib/useOtaUpdates.ts` (mounted in `ScreensaverProvider`) checks for a published update on launch and every 15 minutes, and downloads it in the background. It restarts into the new version **only while the screensaver is showing**, so a guest mid check-in is never interrupted.
- Only **release** builds take updates. Debug builds (`make android`) load JS from Metro and ignore them.

**One-time setup** (needs your Expo account; this writes the project ID and update URL into `app.json`):

```bash
npx eas-cli login
npx eas-cli init
npx eas-cli update:configure
```

Then build and install the release app on the tablet once, with `make android-release` or `npx eas-cli build -p android --profile production`.

**Shipping a change from then on:**

```bash
make update MSG="Fix waiver scroll"   # = eas update --channel production
```

The tablet picks it up within ~15 minutes and applies it the next time the screensaver starts.

**What can't go over the air.** Anything that changes native code needs a new build installed on the tablet: a new native dependency or Expo SDK bump, edits to `modules/kiosk-lock` or `plugins/`, and `app.json` native settings (permissions, icon, package name). The `fingerprint` runtime version makes this safe: such a build gets a new runtime version, so older installs never receive an incompatible JS bundle. Check what a change needs with `npx expo-updates fingerprint:generate`, and compare it against the previous fingerprint.

**Rollback:** `npx eas-cli update:republish` an earlier update to the `production` channel (or `update:rollback-to-embedded`). Test risky changes on a spare device first by building the `preview` profile (channel `preview`) and publishing with `--channel preview`.

## Tech Stack

- **Expo** SDK 58
- **React Native** 0.88, **React** 19.3
- **TypeScript** (strict mode)
- **NativeWind** (Tailwind CSS for React Native)
- **React Navigation** (native stack)
- **SWR** for data fetching
- **expo-secure-store** for API config storage

## Environment Reference

| Variable | Description |
|----------|-------------|
| `EXPO_PUBLIC_KIOSK_API_KEY` | Kiosk API key (required) |
| `KIOSK_API_KEY` | Alternative to `EXPO_PUBLIC_KIOSK_API_KEY` |
| `EXPO_PUBLIC_API_ENVIRONMENT` | `local` \| `sandbox` \| `prod` |
| `EXPO_PUBLIC_API_BASE_URL` | Custom API base URL override |
| `EXPO_PUBLIC_SCREENSAVER_IDLE_SECONDS` | Idle time on the home screen before the screensaver starts (default `60`, minimum `5`) |

## Screensaver

After 60 seconds untouched on the home screen, the kiosk shows an animated screensaver cycling through the club's upcoming events (cover photo, date, time, location, price). With no events it shows the club logo and a welcome. A large **"Touch anywhere to check in"** prompt makes it clear that tapping ends it.

- **Tap anywhere** ends the screensaver. The tap is consumed, so it can't press a button underneath.
- **Movement** in front of the tablet also ends it, using the front camera (see below).
- It only ever starts on the home screen, so a guest mid check-in is never interrupted. Other screens still return home on their own idle timeout (`IdleTimeoutProvider`), after which the screensaver follows.

**Camera motion detection** (`components/screensaver/CameraMotionSensor.tsx`, `lib/motionDetection.ts`)

- The camera runs **only while the screensaver is showing**. Roughly every 0.7 s it takes a tiny still (no shutter sound), reduces it to a 32×24 brightness grid in memory and compares it with the previous one. Overall brightness changes are cancelled out, and two consecutive moving frames are required, so lighting shifts and flickers don't wake it.
- Nothing is saved, displayed or sent anywhere.
- **First-time setup:** the OS asks for camera permission the first time the screensaver starts. Approve it once while setting up the tablet. If it is denied or the camera fails, the screensaver silently falls back to touch-only (the on-screen hint changes to match).
- Adds a native dependency, so rebuild after pulling this change (`npm run prebuild`, then `npm run ios` / `npm run android`). Expo Go is not enough on devices that need a custom build.
- Tablet display sleep is an OS setting. For an always-on kiosk, keep the display awake (or use Guided Access / Screen Pinning).

Tune sensitivity in `DEFAULT_MOTION_OPTIONS` (`lib/motionDetection.ts`) and the sampling rate in `CameraMotionSensor.tsx`. Slide timing and visuals are in `components/screensaver/Screensaver.tsx`.

## Working offline

Cabin internet drops, so the kiosk keeps the last good copy of everything and carries on:

| What | How it survives an outage |
|------|---------------------------|
| Events, rules & info (wifi, door code), calendar, "Whose car?" | Cached to disk (`lib/persistentCache.ts`) after every successful fetch and loaded **before the first screen renders** on launch, so it works even if the tablet restarts while offline. A failed refresh never replaces good data with an error screen; Landing shows a small "Showing saved events" note. Event cover photos are prefetched into the OS image cache. |
| Finding a reservation by last name | The check-in lookup falls back to a saved copy of the property's current bookings (`lib/bookingsSnapshot.ts`, refreshed every 5 min and whenever the connection returns) if the club can't be reached or doesn't answer within 10 s. It applies the same rules as the server (the member's last name, case-insensitive, staying today in Pacific time). |
| Signing and submitting a check-in | Already queued on the tablet and uploaded later (`lib/checkInQueue.ts`). |
| Waiver "already signed?" check | Falls back to asking for a full signature. |

Things to know:

- Data refreshes in the background while online: events every minute, calendar every 2 minutes, rules/info every 10 minutes.
- Saved data is tied to the backend (environment) and property it came from, and is discarded if it is older than 14 days (the reservation copy: 3 days). Switching environments never shows another environment's data.
- Offline results come from a saved copy, so a stay checked in within the last few minutes may still show as not checked in. The server resolves this when the queued check-in uploads.
- The cache and reservation copy are stored in the app's private storage (AsyncStorage), like the offline check-in queue. They include guest names and the property's wifi/door-code info, so treat a lost tablet accordingly (e.g. device passcode, remote wipe).
- `useCheckIn().state.resultsFromSavedCopy` is `true` when results came from the saved copy, if a screen wants to say so.

## Further Reading

- [docs/API_TESTING.md](docs/API_TESTING.md) — API key and testing
- [docs/VEHICLE_DATA_DEBUG.md](docs/VEHICLE_DATA_DEBUG.md) — Vehicle data structure from the backend
