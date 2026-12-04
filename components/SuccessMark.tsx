import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { EASE_OUT } from '@/lib/motion';

const AnimatedPath = Animated.createAnimatedComponent(Path);

const SIZE = 96;
/** Slightly longer than the check path's real length (~54.5) so the dash fully covers it. */
const CHECK_LENGTH = 56;

/**
 * Success confirmation: the disc eases in, the check draws itself, and a single
 * soft ring ripples outward and fades. No overshoot or bounce.
 */
export function SuccessMark() {
  const disc = useSharedValue(0);
  const draw = useSharedValue(0);
  const ripple = useSharedValue(0);

  useEffect(() => {
    disc.value = withTiming(1, { duration: 360, easing: EASE_OUT });
    draw.value = withDelay(200, withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) }));
    ripple.value = withDelay(420, withTiming(1, { duration: 900, easing: EASE_OUT }));
  }, [disc, draw, ripple]);

  const discStyle = useAnimatedStyle(() => ({
    opacity: disc.value,
    transform: [{ scale: interpolate(disc.value, [0, 1], [0.9, 1]) }],
  }));

  const rippleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(ripple.value, [0, 1], [0.4, 0]),
    transform: [{ scale: interpolate(ripple.value, [0, 1], [1, 1.5]) }],
  }));

  const checkProps = useAnimatedProps(() => ({
    strokeDashoffset: CHECK_LENGTH * (1 - draw.value),
  }));

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel="Success"
      style={{ width: SIZE, height: SIZE }}
      className="mb-6 items-center justify-center">
      <Animated.View
        pointerEvents="none"
        className="absolute rounded-full border-2 border-green-500"
        style={[{ width: SIZE, height: SIZE }, rippleStyle]}
      />
      <Animated.View
        className="absolute rounded-full bg-green-100"
        style={[{ width: SIZE, height: SIZE }, discStyle]}
      />
      <Svg width={SIZE} height={SIZE} viewBox="0 0 96 96">
        <AnimatedPath
          d="M30 50 L43 63 L67 36"
          fill="none"
          stroke="#16a34a"
          strokeWidth={6}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={CHECK_LENGTH}
          animatedProps={checkProps}
        />
      </Svg>
    </View>
  );
}
