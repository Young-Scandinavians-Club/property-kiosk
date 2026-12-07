import type { PropsWithChildren, ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import type { PressableProps, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Widest the check-in content grows; keeps forms readable on a 10"+ tablet. */
export const CONTENT_MAX_WIDTH = 760;

// ─── Elevation ───────────────────────────────────────────────────────────────
//
// Shadows use `boxShadow`, which renders identically on Android, iOS and web.
// Android's `elevation` lights each view from a fixed point above the screen,
// so identical cards cast differently shaped shadows depending on where they
// sit; mixing it with iOS-style shadow props looked inconsistent. Every shadow
// falls straight down from the same light, in two layers: a tight contact
// shadow and a soft ambient one.

/** Resting surfaces: cards, panels, tiles. */
export const cardShadow: ViewStyle = {
  boxShadow: '0px 1px 2px rgba(15, 23, 42, 0.05), 0px 4px 14px rgba(15, 23, 42, 0.06)',
};

/** Surfaces pinned to the bottom edge, casting their shadow upward. */
export const sheetShadow: ViewStyle = {
  boxShadow: '0px -1px 2px rgba(15, 23, 42, 0.04), 0px -6px 18px rgba(15, 23, 42, 0.08)',
};

/** Text-field styling shared across the check-in flow. */
export const inputClass =
  'w-full rounded-2xl border-2 border-zinc-200 bg-white px-4 py-3.5 text-lg text-zinc-900 focus:border-blue-600';

export const PLACEHOLDER_COLOR = '#a1a1aa';

// ─── Button ──────────────────────────────────────────────────────────────────

type ButtonVariant = 'filled' | 'tonal' | 'outlined' | 'text';

const VARIANT_BOX: Record<ButtonVariant, string> = {
  filled: 'bg-blue-700 active:bg-blue-800',
  tonal: 'bg-blue-100 active:bg-blue-200',
  outlined: 'border-2 border-zinc-300 bg-white active:bg-zinc-100',
  text: 'active:bg-zinc-200/70',
};

const VARIANT_TEXT: Record<ButtonVariant, string> = {
  filled: 'text-white',
  tonal: 'text-blue-900',
  outlined: 'text-zinc-800',
  text: 'text-blue-700',
};

const RIPPLE: Record<ButtonVariant, string> = {
  filled: 'rgba(255,255,255,0.25)',
  tonal: 'rgba(12,105,233,0.18)',
  outlined: 'rgba(0,0,0,0.08)',
  text: 'rgba(12,105,233,0.14)',
};

interface ButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  label: string;
  variant?: ButtonVariant;
  /** `lg` is for the single primary action on a screen. */
  size?: 'md' | 'lg';
  icon?: ReactNode;
  loading?: boolean;
  /** Share a row: `1` for a secondary action, `2` for the primary one. */
  grow?: 1 | 2;
  fullWidth?: boolean;
}

/**
 * Pill-shaped button with a platform ripple (Android) / press-scale (iOS).
 * Variants follow the usual filled / tonal / outlined / text emphasis levels.
 */
export function Button({
  label,
  variant = 'filled',
  size = 'md',
  icon,
  loading = false,
  grow,
  fullWidth = false,
  disabled,
  ...rest
}: ButtonProps) {
  const sizeClass = size === 'lg' ? 'min-h-[60px] px-8' : 'min-h-[52px] px-6';
  const textSize = size === 'lg' ? 'text-lg' : 'text-base';
  const flexClass = grow === 2 ? 'flex-[2]' : grow === 1 ? 'flex-1' : fullWidth ? 'w-full' : '';

  return (
    <Pressable
      accessibilityRole="button"
      android_ripple={{ color: RIPPLE[variant] }}
      disabled={disabled || loading}
      {...rest}
      className={`flex-row items-center justify-center gap-2 overflow-hidden rounded-full active:scale-[0.98] disabled:opacity-40 ${sizeClass} ${flexClass} ${VARIANT_BOX[variant]}`}>
      {loading ? (
        <ActivityIndicator color={variant === 'filled' ? 'white' : '#0c69e9'} />
      ) : (
        <>
          {icon}
          <Text className={`text-center font-semibold ${textSize} ${VARIANT_TEXT[variant]}`}>
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

// ─── Layout ──────────────────────────────────────────────────────────────────

/** Centers content to a readable column on wide screens. */
export function Column({ children, className = '' }: PropsWithChildren<{ className?: string }>) {
  return (
    <View className={`w-full self-center ${className}`} style={{ maxWidth: CONTENT_MAX_WIDTH }}>
      {children}
    </View>
  );
}

/** Rounded white surface with a soft shadow in place of a hairline border. */
export function Card({ children, className = '' }: PropsWithChildren<{ className?: string }>) {
  return (
    <View className={`rounded-3xl bg-white ${className}`} style={cardShadow}>
      {children}
    </View>
  );
}

/**
 * Sticky bottom action bar. It pads itself by the bottom safe-area inset so
 * the buttons clear the Android navigation bar / gesture area (the app runs
 * edge-to-edge, so the system bars draw over our content).
 */
export function ActionBar({ children, hint }: PropsWithChildren<{ hint?: string | null }>) {
  const insets = useSafeAreaInsets();
  return (
    <View
      className="rounded-t-3xl bg-white pt-4"
      style={{
        paddingBottom: Math.max(insets.bottom, 12) + 8,
        paddingLeft: Math.max(insets.left, 24),
        paddingRight: Math.max(insets.right, 24),
        ...sheetShadow,
      }}>
      <Column>
        {hint ? (
          <Text className="mb-3 text-center text-sm font-medium text-zinc-500">{hint}</Text>
        ) : null}
        <View className="flex-row gap-3">{children}</View>
      </Column>
    </View>
  );
}
