import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { CalendarIcon, ListBulletIcon, XMarkIcon } from 'react-native-heroicons/outline';
import { CheckCircleIcon } from 'react-native-heroicons/solid';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getSelectedProperty } from '@/api';
import type { Booking, BookingRoom } from '@/api';
import { KioskScreen } from '@/components/screens/KioskScreen';
import { Button, cardShadow } from '@/components/ui';
import { VehicleIcon } from '@/components/VehicleIcon';
import { formatGuestCount, getBookingVehicles, getMemberDisplayName } from '@/lib/bookingDisplay';
import { getCountryFlagEmoji } from '@/lib/countryFlags';
import { dateOnlyRange, getTodayInTimeZone, parseDateOnly, toDateOnlyString } from '@/lib/dateOnly';
import { resolveLocalhostForDevice } from '@/lib/deviceUrl';
import { useBookingsCalendar } from '@/lib/useBookingsCalendar';
import { usePropertyInfo } from '@/lib/usePropertyInfo';
import { getVehicleColorHex } from '@/lib/vehicleColors';

// The calendar sizes itself to the space it is given: rows share the available
// height (so every room is visible at once) and days share the available width.
// These bounds only matter on very small/very large screens, where the grid
// falls back to scrolling (small) or stops growing (large).
const MIN_ROW_HEIGHT = 40;
const MAX_ROW_HEIGHT = 88;
const MIN_DAY_WIDTH = 44;
const HEADER_HEIGHT = 56;
const MIN_LABEL_WIDTH = 96;
const MAX_LABEL_WIDTH = 190;

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi);

function formatShort(dateStr: string): string {
  const d = parseDateOnly(dateStr);
  return `${d.toLocaleDateString('en-US', { weekday: 'short' })}\n${d.getMonth() + 1}/${d.getDate()}`;
}

function formatShortDateRange(checkin: string, checkout: string): string {
  const d1 = parseDateOnly(checkin);
  const d2 = parseDateOnly(checkout);
  return `${d1.getMonth() + 1}/${d1.getDate()}–${d2.getMonth() + 1}/${d2.getDate()}`;
}

function formatDate(iso: string): string {
  const d = parseDateOnly(iso);
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function getBookingRow(booking: Booking, rooms: readonly BookingRoom[]): number {
  if (!booking.rooms?.length || booking.booking_mode === 'buyout') {
    return 0;
  }
  const roomId = booking.rooms[0]?.id;
  if (!roomId) return 0;
  const idx = rooms.findIndex((r) => r.id === roomId);
  return idx >= 0 ? idx + 1 : 0;
}

function getBookingColumns(
  booking: Booking,
  startDate: Date,
  totalDays: number
): { colStart: number; colEnd: number; overflowLeft: boolean; overflowRight: boolean } | null {
  const checkin = parseDateOnly(booking.checkin_date);
  const checkout = parseDateOnly(booking.checkout_date);
  const dayIndex = (d: Date) => Math.round((d.getTime() - startDate.getTime()) / 86400000);

  const rawCheckinIdx = dayIndex(checkin);
  const rawCheckoutIdx = dayIndex(checkout);

  if (rawCheckoutIdx < 0 || rawCheckinIdx >= totalDays) return null;

  const overflowLeft = rawCheckinIdx < 0;
  const overflowRight = rawCheckoutIdx >= totalDays;

  const checkinIdx = Math.max(0, Math.min(rawCheckinIdx, totalDays - 1));
  const checkoutIdx = Math.max(0, Math.min(rawCheckoutIdx, totalDays - 1));

  const colStart = overflowLeft ? 1 : checkinIdx * 2 + 2;
  const colEnd = Math.min(checkoutIdx * 2 + 2, totalDays * 2 + 1);

  return { colStart, colEnd, overflowLeft, overflowRight };
}

function getInitials(booking: Booking): string {
  const m = booking.member;
  if (!m?.first_name || !m?.last_name) return '?';
  return `${m.first_name[0]}${m.last_name[0]}`.toUpperCase();
}

/**
 * Resolve a Gravatar avatar URL into one the device can actually reach.
 *
 * Gravatar URLs carry a `d=` (default) param that Gravatar redirects to when
 * no account exists for the hash.  For dev environments that param points at
 * `http://localhost:4000/images/…`, which fails on physical devices and also
 * triggers an HTTPS → HTTP downgrade that some platforms block.
 *
 * Strategy:
 *  1. If the URL is a Gravatar URL with a `d=` fallback, extract the fallback
 *     so we skip the redirect chain entirely.
 *  2. Resolve any remaining `localhost` reference for the current device.
 */
function fixAvatarUrlForDevice(url: string | undefined): string | undefined {
  if (!url) return url;

  let resolvedUrl = url;

  // For Gravatar URLs, extract the `d` (default) fallback and use it directly
  // so we skip the redirect chain entirely.
  if (resolvedUrl.includes('gravatar.com/avatar')) {
    try {
      const parsed = new URL(resolvedUrl);
      const fallback = parsed.searchParams.get('d') || parsed.searchParams.get('default');
      if (fallback && fallback.startsWith('http')) {
        resolvedUrl = fallback;
      }
    } catch {
      // URL couldn't be parsed; continue with the original
    }
  }

  return resolveLocalhostForDevice(resolvedUrl);
}

/** Small flag badge at the avatar's bottom-right corner, matching ysc.org's
 *  default :badge avatar identity treatment (core_components.ex). */
function CountryFlagBadge({
  country,
  avatarSize,
}: {
  country: string | null | undefined;
  avatarSize: number;
}) {
  const badgeSize = Math.max(avatarSize * 0.34, 14);
  return (
    <View
      style={{
        position: 'absolute',
        bottom: -2,
        right: -2,
        width: badgeSize,
        height: badgeSize,
        borderRadius: badgeSize / 2,
        backgroundColor: 'white',
        borderWidth: 1.5,
        borderColor: 'white',
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.15,
        shadowRadius: 1.5,
        elevation: 2,
      }}>
      <Text style={{ fontSize: badgeSize * 0.72, lineHeight: badgeSize * 0.98 }}>
        {getCountryFlagEmoji(country)}
      </Text>
    </View>
  );
}

/** Avatar: profile image when avatar_url exists, else initials. */
function MemberAvatar({
  booking,
  size,
  isBuyout = false,
  variant = 'solid',
}: {
  booking: Booking;
  size: number;
  isBuyout?: boolean;
  /** 'solid' = filled bg + white text (calendar); 'soft' = tinted bg + brand text (list) */
  variant?: 'solid' | 'soft';
}) {
  const [imageError, setImageError] = useState(false);
  const rawUrl = booking.member?.avatar_url;
  const avatarUrl = fixAvatarUrlForDevice(rawUrl);
  const showImage = avatarUrl && !imageError;
  const initials = getInitials(booking);

  const handleImageError = useCallback(() => {
    if (__DEV__ && avatarUrl) {
      console.warn('[MemberAvatar] Image failed to load:', avatarUrl);
    }
    setImageError(true);
  }, [avatarUrl]);

  const isSoft = variant === 'soft';

  return (
    <View style={{ width: size, height: size }}>
      {showImage ? (
        <View
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            overflow: 'hidden',
          }}>
          <Image
            source={{ uri: avatarUrl }}
            onError={handleImageError}
            resizeMode="cover"
            style={{
              width: size,
              height: size,
            }}
            accessibilityLabel={`${getMemberDisplayName(booking)} profile`}
          />
        </View>
      ) : (
        <View
          className={`items-center justify-center rounded-full${!isSoft ? (isBuyout ? ' bg-green-600' : ' bg-blue-600') : ''}`}
          style={[{ width: size, height: size }, isSoft ? avatarSoftStyle : null]}>
          <Text
            className={`font-bold ${isSoft ? 'text-blue-600' : 'text-white'}`}
            style={{ fontSize: size * 0.4 }}>
            {initials}
          </Text>
        </View>
      )}
      {booking.member && (
        <CountryFlagBadge country={booking.member.most_connected_country} avatarSize={size} />
      )}
    </View>
  );
}

/** Bottom sheet showing a booking's guest, stay dates, and — most
 *  importantly — their registered vehicles, so another member can find
 *  who to ask if a car needs to move. */
function BookingDetailSheet({
  booking,
  onClose,
}: {
  booking: Booking | null;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();

  if (!booking) return null;

  const vehicles = getBookingVehicles(booking);

  // Rendered in-tree (not RN's <Modal>) and absolutely positioned over the
  // rest of the screen. RN's <Modal> opens a separate native window on
  // Android that isn't sized edge-to-edge like the rest of the app, which
  // leaves a permanent gap at the bottom equal to the nav bar height — no
  // amount of safe-area padding inside the Modal can fix that, since the
  // window itself is the wrong size. Staying in-tree means this sheet shares
  // the same (edge-to-edge) window as everything else, so insets.bottom
  // below actually lines up with the true screen edge.
  return (
    <View
      style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
      pointerEvents="box-none">
      <Animated.View
        entering={FadeIn.duration(180)}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
        <Pressable
          style={{ flex: 1 }}
          className="bg-black/40"
          onPress={onClose}
          accessibilityLabel="Close booking details"
          accessibilityRole="button"
        />
      </Animated.View>

      <Animated.View
        entering={SlideInDown.duration(220)}
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '95%' }}>
        {/* Swallow taps on the sheet itself so they don't fall through to the backdrop */}
        <Pressable onPress={(e) => e.stopPropagation()}>
          <View
            className="rounded-t-3xl bg-white p-6 shadow-lg"
            style={{ paddingBottom: Math.max(insets.bottom, 12) + 12 }}>
            <View className="mb-3 h-1.5 w-12 self-center rounded-full bg-zinc-200" />

            <View className="mb-3 flex-row items-center gap-3">
              <MemberAvatar booking={booking} size={44} variant="soft" />
              <View className="flex-1">
                <Text className="text-lg font-bold text-zinc-900">
                  {getMemberDisplayName(booking)}
                </Text>
                <Text className="text-sm font-medium text-zinc-500">
                  {formatDate(booking.checkin_date)} – {formatDate(booking.checkout_date)}
                </Text>
              </View>
              <Pressable
                onPress={onClose}
                hitSlop={10}
                className="h-11 w-11 items-center justify-center rounded-full bg-zinc-100 active:opacity-80"
                accessibilityLabel="Close"
                accessibilityRole="button">
                <XMarkIcon color="#52525b" size={20} />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <View className="flex-row flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-zinc-100 pt-3">
                <Text className="text-sm text-zinc-700">
                  <Text className="font-semibold text-zinc-900">Guests:</Text>{' '}
                  {formatGuestCount(booking)}
                </Text>
                {booking.rooms?.length > 0 && (
                  <Text className="text-sm text-zinc-700">
                    <Text className="font-semibold text-zinc-900">
                      {booking.booking_mode === 'buyout' ? 'Booking:' : 'Room:'}
                    </Text>{' '}
                    {booking.booking_mode === 'buyout'
                      ? 'Full Buyout'
                      : booking.rooms.map((r) => r.name).join(', ')}
                  </Text>
                )}
                {booking.checked_in && (
                  <View className="flex-row items-center gap-1 rounded-full bg-green-100 px-2.5 py-0.5">
                    <CheckCircleIcon color="#16a34a" size={12} />
                    <Text className="text-xs font-bold text-green-800">Checked In</Text>
                  </View>
                )}
              </View>

              <View className="mt-3 rounded-2xl bg-blue-50 p-4">
                <Text className="mb-2 text-xs font-bold uppercase tracking-wide text-blue-600">
                  Registered Vehicles
                </Text>
                {vehicles.length === 0 ? (
                  <Text className="text-sm text-zinc-500">
                    No vehicles registered for this stay.
                  </Text>
                ) : (
                  <View className="gap-1.5">
                    {vehicles.map((v) => (
                      <View
                        key={v.id}
                        className="flex-row items-center gap-3 rounded-2xl bg-white px-4 py-3">
                        <VehicleIcon type={v.type} size={22} color={getVehicleColorHex(v.color)} />
                        <View className="flex-1">
                          <Text className="text-sm font-bold text-zinc-900">
                            {v.color || 'Unknown color'} {v.type}
                          </Text>
                          {v.make ? <Text className="text-xs text-zinc-500">{v.make}</Text> : null}
                        </View>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            </ScrollView>
          </View>
        </Pressable>
      </Animated.View>
    </View>
  );
}

type TabId = 'calendar' | 'list';

// -----------------------------------------------------------------------------
// Calendar View
// -----------------------------------------------------------------------------

function CalendarView({
  bookings,
  rooms,
  dates,
  startDateObj,
  totalDays,
  onSelectBooking,
}: {
  bookings: Booking[];
  rooms: readonly BookingRoom[];
  dates: string[];
  startDateObj: Date;
  totalDays: number;
  onSelectBooking: (booking: Booking) => void;
}) {
  const win = useWindowDimensions();
  // Real size of the card, reported by layout (updates on rotation / split screen).
  // Until the first measurement, estimate from the window.
  const [measured, setMeasured] = useState<{ width: number; height: number } | null>(null);
  const width = measured?.width ?? Math.max(win.width - 48, 320);
  const height = measured?.height ?? Math.max(win.height - 240, 320);

  const rows = useMemo(
    () => [
      { id: 'buyout', label: 'Full Buyout', isBuyout: true },
      ...rooms.map((r) => ({ id: r.id, label: r.name, isBuyout: false })),
    ],
    [rooms]
  );

  const labelWidth = clamp(Math.round(width * 0.15), MIN_LABEL_WIDTH, MAX_LABEL_WIDTH);
  const dayWidth = Math.max(MIN_DAY_WIDTH, (width - labelWidth) / Math.max(totalDays, 1));
  const gridWidth = totalDays * dayWidth;
  const tableWidth = labelWidth + gridWidth;
  const rowHeight = clamp(
    Math.floor((height - HEADER_HEIGHT) / rows.length),
    MIN_ROW_HEIGHT,
    MAX_ROW_HEIGHT
  );
  const tableHeight = HEADER_HEIGHT + rowHeight * rows.length;
  const halfDayWidth = dayWidth / 2;
  const todayPst = getTodayInTimeZone();
  const roomly = rowHeight >= 52;

  return (
    <View
      className="flex-1 overflow-hidden rounded-3xl bg-white"
      style={cardShadow}
      onLayout={(e) => {
        const { width: w, height: h } = e.nativeEvent.layout;
        setMeasured((prev) =>
          prev && Math.abs(prev.width - w) < 1 && Math.abs(prev.height - h) < 1
            ? prev
            : { width: w, height: h }
        );
      }}>
      <ScrollView
        style={{ flex: 1 }}
        scrollEnabled={tableHeight > height + 1}
        showsVerticalScrollIndicator={tableHeight > height + 1}
        contentContainerStyle={{ minWidth: width }}>
        <ScrollView
          horizontal
          scrollEnabled={tableWidth > width + 1}
          showsHorizontalScrollIndicator={false}
          nestedScrollEnabled={Platform.OS === 'android'}
          contentContainerStyle={{ minWidth: tableWidth }}>
          <View style={{ width: tableWidth }}>
            {/* Header row */}
            <View
              style={{
                flexDirection: 'row',
                height: HEADER_HEIGHT,
                borderBottomWidth: 1,
                borderBottomColor: '#e4e4e7',
              }}>
              <View
                style={{
                  width: labelWidth,
                  justifyContent: 'center',
                  paddingHorizontal: 14,
                  backgroundColor: '#fafafa',
                }}>
                <Text className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                  Room
                </Text>
              </View>
              {dates.map((date) => {
                const isToday = date === todayPst;
                return (
                  <View
                    key={date}
                    style={{
                      width: dayWidth,
                      justifyContent: 'center',
                      alignItems: 'center',
                      backgroundColor: isToday ? '#dbeafe' : '#ffffff',
                    }}>
                    <Text
                      className={`text-center text-xs font-semibold ${isToday ? 'text-blue-800' : 'text-zinc-500'}`}
                      numberOfLines={2}>
                      {formatShort(date)}
                    </Text>
                  </View>
                );
              })}
            </View>

            {/* Data rows */}
            {rows.map((row, rowIdx) => (
              <View
                key={row.id}
                style={{
                  height: rowHeight,
                  flexDirection: 'row',
                  borderBottomWidth: rowIdx === rows.length - 1 ? 0 : 1,
                  borderBottomColor: '#f4f4f5',
                }}>
                {/* Room label */}
                <View
                  style={{
                    width: labelWidth,
                    height: rowHeight,
                    justifyContent: 'center',
                    paddingHorizontal: 14,
                    backgroundColor: row.isBuyout ? '#f0fdf4' : '#fafafa',
                  }}>
                  <Text
                    className={`text-sm font-bold ${row.isBuyout ? 'text-green-800' : 'text-zinc-700'}`}
                    numberOfLines={2}>
                    {row.label}
                  </Text>
                </View>

                {/* Grid cells + booking blocks */}
                <View
                  style={{
                    width: gridWidth,
                    height: rowHeight,
                    flexDirection: 'row',
                    position: 'relative',
                  }}>
                  {dates.map((date) => {
                    const isToday = date === todayPst;
                    return (
                      <View
                        key={date}
                        style={{
                          width: dayWidth,
                          borderLeftWidth: 1,
                          borderLeftColor: '#f4f4f5',
                          backgroundColor: isToday ? '#eff6ff' : 'transparent',
                        }}
                      />
                    );
                  })}

                  {/* Render Booking Blocks */}
                  {bookings
                    .filter((b) => getBookingRow(b, rooms) === rowIdx)
                    .map((booking) => {
                      const cols = getBookingColumns(booking, startDateObj, totalDays);
                      if (!cols) return null;
                      const { colStart, colEnd, overflowLeft, overflowRight } = cols;
                      const span = colEnd - colStart;
                      const left = (colStart - 1) * halfDayWidth;
                      const rawWidth = span * halfDayWidth;
                      const isBuyout = row.isBuyout;
                      const chevronColor = isBuyout ? '#16a34a' : '#0c69e9';
                      const blockHeight = rowHeight - 10;
                      const avatarSize = clamp(blockHeight - 12, 20, 46);
                      const blockWidth = Math.max(
                        rawWidth - (overflowLeft ? 2 : 4) + (overflowRight ? 2 : 0),
                        20
                      );
                      const fitsAvatar = blockWidth >= avatarSize + 12;
                      const clampedAvatarSize = fitsAvatar
                        ? avatarSize
                        : Math.max(blockWidth - 12, 20);
                      const radius = 12;

                      return (
                        <Pressable
                          key={booking.id}
                          onPress={() => onSelectBooking(booking)}
                          accessibilityRole="button"
                          accessibilityLabel={`${getMemberDisplayName(booking)}, view booking details`}
                          android_ripple={{ color: 'rgba(12,105,233,0.15)' }}
                          style={{
                            position: 'absolute',
                            left: overflowLeft ? left - 2 : left + 1,
                            top: 5,
                            width: blockWidth,
                            height: blockHeight,
                            backgroundColor: isBuyout ? '#dcfce7' : '#dbeafe',
                            borderColor: isBuyout ? '#86efac' : '#93c5fd',
                            borderWidth: 1,
                            borderTopLeftRadius: overflowLeft ? 0 : radius,
                            borderBottomLeftRadius: overflowLeft ? 0 : radius,
                            borderTopRightRadius: overflowRight ? 0 : radius,
                            borderBottomRightRadius: overflowRight ? 0 : radius,
                            borderLeftWidth: overflowLeft ? 0 : 1,
                            borderRightWidth: overflowRight ? 0 : 1,
                            overflow: 'hidden',
                            flexDirection: 'row',
                            alignItems: 'center',
                          }}>
                          {overflowLeft && (
                            <View
                              style={{
                                width: 14,
                                height: '100%',
                                justifyContent: 'center',
                                alignItems: 'center',
                              }}>
                              <Text
                                style={{ fontSize: 12, color: chevronColor, fontWeight: '700' }}>
                                ‹
                              </Text>
                            </View>
                          )}
                          <View style={{ paddingLeft: overflowLeft ? 0 : 6 }}>
                            <MemberAvatar
                              booking={booking}
                              size={clampedAvatarSize}
                              isBuyout={isBuyout}
                            />
                          </View>
                          {blockWidth > clampedAvatarSize + 36 && (
                            <View style={{ flex: 1, paddingHorizontal: 8, gap: 1 }}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                                <Text
                                  className={`flex-1 text-sm font-bold ${isBuyout ? 'text-green-900' : 'text-zinc-900'}`}
                                  numberOfLines={1}>
                                  {getMemberDisplayName(booking)}
                                </Text>
                                {booking.checked_in && (
                                  <CheckCircleIcon color="#16a34a" size={14} />
                                )}
                              </View>
                              {roomly && rawWidth > 110 && (
                                <Text
                                  className={`text-xs font-medium ${isBuyout ? 'text-green-800' : 'text-zinc-600'}`}
                                  numberOfLines={1}>
                                  {formatGuestCount(booking)} ·{' '}
                                  {formatShortDateRange(
                                    booking.checkin_date,
                                    booking.checkout_date
                                  )}
                                </Text>
                              )}
                            </View>
                          )}
                          {overflowRight && (
                            <View
                              style={{
                                width: 14,
                                height: '100%',
                                justifyContent: 'center',
                                alignItems: 'center',
                              }}>
                              <Text
                                style={{ fontSize: 12, color: chevronColor, fontWeight: '700' }}>
                                ›
                              </Text>
                            </View>
                          )}
                        </Pressable>
                      );
                    })}
                </View>
              </View>
            ))}
          </View>
        </ScrollView>
      </ScrollView>
    </View>
  );
}

// -----------------------------------------------------------------------------
// List View
// -----------------------------------------------------------------------------

function BookingListCard({
  booking,
  onPress,
}: {
  booking: Booking;
  onPress: (booking: Booking) => void;
}) {
  return (
    <Pressable
      onPress={() => onPress(booking)}
      accessibilityRole="button"
      accessibilityLabel={`${getMemberDisplayName(booking)}, view booking details`}
      android_ripple={{ color: 'rgba(12,105,233,0.1)' }}
      style={cardShadow}
      className="mb-4 overflow-hidden rounded-3xl bg-white p-6 active:bg-zinc-50">
      {/* Header: Avatar & Name */}
      <View className="flex-row items-center justify-between gap-4">
        <View className="flex-1 flex-row items-center gap-3">
          <MemberAvatar booking={booking} size={48} variant="soft" />
          <View className="flex-1">
            <Text className="text-lg font-bold text-zinc-900">{getMemberDisplayName(booking)}</Text>
            <Text className="mt-0.5 text-sm font-medium text-zinc-500">
              {formatDate(booking.checkin_date)} – {formatDate(booking.checkout_date)}
            </Text>
          </View>
        </View>
        {booking.checked_in && (
          <View className="flex-row items-center gap-1.5 rounded-full bg-green-100 px-3 py-1.5">
            <CheckCircleIcon color="#16a34a" size={16} />
            <Text className="text-xs font-bold text-green-800">Checked In</Text>
          </View>
        )}
      </View>

      {/* Details Section */}
      <View className="mt-4 gap-3 border-t border-zinc-100 pt-4">
        <View className="flex-row justify-between">
          <Text className="text-sm font-bold uppercase tracking-wide text-zinc-500">
            Stay Details
          </Text>
        </View>

        <View className="gap-1">
          <Text className="text-base text-zinc-700">
            <Text className="font-semibold text-zinc-900">Guests:</Text> {formatGuestCount(booking)}
          </Text>
          {booking.rooms?.length > 0 && (
            <Text className="text-base text-zinc-700">
              <Text className="font-semibold text-zinc-900">Rooms:</Text>{' '}
              {booking.rooms.map((r) => r.name).join(', ')}
            </Text>
          )}
        </View>

        {/* Vehicles */}
        {getBookingVehicles(booking).length > 0 && (
          <View className="mt-2 rounded-2xl bg-zinc-50 p-3">
            <Text className="mb-2 text-xs font-bold uppercase tracking-wide text-zinc-500">
              Registered Vehicles
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {getBookingVehicles(booking).map((v) => (
                <View
                  key={v.id}
                  className="flex-row items-center gap-2 rounded-full bg-white px-4 py-2"
                  style={cardShadow}>
                  <VehicleIcon type={v.type} size={20} color={getVehicleColorHex(v.color)} />
                  <Text className="text-sm font-semibold text-zinc-700">
                    {v.color || v.type}
                    {v.make ? ` · ${v.make}` : ''}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        )}
      </View>
    </Pressable>
  );
}

function BookingListView({
  bookings,
  onSelectBooking,
}: {
  bookings: Booking[];
  onSelectBooking: (booking: Booking) => void;
}) {
  const sortedBookings = useMemo(() => {
    return [...bookings].sort((a, b) => {
      const d1 = parseDateOnly(a.checkin_date).getTime();
      const d2 = parseDateOnly(b.checkin_date).getTime();
      if (d1 !== d2) return d1 - d2;
      return a.reference_id.localeCompare(b.reference_id);
    });
  }, [bookings]);

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingBottom: 24, paddingTop: 4, paddingHorizontal: 4 }}
      showsVerticalScrollIndicator={false}>
      {sortedBookings.length === 0 ? (
        <View className="flex-1 items-center justify-center py-20">
          <View className="mb-4 h-16 w-16 items-center justify-center rounded-full bg-zinc-100">
            <CalendarIcon color="#a1a1aa" size={32} />
          </View>
          <Text className="text-lg font-medium text-zinc-500">No reservations in this period.</Text>
        </View>
      ) : (
        sortedBookings.map((booking) => (
          <BookingListCard key={booking.id} booking={booking} onPress={onSelectBooking} />
        ))
      )}
    </ScrollView>
  );
}

// -----------------------------------------------------------------------------
// Main Screen
// -----------------------------------------------------------------------------

export function GroupScreen() {
  const insets = useSafeAreaInsets();
  const [selectedTabId, setSelectedTabId] = useState<TabId>('calendar');
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);
  const property = getSelectedProperty();
  const {
    data: info,
    error: infoError,
    isLoading: infoLoading,
    mutate: mutateInfo,
  } = usePropertyInfo(property);

  const { startDate, endDate } = useMemo(() => {
    const today = new Date();
    const start = new Date(today);
    start.setDate(start.getDate() - 3);
    const end = new Date(today);
    end.setDate(end.getDate() + 7);
    return {
      startDate: toDateOnlyString(start),
      endDate: toDateOnlyString(end),
    };
  }, []);

  const {
    data: calendar,
    error: calendarError,
    isLoading: calendarLoading,
    mutate: mutateCalendar,
  } = useBookingsCalendar(property, startDate, endDate);

  const rooms = useMemo(() => info?.rooms ?? [], [info?.rooms]);
  const dates = useMemo(
    () => (calendar ? dateOnlyRange(calendar.start_date, calendar.end_date) : []),
    [calendar]
  );
  const totalDays = dates.length;

  const allBookings = useMemo(() => {
    if (!calendar) return [];
    const map = new Map<string, Booking>();
    Object.values(calendar.data)
      .flat()
      .forEach((b) => map.set(b.id, b));
    return Array.from(map.values());
  }, [calendar]);

  const startDateObj = useMemo(
    () => (calendar ? parseDateOnly(calendar.start_date) : new Date()),
    [calendar]
  );

  // Debug: verify API returns avatar_url (check console in __DEV__)
  useEffect(() => {
    if (__DEV__ && allBookings.length > 0) {
      const withAvatar = allBookings.filter((b) => b.member?.avatar_url);
      if (withAvatar.length > 0) {
        console.log(
          '[GroupScreen] Bookings with avatar_url:',
          withAvatar.length,
          'of',
          allBookings.length
        );
      } else {
        console.log('[GroupScreen] No avatar_url in any booking - API may not return it yet');
      }
    }
  }, [allBookings]);

  const isLoading = infoLoading || calendarLoading;
  const error = infoError || calendarError;

  const retry = useCallback(() => {
    mutateInfo();
    mutateCalendar();
  }, [mutateInfo, mutateCalendar]);

  const isFirstFocus = useRef(true);

  useFocusEffect(
    useCallback(() => {
      if (isFirstFocus.current) {
        isFirstFocus.current = false;
      } else {
        retry();
      }
    }, [retry])
  );

  if (isLoading) {
    return (
      <KioskScreen title="Who I'm staying with">
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color="#0c69e9" />
        </View>
      </KioskScreen>
    );
  }

  if (error || !info || !calendar) {
    return (
      <KioskScreen title="Who I'm staying with">
        <View className="flex-1 items-center justify-center gap-6 px-6">
          <View className="h-16 w-16 items-center justify-center rounded-full bg-red-100">
            <Text className="text-2xl">⚠️</Text>
          </View>
          <Text className="text-center text-lg text-zinc-600">
            {error instanceof Error ? error.message : 'Failed to load calendar data.'}
          </Text>
          <Button label="Try again" size="lg" onPress={retry} />
        </View>
      </KioskScreen>
    );
  }

  const sideInset = Math.max(24, insets.left, insets.right);

  return (
    <View style={{ flex: 1 }}>
      {/* Unpadded so the calendar can use the full width; we pad the pieces ourselves. */}
      <KioskScreen title="Who I'm staying with" padded={false}>
        <View
          className="flex-1"
          style={{
            paddingHorizontal: sideInset,
            paddingBottom: Math.max(insets.bottom, 0) + 16,
          }}>
          {/* Segmented control */}
          <View className="mb-4 flex-row self-center rounded-full bg-zinc-200/70 p-1">
            <Pressable
              onPress={() => setSelectedTabId('calendar')}
              accessibilityRole="tab"
              accessibilityState={{ selected: selectedTabId === 'calendar' }}
              className="flex-row items-center gap-2 rounded-full px-7 py-2.5"
              style={selectedTabId === 'calendar' ? tabActiveStyle : undefined}>
              <CalendarIcon
                size={18}
                color={selectedTabId === 'calendar' ? '#0c69e9' : '#71717a'}
              />
              <Text
                className={`text-sm font-bold ${selectedTabId === 'calendar' ? 'text-blue-700' : 'text-zinc-500'}`}>
                Calendar
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setSelectedTabId('list')}
              accessibilityRole="tab"
              accessibilityState={{ selected: selectedTabId === 'list' }}
              className="flex-row items-center gap-2 rounded-full px-7 py-2.5"
              style={selectedTabId === 'list' ? tabActiveStyle : undefined}>
              <ListBulletIcon size={18} color={selectedTabId === 'list' ? '#0c69e9' : '#71717a'} />
              <Text
                className={`text-sm font-bold ${selectedTabId === 'list' ? 'text-blue-700' : 'text-zinc-500'}`}>
                List
              </Text>
            </Pressable>
          </View>

          {/* Content - full width below tabs */}
          <View className="min-h-0 flex-1">
            {selectedTabId === 'calendar' ? (
              <CalendarView
                bookings={allBookings}
                rooms={rooms}
                dates={dates}
                startDateObj={startDateObj}
                totalDays={totalDays}
                onSelectBooking={setSelectedBooking}
              />
            ) : (
              <View className="w-full max-w-4xl flex-1 self-center">
                <BookingListView bookings={allBookings} onSelectBooking={setSelectedBooking} />
              </View>
            )}
          </View>
        </View>
      </KioskScreen>
      <BookingDetailSheet booking={selectedBooking} onClose={() => setSelectedBooking(null)} />
    </View>
  );
}

// Soft avatar variant uses CSS-variable-dependent opacity colours so it must
// stay as a style object rather than a Tailwind className.
const avatarSoftStyle = {
  borderWidth: 1,
  borderColor: 'rgba(19,129,253,0.2)',
  backgroundColor: 'rgba(19,129,253,0.1)',
} as const;

// The active tab needs a white background + subtle shadow. A
// *conditional* className would trigger NativeWind's upgrade-warning crash, so
// we keep it here and apply it via the style prop when the tab is selected.
const tabActiveStyle = {
  backgroundColor: '#ffffff',
  shadowColor: '#0f172a',
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.1,
  shadowRadius: 4,
  elevation: 2,
} as const;
