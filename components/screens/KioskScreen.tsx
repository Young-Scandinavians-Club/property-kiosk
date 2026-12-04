import { useNavigation } from '@react-navigation/native';
import type { PropsWithChildren } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ChevronLeftIcon } from 'react-native-heroicons/outline';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { cardShadow } from '@/components/ui';

type KioskScreenProps = PropsWithChildren<{
  title: string;
  /**
   * Pad the content horizontally and above the bottom system bar (default).
   * Screens with their own full-bleed footer pass `false` and handle the
   * bottom inset themselves (see `ActionBar`).
   */
  padded?: boolean;
}>;

export function KioskScreen({ title, padded = true, children }: KioskScreenProps) {
  const navigation = useNavigation();
  // The app draws edge-to-edge on Android, so status/navigation bars overlap
  // our content unless we pad by the insets.
  const insets = useSafeAreaInsets();
  const sideInset = Math.max(24, insets.left, insets.right);

  return (
    <View
      className="flex-1 bg-zinc-50"
      style={{ paddingTop: insets.top + 16, paddingBottom: padded ? insets.bottom : 0 }}>
      <View className="flex-row items-center" style={{ paddingHorizontal: sideInset }}>
        <Pressable
          onPress={() => {
            if (navigation.canGoBack()) navigation.goBack();
          }}
          android_ripple={{ color: 'rgba(12,105,233,0.15)', radius: 28 }}
          className="h-12 w-12 items-center justify-center overflow-hidden rounded-full bg-white active:bg-zinc-100"
          style={cardShadow}
          accessibilityRole="button"
          accessibilityLabel="Go back">
          <ChevronLeftIcon color="#0c69e9" />
        </Pressable>

        <Text className="ml-4 text-2xl font-bold text-zinc-900">{title}</Text>
      </View>

      <View className="mt-5 flex-1" style={padded ? { paddingHorizontal: sideInset } : undefined}>
        {children}
      </View>
    </View>
  );
}
