import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ChevronRightIcon, MagnifyingGlassIcon } from 'react-native-heroicons/outline';
import { CheckCircleIcon as CheckCircleSolidIcon } from 'react-native-heroicons/solid';
import Markdown from 'react-native-markdown-display';
import Animated, {
  Easing,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getSelectedProperty } from '@/api';
import type { Booking } from '@/api';
import { markdownStyles } from '@/components/markdownStyles';
import type { RootStackParamList } from '@/components/navigation/types';
import { PartyRoster } from '@/components/PartyRoster';
import { KioskScreen } from '@/components/screens/KioskScreen';
import { SignFlow } from '@/components/SignFlow';
import { SuccessMark } from '@/components/SuccessMark';
import {
  ActionBar,
  Button,
  Card,
  Column,
  PLACEHOLDER_COLOR,
  cardShadow,
  inputClass,
} from '@/components/ui';
import { VehicleIcon } from '@/components/VehicleIcon';
import { useCheckIn } from '@/hooks/useCheckIn';
import type { Step, VehicleForm } from '@/hooks/useCheckIn';
import { parseDateOnly } from '@/lib/dateOnly';
import {
  DURATION,
  EASE_OUT,
  enterBack,
  enterFade,
  enterForward,
  enterRise,
  stagger,
} from '@/lib/motion';
import type { SavedVehicle } from '@/lib/savedVehicles';
import { usePropertyInfo } from '@/lib/usePropertyInfo';
import { getVehicleColorHex } from '@/lib/vehicleColors';
import { ELECTRONIC_CONSENT_SECTION, buildHostAgreement, buildWaiverDocument } from '@/lib/waiver';

const VEHICLE_TYPES: { value: string; label: string }[] = [
  { value: 'Sedan', label: 'Sedan' },
  { value: 'SUV', label: 'SUV' },
  { value: 'Hatchback', label: 'Hatchback' },
  { value: 'Pickup Truck', label: 'Pickup Truck' },
  { value: 'Van', label: 'Van' },
];

const VEHICLE_COLORS: { value: string; hex: string }[] = [
  { value: 'White', hex: '#ffffff' },
  { value: 'Gray', hex: '#6b7280' },
  { value: 'Black', hex: '#1f2937' },
  { value: 'Silver', hex: '#9ca3af' },
  { value: 'Blue', hex: '#3b82f6' },
  { value: 'Red', hex: '#ef4444' },
  { value: 'Green', hex: '#22c55e' },
  { value: 'Brown', hex: '#92400e' },
  { value: 'Beige', hex: '#d4b896' },
  { value: 'Gold', hex: '#f59e0b' },
  { value: 'Orange', hex: '#f97316' },
  { value: 'Yellow', hex: '#eab308' },
  { value: 'Purple', hex: '#a855f7' },
  { value: 'Pink', hex: '#ec4899' },
];

const CHECK_IN_STEPS: { id: Step; label: string }[] = [
  { id: 'search', label: 'Search' },
  { id: 'results', label: 'Select' },
  { id: 'consent', label: 'Consent' },
  { id: 'vehicles', label: 'Vehicles' },
  { id: 'sign', label: 'Sign' },
  { id: 'success', label: 'Done' },
];

/** Steps that aren't their own crumb are shown under the nearest one. */
const CRUMB_FOR_STEP: Record<Step, Step> = {
  search: 'search',
  results: 'results',
  consent: 'consent',
  paper: 'consent',
  vehicles: 'vehicles',
  sign: 'sign',
  success: 'success',
};

/** Node states, in order of progress. Animated as a continuous 0 → 1 → 2 value. */
const NODE_TODO = 0;
const NODE_CURRENT = 1;
const NODE_DONE = 2;

const TRACK_HALF_MS = 150;

/**
 * One half of the line between two nodes. Fills left-to-right as the user
 * advances (and empties again going back), so progress reads as travel.
 * `second` halves wait for the first so the fill appears to flow node to node.
 */
function StepperTrack({
  filled,
  second,
  hidden,
}: {
  filled: boolean;
  second: boolean;
  hidden: boolean;
}) {
  const fill = useSharedValue(filled ? 1 : 0);

  useEffect(() => {
    // Forward: first half then second. Backward: reverse order.
    const wait = filled === second ? TRACK_HALF_MS : 0;
    fill.value = withDelay(
      wait,
      withTiming(filled ? 1 : 0, { duration: TRACK_HALF_MS, easing: Easing.linear })
    );
  }, [filled, second, fill]);

  const fillStyle = useAnimatedStyle(() => ({ width: `${fill.value * 100}%` }));

  return (
    <View
      className={`h-1 flex-1 overflow-hidden rounded-full bg-zinc-200 ${hidden ? 'opacity-0' : ''}`}>
      <Animated.View className="h-full rounded-full bg-blue-600" style={fillStyle} />
    </View>
  );
}

/** A numbered node that eases between to-do, current (ringed) and done (filled + check). */
function StepperNode({ status, number }: { status: number; number: number }) {
  const progress = useSharedValue(status);

  useEffect(() => {
    // A node becoming current waits for the line to reach it; every other
    // change (done, back to to-do, back to current) starts straight away.
    const arriving = status === NODE_CURRENT && progress.value < NODE_CURRENT;
    progress.value = withDelay(
      arriving ? TRACK_HALF_MS * 2 : 0,
      withTiming(status, { duration: DURATION.fast + 60, easing: EASE_OUT })
    );
  }, [status, progress]);

  const boxStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      progress.value,
      [NODE_TODO, NODE_CURRENT, NODE_DONE],
      ['#e4e4e7', '#ffffff', '#2563eb']
    ),
    borderColor: interpolateColor(
      progress.value,
      [NODE_TODO, NODE_CURRENT, NODE_DONE],
      ['#e4e4e7', '#2563eb', '#2563eb']
    ),
  }));

  const numberStyle = useAnimatedStyle(() => ({
    color: interpolateColor(progress.value, [NODE_TODO, NODE_CURRENT], ['#71717a', '#1d4ed8']),
    opacity: interpolate(progress.value, [NODE_CURRENT, NODE_CURRENT + 0.5], [1, 0], 'clamp'),
  }));

  const checkStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [NODE_CURRENT + 0.4, NODE_DONE], [0, 1], 'clamp'),
    transform: [
      { scale: interpolate(progress.value, [NODE_CURRENT + 0.4, NODE_DONE], [0.8, 1], 'clamp') },
    ],
  }));

  return (
    <Animated.View
      className="h-10 w-10 items-center justify-center rounded-full border-4"
      style={[boxStyle, status === NODE_CURRENT ? cardShadow : undefined]}>
      <Animated.Text className="absolute text-sm font-bold" style={numberStyle}>
        {number}
      </Animated.Text>
      <Animated.View className="absolute" style={checkStyle}>
        <CheckCircleSolidIcon color="white" size={22} />
      </Animated.View>
    </Animated.View>
  );
}

/** Connected step indicator: filled nodes for done steps, a ringed node for the current one. */
function CheckInStepper({ currentStep }: { currentStep: Step }) {
  const currentIndex = CHECK_IN_STEPS.findIndex((s) => s.id === CRUMB_FOR_STEP[currentStep]);
  const lastIndex = CHECK_IN_STEPS.length - 1;

  return (
    <Column className="px-6 pb-5 pt-1">
      <View className="flex-row">
        {CHECK_IN_STEPS.map(({ id, label }, i) => {
          const isCurrent = i === currentIndex;
          const status = i < currentIndex ? NODE_DONE : isCurrent ? NODE_CURRENT : NODE_TODO;
          return (
            <View key={id} className="flex-1 items-center">
              <View className="w-full flex-row items-center">
                <StepperTrack filled={i <= currentIndex} second hidden={i === 0} />
                <StepperNode status={status} number={i + 1} />
                <StepperTrack filled={i < currentIndex} second={false} hidden={i === lastIndex} />
              </View>
              <Text
                className={`mt-2 text-sm ${
                  isCurrent ? 'font-bold text-blue-700' : 'font-medium text-zinc-500'
                }`}
                numberOfLines={1}>
                {label}
              </Text>
            </View>
          );
        })}
      </View>
    </Column>
  );
}

/** Booking may have no linked member account (e.g. an admin-created guest booking). */
function getMemberDisplayName(member: Booking['member']): string {
  if (!member) return 'Unknown';
  if (member.first_name || member.last_name) {
    return `${member.first_name} ${member.last_name}`.trim();
  }
  return 'Unknown';
}

/** "2 adults, 1 child" */
function formatPartySize(b: Booking): string {
  const adults = `${b.guests_count} adult${b.guests_count !== 1 ? 's' : ''}`;
  if (!b.children_count) return adults;
  return `${adults}, ${b.children_count} child${b.children_count !== 1 ? 'ren' : ''}`;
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

interface VehicleFormCardProps {
  index: number;
  vehicle: VehicleForm;
  canRemove: boolean;
  onChange: (index: number, field: keyof VehicleForm, value: string) => void;
  onRemove: (index: number) => void;
}

function VehicleFormCard({ index, vehicle, canRemove, onChange, onRemove }: VehicleFormCardProps) {
  return (
    <Card className="mb-5 p-6">
      <View className="mb-5 flex-row items-center justify-between">
        <Text className="text-lg font-bold text-zinc-900">Vehicle {index + 1}</Text>
        {canRemove && (
          <Pressable
            onPress={() => onRemove(index)}
            hitSlop={10}
            className="rounded-full bg-red-50 px-4 py-2 active:bg-red-100">
            <Text className="text-sm font-bold text-red-600">Remove</Text>
          </Pressable>
        )}
      </View>

      <View className="flex-col">
        <View className="mb-6">
          <Text className="mb-3 text-xs font-bold uppercase tracking-wider text-zinc-500">
            Type
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {VEHICLE_TYPES.map(({ value, label }) => {
              const isSelected = vehicle.type === value;
              return (
                <Pressable
                  key={value}
                  onPress={() => onChange(index, 'type', value)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isSelected }}
                  className={`min-w-0 flex-1 items-center justify-center gap-1.5 rounded-2xl border-2 py-3 active:scale-[0.97] ${
                    isSelected ? 'border-blue-600 bg-blue-50' : 'border-zinc-200 bg-white'
                  }`}>
                  <VehicleIcon
                    type={value as 'Sedan' | 'SUV' | 'Hatchback' | 'Pickup Truck' | 'Van'}
                    size={26}
                    color={isSelected ? '#0c69e9' : '#a1a1aa'}
                  />
                  <Text
                    className={`text-xs font-bold ${isSelected ? 'text-blue-700' : 'text-zinc-500'}`}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View className="mb-6">
          <Text className="mb-3 text-xs font-bold uppercase tracking-wider text-zinc-500">
            Color
          </Text>
          <View className="flex-row flex-wrap gap-3">
            {VEHICLE_COLORS.map(({ value, hex }) => {
              const isSelected = vehicle.color === value;
              return (
                <Pressable
                  key={value}
                  onPress={() => onChange(index, 'color', value)}
                  accessibilityRole="radio"
                  accessibilityLabel={value}
                  accessibilityState={{ selected: isSelected }}
                  style={[
                    styles.colorCircle,
                    isSelected ? styles.colorCircleSelected : styles.colorCircleUnselected,
                  ]}>
                  <View
                    style={{ backgroundColor: hex }}
                    className="h-9 w-9 items-center justify-center rounded-full border border-zinc-200">
                    {isSelected ? (
                      <CheckCircleSolidIcon
                        color={value === 'White' || value === 'Yellow' ? '#0c69e9' : 'white'}
                        size={20}
                      />
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View>
          <Text className="mb-3 text-xs font-bold uppercase tracking-wider text-zinc-500">
            Make & Model
          </Text>
          <TextInput
            value={vehicle.make}
            onChangeText={(t) => onChange(index, 'make', t)}
            placeholder="e.g. Subaru Outback"
            placeholderTextColor={PLACEHOLDER_COLOR}
            className={inputClass}
          />
        </View>
      </View>
    </Card>
  );
}

interface SavedVehicleCardProps {
  vehicle: SavedVehicle;
  selected: boolean;
  onToggle: (id: string) => void;
}

/** A car registered on a past check-in: one tap to include it again. */
function SavedVehicleCard({ vehicle, selected, onToggle }: SavedVehicleCardProps) {
  const title = vehicle.make || vehicle.type || 'Vehicle';
  const detail = [vehicle.color, vehicle.make ? vehicle.type : ''].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={() => onToggle(vehicle.id)}
      accessibilityRole="checkbox"
      accessibilityLabel={[vehicle.color, vehicle.make, vehicle.type].filter(Boolean).join(' ')}
      accessibilityState={{ checked: selected }}
      className={`flex-row items-center gap-4 rounded-2xl border-2 p-4 active:scale-[0.99] ${
        selected ? 'border-blue-600 bg-blue-50' : 'border-zinc-200 bg-white'
      }`}>
      <View className="h-12 w-12 items-center justify-center rounded-full bg-white">
        <VehicleIcon type={vehicle.type} size={30} color={selected ? '#0c69e9' : '#a1a1aa'} />
      </View>
      <View className="flex-1">
        <Text className="text-lg font-bold text-zinc-900">{title}</Text>
        {detail ? <Text className="mt-0.5 text-sm text-zinc-500">{detail}</Text> : null}
      </View>
      {vehicle.color ? (
        <View
          style={{ backgroundColor: getVehicleColorHex(vehicle.color) }}
          className="h-6 w-6 rounded-full border border-zinc-200"
        />
      ) : null}
      <View
        className={`h-8 w-8 items-center justify-center rounded-full ${
          selected ? 'bg-blue-600' : 'border-2 border-zinc-300 bg-white'
        }`}>
        {selected ? <CheckCircleSolidIcon color="white" size={22} /> : null}
      </View>
    </Pressable>
  );
}

/** Position of each step in the flow, used to tell "forward" from "back". */
const STEP_ORDER: Record<Step, number> = {
  search: 0,
  results: 1,
  consent: 2,
  paper: 3,
  vehicles: 4,
  sign: 5,
  success: 6,
};

/**
 * Entering animation for the current step: content drifts in from the right
 * when moving forward and from the left when going back, so navigation has a
 * clear sense of direction. The first screen just fades in.
 */
function useStepEntering(step: Step) {
  const [nav, setNav] = useState<{ step: Step; dir: 'initial' | 'forward' | 'back' }>({
    step,
    dir: 'initial',
  });
  if (nav.step !== step) {
    // Derived during render so the incoming step mounts with the right direction.
    setNav({ step, dir: STEP_ORDER[step] >= STEP_ORDER[nav.step] ? 'forward' : 'back' });
  }
  return nav.dir === 'initial' ? enterFade : nav.dir === 'forward' ? enterForward : enterBack;
}

export function CheckInScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useSafeAreaInsets();
  const property = getSelectedProperty();
  const { data: info, error: infoError, mutate: retryInfo } = usePropertyInfo(property);
  const { state, actions } = useCheckIn({
    getWaiver: () => buildWaiverDocument(info),
    getHostAgreement: () => buildHostAgreement(info?.name),
  });
  const rulesReady = !!info;
  const stepEntering = useStepEntering(state.step);

  const [keyboardVisible, setKeyboardVisible] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  // Scroll content on steps without an action bar still has to clear the
  // Android navigation bar (the app draws edge-to-edge).
  const scrollPadding = {
    paddingHorizontal: Math.max(24, insets.left, insets.right),
    paddingTop: 8,
    paddingBottom: 32 + insets.bottom,
  };

  return (
    <KioskScreen title="Check in" padded={false}>
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <CheckInStepper currentStep={state.step} />

        {state.step === 'search' && (
          <Animated.View entering={stepEntering} className="flex-1">
            {/* Scrollable and centered; the hero icon hides while the keyboard is up so
                the field and button stay on screen instead of overlapping the stepper. */}
            <ScrollView
              className="flex-1"
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{
                flexGrow: 1,
                alignItems: 'center',
                justifyContent: keyboardVisible ? 'flex-start' : 'center',
                paddingHorizontal: 24,
                paddingTop: keyboardVisible ? 8 : 0,
                paddingBottom: keyboardVisible ? 16 : 64 + insets.bottom,
              }}>
              {keyboardVisible ? null : (
                <>
                  <View className="mb-6 h-28 w-28 items-center justify-center rounded-full bg-blue-100">
                    <MagnifyingGlassIcon color="#0c69e9" size={56} />
                  </View>
                  <Text className="mb-2 text-center text-3xl font-bold text-zinc-900">
                    Find your reservation
                  </Text>
                  <Text className="mb-6 max-w-md text-center text-lg text-zinc-600">
                    Enter the last name on your booking to pull up your reservation.
                  </Text>
                </>
              )}
              <Card className="w-full max-w-md p-6">
                <TextInput
                  value={state.lastName}
                  onChangeText={(t) => {
                    actions.setLastName(t);
                    actions.setSearchError(null);
                  }}
                  placeholder="e.g. Smith"
                  placeholderTextColor={PLACEHOLDER_COLOR}
                  autoCapitalize="words"
                  autoCorrect={false}
                  editable={!state.isSearching}
                  onSubmitEditing={actions.handleSearch}
                  returnKeyType="search"
                  className={`${inputClass} text-xl`}
                  accessibilityLabel="Last name"
                />
                {state.searchError ? (
                  <Text className="mt-3 text-sm font-medium text-red-600">{state.searchError}</Text>
                ) : null}
                <View className="mt-5">
                  <Button
                    label="Search Reservation"
                    size="lg"
                    fullWidth
                    loading={state.isSearching}
                    onPress={actions.handleSearch}
                    icon={<MagnifyingGlassIcon color="white" size={22} />}
                  />
                </View>
              </Card>
            </ScrollView>
          </Animated.View>
        )}

        {state.step === 'results' && (
          <Animated.View entering={stepEntering} className="flex-1">
            <ScrollView
              className="flex-1"
              contentContainerStyle={scrollPadding}
              showsVerticalScrollIndicator={false}>
              <Column>
                <Text className="mb-5 text-2xl font-bold text-zinc-900">Select your stay:</Text>
                <View className="gap-4">
                  {state.bookings.map((b, i) => (
                    <Animated.View key={b.id} entering={enterRise(stagger(i))}>
                      <Card className="overflow-hidden">
                        <Pressable
                          onPress={() => actions.handleSelectBooking(b)}
                          android_ripple={{ color: 'rgba(12,105,233,0.12)' }}
                          className="flex-row items-center gap-4 p-5 active:bg-blue-50">
                          <View className="h-14 w-14 items-center justify-center rounded-full bg-blue-100">
                            <Text className="text-xl font-bold text-blue-800">
                              {getMemberDisplayName(b.member).charAt(0).toUpperCase()}
                            </Text>
                          </View>
                          <View className="flex-1">
                            <Text className="text-xl font-bold text-zinc-900">
                              {getMemberDisplayName(b.member)}
                            </Text>
                            <Text className="mt-1 text-base font-medium text-blue-700">
                              {formatDate(b.checkin_date)} – {formatDate(b.checkout_date)}
                            </Text>
                            <Text className="mt-1 text-sm text-zinc-500">
                              {formatPartySize(b)} · {b.rooms.map((r) => r.name).join(', ')}
                            </Text>
                            {b.checked_in ? (
                              <View className="mt-2 self-start rounded-full bg-green-100 px-3 py-1">
                                <Text className="text-sm font-bold text-green-800">
                                  Already checked in · tap to sign in a late arrival
                                </Text>
                              </View>
                            ) : null}
                          </View>
                          <ChevronRightIcon color="#a1a1aa" size={24} />
                        </Pressable>
                      </Card>
                    </Animated.View>
                  ))}
                </View>
                <View className="mt-6 items-center">
                  <Button
                    label="Try a different name"
                    variant="text"
                    onPress={() => actions.setStep('search')}
                  />
                </View>
              </Column>
            </ScrollView>
          </Animated.View>
        )}

        {state.step === 'consent' && state.selectedBooking && (
          <Animated.View entering={stepEntering} className="flex-1">
            <ScrollView
              className="flex-1"
              contentContainerStyle={{ ...scrollPadding, paddingBottom: 32 }}
              showsVerticalScrollIndicator={false}>
              <Column>
                <Text className="text-2xl font-bold text-zinc-900">
                  {ELECTRONIC_CONSENT_SECTION.title}
                </Text>
                <Text className="mb-5 mt-1 text-base font-medium text-blue-700">
                  {getMemberDisplayName(state.selectedBooking.member)} ·{' '}
                  {formatDate(state.selectedBooking.checkin_date)} –{' '}
                  {formatDate(state.selectedBooking.checkout_date)}
                </Text>
                {state.mode === 'check_in' ? (
                  <Text className="mb-5 text-base text-zinc-600">
                    Everyone staying signs for themselves ({formatPartySize(state.selectedBooking)}
                    ). Parents or legal guardians sign for children.
                  </Text>
                ) : null}
                {state.mode === 'late_guest' ? (
                  <Text className="mb-5 rounded-2xl bg-green-50 p-4 text-base text-green-900">
                    This stay is already checked in. Continue to sign in a guest who arrived later.
                    Every adult signs for themselves.
                  </Text>
                ) : null}
                <Card className="p-6">
                  <Markdown style={markdownStyles}>{ELECTRONIC_CONSENT_SECTION.body}</Markdown>
                </Card>
                {!rulesReady ? (
                  <View className="mt-6 items-center">
                    {infoError ? (
                      <>
                        <Text className="text-center text-base text-red-600">
                          We couldn’t load the property rules. Check the connection and try again,
                          or use the paper sign-in book.
                        </Text>
                        <View className="mt-3">
                          <Button label="Try again" variant="tonal" onPress={() => retryInfo()} />
                        </View>
                      </>
                    ) : (
                      <>
                        <ActivityIndicator color="#0c69e9" />
                        <Text className="mt-2 text-sm text-zinc-500">
                          Loading the property rules…
                        </Text>
                      </>
                    )}
                  </View>
                ) : null}
                <View className="mt-4 items-center">
                  <Button
                    label="Not your stay? Choose another"
                    variant="text"
                    onPress={() => actions.setStep('results')}
                  />
                </View>
              </Column>
            </ScrollView>

            <ActionBar>
              <Button
                label="Use the paper book"
                variant="outlined"
                grow={1}
                size="lg"
                onPress={actions.handleDeclineConsent}
              />
              <Button
                label="I consent — continue"
                grow={2}
                size="lg"
                onPress={actions.handleConsent}
                disabled={!rulesReady}
                accessibilityState={{ disabled: !rulesReady }}
              />
            </ActionBar>
          </Animated.View>
        )}

        {state.step === 'paper' && (
          <Animated.View
            entering={stepEntering}
            className="flex-1 items-center justify-center px-6"
            style={{ paddingBottom: insets.bottom }}>
            <Card className="w-full max-w-md items-center p-8">
              <Text className="text-center text-2xl font-bold text-zinc-900">
                No problem — use the paper book
              </Text>
              <Text className="mt-3 text-center text-lg text-zinc-500">
                Please sign the paper sign-in book at the cabin. Everyone staying, including each
                adult guest, signs for themselves. Parents or legal guardians sign for their
                children.
              </Text>
              <View className="mt-8 w-full gap-3">
                <Button
                  label="Actually, I’ll sign on the tablet"
                  variant="outlined"
                  size="lg"
                  fullWidth
                  onPress={() => actions.setStep('consent')}
                />
                <Button
                  label="Return to Home"
                  size="lg"
                  fullWidth
                  onPress={() => navigation.popTo('Landing')}
                />
              </View>
            </Card>
          </Animated.View>
        )}

        {state.step === 'sign' && state.waiver && (
          <Animated.View entering={stepEntering} className="flex-1">
            {state.currentTask ? (
              <SignFlow
                key={state.currentTask.key}
                waiver={state.waiver}
                task={state.currentTask}
                uncoveredMinors={state.uncoveredMinors}
                hostAgreement={state.hostAgreement}
                seasonalNotice={info?.notices ?? null}
                onLookup={actions.lookupCoverage}
                onReturning={actions.submitReturning}
                onSubmit={actions.submitSignature}
                onUsePaper={actions.handleDeclineConsent}
                onBack={actions.closeTask}
              />
            ) : (
              <PartyRoster
                roster={state.roster}
                isSubmitting={state.isSubmitting}
                error={state.submitError}
                onOpen={actions.openTask}
                onSubmit={actions.handleSubmit}
                onUsePaper={actions.handleDeclineConsent}
                lateGuest={state.mode === 'late_guest'}
                hasNewSignatures={state.signatures.length + state.returning.length > 0}
                onAddPerson={state.mode === 'late_guest' ? actions.addAnotherSigner : undefined}
                onDone={() => navigation.popTo('Landing')}
              />
            )}
          </Animated.View>
        )}

        {state.step === 'vehicles' && state.selectedBooking && (
          <Animated.View entering={stepEntering} className="flex-1">
            <ScrollView
              className="flex-1"
              contentContainerStyle={{ ...scrollPadding, paddingBottom: 32 }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}>
              <Column>
                <Text className="mb-1 text-2xl font-bold text-zinc-900">Vehicle Registration</Text>
                <Text className="mb-5 text-base text-zinc-500">
                  Registering your vehicles helps us manage parking capacity.
                </Text>

                {state.savedVehicles.length > 0 ? (
                  <View className="mb-5">
                    <Text className="mb-3 text-xs font-bold uppercase tracking-wider text-zinc-500">
                      Your vehicles · tap to include
                    </Text>
                    <View className="gap-3">
                      {state.savedVehicles.map((v) => (
                        <SavedVehicleCard
                          key={v.id}
                          vehicle={v}
                          selected={state.selectedSavedIds.includes(v.id)}
                          onToggle={actions.toggleSavedVehicle}
                        />
                      ))}
                    </View>
                  </View>
                ) : null}

                {state.vehicles.map((v, i) => (
                  <VehicleFormCard
                    key={i}
                    index={i}
                    vehicle={v}
                    canRemove={state.vehicles.length > 1 || state.savedVehicles.length > 0}
                    onChange={actions.handleVehicleChange}
                    onRemove={actions.handleRemoveVehicle}
                  />
                ))}

                <View className="items-center">
                  <Button
                    label={
                      state.savedVehicles.length > 0
                        ? '+ Add a different vehicle'
                        : '+ Add another vehicle'
                    }
                    variant="tonal"
                    onPress={actions.handleAddVehicle}
                  />
                </View>
              </Column>
            </ScrollView>

            <ActionBar>
              <Button
                label="Back"
                variant="outlined"
                grow={1}
                size="lg"
                onPress={() => actions.setStep('consent')}
              />
              <Button label="Continue to sign" grow={2} size="lg" onPress={actions.beginSigning} />
            </ActionBar>
          </Animated.View>
        )}

        {state.step === 'success' && (
          <Animated.View
            entering={enterFade}
            className="flex-1 items-center justify-center px-6"
            style={{ paddingBottom: insets.bottom }}>
            <Animated.View entering={enterRise(0, DURATION.slow)} className="w-full max-w-md">
              <Card className="items-center p-8">
                <SuccessMark />
                <Animated.Text
                  entering={enterRise(380)}
                  className="text-center text-3xl font-bold text-zinc-900">
                  {"You're all set!"}
                </Animated.Text>
                <Animated.Text
                  entering={enterRise(460)}
                  className="mt-3 text-center text-lg text-zinc-500">
                  {state.mode === 'late_guest'
                    ? 'Your sign-in has been added to the stay.'
                    : "Enjoy your stay. Don't forget to review the property rules if this is your first time here."}
                </Animated.Text>
                {state.queuedOffline ? (
                  <Text className="mt-4 rounded-2xl bg-amber-50 p-3 text-center text-sm text-amber-900">
                    We’re offline right now. Your signed sign-in is saved on this tablet and will
                    upload automatically when the internet is back.
                  </Text>
                ) : null}
                {state.roster.waiting > 0 ? (
                  <Text className="mt-4 text-center text-sm text-zinc-500">
                    Anyone who hasn’t signed yet can sign on this tablet when they arrive: tap Check
                    in, search the booking’s last name, and choose the stay.
                  </Text>
                ) : null}

                <Animated.View entering={enterRise(560)} className="mt-10 w-full gap-3">
                  <Button
                    label="Return to Home"
                    size="lg"
                    fullWidth
                    onPress={() => navigation.popTo('Landing')}
                  />
                  <Button
                    label="Check in another guest"
                    variant="outlined"
                    size="lg"
                    fullWidth
                    onPress={actions.handleStartOver}
                  />
                </Animated.View>
              </Card>
            </Animated.View>
          </Animated.View>
        )}
      </KeyboardAvoidingView>
    </KioskScreen>
  );
}

// Color picker circles use dynamic background set via inline style (hex from
// data), so they can't use className.  Border colour is conditional too.
const styles = StyleSheet.create({
  colorCircle: {
    height: 46,
    width: 46,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9999,
    borderWidth: 3,
  },
  colorCircleSelected: {
    borderColor: '#0c69e9',
  },
  colorCircleUnselected: {
    borderColor: 'transparent',
  },
});
