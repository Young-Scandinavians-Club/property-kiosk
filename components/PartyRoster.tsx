import { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { CheckCircleIcon as CheckCircleSolidIcon } from 'react-native-heroicons/solid';

import { ActionBar, Button, Card, Column } from '@/components/ui';
import type { Roster, RosterAdult, RosterChild } from '@/lib/roster';

interface PartyRosterProps {
  roster: Roster;
  isSubmitting: boolean;
  error: string | null;
  /** Open one person's signing flow. */
  onOpen: (taskKey: string) => void;
  onSubmit: () => void;
  onUsePaper: () => void;
  /** Someone arriving after check-in: the stay is already checked in. */
  lateGuest?: boolean;
  /** True once something was signed on this tablet (there is something to submit). */
  hasNewSignatures?: boolean;
  /** Add someone who isn't on the booking's list. */
  onAddPerson?: (() => void) | undefined;
  /** Leave when everyone was already signed and nothing needs saving. */
  onDone?: () => void;
}

function Avatar({ done, label }: { done: boolean; label: string }) {
  return (
    <View
      className={`h-12 w-12 items-center justify-center rounded-full ${
        done ? 'bg-green-100' : 'bg-amber-100'
      }`}>
      {done ? (
        <CheckCircleSolidIcon color="#16a34a" size={30} />
      ) : (
        <Text className="text-lg font-bold text-amber-800">
          {label.charAt(0).toUpperCase() || '?'}
        </Text>
      )}
    </View>
  );
}

function AdultRow({
  adult,
  isLast,
  onOpen,
}: {
  adult: RosterAdult;
  isLast: boolean;
  onOpen: (key: string) => void;
}) {
  const detail =
    adult.status === 'signed'
      ? adult.earlier
        ? 'Already signed for this stay'
        : 'Signed'
      : adult.status === 'on_file'
        ? 'Waiver on file'
        : adult.role === 'member'
          ? 'Booking member · needs to sign'
          : 'Adult guest · needs to sign';
  return (
    <View
      className={`flex-row items-center gap-4 px-5 py-4 ${isLast ? '' : 'border-b border-zinc-100'}`}>
      <Avatar done={adult.done} label={adult.name} />
      <View className="flex-1">
        <Text className="text-lg font-bold text-zinc-900">{adult.name}</Text>
        <Text
          className={`mt-0.5 text-sm font-medium ${adult.done ? 'text-green-700' : 'text-amber-800'}`}>
          {detail}
        </Text>
      </View>
      {adult.done ? null : (
        <Button
          label="Sign now"
          onPress={() => onOpen(adult.taskKey)}
          accessibilityLabel={`${adult.name} signs now`}
        />
      )}
    </View>
  );
}

function ChildRow({ child, isLast }: { child: RosterChild; isLast: boolean }) {
  return (
    <View
      className={`flex-row items-center gap-4 px-5 py-4 ${isLast ? '' : 'border-b border-zinc-100'}`}>
      <Avatar done={child.covered} label={child.name} />
      <View className="flex-1">
        <Text className="text-lg font-bold text-zinc-900">{child.name}</Text>
        <Text
          className={`mt-0.5 text-sm font-medium ${
            child.covered ? 'text-green-700' : 'text-amber-800'
          }`}>
          {child.covered
            ? `Covered by ${child.coveredBy || 'a parent or guardian'}`
            : 'Needs a parent or legal guardian to sign'}
        </Text>
      </View>
    </View>
  );
}

/**
 * Everyone on the booking and whether they have signed. The main button always
 * leads to the next person who still needs to; finishing without them is a
 * deliberate, confirmed choice.
 */
export function PartyRoster({
  roster,
  isSubmitting,
  error,
  onOpen,
  onSubmit,
  onUsePaper,
  lateGuest = false,
  hasNewSignatures = true,
  onAddPerson,
  onDone,
}: PartyRosterProps) {
  const [confirmingLeave, setConfirmingLeave] = useState(false);
  /** Everyone was already on record: nothing to save, just let them leave. */
  const nothingToSave = roster.allDone && !hasNewSignatures;

  // Once everyone is done there is nothing left to decide: save the check-in.
  // A failure stays on this screen with the button as the retry.
  const autoSubmitted = useRef(false);
  useEffect(() => {
    if (!roster.allDone || nothingToSave || autoSubmitted.current) return;
    autoSubmitted.current = true;
    onSubmit();
    // Once, when the last person is done.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roster.allDone]);

  const waitingNames = [
    ...roster.adults.filter((a) => !a.done).map((a) => a.name),
    ...(roster.children.some((c) => !c.covered)
      ? ['the children (no parent or guardian yet)']
      : []),
  ];

  if (confirmingLeave && !roster.allDone) {
    return (
      <View className="flex-1">
        <ScrollView className="flex-1" contentContainerStyle={{ padding: 24 }}>
          <Column>
            <Text className="text-2xl font-bold text-zinc-900">Finish without everyone?</Text>
            <Text className="mb-5 mt-2 text-base text-zinc-600">
              Everyone staying needs to sign. These people haven’t yet:
            </Text>
            <Card className="mb-5 p-5">
              {waitingNames.map((name) => (
                <Text key={name} className="py-1 text-lg font-bold text-zinc-900">
                  • {name}
                </Text>
              ))}
            </Card>
            <Text className="text-base text-zinc-600">
              If they’re arriving later, each of them can sign on this tablet when they get here:
              tap Check in, search the booking’s last name, and choose the stay. Please make sure
              they know.
            </Text>
            {error ? (
              <Text
                className="mt-4 text-center text-base font-medium text-red-600"
                accessibilityRole="alert">
                {error}
              </Text>
            ) : null}
          </Column>
        </ScrollView>
        <ActionBar>
          <Button
            label={isSubmitting ? 'Saving…' : 'Finish without them'}
            variant="outlined"
            size="lg"
            grow={1}
            disabled={isSubmitting}
            onPress={onSubmit}
          />
          <Button
            label="Go back and sign"
            size="lg"
            grow={2}
            onPress={() => setConfirmingLeave(false)}
          />
        </ActionBar>
      </View>
    );
  }

  const nextLabel = roster.nextName
    ? `Next: ${roster.nextName} signs`
    : nothingToSave
      ? 'Done'
      : 'Complete Check-In';
  const canLeaveEarly = (lateGuest ? hasNewSignatures : roster.memberDone) && !roster.allDone;

  return (
    <View className="flex-1">
      <ScrollView className="flex-1" contentContainerStyle={{ padding: 24 }}>
        <Column>
          <Text className="text-2xl font-bold text-zinc-900">
            {lateGuest ? 'Everyone on this booking' : 'Who’s checking in?'}
          </Text>

          {roster.allDone ? (
            <Text className="mb-5 mt-3 rounded-2xl bg-green-50 p-4 text-base font-medium text-green-900">
              {nothingToSave
                ? 'Everyone on this booking has already signed. There’s nothing more to do.'
                : 'Everyone has signed.'}
            </Text>
          ) : (
            <Text className="mb-5 mt-3 rounded-2xl bg-amber-50 p-4 text-base font-medium text-amber-900">
              Everyone staying needs to sign: {roster.waiting}{' '}
              {roster.waiting === 1 ? 'person still needs' : 'people still need'} to. Each adult
              signs for themselves, and a parent or legal guardian signs for the children.
            </Text>
          )}

          <Card className="overflow-hidden">
            {roster.adults.map((a, i) => (
              <AdultRow
                key={a.taskKey}
                adult={a}
                isLast={i === roster.adults.length - 1}
                onOpen={onOpen}
              />
            ))}
          </Card>

          {roster.children.length > 0 ? (
            <>
              <Text className="mb-2 mt-6 text-xs font-bold uppercase tracking-wider text-zinc-500">
                Children · a parent or guardian signs for them
              </Text>
              <Card className="overflow-hidden">
                {roster.children.map((c, i) => (
                  <ChildRow key={c.key} child={c} isLast={i === roster.children.length - 1} />
                ))}
              </Card>
              {roster.guardianTaskKey ? (
                <View className="mt-4 items-start">
                  <Button
                    label="Parent or guardian signs now"
                    onPress={() => onOpen(roster.guardianTaskKey!)}
                  />
                </View>
              ) : null}
            </>
          ) : null}

          {error ? (
            <Text
              className="mt-4 text-center text-base font-medium text-red-600"
              accessibilityRole="alert">
              {error}
            </Text>
          ) : null}

          <View className="mt-8 items-center gap-1">
            {onAddPerson ? (
              <Button variant="text" label="Someone not listed? Add them" onPress={onAddPerson} />
            ) : null}
            {canLeaveEarly ? (
              <Button
                variant="text"
                label="Some of these people aren’t here yet"
                onPress={() => setConfirmingLeave(true)}
              />
            ) : null}
            <Button
              variant="text"
              label="Use the paper sign-in book instead"
              onPress={onUsePaper}
            />
          </View>
        </Column>
      </ScrollView>

      <ActionBar>
        <Button
          label={isSubmitting ? 'Saving…' : nextLabel}
          size="lg"
          grow={1}
          disabled={isSubmitting}
          onPress={() =>
            roster.nextTaskKey
              ? onOpen(roster.nextTaskKey)
              : nothingToSave
                ? onDone?.()
                : onSubmit()
          }
        />
      </ActionBar>
    </View>
  );
}
