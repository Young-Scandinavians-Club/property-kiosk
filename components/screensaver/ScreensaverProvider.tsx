import type { NavigationContainerRef } from '@react-navigation/native';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { CameraMotionSensor } from './CameraMotionSensor';
import { Screensaver } from './Screensaver';

import type { RootStackParamList } from '@/components/navigation/types';
import { useOtaUpdates } from '@/lib/useOtaUpdates';
import { useUpcomingEvents } from '@/lib/useUpcomingEvents';

const DEFAULT_IDLE_SECONDS = 60;
const MIN_IDLE_SECONDS = 5;

/** Optional `EXPO_PUBLIC_SCREENSAVER_IDLE_SECONDS` override (handy for tuning or demos). */
function resolveIdleMs(): number {
  const seconds = Number(process.env.EXPO_PUBLIC_SCREENSAVER_IDLE_SECONDS);
  return (
    (Number.isFinite(seconds) && seconds >= MIN_IDLE_SECONDS ? seconds : DEFAULT_IDLE_SECONDS) *
    1000
  );
}

/** How long the home screen must sit untouched before the screensaver starts. */
export const SCREENSAVER_IDLE_MS = resolveIdleMs();
const TICK_MS = 1_000;

type Props = {
  children: ReactNode;
  navigationRef: React.RefObject<NavigationContainerRef<RootStackParamList> | null>;
};

/**
 * Shows an event-showcase screensaver on the kiosk's home screen after a
 * period of inactivity.
 *
 * - Starts only on the Landing screen. Every other screen is already returned to
 *   Landing by IdleTimeoutProvider, and a guest mid check-in must never be
 *   interrupted by it.
 * - Ends on any touch (the touch is consumed, so it can't trigger a button
 *   underneath) or when the front camera sees movement in front of the tablet.
 * - The camera only runs while the screensaver is showing.
 */
export function ScreensaverProvider({ children, navigationRef }: Props) {
  const [active, setActive] = useState(false);
  const [motionAvailable, setMotionAvailable] = useState(true);
  const { data: events } = useUpcomingEvents();
  // A downloaded app update is applied only while the screensaver is up (nobody is mid-flow).
  useOtaUpdates(active);

  // Real values are set before first paint in the layout effect below; the
  // placeholders just keep Date.now() out of render.
  const lastActivityRef = useRef(0);
  const lastRouteRef = useRef<string | null>(null);

  const wake = useCallback(() => {
    lastActivityRef.current = Date.now();
    setActive(false);
  }, []);

  useLayoutEffect(() => {
    lastActivityRef.current = Date.now();
  }, []);

  useEffect(() => {
    if (active) return;

    const tick = () => {
      const now = Date.now();
      const route = navigationRef.current?.getCurrentRoute()?.name ?? null;

      // Landing on a new screen (e.g. IdleTimeoutProvider sending guests home)
      // counts as activity, so the screensaver waits a full idle period after it.
      if (route !== lastRouteRef.current) {
        lastRouteRef.current = route;
        lastActivityRef.current = now;
      }

      if (route === 'Landing' && now - lastActivityRef.current >= SCREENSAVER_IDLE_MS) {
        setMotionAvailable(true); // retry the camera on every screensaver run
        setActive(true);
      }
    };

    const id = setInterval(tick, TICK_MS);
    return () => clearInterval(id);
  }, [active, navigationRef]);

  return (
    <View
      className="flex-1"
      onStartShouldSetResponderCapture={() => {
        lastActivityRef.current = Date.now();
        return false;
      }}>
      {children}
      {active && motionAvailable ? (
        <CameraMotionSensor onMotion={wake} onUnavailable={() => setMotionAvailable(false)} />
      ) : null}
      {active ? (
        <Screensaver events={events} onDismiss={wake} motionActive={motionAvailable} />
      ) : null}
    </View>
  );
}
