import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { MagnifyingGlassIcon } from 'react-native-heroicons/outline';

import type { Booking, CheckInVehicle, PropertySlug } from '@/api';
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
      className={`min-h-[44px] flex-row items-center gap-2 rounded-md border-2 px-4 py-2 ${
        isSelected ? 'border-blue-600 bg-blue-600' : 'border-zinc-200 bg-white'
      }`}>
      {swatchColor && (
        <View
          className="h-4 w-4 rounded-full border border-zinc-300"
          style={{ backgroundColor: swatchColor }}
        />
      )}
      <Text className={`text-sm font-bold ${isSelected ? 'text-white' : 'text-zinc-700'}`}>
        {label}
      </Text>
    </Pressable>
  );
}

function VehicleResultRow({ entry }: { entry: VehicleEntry }) {
  const { vehicle, booking } = entry;
  return (
    <View className="flex-row items-center gap-4 rounded-xl border border-zinc-100 bg-white p-4">
      <View
        className="h-14 w-14 items-center justify-center rounded-xl"
        style={{ backgroundColor: `${getVehicleColorHex(vehicle.color)}22` }}>
        <VehicleIcon type={vehicle.type} size={30} color={getVehicleColorHex(vehicle.color)} />
      </View>
      <View className="flex-1">
        <Text className="text-base font-bold text-zinc-900">
          {vehicle.color || 'Unknown color'} {vehicle.type}
        </Text>
        {vehicle.make ? <Text className="text-sm text-zinc-500">{vehicle.make}</Text> : null}
      </View>
      <View className="items-end">
        <Text className="text-sm font-bold text-blue-600">{getMemberDisplayName(booking)}</Text>
        <Text className="text-xs text-zinc-500">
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
        <Pressable
          onPress={() => mutate()}
          className="rounded-md bg-blue-700 px-8 py-4 active:bg-blue-800">
          <Text className="text-lg font-bold text-white">Try again</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View className="gap-6 pb-8">
      <View>
        <Text className="mb-3 text-xl font-bold tracking-tight text-zinc-900">
          Whose Car Is This?
        </Text>
        <Text className="text-base text-zinc-600">
          Blocked in by a car? Filter by color or type to find it, then see who to ask — and which
          room to knock on.
        </Text>
      </View>

      {entries.length === 0 ? (
        <View className="items-center gap-3 rounded-xl border border-zinc-100 bg-white p-10">
          <MagnifyingGlassIcon color="#a1a1aa" size={32} />
          <Text className="text-center text-base font-medium text-zinc-500">
            No vehicles are registered today.
          </Text>
        </View>
      ) : (
        <>
          {colorOptions.length > 1 && (
            <View>
              <Text className="mb-2 text-xs font-bold uppercase tracking-wide text-zinc-500">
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
              <Text className="mb-2 text-xs font-bold uppercase tracking-wide text-zinc-500">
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
              <Text className="py-6 text-center text-base text-zinc-500">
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
