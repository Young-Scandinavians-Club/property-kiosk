import { useEffect, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type DimensionValue,
} from 'react-native';
import { HandRaisedIcon, MapPinIcon, TicketIcon } from 'react-native-heroicons/outline';
import Animated, {
  Easing,
  FadeIn,
  FadeInUp,
  FadeOut,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import type { Event } from '@/api';
import { formatEventDateBadge, formatEventTime, getEventCoverUrl } from '@/lib/eventDisplay';

/** How long each event stays on screen. */
export const SLIDE_MS = 9_000;
const FADE_MS = 1_100;
const KEN_BURNS_MS = 18_000;

const BG = '#070b14';
const BLUE = '#1381fd';
const SKY = '#52bbff';
const GOLD = '#fbbf24';
const SIDE_PADDING = 56;

type Props = {
  /** Upcoming events to cycle through. With none, a welcome slide is shown instead. */
  events: readonly Event[] | undefined;
  /** Called when the screen is touched (or Android back is pressed). */
  onDismiss: () => void;
  /** Whether the camera is also watching for someone walking up. Only changes the hint text. */
  motionActive?: boolean;
};

// ─── Background ──────────────────────────────────────────────────────────────

function Orb({
  color,
  size,
  left,
  top,
  driftX,
  driftY,
  duration,
  delay = 0,
}: {
  color: string;
  size: number;
  left: DimensionValue;
  top: DimensionValue;
  driftX: number;
  driftY: number;
  duration: number;
  delay?: number;
}) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withDelay(
      delay,
      withRepeat(withTiming(1, { duration, easing: Easing.inOut(Easing.sin) }), -1, true)
    );
    return () => cancelAnimation(progress);
  }, [delay, duration, progress]);

  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(progress.value, [0, 1], [-driftX, driftX]) },
      { translateY: interpolate(progress.value, [0, 1], [driftY, -driftY]) },
      { scale: interpolate(progress.value, [0, 1], [0.85, 1.2]) },
    ],
  }));

  const id = `orb-${color.replace('#', '')}`;

  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', left, top, width: size, height: size }, style]}>
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id={id} cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={color} stopOpacity={0.7} />
            <Stop offset="100%" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={size} height={size} fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  );
}

/** Slowly drifting aurora glows — the backdrop for every slide. */
function AuroraBackground() {
  const { width, height } = useWindowDimensions();
  const big = Math.max(width, height);

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: BG }]} pointerEvents="none">
      <Orb
        color={BLUE}
        size={big * 0.95}
        left={-big * 0.25}
        top={-big * 0.15}
        driftX={big * 0.08}
        driftY={big * 0.06}
        duration={9_000}
      />
      <Orb
        color={SKY}
        size={big * 0.7}
        left={width - big * 0.45}
        top={height * 0.3}
        driftX={big * 0.07}
        driftY={big * 0.09}
        duration={11_000}
        delay={1_500}
      />
      <Orb
        color={GOLD}
        size={big * 0.5}
        left={width * 0.1}
        top={height - big * 0.3}
        driftX={big * 0.06}
        driftY={big * 0.05}
        duration={13_000}
        delay={3_000}
      />
    </View>
  );
}

function Scrim() {
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" pointerEvents="none">
      <Defs>
        <LinearGradient id="scrim" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#000" stopOpacity={0.65} />
          <Stop offset="0.25" stopColor="#000" stopOpacity={0.1} />
          <Stop offset="0.4" stopColor="#000" stopOpacity={0.2} />
          <Stop offset="0.78" stopColor="#000" stopOpacity={0.85} />
          <Stop offset="1" stopColor="#000" stopOpacity={0.95} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#scrim)" />
    </Svg>
  );
}

// ─── Slides ──────────────────────────────────────────────────────────────────

/** Cover photo with a slow, endless zoom-and-drift ("Ken Burns") so it never sits still. */
function KenBurnsImage({ uri, direction }: { uri: string; direction: 1 | -1 }) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withRepeat(
      withTiming(1, { duration: KEN_BURNS_MS, easing: Easing.inOut(Easing.quad) }),
      -1,
      true
    );
    return () => cancelAnimation(progress);
  }, [progress]);

  const style = useAnimatedStyle(() => ({
    transform: [
      { scale: interpolate(progress.value, [0, 1], [1.05, 1.22]) },
      { translateX: interpolate(progress.value, [0, 1], [0, -36 * direction]) },
      { translateY: interpolate(progress.value, [0, 1], [0, -22]) },
    ],
  }));

  return (
    <Animated.Image
      source={{ uri }}
      resizeMode="cover"
      style={[StyleSheet.absoluteFill, style]}
      accessibilityIgnoresInvertColors
    />
  );
}

function EventSlide({ event, index }: { event: Event; index: number }) {
  const cover = getEventCoverUrl(event);
  const badge = formatEventDateBadge(event.start_date);
  const time = formatEventTime(event.start_time);
  const metaLine = [badge?.weekday, time].filter(Boolean).join('  ·  ');

  return (
    <Animated.View
      entering={FadeIn.duration(FADE_MS)}
      exiting={FadeOut.duration(FADE_MS)}
      style={StyleSheet.absoluteFill}
      pointerEvents="none">
      {cover ? <KenBurnsImage uri={cover} direction={index % 2 === 0 ? 1 : -1} /> : null}
      <Scrim />

      <View style={styles.slideContent}>
        <View style={styles.dateRow}>
          {badge ? (
            <Animated.View entering={FadeInUp.delay(350).duration(700)} style={styles.dateBadge}>
              <Text style={styles.dateMonth}>{badge.month}</Text>
              <Text style={styles.dateDay}>{badge.day}</Text>
            </Animated.View>
          ) : null}

          <View style={styles.dateMeta}>
            {metaLine ? (
              <Animated.Text
                entering={FadeInUp.delay(500).duration(700)}
                style={styles.metaLine}
                numberOfLines={1}>
                {metaLine}
              </Animated.Text>
            ) : null}
            {event.selling_fast ? (
              <Animated.View
                entering={FadeInUp.delay(650).duration(700)}
                style={styles.sellingFastBadge}>
                <Text style={styles.sellingFastText}>Selling fast</Text>
              </Animated.View>
            ) : null}
          </View>
        </View>

        <Animated.Text
          entering={FadeInUp.delay(700).duration(800)}
          style={styles.title}
          numberOfLines={3}>
          {event.title}
        </Animated.Text>

        <Animated.View entering={FadeInUp.delay(950).duration(800)} style={styles.infoRow}>
          {event.location_name ? (
            <View style={styles.infoItem}>
              <MapPinIcon color={SKY} size={26} />
              <Text style={styles.infoText} numberOfLines={1}>
                {event.location_name}
              </Text>
            </View>
          ) : null}
          {event.pricing_info?.display_text ? (
            <View style={styles.infoItem}>
              <TicketIcon color={GOLD} size={26} />
              <Text style={styles.infoText} numberOfLines={1}>
                {event.pricing_info.display_text}
              </Text>
            </View>
          ) : null}
        </Animated.View>
      </View>
    </Animated.View>
  );
}

/** Shown when there are no upcoming events (or they haven't loaded): the club logo, gently floating. */
function WelcomeSlide() {
  const float = useSharedValue(0);

  useEffect(() => {
    float.value = withRepeat(
      withTiming(1, { duration: 4_000, easing: Easing.inOut(Easing.sin) }),
      -1,
      true
    );
    return () => cancelAnimation(float);
  }, [float]);

  const logoStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(float.value, [0, 1], [10, -10]) }],
  }));

  return (
    <Animated.View
      entering={FadeIn.duration(FADE_MS)}
      exiting={FadeOut.duration(FADE_MS)}
      style={styles.welcome}
      pointerEvents="none">
      <Animated.View style={logoStyle}>
        <Image
          source={require('@/assets/ysc_logo.png')}
          accessibilityLabel="Young Scandinavians Club logo"
          resizeMode="contain"
          style={styles.welcomeLogo}
        />
      </Animated.View>
      <Animated.Text entering={FadeInUp.delay(300).duration(800)} style={styles.welcomeTitle}>
        Young Scandinavians Club
      </Animated.Text>
      <Animated.Text entering={FadeInUp.delay(550).duration(800)} style={styles.welcomeSubtitle}>
        Welcome to the cabin
      </Animated.Text>
    </Animated.View>
  );
}

// ─── Chrome: header, progress, touch prompt ──────────────────────────────────

function Header() {
  return (
    <Animated.View
      entering={FadeIn.delay(200).duration(800)}
      style={styles.header}
      pointerEvents="none">
      <Image
        source={require('@/assets/ysc_logo.png')}
        resizeMode="contain"
        style={styles.headerLogo}
      />
      <View>
        <Text style={styles.headerClub}>Young Scandinavians Club</Text>
        <Text style={styles.headerLabel}>Upcoming events</Text>
      </View>
    </Animated.View>
  );
}

function ProgressSegment({ state }: { state: 'done' | 'active' | 'upcoming' }) {
  const fill = useSharedValue(state === 'done' ? 1 : 0);

  useEffect(() => {
    if (state === 'active') {
      fill.value = 0;
      fill.value = withTiming(1, { duration: SLIDE_MS, easing: Easing.linear });
    } else {
      cancelAnimation(fill);
      fill.value = state === 'done' ? 1 : 0;
    }
  }, [state, fill]);

  const fillStyle = useAnimatedStyle(() => ({ width: `${fill.value * 100}%` }));

  return (
    <View style={styles.segment}>
      <Animated.View style={[styles.segmentFill, fillStyle]} />
    </View>
  );
}

function ProgressBar({ count, index }: { count: number; index: number }) {
  if (count < 2) return null;
  return (
    <View style={styles.progress} pointerEvents="none">
      {Array.from({ length: count }, (_, i) => (
        <ProgressSegment key={i} state={i < index ? 'done' : i === index ? 'active' : 'upcoming'} />
      ))}
    </View>
  );
}

/** Pulsing "touch anywhere" call to action, with ripples radiating from a hand icon. */
function Ripple({ delay }: { delay: number }) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withDelay(
      delay,
      withRepeat(withTiming(1, { duration: 2_600, easing: Easing.out(Easing.quad) }), -1, false)
    );
    return () => cancelAnimation(progress);
  }, [delay, progress]);

  const style = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 1], [0.7, 0]),
    transform: [{ scale: interpolate(progress.value, [0, 1], [0.7, 2.1]) }],
  }));

  return <Animated.View style={[styles.ripple, style]} pointerEvents="none" />;
}

function TouchPrompt({ motionActive }: { motionActive: boolean }) {
  const breathe = useSharedValue(0);

  useEffect(() => {
    breathe.value = withRepeat(
      withTiming(1, { duration: 1_800, easing: Easing.inOut(Easing.sin) }),
      -1,
      true
    );
    return () => cancelAnimation(breathe);
  }, [breathe]);

  const cardStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(breathe.value, [0, 1], [1, 1.025]) }],
  }));
  const handStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(breathe.value, [0, 1], [4, -6]) },
      { rotate: `${interpolate(breathe.value, [0, 1], [-6, 6])}deg` },
    ],
  }));

  return (
    <Animated.View
      entering={FadeInUp.delay(1_200).duration(900)}
      style={styles.promptWrap}
      pointerEvents="none"
      testID="screensaver-touch-prompt">
      <Animated.View style={[styles.promptCard, cardStyle]}>
        <View style={styles.promptIconWrap}>
          <Ripple delay={0} />
          <Ripple delay={870} />
          <Ripple delay={1_740} />
          <View style={styles.promptIconCircle}>
            <Animated.View style={handStyle}>
              <HandRaisedIcon color={BG} size={44} />
            </Animated.View>
          </View>
        </View>
        <View style={styles.promptTextWrap}>
          <Text style={styles.promptTitle}>Touch anywhere to check in</Text>
          <Text style={styles.promptSubtitle}>
            {motionActive
              ? 'Tap the screen to end this screensaver — it also wakes when you walk up'
              : 'Tap the screen to end this screensaver'}
          </Text>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

// ─── Screensaver ─────────────────────────────────────────────────────────────

export function Screensaver({ events, onDismiss, motionActive = false }: Props) {
  const list = events ?? [];
  const count = list.length;
  const [index, setIndex] = useState(0);

  // Advance through the events. Keyed on `index` so each slide gets a full SLIDE_MS.
  useEffect(() => {
    if (count < 2) return;
    const timer = setTimeout(() => setIndex((i) => (i + 1) % count), SLIDE_MS);
    return () => clearTimeout(timer);
  }, [index, count]);

  const position = count > 0 ? index % count : 0;
  const current = list[position];

  return (
    <Modal
      visible
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      supportedOrientations={['portrait', 'landscape']}
      onRequestClose={onDismiss}>
      <Pressable
        testID="screensaver"
        style={styles.root}
        onPress={onDismiss}
        accessibilityRole="button"
        accessibilityLabel="Screensaver. Touch anywhere to close it and check in.">
        <AuroraBackground />
        {current ? (
          <EventSlide key={current.id ?? `slide-${position}`} event={current} index={position} />
        ) : (
          <WelcomeSlide />
        )}
        <Header />
        <ProgressBar count={count} index={position} />
        <TouchPrompt motionActive={motionActive} />
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },

  // Header + progress
  header: {
    position: 'absolute',
    top: 56,
    left: SIDE_PADDING,
    right: SIDE_PADDING,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  headerLogo: { width: 64, height: 64 },
  headerClub: { color: 'white', fontSize: 22, fontWeight: '800' },
  headerLabel: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 3,
    textTransform: 'uppercase',
    marginTop: 2,
  },
  progress: {
    position: 'absolute',
    top: 28,
    left: SIDE_PADDING,
    right: SIDE_PADDING,
    flexDirection: 'row',
    gap: 8,
  },
  segment: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.25)',
    overflow: 'hidden',
  },
  segmentFill: { height: 4, backgroundColor: 'white' },

  // Event slide
  slideContent: {
    position: 'absolute',
    left: SIDE_PADDING,
    right: SIDE_PADDING,
    bottom: 230,
    gap: 18,
  },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  dateBadge: {
    minWidth: 112,
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 18,
    backgroundColor: 'white',
  },
  dateMonth: { color: '#0c69e9', fontSize: 20, fontWeight: '900', letterSpacing: 3 },
  dateDay: { color: '#18181b', fontSize: 56, fontWeight: '900', lineHeight: 60 },
  dateMeta: { flexShrink: 1, gap: 10, alignItems: 'flex-start' },
  metaLine: {
    color: 'white',
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  sellingFastBadge: {
    backgroundColor: GOLD,
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  sellingFastText: {
    color: '#78350f',
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
  title: {
    color: 'white',
    fontSize: 54,
    lineHeight: 60,
    fontWeight: '900',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 12,
  },
  infoRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 28 },
  infoItem: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 },
  infoText: { color: 'rgba(255,255,255,0.92)', fontSize: 24, fontWeight: '600', flexShrink: 1 },

  // Welcome slide
  // Bottom padding keeps the logo and title clear of the touch prompt.
  welcome: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 80,
    paddingBottom: 220,
  },
  welcomeLogo: { width: 240, height: 240 },
  welcomeTitle: { marginTop: 32, color: 'white', fontSize: 48, fontWeight: '900' },
  welcomeSubtitle: {
    marginTop: 8,
    color: 'rgba(255,255,255,0.75)',
    fontSize: 24,
    fontWeight: '600',
    letterSpacing: 3,
    textTransform: 'uppercase',
  },

  // Touch prompt
  promptWrap: { position: 'absolute', left: SIDE_PADDING, right: SIDE_PADDING, bottom: 48 },
  promptCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 24,
    paddingVertical: 22,
    paddingHorizontal: 28,
    borderRadius: 28,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  promptIconWrap: { width: 92, height: 92, alignItems: 'center', justifyContent: 'center' },
  promptIconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: 'white',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ripple: {
    position: 'absolute',
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.8)',
  },
  promptTextWrap: { flex: 1, gap: 6 },
  promptTitle: { color: 'white', fontSize: 32, fontWeight: '900' },
  promptSubtitle: { color: 'rgba(255,255,255,0.8)', fontSize: 18, fontWeight: '500' },
});
