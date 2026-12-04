import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SWRConfig } from 'swr';

import { isApiConfigured, setApiConfig, setSelectedProperty } from '@/api';
import { AppNavigator } from '@/components/navigation/AppNavigator';
import { ApiKeySetupScreen } from '@/components/screens/ApiKeySetupScreen';
import { loadStoredApiConfig } from '@/lib/apiStorage';
import { clearSwrCache, hydrateSwrCache } from '@/lib/persistentCache';
import { swrConfig } from '@/lib/swr';
import { useBookingsSnapshotSync } from '@/lib/useBookingsSnapshotSync';
import { useQueueSync } from '@/lib/useQueueSync';

import './global.css';

type ConfigStatus = 'loading' | 'needs_setup' | 'ready';

function AppContent() {
  const [status, setStatus] = useState<ConfigStatus>('loading');

  useEffect(() => {
    let cancelled = false;

    loadStoredApiConfig().then(async (stored) => {
      if (cancelled) return;
      if (stored) {
        setApiConfig({ environment: stored.environment, apiKey: stored.apiKey });
        setSelectedProperty(stored.property);
      } else if (!isApiConfigured()) {
        setStatus('needs_setup');
        return;
      }
      // Either a stored config, or EXPO_PUBLIC_KIOSK_API_KEY / EXPO_PUBLIC_API_ENVIRONMENT set
      // (dev workflow; getApiConfig() picks these up lazily, so no explicit setApiConfig() needed).
      // Load the last saved data first so screens render with it immediately, even offline.
      await hydrateSwrCache();
      if (!cancelled) setStatus('ready');
    });

    return () => {
      cancelled = true;
    };
  }, []);

  // Signed check-ins saved while offline are replayed once we have API config.
  useQueueSync(status === 'ready');
  // Keep a saved copy of today's bookings so last-name lookup works if the internet drops.
  useBookingsSnapshotSync(status === 'ready');

  const handleConfigured = useCallback(() => {
    // Freshly pointed at a backend: anything cached came from somewhere else.
    void clearSwrCache();
    setStatus('ready');
  }, []);

  if (status === 'loading') {
    return (
      <View className="flex-1 items-center justify-center bg-white">
        <ActivityIndicator size="large" color="#1381fd" />
      </View>
    );
  }

  if (status === 'needs_setup') {
    return <ApiKeySetupScreen onConfigured={handleConfigured} />;
  }

  return (
    <>
      <AppNavigator />
      <StatusBar style="auto" />
    </>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#fff' }}>
      <SafeAreaProvider>
        <SWRConfig value={swrConfig}>
          <AppContent />
        </SWRConfig>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
