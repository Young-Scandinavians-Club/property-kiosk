import { useCallback, useEffect, useRef, useState } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { CheckCircleIcon as CheckCircleSolidIcon } from 'react-native-heroicons/solid';
import Markdown from 'react-native-markdown-display';

import { markdownStyles } from '@/components/markdownStyles';
import { SignaturePad } from '@/components/SignaturePad';
import type { SignaturePadValue } from '@/components/SignaturePad';
import type { CapturedSignature, CoverageOutcome, ReturningCapture } from '@/hooks/useCheckIn';
import type { Minor, ReturningInputForm, SignInput, SignerRole, SigningTask } from '@/lib/signers';
import { WAIVER_VALIDITY_MONTHS } from '@/lib/waiver';
import type { HostAgreementDocument, WaiverDocument, WaiverSection } from '@/lib/waiver';

const ROLE_LABEL: Record<SignerRole, string> = {
  member: 'Member',
  adult_guest: 'Adult guest',
  parent_guardian: 'Parent / legal guardian',
};

export function roleLabel(role: SignerRole): string {
  return ROLE_LABEL[role];
}

// ─── Reading the document ────────────────────────────────────────────────────

function SectionCard({ section }: { section: WaiverSection }) {
  const isRelease = section.kind === 'release';
  return (
    <View
      className={`mb-5 rounded-xl border p-5 ${
        isRelease ? 'border-amber-400 bg-amber-50' : 'border-zinc-200 bg-white'
      }`}>
      <Text
        className={`mb-3 font-bold tracking-tight ${
          isRelease ? 'text-xl text-amber-900' : 'text-lg text-zinc-900'
        }`}>
        {section.title}
      </Text>
      <Markdown style={markdownStyles}>{section.body}</Markdown>
    </View>
  );
}

interface ReaderProps {
  waiver: WaiverDocument;
  /** Why they are being asked to sign again (new version, expired…), if applicable. */
  notice?: string | null;
  onContinue: () => void;
  onUsePaper: () => void;
}

/**
 * Shows the full rules + liability release on screen (never behind a link) and
 * only enables "Continue" once the signer has scrolled to the end.
 */
function WaiverReader({ waiver, notice, onContinue, onUsePaper }: ReaderProps) {
  const [reachedEnd, setReachedEnd] = useState(false);
  const [viewportH, setViewportH] = useState(0);
  const [contentH, setContentH] = useState(0);

  // If everything already fits on screen there is nothing to scroll to. Derived
  // from both measurements so it holds whichever one arrives first.
  const fitsOnScreen = viewportH > 0 && contentH > 0 && contentH <= viewportH + 24;
  const canContinue = reachedEnd || fitsOnScreen;

  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
    if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 24) {
      setReachedEnd(true);
    }
  }, []);

  return (
    <View className="flex-1">
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 24 }}
        onLayout={(e) => setViewportH(e.nativeEvent.layout.height)}
        onContentSizeChange={(_w, h) => setContentH(h)}
        onScroll={onScroll}
        scrollEventThrottle={64}
        testID="waiver-scroll">
        {notice ? (
          <Text className="mb-5 rounded-xl bg-amber-50 p-4 text-base font-medium text-amber-900">
            {notice}
          </Text>
        ) : null}
        <Text className="mb-5 text-lg font-semibold text-zinc-800">
          Please read the rules and release below, then continue to sign.
        </Text>
        {waiver.sections.map((s) => (
          <SectionCard key={s.id} section={s} />
        ))}
        <Text className="mb-2 mt-1 text-center text-xs text-zinc-500">
          Version {waiver.version} · ID {waiver.sha256.slice(0, 12)}
        </Text>
      </ScrollView>

      <View className="border-t border-zinc-200 bg-white p-6">
        {!canContinue ? (
          <Text className="mb-3 text-center text-sm font-medium text-zinc-500">
            Scroll to the bottom to continue.
          </Text>
        ) : null}
        <View className="flex-row gap-4">
          <Pressable
            onPress={onUsePaper}
            className="flex-1 items-center justify-center rounded-md border border-zinc-300 bg-white py-4 active:bg-zinc-50">
            <Text className="text-base font-bold text-zinc-700">Use the paper book</Text>
          </Pressable>
          <Pressable
            onPress={onContinue}
            disabled={!canContinue}
            accessibilityState={{ disabled: !canContinue }}
            className="flex-[2] items-center justify-center rounded-md bg-blue-700 py-4 active:bg-blue-800 disabled:opacity-40">
            <Text className="text-lg font-bold text-white">I’ve read it — continue</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

// ─── Host agreement (member, every stay) ─────────────────────────────────────

function HostAgreementCard({
  hostAgreement,
  checked,
  onToggle,
}: {
  hostAgreement: HostAgreementDocument;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <View className="mt-6">
      <View className="mb-3 rounded-xl border border-zinc-100 bg-white p-5">
        <Text className="mb-3 text-lg font-bold tracking-tight text-zinc-900">
          {hostAgreement.title}
        </Text>
        <Markdown style={markdownStyles}>{hostAgreement.body}</Markdown>
      </View>
      <Checkbox
        checked={checked}
        onToggle={onToggle}
        accessibilityLabel="I accept the host responsibility agreement for this reservation">
        <Text className="text-base font-bold text-zinc-900">
          I accept the host responsibility agreement for this reservation.
        </Text>
      </Checkbox>
    </View>
  );
}

// ─── Signing ─────────────────────────────────────────────────────────────────

function Checkbox({
  checked,
  onToggle,
  children,
  accessibilityLabel,
}: {
  checked: boolean;
  onToggle: () => void;
  children: React.ReactNode;
  accessibilityLabel: string;
}) {
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={accessibilityLabel}
      className={`flex-row items-start gap-4 rounded-xl border-2 p-4 ${
        checked ? 'border-blue-600 bg-blue-50' : 'border-zinc-200 bg-white'
      }`}>
      <View
        className={`mt-0.5 h-7 w-7 items-center justify-center rounded-full border-2 ${
          checked ? 'border-blue-600 bg-blue-600' : 'border-zinc-300'
        }`}>
        {checked ? <CheckCircleSolidIcon color="white" size={18} /> : null}
      </View>
      <View className="flex-1">{children}</View>
    </Pressable>
  );
}

function FieldLabel({ children }: { children: string }) {
  return (
    <Text className="mb-2 mt-5 text-xs font-bold uppercase tracking-wider text-zinc-500">
      {children}
    </Text>
  );
}

const inputClass =
  'w-full rounded border border-zinc-300 bg-white shadow-sm focus:border-blue-600 px-4 py-3 text-lg text-zinc-900';

interface MinorDraft extends Minor {
  included: boolean;
  /**
   * Children already named on the booking keep that name: the guardian can leave
   * one out, but editing the name would mark a different child as covered.
   */
  locked: boolean;
}

interface SignTaskProps {
  task: SigningTask;
  position: { index: number; total: number };
  /** Children not yet covered by a parent/guardian signature. */
  uncoveredMinors: Minor[];
  /** Name/contact the person already typed while we looked for their waiver. */
  initialIdentity: Identity;
  /** The member signs this on every stay, separately from the release. */
  hostAgreement: HostAgreementDocument | null;
  onSubmit: (input: SignInput) => string | null;
  onSkip: () => void;
  onUsePaper: () => void;
}

function SignTask({
  task,
  position,
  uncoveredMinors,
  initialIdentity,
  hostAgreement,
  onSubmit,
  onSkip,
  onUsePaper,
}: SignTaskProps) {
  const [role, setRole] = useState<SignerRole>(task.role);
  const [fullName, setFullName] = useState(initialIdentity.fullName);
  const [email, setEmail] = useState(initialIdentity.email);
  const [phone, setPhone] = useState(initialIdentity.phone);
  const [hostAck, setHostAck] = useState(false);
  const [wantsCopy, setWantsCopy] = useState(false);
  const [consent, setConsent] = useState(false);
  const [release, setRelease] = useState(false);
  const [pad, setPad] = useState<SignaturePadValue>({ strokes: [], width: 0, height: 0 });
  const [drawing, setDrawing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [minorDrafts, setMinorDrafts] = useState<MinorDraft[]>(
    uncoveredMinors.map((m) => ({
      ...m,
      included: true,
      locked: !!(m.first_name.trim() && m.last_name.trim()),
    }))
  );

  const isGuardian = role === 'parent_guardian';

  const updateMinor = (key: string, patch: Partial<MinorDraft>) =>
    setMinorDrafts((list) => list.map((m) => (m.key === key ? { ...m, ...patch } : m)));

  const addMinor = () =>
    setMinorDrafts((list) => [
      ...list,
      {
        key: `child-manual-${list.length + 1}`,
        first_name: '',
        last_name: '',
        included: true,
        locked: false,
      },
    ]);

  const handleSign = () => {
    const result = onSubmit({
      role,
      fullName,
      email,
      phone,
      wantsCopy,
      strokes: pad.strokes,
      width: pad.width,
      height: pad.height,
      minors: isGuardian
        ? minorDrafts
            .filter((m) => m.included)
            .map(({ key, first_name, last_name }) => ({ key, first_name, last_name }))
        : [],
      consentElectronic: consent,
      releaseAcknowledged: release,
      hostAgreementAcknowledged: hostAck,
    });
    setError(result);
  };

  const heading =
    task.role === 'member'
      ? 'Member sign-in'
      : task.allowRoleChoice
        ? 'Guest sign-in'
        : task.role === 'parent_guardian'
          ? 'Parent or legal guardian'
          : 'Adult guest sign-in';

  return (
    <ScrollView
      className="flex-1"
      contentContainerStyle={{ padding: 24, paddingBottom: 48 }}
      scrollEnabled={!drawing}
      keyboardShouldPersistTaps="handled">
      <Text className="text-xs font-bold uppercase tracking-wider text-blue-600">
        Person {position.index} of {position.total}
      </Text>
      <Text className="mt-1 text-2xl font-bold text-zinc-900">{heading}</Text>
      {task.role === 'member' ? (
        <Text className="mt-1 text-base text-zinc-500">
          The member who made the booking signs for themselves.
        </Text>
      ) : task.suggestedName ? (
        <Text className="mt-1 text-base text-zinc-500">
          Hand the tablet to {task.suggestedName}. Each adult signs for themselves.
        </Text>
      ) : (
        <Text className="mt-1 text-base text-zinc-500">
          Each adult signs for themselves. A member can’t sign for another adult.
        </Text>
      )}

      {task.allowRoleChoice ? (
        <View className="mt-5 flex-row gap-3">
          {(['adult_guest', 'parent_guardian'] as const).map((r) => (
            <Pressable
              key={r}
              onPress={() => setRole(r)}
              accessibilityRole="radio"
              accessibilityState={{ selected: role === r }}
              className={`flex-1 items-center rounded-xl border-2 px-3 py-3 ${
                role === r ? 'border-blue-600 bg-blue-50' : 'border-zinc-200 bg-white'
              }`}>
              <Text
                className={`text-center font-bold ${role === r ? 'text-blue-600' : 'text-zinc-500'}`}>
                {r === 'adult_guest' ? 'Adult (18+) guest' : 'Parent / guardian of a child'}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {isGuardian ? (
        <View className="mt-5 rounded-xl border border-zinc-100 bg-white p-4">
          <Text className="text-base font-bold text-zinc-900">Children you are signing for</Text>
          <Text className="mt-1 text-sm text-zinc-500">
            Only a parent or legal guardian can sign for a child.
          </Text>
          {minorDrafts.map((m) => (
            <View key={m.key} className="mt-3 flex-row items-center gap-3">
              <Pressable
                onPress={() => updateMinor(m.key, { included: !m.included })}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: m.included }}
                accessibilityLabel={`Include ${m.first_name || 'child'}`}
                className={`h-7 w-7 items-center justify-center rounded-full border-2 ${
                  m.included ? 'border-blue-600 bg-blue-600' : 'border-zinc-300'
                }`}>
                {m.included ? <CheckCircleSolidIcon color="white" size={18} /> : null}
              </Pressable>
              {m.locked ? (
                <Text className="flex-1 text-base font-semibold text-zinc-900">
                  {m.first_name} {m.last_name}
                </Text>
              ) : (
                <>
                  <TextInput
                    value={m.first_name}
                    onChangeText={(t) => updateMinor(m.key, { first_name: t })}
                    placeholder="First name"
                    placeholderTextColor="#a1a1aa"
                    autoCapitalize="words"
                    autoCorrect={false}
                    accessibilityLabel="Child first name"
                    className="flex-1 rounded border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-900 shadow-sm focus:border-blue-600"
                  />
                  <TextInput
                    value={m.last_name}
                    onChangeText={(t) => updateMinor(m.key, { last_name: t })}
                    placeholder="Last name"
                    placeholderTextColor="#a1a1aa"
                    autoCapitalize="words"
                    autoCorrect={false}
                    accessibilityLabel="Child last name"
                    className="flex-1 rounded border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-900 shadow-sm focus:border-blue-600"
                  />
                </>
              )}
            </View>
          ))}
          <Pressable onPress={addMinor} className="mt-3 self-start py-1">
            <Text className="text-base font-bold text-blue-600">+ Add a child</Text>
          </Pressable>
        </View>
      ) : null}

      <FieldLabel>
        {isGuardian ? 'Parent/guardian full legal name' : 'Your full legal name'}
      </FieldLabel>
      <TextInput
        value={fullName}
        onChangeText={setFullName}
        placeholder="First and last name"
        placeholderTextColor="#a1a1aa"
        autoCapitalize="words"
        autoCorrect={false}
        accessibilityLabel="Full name"
        className={inputClass}
      />

      <FieldLabel>
        {task.role === 'member' ? 'Contact (optional)' : 'Contact (email or phone)'}
      </FieldLabel>
      <TextInput
        value={email}
        onChangeText={setEmail}
        placeholder="Email"
        placeholderTextColor="#a1a1aa"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        accessibilityLabel="Email"
        className={inputClass}
      />
      <TextInput
        value={phone}
        onChangeText={setPhone}
        placeholder="Phone"
        placeholderTextColor="#a1a1aa"
        keyboardType="phone-pad"
        accessibilityLabel="Phone"
        className={`${inputClass} mt-3`}
      />
      <Pressable
        onPress={() => setWantsCopy((v) => !v)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: wantsCopy }}
        accessibilityLabel="Email me a copy of what I sign"
        className="mt-3 flex-row items-center gap-3 py-1">
        <View
          className={`h-6 w-6 items-center justify-center rounded-md border-2 ${
            wantsCopy ? 'border-blue-600 bg-blue-600' : 'border-zinc-300'
          }`}>
          {wantsCopy ? <CheckCircleSolidIcon color="white" size={16} /> : null}
        </View>
        <Text className="flex-1 text-base text-zinc-700">
          Email me a copy of what I sign (uses the email above)
        </Text>
      </Pressable>

      {task.role === 'member' && hostAgreement ? (
        <HostAgreementCard
          hostAgreement={hostAgreement}
          checked={hostAck}
          onToggle={() => setHostAck((v) => !v)}
        />
      ) : null}

      <FieldLabel>Acknowledgments</FieldLabel>
      <View className="gap-3">
        <Checkbox
          checked={consent}
          onToggle={() => setConsent((v) => !v)}
          accessibilityLabel="I have read and agree to the property rules and agree to sign electronically">
          <Text className="text-base font-medium text-zinc-700">
            I have read and agree to the property rules, and I agree to sign electronically.
          </Text>
        </Checkbox>
        <Checkbox
          checked={release}
          onToggle={() => setRelease((v) => !v)}
          accessibilityLabel="I understand I am releasing the club from claims including ordinary negligence">
          <Text className="text-base font-bold text-zinc-900">
            I understand that I am releasing the Club from claims
            {isGuardian ? ' (including for the children I listed)' : ''}, including claims arising
            from its ordinary negligence.
          </Text>
        </Checkbox>
      </View>

      <FieldLabel>Sign with your finger</FieldLabel>
      <SignaturePad onChange={setPad} onDrawingChange={setDrawing} />

      {error ? (
        <Text
          className="mt-4 text-center text-base font-medium text-red-600"
          accessibilityRole="alert">
          {error}
        </Text>
      ) : null}

      <Pressable
        onPress={handleSign}
        className="mt-6 w-full items-center justify-center rounded-md bg-blue-700 py-5 active:bg-blue-800">
        <Text className="text-xl font-bold text-white">I Agree & Sign</Text>
      </Pressable>
      <Text className="mt-3 text-center text-sm text-zinc-500">
        By tapping “I Agree & Sign” you consent to sign electronically. This is legally the same as
        signing on paper.
      </Text>

      <View className="mt-6 gap-2">
        {task.canSkip ? (
          <Pressable onPress={onSkip} className="items-center py-3">
            <Text className="text-base font-bold text-zinc-600">
              {isGuardian || task.role === 'parent_guardian'
                ? 'No parent/guardian here yet — they’ll sign when they arrive'
                : 'This person isn’t here yet — they’ll sign when they arrive'}
            </Text>
          </Pressable>
        ) : null}
        <Pressable onPress={onUsePaper} className="items-center py-3">
          <Text className="text-base font-bold text-zinc-500">
            Use the paper sign-in book instead
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

// ─── Returning visitors ──────────────────────────────────────────────────────

export interface Identity {
  fullName: string;
  email: string;
  phone: string;
}

const EMPTY_IDENTITY: Identity = { fullName: '', email: '', phone: '' };

function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function reasonNotice(outcome: CoverageOutcome): string | null {
  if (outcome.status === 'unavailable') {
    return 'We couldn’t check for an earlier signature just now, so please review and sign.';
  }
  if (outcome.status === 'invalid') {
    if (outcome.reason === 'outdated') {
      return 'The rules or release have changed since you last signed. Please review and sign the new version.';
    }
    if (outcome.reason === 'expired') {
      return `Your last signature is more than ${WAIVER_VALIDITY_MONTHS} months old. Please review and sign again.`;
    }
  }
  return null;
}

function Identify({
  task,
  onLookup,
  onFirstVisit,
  onSkip,
  onUsePaper,
}: {
  task: SigningTask;
  onLookup: (identity: Identity) => Promise<void>;
  onFirstVisit: () => void;
  onSkip: () => void;
  onUsePaper: () => void;
}) {
  const [identity, setIdentity] = useState<Identity>({
    ...EMPTY_IDENTITY,
    fullName: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lookUp = async () => {
    if (identity.fullName.trim().split(/\s+/).length < 2) {
      setError('Please type your full name (first and last).');
      return;
    }
    if (!identity.email.trim() && !identity.phone.trim()) {
      setError('Please add the email or phone number you signed with.');
      return;
    }
    setError(null);
    setBusy(true);
    await onLookup(identity);
    setBusy(false);
  };

  return (
    <ScrollView
      className="flex-1"
      contentContainerStyle={{ padding: 24, paddingBottom: 48 }}
      keyboardShouldPersistTaps="handled">
      <Text className="text-2xl font-bold text-zinc-900">Have you signed in here before?</Text>
      <Text className="mt-2 text-base text-zinc-500">
        {task.suggestedName ? `Hand the tablet to ${task.suggestedName}. ` : ''}
        If you signed the waiver within the last {WAIVER_VALIDITY_MONTHS} months you don’t need to
        sign again. Enter the name and email or phone you used.
      </Text>

      <TextInput
        value={identity.fullName}
        onChangeText={(t) => setIdentity((i) => ({ ...i, fullName: t }))}
        placeholder="Full name"
        placeholderTextColor="#a1a1aa"
        autoCapitalize="words"
        autoCorrect={false}
        accessibilityLabel="Full name to look up"
        className={`${inputClass} mt-6`}
      />
      <TextInput
        value={identity.email}
        onChangeText={(t) => setIdentity((i) => ({ ...i, email: t }))}
        placeholder="Email"
        placeholderTextColor="#a1a1aa"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        accessibilityLabel="Email to look up"
        className={`${inputClass} mt-3`}
      />
      <TextInput
        value={identity.phone}
        onChangeText={(t) => setIdentity((i) => ({ ...i, phone: t }))}
        placeholder="Phone"
        placeholderTextColor="#a1a1aa"
        keyboardType="phone-pad"
        accessibilityLabel="Phone to look up"
        className={`${inputClass} mt-3`}
      />

      {error ? (
        <Text
          className="mt-4 text-center text-base font-medium text-red-600"
          accessibilityRole="alert">
          {error}
        </Text>
      ) : null}

      <Pressable
        onPress={lookUp}
        disabled={busy}
        className="mt-6 items-center rounded-md bg-blue-700 py-4 active:bg-blue-800 disabled:opacity-60">
        <Text className="text-lg font-bold text-white">
          {busy ? 'Checking…' : 'Find my waiver'}
        </Text>
      </Pressable>
      <Pressable
        onPress={onFirstVisit}
        className="mt-3 items-center rounded-md border border-zinc-300 bg-white py-4 active:bg-zinc-50">
        <Text className="text-base font-bold text-zinc-700">
          First visit, or signing for a child — continue
        </Text>
      </Pressable>

      <View className="mt-6 gap-2">
        {task.canSkip ? (
          <Pressable onPress={onSkip} className="items-center py-3">
            <Text className="text-base font-bold text-zinc-600">
              This person isn’t here yet — they’ll sign when they arrive
            </Text>
          </Pressable>
        ) : null}
        <Pressable onPress={onUsePaper} className="items-center py-3">
          <Text className="text-base font-bold text-zinc-500">
            Use the paper sign-in book instead
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

function Welcome({
  task,
  identity,
  outcome,
  hostAgreement,
  seasonalNotice,
  onConfirm,
  onSignAgain,
  onExpired,
}: {
  task: SigningTask;
  identity: Identity;
  outcome: Extract<CoverageOutcome, { status: 'valid' }>;
  hostAgreement: HostAgreementDocument | null;
  seasonalNotice: string | null;
  onConfirm: (form: ReturningInputForm) => string | null;
  onSignAgain: () => void;
  /** The waiver ran out while the welcome screen was open: a full signature is needed. */
  onExpired: () => void;
}) {
  const [hostAck, setHostAck] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const showHost = task.role === 'member' && !!hostAgreement;

  return (
    <ScrollView className="flex-1" contentContainerStyle={{ padding: 24, paddingBottom: 48 }}>
      <View className="items-center rounded-xl border border-zinc-100 bg-white p-6">
        <CheckCircleSolidIcon color="#16a34a" size={48} />
        <Text className="mt-3 text-center text-2xl font-bold text-zinc-900">
          Welcome back{identity.fullName ? `, ${identity.fullName}` : ''}
        </Text>
        <Text className="mt-2 text-center text-base text-zinc-500">
          Waiver v{outcome.waiverVersion} signed {formatDay(outcome.signedAt)}. It covers your
          visits until {formatDay(outcome.expiresAt)}.
        </Text>
      </View>

      {seasonalNotice ? (
        <View className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4">
          <Text className="text-sm font-bold uppercase tracking-wider text-amber-800">
            Current notice
          </Text>
          <Text className="mt-1 text-base text-amber-900">{seasonalNotice}</Text>
        </View>
      ) : null}

      {showHost ? (
        <HostAgreementCard
          hostAgreement={hostAgreement!}
          checked={hostAck}
          onToggle={() => setHostAck((v) => !v)}
        />
      ) : null}

      {error ? (
        <Text
          className="mt-4 text-center text-base font-medium text-red-600"
          accessibilityRole="alert">
          {error}
        </Text>
      ) : null}

      <Pressable
        onPress={() => {
          if (Date.parse(outcome.expiresAt) <= Date.now()) {
            onExpired();
            return;
          }
          setError(
            onConfirm({
              fullName: identity.fullName,
              email: identity.email,
              phone: identity.phone,
              hostAgreementAcknowledged: hostAck,
            })
          );
        }}
        className="mt-6 items-center rounded-md bg-blue-700 py-5 active:bg-blue-800">
        <Text className="text-xl font-bold text-white">Check in for this stay</Text>
      </Pressable>
      <Pressable onPress={onSignAgain} className="mt-3 items-center py-3">
        <Text className="text-base font-bold text-zinc-600">Review and sign the waiver again</Text>
      </Pressable>
    </ScrollView>
  );
}

// ─── Orchestrates lookup → (welcome back | read → sign) for the current task ─

interface SignFlowProps {
  waiver: WaiverDocument;
  task: SigningTask;
  position: { index: number; total: number };
  uncoveredMinors: Minor[];
  hostAgreement: HostAgreementDocument | null;
  /** Current seasonal notice (e.g. fire ban) shown on the welcome-back screen. */
  seasonalNotice?: string | null;
  onLookup: (task: SigningTask, identity: Identity) => Promise<CoverageOutcome>;
  onReturning: (
    form: ReturningInputForm,
    outcome: Extract<CoverageOutcome, { status: 'valid' }>
  ) => string | null;
  onSubmit: (input: SignInput) => string | null;
  onSkip: () => void;
  onUsePaper: () => void;
}

type Phase = 'check' | 'identify' | 'welcome' | 'read' | 'sign';

/**
 * One signer at a time. Adults who already have a valid waiver (current version,
 * within 12 months) get a single-tap "Welcome back". Everyone else, including
 * children's guardians, reads the full document and signs.
 */
export function SignFlow({
  waiver,
  task,
  seasonalNotice = null,
  onLookup,
  onReturning,
  ...rest
}: SignFlowProps) {
  const initialPhase: Phase =
    task.role === 'member' ? 'check' : task.role === 'adult_guest' ? 'identify' : 'read';
  const [phase, setPhase] = useState<Phase>(initialPhase);
  const [identity, setIdentity] = useState<Identity>({
    ...EMPTY_IDENTITY,
    fullName: task.role === 'member' ? task.suggestedName : '',
  });
  const [outcome, setOutcome] = useState<Extract<CoverageOutcome, { status: 'valid' }> | null>(
    null
  );
  const [notice, setNotice] = useState<string | null>(null);

  // A lookup may only move the signer along while they are still waiting for it.
  // Choosing another path (or leaving) bumps this so a late result is ignored.
  const lookupSeq = useRef(0);
  useEffect(() => {
    const seq = lookupSeq;
    return () => {
      seq.current += 1;
    };
  }, []);

  const applyOutcome = useCallback((id: Identity, result: CoverageOutcome) => {
    setIdentity(id);
    if (result.status === 'valid') {
      setOutcome(result);
      setPhase('welcome');
    } else {
      setNotice(reasonNotice(result));
      setPhase('read');
    }
  }, []);

  // The member's waiver is looked up automatically through their booking.
  useEffect(() => {
    if (phase !== 'check') return;
    const seq = ++lookupSeq.current;
    onLookup(task, identity).then((result) => {
      if (seq === lookupSeq.current) applyOutcome(identity, result);
    });
    // Run once on entry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (phase === 'check') {
    return (
      <View className="flex-1 items-center justify-center gap-4 p-6">
        <Text className="text-lg text-zinc-500">Checking for your waiver on file…</Text>
        <Pressable
          onPress={() => {
            lookupSeq.current += 1;
            setPhase('read');
          }}
          className="rounded-md border border-zinc-300 bg-white px-6 py-3 active:bg-zinc-50">
          <Text className="text-base font-bold text-zinc-700">Skip the check and sign instead</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            lookupSeq.current += 1;
            rest.onUsePaper();
          }}
          className="py-2">
          <Text className="text-base font-bold text-zinc-500">Use the paper sign-in book</Text>
        </Pressable>
      </View>
    );
  }

  if (phase === 'identify') {
    return (
      <Identify
        task={task}
        onLookup={async (id) => {
          const seq = ++lookupSeq.current;
          const result = await onLookup(task, id);
          if (seq === lookupSeq.current) applyOutcome(id, result);
        }}
        onFirstVisit={() => {
          lookupSeq.current += 1;
          setPhase('read');
        }}
        onSkip={rest.onSkip}
        onUsePaper={rest.onUsePaper}
      />
    );
  }

  if (phase === 'welcome' && outcome) {
    return (
      <Welcome
        task={task}
        identity={identity}
        outcome={outcome}
        hostAgreement={rest.hostAgreement}
        seasonalNotice={seasonalNotice}
        onConfirm={(form) => onReturning(form, outcome)}
        onSignAgain={() => {
          setNotice(null);
          setPhase('read');
        }}
        onExpired={() => {
          setNotice(reasonNotice({ status: 'invalid', reason: 'expired' }));
          setPhase('read');
        }}
      />
    );
  }

  if (phase === 'read') {
    return (
      <WaiverReader
        waiver={waiver}
        notice={notice}
        onContinue={() => setPhase('sign')}
        onUsePaper={rest.onUsePaper}
      />
    );
  }

  // `key` resets the form for each new signer.
  return <SignTask key={task.key} task={task} initialIdentity={identity} {...rest} />;
}

// ─── Review before submitting ────────────────────────────────────────────────

interface ReviewProps {
  signatures: readonly CapturedSignature[];
  returning: readonly ReturningCapture[];
  skipped: readonly string[];
  mode: 'check_in' | 'late_guest';
  isSubmitting: boolean;
  error: string | null;
  onSubmit: () => void;
  onAddAnother: () => void;
}

export function SignReview({
  signatures,
  returning,
  skipped,
  mode,
  isSubmitting,
  error,
  onSubmit,
  onAddAnother,
}: ReviewProps) {
  return (
    <View className="flex-1">
      <ScrollView className="flex-1" contentContainerStyle={{ padding: 24 }}>
        <Text className="mb-2 text-2xl font-bold text-zinc-900">Ready to finish</Text>
        <Text className="mb-6 text-base text-zinc-500">
          {mode === 'check_in'
            ? 'These people have signed. Anyone who is not here yet can sign on this tablet when they arrive.'
            : 'These people will be added to the stay’s sign-in record.'}
        </Text>

        <View className="overflow-hidden rounded-xl border border-zinc-100 bg-white">
          {signatures.map((s, i) => (
            <View
              key={s.clientSignatureId}
              className={`flex-row items-center gap-3 px-5 py-4 ${
                i < signatures.length - 1 ? 'border-b border-zinc-100' : ''
              }`}>
              <CheckCircleSolidIcon color="#16a34a" size={22} />
              <View className="flex-1">
                <Text className="text-base font-bold text-zinc-900">{s.fullName}</Text>
                <Text className="text-sm text-zinc-500">
                  {roleLabel(s.role)}
                  {s.minors.length > 0
                    ? ` · for ${s.minors.map((m) => m.first_name).join(', ')}`
                    : ''}
                </Text>
              </View>
            </View>
          ))}
          {returning.map((r, i) => (
            <View
              key={r.clientArrivalId}
              className={`flex-row items-center gap-3 px-5 py-4 ${
                signatures.length > 0 || i > 0 ? 'border-t border-zinc-100' : ''
              }`}>
              <CheckCircleSolidIcon color="#16a34a" size={22} />
              <View className="flex-1">
                <Text className="text-base font-bold text-zinc-900">{r.fullName}</Text>
                <Text className="text-sm text-zinc-500">
                  {roleLabel(r.role)} · waiver on file (v{r.waiverVersion})
                </Text>
              </View>
            </View>
          ))}
        </View>

        {skipped.length > 0 ? (
          <Text className="mt-4 text-sm text-zinc-500">
            {skipped.length} {skipped.length === 1 ? 'person has' : 'people have'} not signed yet.
          </Text>
        ) : null}

        {mode === 'late_guest' ? (
          <Pressable
            onPress={onAddAnother}
            disabled={isSubmitting}
            className="mt-6 self-start py-2 disabled:opacity-40">
            <Text className="text-base font-bold text-blue-600">+ Add another person</Text>
          </Pressable>
        ) : null}

        {error ? (
          <Text
            className="mt-4 text-center text-base font-medium text-red-600"
            accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
      </ScrollView>

      <View className="border-t border-zinc-200 bg-white p-6">
        <Pressable
          onPress={onSubmit}
          disabled={isSubmitting}
          className="items-center justify-center rounded-md bg-blue-700 py-4 active:bg-blue-800 disabled:opacity-50">
          <Text className="text-lg font-bold text-white">
            {isSubmitting ? 'Saving…' : mode === 'check_in' ? 'Complete Check-In' : 'Save sign-in'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
