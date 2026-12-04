import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { ReactNode } from 'react';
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
import Animated, { FadeIn, FadeInDown, FadeInRight, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getSelectedProperty } from '@/api';
import type { Booking } from '@/api';
import { markdownStyles } from '@/components/markdownStyles';
import type { RootStackParamList } from '@/components/navigation/types';
import { KioskScreen } from '@/components/screens/KioskScreen';
import { SignFlow, SignReview } from '@/components/SignFlow';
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
import { usePropertyInfo } from '@/lib/usePropertyInfo';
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

function DetailRow({
  label,
  value,
  isLast = false,
}: {
  label: string;
  value: string | ReactNode;
  isLast?: boolean;
}) {
  return (
    <>
      <View className="flex-row items-start justify-between px-6 py-5">
        <Text className="text-base font-medium text-zinc-500">{label}</Text>
        <View className="flex-1 items-end pl-4">
          {typeof value === 'string' ? (
            <Text className="text-right text-lg font-semibold text-zinc-900">{value}</Text>
          ) : (
            value
          )}
        </View>
      </View>
      {!isLast && <View className="mx-6 h-[1px] bg-zinc-100" />}
    </>
  );
}

const CHECK_IN_STEPS: { id: Step; label: string }[] = [
  { id: 'search', label: 'Search' },
  { id: 'results', label: 'Select' },
  { id: 'confirm', label: 'Confirm' },
  { id: 'vehicles', label: 'Vehicles' },
  { id: 'sign', label: 'Sign' },
  { id: 'success', label: 'Done' },
];

/** Steps that aren't their own crumb are shown under the nearest one. */
const CRUMB_FOR_STEP: Record<Step, Step> = {
  search: 'search',
  results: 'results',
  confirm: 'confirm',
  consent: 'confirm',
  paper: 'confirm',
  vehicles: 'vehicles',
  sign: 'sign',
  success: 'success',
};

/** Connected step indicator: filled nodes for done steps, a ringed node for the current one. */
function CheckInStepper({ currentStep }: { currentStep: Step }) {
  const currentIndex = CHECK_IN_STEPS.findIndex((s) => s.id === CRUMB_FOR_STEP[currentStep]);
  const lastIndex = CHECK_IN_STEPS.length - 1;

  return (
    <Column className="px-6 pb-5 pt-1">
      <View className="flex-row">
        {CHECK_IN_STEPS.map(({ id, label }, i) => {
          const isCompleted = i < currentIndex;
          const isCurrent = i === currentIndex;
          return (
            <View key={id} className="flex-1 items-center">
              <View className="w-full flex-row items-center">
                <View
                  className={`h-1 flex-1 rounded-full ${
                    i === 0 ? 'opacity-0' : i <= currentIndex ? 'bg-blue-600' : 'bg-zinc-200'
                  }`}
                />
                <Animated.View
                  // Re-keyed on status so a node pops when it becomes current / done.
                  key={`${id}-${isCompleted ? 'done' : isCurrent ? 'current' : 'todo'}`}
                  entering={ZoomIn.springify().damping(20)}
                  className={`h-10 w-10 items-center justify-center rounded-full ${
                    isCompleted
                      ? 'bg-blue-600'
                      : isCurrent
                        ? 'border-4 border-blue-600 bg-white'
                        : 'bg-zinc-200'
                  }`}
                  style={isCurrent ? cardShadow : undefined}>
                  {isCompleted ? (
                    <CheckCircleSolidIcon color="white" size={22} />
                  ) : (
                    <Text
                      className={`text-sm font-bold ${isCurrent ? 'text-blue-700' : 'text-zinc-500'}`}>
                      {i + 1}
                    </Text>
                  )}
                </Animated.View>
                <View
                  className={`h-1 flex-1 rounded-full ${
                    i === lastIndex ? 'opacity-0' : i < currentIndex ? 'bg-blue-600' : 'bg-zinc-200'
                  }`}
                />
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
          <Animated.View entering={FadeIn.duration(300)} className="flex-1">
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
                  <Animated.View
                    entering={ZoomIn.springify().damping(20)}
                    className="mb-6 h-28 w-28 items-center justify-center rounded-full bg-blue-100">
                    <MagnifyingGlassIcon color="#0c69e9" size={56} />
                  </Animated.View>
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
          <Animated.View entering={FadeInRight.duration(300)} className="flex-1">
            <ScrollView
              className="flex-1"
              contentContainerStyle={scrollPadding}
              showsVerticalScrollIndicator={false}>
              <Column>
                <Text className="mb-5 text-2xl font-bold text-zinc-900">Select your stay:</Text>
                <View className="gap-4">
                  {state.bookings.map((b, i) => (
                    <Animated.View key={b.id} entering={FadeInDown.delay(i * 70).duration(300)}>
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
                              {b.rooms.map((r) => r.name).join(', ')}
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

        {state.step === 'confirm' && state.selectedBooking && (
          <Animated.View entering={FadeInRight.duration(300)} className="flex-1">
            <ScrollView
              className="flex-1"
              contentContainerStyle={scrollPadding}
              showsVerticalScrollIndicator={false}>
              <Column>
                <Text className="mb-5 text-2xl font-bold text-zinc-900">
                  Does this look correct?
                </Text>
                {state.mode === 'late_guest' ? (
                  <Text className="mb-5 rounded-2xl bg-green-50 p-4 text-base text-green-900">
                    This stay is already checked in. Continue to sign in a guest who arrived later.
                    Every adult signs for themselves.
                  </Text>
                ) : null}

                <Card className="overflow-hidden">
                  <DetailRow
                    label="Primary Guest"
                    value={getMemberDisplayName(state.selectedBooking.member)}
                  />
                  <DetailRow
                    label="Dates"
                    value={`${formatDate(state.selectedBooking.checkin_date)} – ${formatDate(state.selectedBooking.checkout_date)}`}
                  />
                  <DetailRow
                    label="Party Size"
                    value={`${state.selectedBooking.guests_count} adult${state.selectedBooking.guests_count !== 1 ? 's' : ''}${state.selectedBooking.children_count > 0 ? `, ${state.selectedBooking.children_count} child${state.selectedBooking.children_count !== 1 ? 'ren' : ''}` : ''}`}
                  />
                  <DetailRow
                    label="Rooms"
                    value={state.selectedBooking.rooms.map((r) => r.name).join(', ')}
                  />
                  <DetailRow
                    label="Reference"
                    value={
                      <Text className="font-mono text-lg text-zinc-900">
                        {state.selectedBooking.reference_id}
                      </Text>
                    }
                    isLast
                  />
                </Card>
              </Column>
            </ScrollView>

            <ActionBar>
              <Button
                label="Back"
                variant="outlined"
                grow={1}
                size="lg"
                onPress={() => actions.setStep('results')}
              />
              <Button
                label="Looks Good, Continue"
                grow={2}
                size="lg"
                onPress={actions.handleConfirmDetails}
              />
            </ActionBar>
          </Animated.View>
        )}

        {state.step === 'consent' && state.selectedBooking && (
          <Animated.View entering={FadeInRight.duration(300)} className="flex-1">
            <ScrollView
              className="flex-1"
              contentContainerStyle={{ ...scrollPadding, paddingBottom: 32 }}
              showsVerticalScrollIndicator={false}>
              <Column>
                <Text className="mb-5 text-2xl font-bold text-zinc-900">
                  {ELECTRONIC_CONSENT_SECTION.title}
                </Text>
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
            entering={FadeIn.duration(300)}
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
          <Animated.View entering={FadeInRight.duration(300)} className="flex-1">
            {state.currentTask ? (
              <SignFlow
                key={state.currentTask.key}
                waiver={state.waiver}
                task={state.currentTask}
                position={{ index: state.taskIndex + 1, total: state.tasks.length }}
                uncoveredMinors={state.uncoveredMinors}
                hostAgreement={state.hostAgreement}
                seasonalNotice={info?.notices ?? null}
                onLookup={actions.lookupCoverage}
                onReturning={actions.submitReturning}
                onSubmit={actions.submitSignature}
                onSkip={actions.skipTask}
                onUsePaper={actions.handleDeclineConsent}
              />
            ) : (
              <SignReview
                signatures={state.signatures}
                returning={state.returning}
                skipped={state.skippedKeys}
                mode={state.mode}
                isSubmitting={state.isSubmitting}
                error={state.submitError}
                onSubmit={actions.handleSubmit}
                onAddAnother={actions.addAnotherSigner}
              />
            )}
          </Animated.View>
        )}

        {state.step === 'vehicles' && state.selectedBooking && (
          <Animated.View entering={FadeInRight.duration(300)} className="flex-1">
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

                {state.vehicles.map((v, i) => (
                  <VehicleFormCard
                    key={i}
                    index={i}
                    vehicle={v}
                    canRemove={state.vehicles.length > 1}
                    onChange={actions.handleVehicleChange}
                    onRemove={actions.handleRemoveVehicle}
                  />
                ))}

                <View className="items-center">
                  <Button
                    label="+ Add another vehicle"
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
            entering={FadeIn.duration(400)}
            className="flex-1 items-center justify-center px-6"
            style={{ paddingBottom: insets.bottom }}>
            <Animated.View
              entering={FadeInDown.duration(500).springify().damping(20)}
              className="w-full max-w-md">
              <Card className="items-center p-8">
                <Animated.View
                  entering={ZoomIn.delay(150).springify().damping(16)}
                  className="mb-6 h-24 w-24 items-center justify-center rounded-full bg-green-100">
                  <CheckCircleSolidIcon color="#16a34a" size={56} />
                </Animated.View>
                <Text className="text-center text-3xl font-bold text-zinc-900">
                  {"You're all set!"}
                </Text>
                <Text className="mt-3 text-center text-lg text-zinc-500">
                  {state.mode === 'late_guest'
                    ? 'Your sign-in has been added to the stay.'
                    : "Enjoy your stay. Don't forget to review the property rules if this is your first time here."}
                </Text>
                {state.queuedOffline ? (
                  <Text className="mt-4 rounded-2xl bg-amber-50 p-3 text-center text-sm text-amber-900">
                    We’re offline right now. Your signed sign-in is saved on this tablet and will
                    upload automatically when the internet is back.
                  </Text>
                ) : null}
                {state.skippedKeys.length > 0 ? (
                  <Text className="mt-4 text-center text-sm text-zinc-500">
                    Anyone who hasn’t signed yet can sign on this tablet when they arrive: tap Check
                    in, search the booking’s last name, and choose the stay.
                  </Text>
                ) : null}

                <View className="mt-10 w-full gap-3">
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
                </View>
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
