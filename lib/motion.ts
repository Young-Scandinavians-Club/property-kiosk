import { Easing, FadeIn, FadeInLeft, FadeInRight, FadeInUp } from 'react-native-reanimated';

/**
 * Shared motion language for the kiosk.
 *
 * Principles: things move a short distance, decelerate into place and never
 * overshoot. Motion exists to show *where you are* (direction of travel,
 * progress) and to acknowledge success, not to decorate.
 */

/** Decelerating curve: quick start, soft landing. Used for everything. */
export const EASE_OUT = Easing.out(Easing.cubic);

export const DURATION = {
  /** Small state changes: node fills, cross-fades. */
  fast: 220,
  /** Screen content arriving. */
  base: 280,
  /** Larger moments such as the success card. */
  slow: 420,
} as const;

/** How far content travels when it arrives (px). Small on purpose. */
const TRAVEL = 16;

/** Content for the next step: fades in while drifting in from the right. */
export const enterForward = FadeInRight.duration(DURATION.base)
  .easing(EASE_OUT)
  .withInitialValues({ opacity: 0, transform: [{ translateX: TRAVEL }] });

/** Content for the previous step: drifts in from the left, mirroring "back". */
export const enterBack = FadeInLeft.duration(DURATION.base)
  .easing(EASE_OUT)
  .withInitialValues({ opacity: 0, transform: [{ translateX: -TRAVEL }] });

/** First screen of a flow, where there is no direction to convey. */
export const enterFade = FadeIn.duration(DURATION.base).easing(EASE_OUT);

/**
 * Content rising a few pixels into place. `delay` staggers siblings; keep the
 * total spread small (see `stagger`) so lists never feel slow.
 */
export function enterRise(delay = 0, duration: number = DURATION.base) {
  return FadeInUp.delay(delay)
    .duration(duration)
    .easing(EASE_OUT)
    .withInitialValues({ opacity: 0, transform: [{ translateY: TRAVEL * 0.75 }] });
}

/** Delay for the i-th item of a staggered list, capped so long lists stay snappy. */
export function stagger(index: number, step = 45, maxItems = 5): number {
  return Math.min(index, maxItems) * step;
}
