import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  ChevronLeftIcon,
  CalendarDaysIcon,
  MapPinIcon,
  QrCodeIcon,
  TicketIcon,
} from 'react-native-heroicons/outline';
import QRCode from 'react-native-qrcode-svg';
import Animated, { FadeIn, FadeInUp } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { getApiConfig } from '@/api';
import type { RootStackParamList } from '@/components/navigation/types';
import { resolveLocalhostForDevice } from '@/lib/deviceUrl';

type Props = NativeStackScreenProps<RootStackParamList, 'EventQR'>;

/** Width at which we switch to the side-by-side kiosk layout (tablet landscape). */
const WIDE_BREAKPOINT = 900;
const PRIMARY = '#1381fd';

const QR_MAX_SIZE = 440;
const QR_MIN_SIZE = 160;
/** Card padding (24 × 2) plus border (2 × 2) around the code. */
const QR_CARD_CHROME = 52;
const QR_PANE_PADDING_X = 32;
const QR_PANE_BORDER = 1;
/** Vertical space the wide QR pane needs besides the code (heading, card chrome, labels, padding). */
const WIDE_QR_VERTICAL_RESERVE = 280;

function formatEventDate(startDate: string | null): string {
  if (!startDate) return '';
  const date = new Date(startDate);
  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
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

function buildEventUrl(referenceId: string | null): string {
  const id = referenceId ?? '';
  try {
    return `${getApiConfig().baseUrl.replace(/\/$/, '')}/events/${id}`;
  } catch {
    return `https://ysc.org/events/${id}`;
  }
}

export function EventQRScreen() {
  const navigation = useNavigation();
  const route = useRoute<Props['route']>();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { event } = route.params;

  const isWide = width >= WIDE_BREAKPOINT;
  const eventUrl = buildEventUrl(event.reference_id);
  const dateLabel = formatEventDate(event.start_date);
  const timeLabel = formatEventTime(event.start_time);
  const rawPath = event.cover_image?.optimized_path ?? event.cover_image?.thumbnail_path;
  const coverUrl = rawPath ? buildCoverUrl(rawPath) : null;

  // Size the code to the space available so it is fully visible without
  // scrolling: as large as the pane allows, capped so it stays crisp to scan.
  // The wide QR pane is 2/5 of the row (flex 2 beside flex 3), minus its own
  // horizontal padding and left border; the card adds padding + border on top
  // of the code itself.
  const qrPaneInnerWidth = width * (2 / 5) - QR_PANE_PADDING_X * 2 - QR_PANE_BORDER;
  const qrSize = isWide
    ? Math.min(
        QR_MAX_SIZE,
        qrPaneInnerWidth - QR_CARD_CHROME,
        Math.max(QR_MIN_SIZE, height - insets.top - insets.bottom - WIDE_QR_VERTICAL_RESERVE)
      )
    : Math.max(QR_MIN_SIZE, Math.min(width - 48 - QR_CARD_CHROME, 340));

  const hero = (
    <View style={[styles.hero, isWide ? styles.heroWide : { height: Math.min(width * 0.5, 280) }]}>
      {coverUrl ? (
        <Image source={{ uri: coverUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.heroFallback]} />
      )}
      <View style={styles.heroScrim} />
    </View>
  );

  const header = (
    <>
      {event.selling_fast ? (
        <View style={styles.sellingFastBadge}>
          <Text style={styles.sellingFastText}>Selling fast</Text>
        </View>
      ) : null}
      <Text style={[styles.title, isWide && styles.titleWide]}>{event.title}</Text>
    </>
  );

  const info = (
    <>
      <View style={styles.chips}>
        {dateLabel ? (
          <View style={styles.chip}>
            <CalendarDaysIcon color="#52525b" size={18} />
            <Text style={styles.chipText}>
              {dateLabel}
              {timeLabel ? ` · ${timeLabel}` : ''}
            </Text>
          </View>
        ) : null}
        {event.location_name ? (
          <View style={styles.chip}>
            <MapPinIcon color="#52525b" size={18} />
            <Text style={styles.chipText}>{event.location_name}</Text>
          </View>
        ) : null}
        {event.pricing_info ? (
          <View style={[styles.chip, styles.chipPrice]}>
            <TicketIcon color={PRIMARY} size={18} />
            <Text style={[styles.chipText, styles.chipPriceText]}>
              {event.pricing_info.display_text}
            </Text>
          </View>
        ) : null}
      </View>
      {event.description ? <Text style={styles.description}>{event.description}</Text> : null}
    </>
  );

  const qr = (
    <Animated.View entering={FadeIn.delay(150).duration(400)} style={styles.qrPanel}>
      <View style={styles.qrHeader}>
        <QrCodeIcon color={PRIMARY} size={22} />
        <Text style={styles.qrHeading}>Scan with your phone</Text>
      </View>
      <View style={styles.qrCard}>
        <QRCode value={eventUrl} size={qrSize} backgroundColor="white" color="#18181b" />
      </View>
      <Text style={styles.qrLabel}>View details &amp; buy tickets</Text>
      <Text style={styles.qrUrl} numberOfLines={1}>
        {eventUrl}
      </Text>
    </Animated.View>
  );

  const backButton = (
    <Pressable
      onPress={() => navigation.canGoBack() && navigation.goBack()}
      style={[styles.backButton, { top: insets.top + 12 }]}
      accessibilityRole="button"
      accessibilityLabel="Go back">
      <ChevronLeftIcon color={PRIMARY} size={22} />
    </Pressable>
  );

  if (isWide) {
    return (
      <SafeAreaView style={styles.root} edges={[]}>
        <View style={styles.wideRow}>
          {/* Left: image + event info (scrolls if the description is long) */}
          <View style={styles.widePane}>
            <ScrollView showsVerticalScrollIndicator={false} bounces>
              {hero}
              <Animated.View entering={FadeInUp.duration(380).springify()} style={styles.details}>
                {header}
                {info}
              </Animated.View>
            </ScrollView>
          </View>

          {/* Right: QR always in view, centred in the full height. The pane itself is a
              plain View: a ScrollView carries its own flexGrow that overrides `flex: 2`
              and would squeeze this pane to a quarter of the width. */}
          <View style={styles.wideQrPane}>
            {/* Scrollable so very short windows never clip the card or URL. */}
            <ScrollView
              contentContainerStyle={[
                styles.wideQrContent,
                { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 },
              ]}
              showsVerticalScrollIndicator={false}>
              {qr}
            </ScrollView>
          </View>
        </View>
        {backButton}
      </SafeAreaView>
    );
  }

  // Narrow / portrait: QR directly under the title, before the description.
  return (
    <SafeAreaView style={styles.root} edges={[]}>
      <ScrollView showsVerticalScrollIndicator={false} bounces>
        {hero}
        <Animated.View entering={FadeInUp.duration(380).springify()}>
          <View style={styles.details}>{header}</View>
          <View style={styles.narrowQrWrap}>{qr}</View>
          <View style={styles.narrowInfo}>{info}</View>
        </Animated.View>
      </ScrollView>
      {backButton}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: 'white' },
  wideRow: { flex: 1, flexDirection: 'row' },
  widePane: { flex: 3, backgroundColor: 'white' },
  wideQrPane: {
    flex: 2,
    backgroundColor: '#eff6ff',
    borderLeftWidth: QR_PANE_BORDER,
    borderLeftColor: '#dbeafe',
  },
  wideQrContent: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: QR_PANE_PADDING_X,
  },
  hero: { backgroundColor: '#27272a' },
  heroWide: { height: 320 },
  heroFallback: { backgroundColor: '#27272a' },
  heroScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 80,
    backgroundColor: 'rgba(0,0,0,0.12)',
  },
  backButton: {
    position: 'absolute',
    left: 16,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'white',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 3,
  },
  details: { paddingHorizontal: 32, paddingTop: 28, paddingBottom: 12 },
  sellingFastBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#fef3c7',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    marginBottom: 12,
  },
  sellingFastText: {
    fontSize: 12,
    fontWeight: '900',
    color: '#92400e',
    textTransform: 'uppercase',
    letterSpacing: 1.2,
  },
  title: { fontSize: 28, fontWeight: '900', color: '#18181b', lineHeight: 34 },
  titleWide: { fontSize: 34, lineHeight: 40 },
  chips: { marginTop: 18, flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#f4f4f5',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  chipText: { fontSize: 15, fontWeight: '500', color: '#3f3f46' },
  chipPrice: { backgroundColor: '#dbeafe' },
  chipPriceText: { color: '#1d4ed8', fontWeight: '700' },
  description: { marginTop: 22, fontSize: 17, color: '#52525b', lineHeight: 27 },
  narrowQrWrap: { paddingHorizontal: 24, paddingTop: 12 },
  narrowInfo: { paddingHorizontal: 32, paddingTop: 8, paddingBottom: 48 },
  qrPanel: { alignItems: 'center', width: '100%' },
  qrHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16 },
  qrHeading: { fontSize: 22, fontWeight: '800', color: '#1e3a8a' },
  qrCard: {
    padding: 24,
    backgroundColor: 'white',
    borderRadius: 28,
    borderWidth: 2,
    borderColor: '#bfdbfe',
    shadowColor: '#1d4ed8',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 6,
  },
  qrLabel: {
    marginTop: 20,
    fontSize: 18,
    fontWeight: '700',
    color: '#27272a',
    textAlign: 'center',
  },
  qrUrl: { marginTop: 6, fontSize: 13, color: '#71717a', textAlign: 'center' },
});
