import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { MagnifyingGlassIcon } from 'react-native-heroicons/outline';

import type { Booking, CheckInVehicle, PropertySlug } from '@/api';
import { Button, cardShadow } from '@/components/ui';
import { VehicleIcon } from '@/components/VehicleIcon';
import { getBookingVehicles, getMemberDisplayName } from '@/lib/bookingDisplay';
import { getTodayInTimeZone } from '@/lib/dateOnly';
import { useBookingsCalendar } from '@/lib/useBookingsCalendar';
import { getVehicleColorHex } from '@/lib/vehicleColors';

interface VehicleEntry {
  vehicle: CheckInVehicle;
  booking: Booking;
}

function FilterChip({
  label,
  isSelected,
  onPress,
  swatchColor,
}: {
  label: string;
  isSelected: boolean;
  onPress: () => void;
  /** When set, renders a small color swatch instead of relying on text alone. */
  swatchColor?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: isSelected }}
      className={`min-h-[48px] flex-row items-center gap-2 rounded-full border-2 px-5 py-2 ${
        isSelected ? 'border-blue-700 bg-blue-700' : 'border-zinc-200 bg-white active:bg-zinc-100'
      }`}>
      {swatchColor && (
        <View
          className="h-4 w-4 rounded-full border border-zinc-300"
          style={{ backgroundColor: swatchColor }}
        />
      )}
      <Text className={`text-base font-semibold ${isSelected ? 'text-white' : 'text-zinc-700'}`}>
        {label}
      </Text>
    </Pressable>
  );
}

/** White/cream cars vanish on a light tile, so those get a dark one instead. */
function isLightColor(hex: string): boolean {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return false;
  const n = parseInt(m[1]!, 16);
  const luminance = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return luminance > 0.85;
}

function VehicleResultRow({ entry }: { entry: VehicleEntry }) {
  const { vehicle, booking } = entry;
  const hex = getVehicleColorHex(vehicle.color);
  return (
    <View className="flex-row items-center gap-4 rounded-3xl bg-white px-5 py-4" style={cardShadow}>
      <View
        className="h-14 w-14 items-center justify-center rounded-2xl"
        style={{ backgroundColor: isLightColor(hex) ? '#52525b' : `${hex}22` }}>
        <VehicleIcon type={vehicle.type} size={30} color={hex} />
      </View>
      <View className="flex-1">
        <Text className="text-lg font-bold text-zinc-900">
          {vehicle.color || 'Unknown color'} {vehicle.type}
        </Text>
        {vehicle.make ? <Text className="text-base text-zinc-500">{vehicle.make}</Text> : null}
      </View>
      <View className="items-end">
        <Text className="text-lg font-bold text-blue-800">{getMemberDisplayName(booking)}</Text>
        <Text className="text-base text-zinc-500">
          {booking.booking_mode === 'buyout'
            ? 'Full Buyout'
            : (booking.rooms?.map((r) => r.name).join(', ') ?? '')}
        </Text>
      </View>
    </View>
  );
}

/**
 * Browse/filter every vehicle currently registered on the property (no
 * on-screen keyboard needed — color/type chips only, since this runs on a
 * shared kiosk). Lets a member match a car they're looking at (e.g. blocking
 * their own) to the guest who owns it and their room.
 */
export function FindCarSection({ property }: { property: PropertySlug }) {
  const today = useMemo(() => getTodayInTimeZone(), []);
  const { data: calendar, error, isLoading, mutate } = useBookingsCalendar(property, today, today);

  const [colorFilter, setColorFilter] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<string | null>(null);

  const entries = useMemo<VehicleEntry[]>(() => {
    if (!calendar) return [];
    const bookingsById = new Map<string, Booking>();
    Object.values(calendar.data)
      .flat()
      .forEach((b) => bookingsById.set(b.id, b));

    return Array.from(bookingsById.values()).flatMap((booking) =>
      getBookingVehicles(booking).map((vehicle) => ({ vehicle, booking }))
    );
  }, [calendar]);

  const colorOptions = useMemo(
    () => Array.from(new Set(entries.map((e) => e.vehicle.color).filter(Boolean))).sort(),
    [entries]
  );
  const typeOptions = useMemo(
    () => Array.from(new Set(entries.map((e) => e.vehicle.type).filter(Boolean))).sort(),
    [entries]
  );

  const filteredEntries = useMemo(
    () =>
      entries.filter(
        (e) =>
          (!colorFilter || e.vehicle.color === colorFilter) &&
          (!typeFilter || e.vehicle.type === typeFilter)
      ),
    [entries, colorFilter, typeFilter]
  );

  const toggleColor = useCallback((color: string) => {
    setColorFilter((current) => (current === color ? null : color));
  }, []);
  const toggleType = useCallback((type: string) => {
    setTypeFilter((current) => (current === type ? null : type));
  }, []);

  if (isLoading) {
    return (
      <View className="flex-1 items-center justify-center py-20">
        <ActivityIndicator size="large" color="#1381fd" />
      </View>
    );
  }

  if (error || !calendar) {
    return (
      <View className="flex-1 items-center justify-center gap-6 py-20">
        <Text className="text-center text-lg text-zinc-600">
          {error instanceof Error ? error.message : 'Failed to load vehicles.'}
        </Text>
        <Button label="Try again" size="lg" onPress={() => mutate()} />
      </View>
    );
  }

  return (
    <View className="gap-6 pb-8">
      {entries.length === 0 ? (
        <View className="items-center gap-3 rounded-3xl bg-white p-12" style={cardShadow}>
          <MagnifyingGlassIcon color="#a1a1aa" size={36} />
          <Text className="text-center text-lg font-medium text-zinc-500">
            No vehicles are registered today.
          </Text>
        </View>
      ) : (
        <>
          {colorOptions.length > 1 && (
            <View>
              <Text className="mb-2 text-xs font-bold uppercase tracking-widest text-zinc-400">
                Color
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View className="flex-row gap-2">
                  {colorOptions.map((color) => (
                    <FilterChip
                      key={color}
                      label={color}
                      swatchColor={getVehicleColorHex(color)}
                      isSelected={colorFilter === color}
                      onPress={() => toggleColor(color)}
                    />
                  ))}
                </View>
              </ScrollView>
            </View>
          )}

          {typeOptions.length > 1 && (
            <View>
              <Text className="mb-2 text-xs font-bold uppercase tracking-widest text-zinc-400">
                Type
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View className="flex-row gap-2">
                  {typeOptions.map((type) => (
                    <FilterChip
                      key={type}
                      label={type}
                      isSelected={typeFilter === type}
                      onPress={() => toggleType(type)}
                    />
                  ))}
                </View>
              </ScrollView>
            </View>
          )}

          <View className="gap-3">
            {filteredEntries.length === 0 ? (
              <Text className="py-6 text-center text-lg text-zinc-500">
                No vehicles match that filter.
              </Text>
            ) : (
              filteredEntries.map((entry) => (
                <VehicleResultRow key={entry.vehicle.id} entry={entry} />
              ))
            )}
          </View>
        </>
      )}
    </View>
  );
}
