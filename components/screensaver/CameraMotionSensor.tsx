import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';

import {
  MotionDetector,
  lumaGridFromJpegBase64,
  pickSmallestPictureSize,
} from '@/lib/motionDetection';

/** How often to sample the camera. Fast enough to catch someone walking up, gentle on the tablet. */
const POLL_MS = 700;
/** Give the camera a moment to start and settle its exposure before the first sample. */
const START_DELAY_MS = 600;
/** Consecutive failed captures before we give up and fall back to touch-only. */
const MAX_CONSECUTIVE_FAILURES = 5;
/** iOS capture preset (CIF) — small, always supported by the front camera. */
const IOS_PICTURE_SIZE = '352x288';

type Props = {
  /** Called when movement in front of the tablet is detected. */
  onMotion: () => void;
  /** Called if the camera can't be used (permission denied, hardware error, undecodable frames). */
  onUnavailable?: () => void;
};

/**
 * Invisible front-camera motion sensor. Mount it only while it is needed
 * (the screensaver); unmounting releases the camera.
 *
 * Privacy: frames are sampled as small JPEGs, reduced to a coarse brightness
 * grid in memory and immediately discarded. Nothing is stored, displayed or
 * sent anywhere, and the shutter sound / flash animation are disabled.
 */
export function CameraMotionSensor({ onMotion, onUnavailable }: Props) {
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const [pictureSize, setPictureSize] = useState<string | undefined>(
    Platform.OS === 'ios' ? IOS_PICTURE_SIZE : undefined
  );
  const [ready, setReady] = useState(false);

  // Latest callbacks, so the sampling loop never restarts just because a parent re-rendered.
  const onMotionRef = useRef(onMotion);
  const onUnavailableRef = useRef(onUnavailable);
  useEffect(() => {
    onMotionRef.current = onMotion;
    onUnavailableRef.current = onUnavailable;
  });

  const granted = permission?.granted === true;
  const permissionDenied = permission !== null && !permission.granted && !permission.canAskAgain;

  // Ask once; the kiosk operator approves it during setup. If it's refused we just stay touch-only.
  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) {
      requestPermission().catch(() => onUnavailableRef.current?.());
    }
  }, [permission, requestPermission]);

  useEffect(() => {
    if (permissionDenied) onUnavailableRef.current?.();
  }, [permissionDenied]);

  const handleCameraReady = async () => {
    // Android lists the capture sizes it supports; take the smallest so decoding stays cheap.
    if (Platform.OS === 'android' && !pictureSize) {
      try {
        const sizes = (await cameraRef.current?.getAvailablePictureSizesAsync()) ?? [];
        const smallest = pickSmallestPictureSize(sizes);
        if (smallest) setPictureSize(smallest);
      } catch {
        // Fall through — the default size still works, just costs a little more to decode.
      }
    }
    setReady(true);
  };

  useEffect(() => {
    if (!granted || !ready) return;

    const detector = new MotionDetector();
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;

    const sample = async () => {
      try {
        const photo = await cameraRef.current?.takePictureAsync({
          base64: true,
          quality: 0.2,
          skipProcessing: true,
          shutterSound: false,
          exif: false,
        });
        if (cancelled) return;

        const grid = photo?.base64 ? lumaGridFromJpegBase64(photo.base64) : null;
        if (!grid) throw new Error('Could not read camera frame');

        failures = 0;
        if (detector.push(grid)) {
          detector.reset();
          onMotionRef.current();
        }
      } catch (err) {
        if (cancelled) return;
        failures++;
        if (failures >= MAX_CONSECUTIVE_FAILURES) {
          console.warn('[CameraMotionSensor] giving up, falling back to touch only:', err);
          onUnavailableRef.current?.();
          return;
        }
      }
      if (!cancelled) timer = setTimeout(sample, POLL_MS);
    };

    timer = setTimeout(sample, START_DELAY_MS);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [granted, ready]);

  if (!granted) return null;

  return (
    <CameraView
      ref={cameraRef}
      style={styles.hidden}
      facing="front"
      pictureSize={pictureSize}
      animateShutter={false}
      mute
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      onCameraReady={handleCameraReady}
      onMountError={() => onUnavailableRef.current?.()}
    />
  );
}

// Must stay mounted with a real size for the camera session to run, but is never visible.
const styles = StyleSheet.create({
  hidden: { position: 'absolute', top: 0, left: 0, width: 96, height: 72, opacity: 0 },
});
