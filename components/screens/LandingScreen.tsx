import type { ReactNode } from 'react';
import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  CalendarDaysIcon,
  CheckCircleIcon,
  ChevronRightIcon,
  ClipboardDocumentCheckIcon,
  InformationCircleIcon,
  TicketIcon,
} from 'react-native-heroicons/outline';
import Animated, { FadeIn } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { getSelectedProperty } from '@/api';
import type { Event } from '@/api';
import { AdminPanel } from '@/components/AdminPanel';
import { ChristmasDecor } from '@/components/ChristmasDecor';
import { useNavigation } from '@/components/navigation/types';
import { CONTENT_MAX_WIDTH, cardShadow } from '@/components/ui';
import { buildCoverUrl, formatEventDate, formatEventTime } from '@/lib/eventDisplay';
import { DURATION, enterRise } from '@/lib/motion';
import { nordicBackdropColors } from '@/lib/nordicColors';
import { useChristmasSeason } from '@/lib/season';
import { usePropertyInfo } from '@/lib/usePropertyInfo';
import { useQueueCounts } from '@/lib/useQueueCounts';
import { useUpcomingEvents } from '@/lib/useUpcomingEvents';

function PrimaryActionButton({
  label,
  description,
  icon,
  onPress,
  christmas,
}: {
  label: string;
  description: string;
  icon: ReactNode;
  onPress: () => void;
  christmas: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      android_ripple={{ color: 'rgba(255,255,255,0.25)' }}
      style={christmas ? primaryShadowChristmas : primaryShadow}
      className={`min-h-[104px] w-full flex-row items-center gap-5 overflow-hidden rounded-3xl px-6 py-6 active:scale-[0.99] ${
        christmas ? 'bg-red-700 active:bg-red-800' : 'bg-blue-700 active:bg-blue-800'
      }`}>
      <View className="h-14 w-14 items-center justify-center rounded-full bg-white/20">{icon}</View>
      <View className="flex-1">
        <Text className="text-2xl font-bold text-white">{label}</Text>
        <Text className={`mt-1 text-base ${christmas ? 'text-red-100' : 'text-blue-100'}`}>
          {description}
        </Text>
      </View>
      <ChevronRightIcon color="white" size={28} />
    </Pressable>
  );
}

function MenuTile({
  label,
  icon,
  onPress,
  christmas,
}: {
  label: string;
  icon: ReactNode;
  onPress: () => void;
  christmas: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      android_ripple={{ color: christmas ? 'rgba(21,128,61,0.12)' : 'rgba(12,105,233,0.12)' }}
      style={cardShadow}
      className="min-w-[240px] flex-1 flex-row items-center gap-4 overflow-hidden rounded-3xl bg-white p-5 active:scale-[0.99] active:bg-zinc-50">
      <View
        className={`h-12 w-12 items-center justify-center rounded-full ${
          christmas ? 'bg-green-100' : 'bg-blue-100'
        }`}>
        {icon}
      </View>
      <Text className="flex-1 text-lg font-semibold text-zinc-900">{label}</Text>
      <ChevronRightIcon color="#a1a1aa" size={20} />
    </Pressable>
  );
}

function EventCard({ event, onPress }: { event: Event; onPress: () => void }) {
  const dateLabel = formatEventDate(event.start_date);
  const timeLabel = formatEventTime(event.start_time);
  const rawPath = event.cover_image?.optimized_path ?? event.cover_image?.thumbnail_path;
  const coverUrl = rawPath ? buildCoverUrl(rawPath) : null;

  return (
    <Pressable
      onPress={onPress}
      style={styles.eventCard}
      className="overflow-hidden rounded-3xl active:opacity-90">
      {coverUrl ? (
        <Image source={{ uri: coverUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.eventCardFallback]} />
      )}

      <View style={[StyleSheet.absoluteFill, styles.eventCardScrim]} />
      <View style={styles.eventCardGradient} />

      <View style={styles.eventCardContent}>
        {event.selling_fast ? (
          <View style={styles.sellingFastBadge}>
            <Text style={styles.sellingFastText}>Selling fast</Text>
          </View>
        ) : null}

        <Text style={styles.cardTitle} numberOfLines={2}>
          {event.title}
        </Text>

        <View style={styles.metaRow}>
          <CalendarDaysIcon color="rgba(255,255,255,0.8)" size={12} />
          <Text style={styles.metaText} numberOfLines={1}>
            {dateLabel} · {timeLabel}
          </Text>
        </View>

        {event.pricing_info ? (
          <View style={styles.metaRow}>
            <TicketIcon color="rgba(255,255,255,0.9)" size={12} />
            <Text style={styles.priceText}>{event.pricing_info.display_text}</Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

function EventCardSkeleton() {
  return <View style={[styles.eventCard, styles.eventCardSkeleton]} className="rounded-3xl" />;
}

const CARD_SIZE = 240;

const primaryShadow = {
  shadowColor: '#0c69e9',
  shadowOpacity: 0.3,
  shadowRadius: 16,
  shadowOffset: { width: 0, height: 8 },
  elevation: 6,
} as const;

const primaryShadowChristmas = { ...primaryShadow, shadowColor: '#b91c1c' } as const;

const styles = StyleSheet.create({
  eventCard: { width: CARD_SIZE, height: CARD_SIZE },
  eventCardFallback: { backgroundColor: '#27272a' },
  eventCardScrim: { backgroundColor: 'rgba(0,0,0,0.08)' },
  eventCardGradient: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: CARD_SIZE * 0.32,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  eventCardContent: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 12,
    paddingBottom: 12,
    gap: 3,
  },
  eventCardSkeleton: { backgroundColor: '#e4e4e7' },
  sellingFastBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#fbbf24',
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginBottom: 4,
  },
  sellingFastText: {
    fontSize: 12,
    fontWeight: '900',
    color: '#78350f',
    textTransform: 'uppercase',
    letterSpacing: 1.2,
  },
  cardTitle: { fontSize: 14, fontWeight: '900', color: 'white', lineHeight: 18 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { fontSize: 12, color: 'rgba(255,255,255,0.8)', flexShrink: 1 },
  priceText: { fontSize: 12, fontWeight: '600', color: 'rgba(255,255,255,0.95)' },
  eventStrip: { marginHorizontal: -24 },
  eventStripContent: { flexGrow: 1, paddingHorizontal: 24, paddingBottom: 12, gap: 14 },
  blobA: {
    position: 'absolute',
    top: -140,
    right: -100,
    width: 360,
    height: 360,
    borderRadius: 180,
    opacity: 0.14,
  },
  blobB: {
    position: 'absolute',
    top: 120,
    left: -140,
    width: 280,
    height: 280,
    borderRadius: 140,
    opacity: 0.12,
  },
  // Christmas keeps its own pale red/green rather than the Nordic rotation.
  blobAChristmas: { backgroundColor: '#fee2e2', opacity: 0.7 },
  blobBChristmas: { backgroundColor: '#dcfce7', opacity: 0.6 },
});

function UpcomingEventsSection({
  events,
  isLoading,
  error,
  isStale,
  onEventPress,
}: {
  events: readonly Event[] | undefined;
  isLoading: boolean;
  error: unknown;
  /** Events are showing from the saved copy because a refresh failed (e.g. the internet dropped). */
  isStale: boolean;
  onEventPress: (event: Event) => void;
}) {
  if (!isLoading && !error && (!events || events.length === 0)) return null;

  return (
    <Animated.View entering={FadeIn.delay(300).duration(400)} className="mb-10 w-full">
      <Text className="mb-3 ml-2 text-xs font-bold uppercase tracking-wider text-zinc-500">
        Upcoming YSC Events
      </Text>
      {isStale ? (
        <Text className="-mt-2 mb-3 ml-2 text-xs text-zinc-400">
          Showing saved events — can&apos;t reach the club right now.
        </Text>
      ) : null}
      {error ? (
        <View className="flex-row items-center gap-3 rounded-2xl bg-red-50 px-4 py-3">
          <ActivityIndicator size="small" color="#ef4444" />
          <View>
            <Text className="text-sm font-semibold text-red-700">Could not load events</Text>
            <Text className="text-xs text-red-600">Retrying…</Text>
          </View>
        </View>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.eventStrip}
          contentContainerStyle={styles.eventStripContent}>
          {isLoading ? (
            <>
              <EventCardSkeleton />
              <EventCardSkeleton />
              <EventCardSkeleton />
            </>
          ) : (
            (events ?? []).map((event) => (
              <EventCard key={event.id} event={event} onPress={() => onEventPress(event)} />
            ))
          )}
        </ScrollView>
      )}
    </Animated.View>
  );
}

export function LandingScreen() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const property = getSelectedProperty();
  const { data: info } = usePropertyInfo(property);
  const {
    data: upcomingEvents,
    isLoading: eventsLoading,
    error: eventsError,
    isStale: eventsStale,
  } = useUpcomingEvents();
  const queue = useQueueCounts();
  const christmas = useChristmasSeason();
  const accent = christmas ? '#15803d' : '#0c69e9';
  // Background circles rotate through the Nordic country colors, one step per day. Cheap to
  // recompute, so it just follows whenever the screen re-renders.
  const blobColors = nordicBackdropColors();

  // Hidden admin entry: tap the logo 7 times within a few seconds.
  const [adminOpen, setAdminOpen] = useState(false);
  const logoTaps = useRef({ count: 0, last: 0 });
  const onLogoPress = () => {
    const now = Date.now();
    const taps = logoTaps.current;
    taps.count = now - taps.last > 2000 ? 1 : taps.count + 1;
    taps.last = now;
    if (taps.count >= 7) {
      taps.count = 0;
      setAdminOpen(true);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-zinc-50" edges={['top']}>
      {/* Soft decorative blobs behind the hero */}
      <View
        pointerEvents="none"
        style={[
          styles.blobA,
          christmas ? styles.blobAChristmas : { backgroundColor: blobColors[0] },
        ]}
      />
      <View
        pointerEvents="none"
        style={[
          styles.blobB,
          christmas ? styles.blobBChristmas : { backgroundColor: blobColors[1] },
        ]}
      />
      {christmas ? <ChristmasDecor /> : null}

      <ScrollView
        className="flex-1"
        contentContainerStyle={{
          paddingHorizontal: Math.max(24, insets.left, insets.right),
          paddingTop: 40,
          paddingBottom: 32 + insets.bottom,
        }}
        showsVerticalScrollIndicator={false}>
        <View className="w-full self-center" style={{ maxWidth: CONTENT_MAX_WIDTH }}>
          <Animated.View entering={enterRise(0, DURATION.slow)} className="mb-10 items-center">
            <Pressable onPress={onLogoPress} accessible={false}>
              <Image
                source={require('@/assets/ysc_logo.png')}
                accessibilityLabel="Young Scandinavians Club logo"
                resizeMode="contain"
                style={{ width: 144, height: 144 }}
              />
            </Pressable>
            <View className="mt-5 items-center">
              <Text
                className={`text-sm font-bold uppercase tracking-widest ${
                  christmas ? 'text-red-700' : 'text-blue-700'
                }`}>
                {christmas ? '🎄 God Jul · Welcome to 🎄' : 'Welcome to'}
              </Text>
              <Text className="mt-1 text-center text-4xl font-black text-zinc-900">
                {info?.name ?? 'YSC Property'}
              </Text>
            </View>
          </Animated.View>

          {queue.pending > 0 || queue.failed > 0 ? (
            <View
              className="mb-6 w-full rounded-2xl bg-amber-50 px-5 py-4"
              accessibilityRole="alert">
              {queue.pending > 0 ? (
                <Text className="text-sm font-semibold text-amber-900">
                  {queue.pending} sign-in{queue.pending === 1 ? '' : 's'} saved on this tablet and
                  waiting to upload.
                </Text>
              ) : null}
              {queue.failed > 0 ? (
                <Text className="text-sm font-semibold text-red-700">
                  {queue.failed} sign-in{queue.failed === 1 ? '' : 's'} could not be uploaded.
                  Please tell the club.
                </Text>
              ) : null}
            </View>
          ) : null}

          <Animated.View entering={enterRise(100)} className="mb-8 w-full">
            <PrimaryActionButton
              label="Check in to cabin"
              description="Sign in and register your vehicles"
              icon={<CheckCircleIcon color="white" size={30} />}
              onPress={() => navigation.navigate('CheckIn')}
              christmas={christmas}
            />
          </Animated.View>

          <Animated.View entering={enterRise(200)} className="mb-10 w-full">
            <Text className="mb-3 ml-2 text-xs font-bold uppercase tracking-wider text-zinc-500">
              More options
            </Text>
            <View className="flex-row flex-wrap gap-4">
              <MenuTile
                label="Who I'm staying with"
                icon={<ClipboardDocumentCheckIcon color={accent} size={24} />}
                onPress={() => navigation.navigate('Group')}
                christmas={christmas}
              />
              <MenuTile
                label="Rules & cabin info"
                icon={<InformationCircleIcon color={accent} size={24} />}
                onPress={() => navigation.navigate('RulesInfo')}
                christmas={christmas}
              />
            </View>
          </Animated.View>

          <UpcomingEventsSection
            events={upcomingEvents}
            isLoading={eventsLoading}
            error={eventsError}
            isStale={eventsStale}
            onEventPress={(event) => navigation.navigate('EventQR', { event })}
          />
        </View>
      </ScrollView>
      {adminOpen ? <AdminPanel onClose={() => setAdminOpen(false)} /> : null}
    </SafeAreaView>
  );
}
