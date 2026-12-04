import type { ReactNode } from 'react';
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
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { getApiConfig, getSelectedProperty } from '@/api';
import type { Event } from '@/api';
import { useNavigation } from '@/components/navigation/types';
import { resolveLocalhostForDevice } from '@/lib/deviceUrl';
import { usePropertyInfo } from '@/lib/usePropertyInfo';
import { useQueueCounts } from '@/lib/useQueueCounts';
import { useUpcomingEvents } from '@/lib/useUpcomingEvents';

function PrimaryActionButton({
  label,
  icon,
  onPress,
}: {
  label: string;
  icon: ReactNode;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      className="min-h-[56px] w-full flex-row items-center justify-center gap-3 rounded-md bg-blue-700 px-6 py-5 active:bg-blue-800">
      <View className="-mt-1 h-6 w-6">{icon}</View>
      <Text className="text-lg font-bold text-white">{label}</Text>
    </Pressable>
  );
}

function MenuRow({
  label,
  icon,
  onPress,
  isLast = false,
}: {
  label: string;
  icon: ReactNode;
  onPress: () => void;
  isLast?: boolean;
}) {
  return (
    <>
      <Pressable
        onPress={onPress}
        className="flex-row items-center justify-between bg-white px-5 py-4 active:bg-zinc-50">
        <View className="flex-row items-center gap-4">
          <View className="rounded-md bg-zinc-100 p-2">{icon}</View>
          <Text className="text-base font-semibold text-zinc-800">{label}</Text>
        </View>
        <ChevronRightIcon color="#a1a1aa" size={20} />
      </Pressable>
      {!isLast && <View className="ml-[60px] h-[1px] bg-zinc-100" />}
    </>
  );
}

function formatEventDate(startDate: string | null): string {
  if (!startDate) return '';
  const date = new Date(startDate);
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function formatEventTime(startTime: string | null): string {
  if (!startTime) return '';
  const parts = startTime.split(':').map(Number);
  const hours = parts[0] ?? 0;
  const minutes = parts[1] ?? 0;
  const period = hours >= 12 ? 'PM' : 'AM';
  const displayHour = hours % 12 === 0 ? 12 : hours % 12;
  const displayMinute = minutes > 0 ? `:${String(minutes).padStart(2, '0')}` : '';
  return `${displayHour}${displayMinute} ${period}`;
}

function buildCoverUrl(path: string): string {
  if (path.startsWith('http://') || path.startsWith('https://')) {
    return resolveLocalhostForDevice(path);
  }
  try {
    const base = getApiConfig().baseUrl.replace(/\/$/, '');
    return `${base}${path.startsWith('/') ? '' : '/'}${path}`;
  } catch {
    return path;
  }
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
      className="overflow-hidden rounded-2xl active:opacity-90">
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
  return <View style={[styles.eventCard, styles.eventCardSkeleton]} className="rounded-2xl" />;
}

const CARD_SIZE = 240;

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
  eventStripContent: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, gap: 12 },
});

function UpcomingEventsSection({
  events,
  isLoading,
  error,
  onEventPress,
}: {
  events: readonly Event[] | undefined;
  isLoading: boolean;
  error: unknown;
  onEventPress: (event: Event) => void;
}) {
  if (!isLoading && !error && (!events || events.length === 0)) return null;

  return (
    <Animated.View entering={FadeIn.delay(300).duration(400)} className="mb-10 w-full">
      <Text className="mb-3 ml-2 text-xs font-bold uppercase tracking-wider text-zinc-500">
        Upcoming YSC Events
      </Text>
      {error ? (
        <View className="flex-row items-center gap-3 rounded-xl border border-red-100 bg-red-50 px-4 py-3">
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
  const property = getSelectedProperty();
  const { data: info } = usePropertyInfo(property);
  const {
    data: upcomingEvents,
    isLoading: eventsLoading,
    error: eventsError,
  } = useUpcomingEvents();
  const queue = useQueueCounts();

  return (
    <SafeAreaView className="flex-1 bg-zinc-50" edges={['top']}>
      <ScrollView
        className="flex-1"
        contentContainerClassName="px-6 pt-12 pb-8"
        showsVerticalScrollIndicator={false}>
        <Animated.View
          entering={FadeInDown.duration(450).springify()}
          className="mb-10 items-center">
          <Image
            source={require('@/assets/ysc_logo.png')}
            accessibilityLabel="Young Scandinavians Club logo"
            resizeMode="contain"
            style={{ width: 160, height: 160 }}
          />
          <View className="mt-6 items-center">
            <Text className="text-sm font-bold uppercase tracking-widest text-zinc-500">
              Welcome to
            </Text>
            <Text className="mt-1 text-center text-3xl font-black text-zinc-900">
              {info?.name ?? 'YSC Property'}
            </Text>
          </View>
        </Animated.View>

        {queue.pending > 0 || queue.failed > 0 ? (
          <View
            className="mb-6 w-full rounded-xl border border-amber-200 bg-amber-50 px-4 py-3"
            accessibilityRole="alert">
            {queue.pending > 0 ? (
              <Text className="text-sm font-semibold text-amber-900">
                {queue.pending} sign-in{queue.pending === 1 ? '' : 's'} saved on this tablet and
                waiting to upload.
              </Text>
            ) : null}
            {queue.failed > 0 ? (
              <Text className="text-sm font-semibold text-red-700">
                {queue.failed} sign-in{queue.failed === 1 ? '' : 's'} could not be uploaded. Please
                tell the club.
              </Text>
            ) : null}
          </View>
        ) : null}

        <Animated.View entering={FadeIn.delay(100).duration(400)} className="mb-10 w-full">
          <PrimaryActionButton
            label="Check in to cabin"
            icon={<CheckCircleIcon color="white" size={24} />}
            onPress={() => navigation.navigate('CheckIn')}
          />
        </Animated.View>

        <Animated.View entering={FadeIn.delay(200).duration(400)} className="mb-10 w-full">
          <Text className="mb-3 ml-2 text-xs font-bold uppercase tracking-wider text-zinc-500">
            More options
          </Text>
          <View className="overflow-hidden rounded-xl border border-zinc-100 bg-white">
            <MenuRow
              label="Who I'm staying with"
              icon={<ClipboardDocumentCheckIcon color="#71717a" size={20} />}
              onPress={() => navigation.navigate('Group')}
            />
            <MenuRow
              label="Rules & cabin info"
              icon={<InformationCircleIcon color="#71717a" size={20} />}
              onPress={() => navigation.navigate('RulesInfo')}
              isLast
            />
          </View>
        </Animated.View>

        <UpcomingEventsSection
          events={upcomingEvents}
          isLoading={eventsLoading}
          error={eventsError}
          onEventPress={(event) => navigation.navigate('EventQR', { event })}
        />
      </ScrollView>
    </SafeAreaView>
  );
}
