import { useEffect, useMemo } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

const FLAKE_COUNT = 28;
const BULB_COLORS: readonly string[] = ['#dc2626', '#16a34a', '#facc15', '#2563eb'];
const BULB_COUNT = 16;

/** Deterministic pseudo-random in [0, 1) so flakes keep their layout across re-renders. */
function seeded(i: number, salt: number): number {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function Flake({
  left,
  size,
  duration,
  delay,
  drift,
  opacity,
  fallDistance,
}: {
  left: number;
  size: number;
  duration: number;
  delay: number;
  drift: number;
  opacity: number;
  fallDistance: number;
}) {
  const t = useSharedValue(0);

  useEffect(() => {
    t.value = 0;
    t.value = withDelay(
      delay,
      withRepeat(withTiming(1, { duration, easing: Easing.linear }), -1, false)
    );
  }, [t, delay, duration]);

  const style = useAnimatedStyle(() => ({
    transform: [
      { translateY: t.value * fallDistance - 20 },
      { translateX: Math.sin(t.value * Math.PI * 4) * drift },
    ],
  }));

  return (
    <Animated.View
      style={[
        styles.flake,
        { left: `${left}%`, width: size, height: size, borderRadius: size / 2, opacity },
        style,
      ]}
    />
  );
}

function Snowfall() {
  const { height } = useWindowDimensions();
  const flakes = useMemo(
    () =>
      Array.from({ length: FLAKE_COUNT }, (_, i) => ({
        key: i,
        left: seeded(i, 1) * 100,
        size: 5 + seeded(i, 2) * 7,
        duration: 9000 + seeded(i, 3) * 9000,
        delay: seeded(i, 4) * 9000,
        drift: 8 + seeded(i, 5) * 18,
        opacity: 0.45 + seeded(i, 6) * 0.4,
      })),
    []
  );

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {flakes.map(({ key, ...flake }) => (
        <Flake key={key} {...flake} fallDistance={height + 40} />
      ))}
    </View>
  );
}

function Bulb({ color, index }: { color: string; index: number }) {
  const glow = useSharedValue(1);

  useEffect(() => {
    glow.value = withDelay(
      (index % 4) * 350,
      withRepeat(
        withSequence(
          withTiming(0.45, { duration: 900, easing: Easing.inOut(Easing.quad) }),
          withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) })
        ),
        -1,
        false
      )
    );
  }, [glow, index]);

  const style = useAnimatedStyle(() => ({ opacity: glow.value }));

  return (
    <View style={[styles.bulbSlot, { marginTop: index % 2 === 0 ? 0 : 6 }]}>
      <View style={styles.bulbCap} />
      <Animated.View style={[styles.bulb, { backgroundColor: color, shadowColor: color }, style]} />
    </View>
  );
}

function LightGarland() {
  return (
    <View pointerEvents="none" style={styles.garland}>
      <View style={styles.wire} />
      <View style={styles.bulbRow}>
        {Array.from({ length: BULB_COUNT }, (_, i) => (
          <Bulb key={i} index={i} color={BULB_COLORS[i % BULB_COLORS.length] ?? '#dc2626'} />
        ))}
      </View>
    </View>
  );
}

/** Twinkling light garland and gentle snowfall. Purely decorative, never intercepts touches. */
export function ChristmasDecor() {
  return (
    <>
      <Snowfall />
      <LightGarland />
    </>
  );
}

const styles = StyleSheet.create({
  flake: {
    position: 'absolute',
    top: 0,
    backgroundColor: '#7dd3fc',
  },
  garland: { position: 'absolute', top: 0, left: 0, right: 0 },
  wire: {
    position: 'absolute',
    top: 3,
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: '#14532d',
    opacity: 0.6,
  },
  bulbRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
  },
  bulbSlot: { alignItems: 'center' },
  bulbCap: { width: 6, height: 6, borderRadius: 1, backgroundColor: '#14532d' },
  bulb: {
    width: 14,
    height: 18,
    borderBottomLeftRadius: 9,
    borderBottomRightRadius: 9,
    borderTopLeftRadius: 5,
    borderTopRightRadius: 5,
    shadowOpacity: 0.9,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },
});
