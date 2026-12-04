import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, PLACEHOLDER_COLOR, inputClass } from '@/components/ui';
import { exitKioskMode, getKioskStatus, releaseDeviceOwner } from '@/modules/kiosk-lock';

/**
 * PIN that unlocks the admin panel. EXPO_PUBLIC_ values are bundled into the app, so this
 * keeps guests out, not a determined attacker with the APK. In development builds with no
 * PIN configured the panel opens without one so a dev tablet can never get stuck.
 */
const ADMIN_PIN = process.env.EXPO_PUBLIC_KIOSK_ADMIN_PIN ?? '';

export function adminPinRequired(): boolean {
  return ADMIN_PIN.length > 0 || !__DEV__;
}

export function checkAdminPin(input: string): boolean {
  if (ADMIN_PIN.length === 0) return __DEV__;
  return input === ADMIN_PIN;
}

/** In-tree overlay (RN's <Modal> sizes itself wrongly on edge-to-edge Android). */
export function AdminPanel({ onClose }: { onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [pin, setPin] = useState('');
  const [unlocked, setUnlocked] = useState(!adminPinRequired());
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState(getKioskStatus);

  const tryUnlock = () => {
    if (checkAdminPin(pin)) {
      setUnlocked(true);
      setError(null);
    } else {
      setError('Incorrect PIN.');
      setPin('');
    }
  };

  const refresh = () => setTimeout(() => setStatus(getKioskStatus()), 400);

  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <Animated.View
        entering={FadeIn.duration(150)}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
        <Pressable
          style={{ flex: 1 }}
          className="bg-black/50"
          onPress={onClose}
          accessibilityLabel="Close admin panel"
          accessibilityRole="button"
        />
      </Animated.View>

      <View
        pointerEvents="box-none"
        className="flex-1 items-center justify-center px-6"
        style={{ paddingBottom: insets.bottom }}>
        <Animated.View
          entering={SlideInDown.duration(200)}
          className="w-full max-w-md rounded-3xl bg-white p-7">
          <Text className="text-2xl font-bold text-zinc-900">Admin</Text>

          {!unlocked ? (
            <>
              <Text className="mb-4 mt-2 text-base text-zinc-500">Enter the admin PIN.</Text>
              <TextInput
                value={pin}
                onChangeText={setPin}
                placeholder="PIN"
                placeholderTextColor={PLACEHOLDER_COLOR}
                secureTextEntry
                keyboardType="number-pad"
                autoFocus
                onSubmitEditing={tryUnlock}
                accessibilityLabel="Admin PIN"
                className={inputClass}
              />
              {error ? (
                <Text className="mt-3 text-sm font-medium text-red-600">{error}</Text>
              ) : null}
              <View className="mt-5 flex-row gap-3">
                <Button label="Cancel" variant="outlined" grow={1} onPress={onClose} />
                <Button label="Unlock" grow={1} onPress={tryUnlock} />
              </View>
            </>
          ) : (
            <>
              <Text className="mb-5 mt-2 text-base text-zinc-500">
                Device owner: {status.isDeviceOwner ? 'yes' : 'no'} · Kiosk lock:{' '}
                {status.isLocked ? 'on' : 'off'}
              </Text>
              <View className="gap-3">
                <Button
                  label="Exit kiosk mode"
                  variant="tonal"
                  size="lg"
                  fullWidth
                  disabled={!status.isLocked}
                  onPress={() => {
                    exitKioskMode();
                    refresh();
                  }}
                />
                <Button
                  label="Release device owner"
                  variant="outlined"
                  size="lg"
                  fullWidth
                  disabled={!status.isDeviceOwner}
                  onPress={() => {
                    releaseDeviceOwner();
                    refresh();
                  }}
                />
                <Button label="Close" variant="text" fullWidth onPress={onClose} />
              </View>
              <Text className="mt-4 text-xs text-zinc-500">
                Exiting stays off until the app restarts. Releasing device owner needs adb to turn
                kiosk lock back on.
              </Text>
            </>
          )}
        </Animated.View>
      </View>
    </View>
  );
}
