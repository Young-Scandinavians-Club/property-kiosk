import { useCallback, useMemo, useState } from 'react';

import { api } from '@/api';
import type {
  AddSignaturesRequest,
  Booking,
  CheckInRequest,
  CheckInVehicleInput,
  ReturningInput,
  SignatureInput,
  WaiverLookupRequest,
} from '@/api';
import { ApiClientError } from '@/api/client';
import { searchSavedBookings } from '@/lib/bookingsSnapshot';
import { enqueue, isRetryableError } from '@/lib/checkInQueue';
import type { QueuedPayload } from '@/lib/checkInQueue';
import { getKioskDeviceId } from '@/lib/deviceId';
import { makeId } from '@/lib/ids';
import {
  buildAdultTasks,
  buildMinors,
  guardianTask,
  lateGuestTask,
  validateReturning,
  validateSignInput,
} from '@/lib/signers';
import type { Minor, ReturningInputForm, SignInput, SignerRole, SigningTask } from '@/lib/signers';
import { buildHostAgreement, buildWaiverDocument } from '@/lib/waiver';
import type { HostAgreementDocument, WaiverDocument } from '@/lib/waiver';

export type Step =
  'search' | 'results' | 'confirm' | 'consent' | 'paper' | 'vehicles' | 'sign' | 'success';

/** `check_in`: first arrival of a party. `late_guest`: someone joining an already checked-in stay. */
export type Mode = 'check_in' | 'late_guest';

export interface VehicleForm {
  type: string;
  color: string;
  make: string;
}

/** A signature captured on screen, waiting to be submitted. */
export interface CapturedSignature {
  clientSignatureId: string;
  taskKey: string;
  role: SignerRole;
  fullName: string;
  email: string;
  phone: string;
  receiptEmail: string | null;
  strokes: string[];
  width: number;
  height: number;
  minors: Minor[];
  hostAgreementAcknowledged: boolean;
  /** Device clock, UTC ISO 8601, at the moment the person tapped "I Agree & Sign". */
  signedAt: string;
}

/** An adult confirmed against a waiver they signed earlier that is still valid. */
export interface ReturningCapture {
  clientArrivalId: string;
  taskKey: string;
  role: 'member' | 'adult_guest';
  fullName: string;
  email: string;
  phone: string;
  hostAgreementAcknowledged: boolean;
  /** Device clock, UTC ISO 8601. */
  arrivedAt: string;
  waiverVersion: string;
  signedOn: string;
}

/** What the server says about an adult's existing waiver. */
export type CoverageOutcome =
  | { status: 'valid'; waiverVersion: string; signedAt: string; expiresAt: string }
  | { status: 'invalid'; reason: 'none' | 'outdated' | 'expired' }
  | { status: 'unavailable' };

export interface UseCheckInOptions {
  /** Builds the waiver document at the moment signing starts (then it is frozen). */
  getWaiver?: () => WaiverDocument;
  /** Builds the member's host responsibility agreement when signing starts. */
  getHostAgreement?: () => HostAgreementDocument;
}

const emptyVehicle: VehicleForm = { type: '', color: '', make: '' };

function toSignatureInput(sig: CapturedSignature, kioskDeviceId: string): SignatureInput {
  const input: SignatureInput = {
    client_signature_id: sig.clientSignatureId,
    role: sig.role,
    full_name: sig.fullName.trim(),
    signature_strokes: sig.strokes,
    signature_width: sig.width,
    signature_height: sig.height,
    minors: sig.minors.map((m) => ({
      first_name: m.first_name.trim(),
      last_name: m.last_name.trim(),
    })),
    consent_electronic: true,
    liability_release_acknowledged: true,
    signed_at: sig.signedAt,
    kiosk_device_id: kioskDeviceId,
  };
  if (sig.role === 'member' && sig.hostAgreementAcknowledged) {
    input.host_agreement_acknowledged = true;
  }
  if (sig.email.trim()) input.email = sig.email.trim();
  if (sig.phone.trim()) input.phone = sig.phone.trim();
  if (sig.receiptEmail) input.receipt_email = sig.receiptEmail.trim();
  return input;
}

function toReturningInput(r: ReturningCapture, kioskDeviceId: string): ReturningInput {
  const input: ReturningInput = {
    client_arrival_id: r.clientArrivalId,
    role: r.role,
    full_name: r.fullName.trim(),
    arrived_at: r.arrivedAt,
    kiosk_device_id: kioskDeviceId,
  };
  if (r.email.trim()) input.email = r.email.trim();
  if (r.phone.trim()) input.phone = r.phone.trim();
  if (r.role === 'member' && r.hostAgreementAcknowledged) input.host_agreement_acknowledged = true;
  return input;
}

/** How long to wait on the server before trying the copy saved on this tablet. */
const LOOKUP_TIMEOUT_MS = 10_000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The club did not respond in time.')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

/**
 * True when the lookup failed because the server couldn't be reached (no or poor
 * connection, timeout, outage) rather than because it answered with a rejection
 * the guest should see (bad key, bad request).
 */
function isConnectivityFailure(err: unknown): boolean {
  return err instanceof ApiClientError ? err.status >= 500 : true;
}

export function useCheckIn(options: UseCheckInOptions = {}) {
  const { getWaiver, getHostAgreement } = options;

  const [step, setStep] = useState<Step>('search');
  const [lastName, setLastName] = useState('');
  const [searchError, setSearchError] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [bookings, setBookings] = useState<Booking[]>([]);
  /** True when the results came from the copy saved on this tablet because the club couldn't be reached. */
  const [resultsFromSavedCopy, setResultsFromSavedCopy] = useState(false);
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);
  const [mode, setMode] = useState<Mode>('check_in');
  const [vehicles, setVehicles] = useState<VehicleForm[]>([{ ...emptyVehicle }]);

  // Signing
  const [waiver, setWaiver] = useState<WaiverDocument | null>(null);
  const [hostAgreement, setHostAgreement] = useState<HostAgreementDocument | null>(null);
  const [returning, setReturning] = useState<ReturningCapture[]>([]);
  const [tasks, setTasks] = useState<SigningTask[]>([]);
  const [taskIndex, setTaskIndex] = useState(0);
  const [signatures, setSignatures] = useState<CapturedSignature[]>([]);
  const [skippedKeys, setSkippedKeys] = useState<string[]>([]);
  const [minors, setMinors] = useState<Minor[]>([]);
  const [coveredMinorKeys, setCoveredMinorKeys] = useState<string[]>([]);
  const [clientCheckInId, setClientCheckInId] = useState('');

  // Submit
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  /** True when the record was saved on this tablet and will sync when online. */
  const [queuedOffline, setQueuedOffline] = useState(false);

  const handleSearch = useCallback(async () => {
    const trimmed = lastName.trim();
    if (!trimmed) {
      setSearchError('Please enter your last name.');
      return;
    }
    setSearchError(null);
    setIsSearching(true);
    try {
      const res = await withTimeout(api.bookingsLookup({ last_name: trimmed }), LOOKUP_TIMEOUT_MS);
      // Already-checked-in stays stay in the list: late arrivals sign in against them.
      const found = [...res.data];
      setBookings(found);
      setResultsFromSavedCopy(false);
      if (found.length === 0) {
        setSearchError('No reservations found for that name.');
      } else {
        setStep('results');
      }
    } catch (err) {
      // Can't reach the club (internet down)? Search the reservations saved on this tablet instead.
      const saved = isConnectivityFailure(err) ? await searchSavedBookings(trimmed) : null;
      if (saved && saved.bookings.length > 0) {
        setBookings(saved.bookings);
        setResultsFromSavedCopy(true);
        setStep('results');
      } else if (saved) {
        setSearchError(
          "We can't reach the club right now and found no saved reservation for that name. Please check the spelling, or try again in a moment."
        );
      } else {
        setSearchError(err instanceof Error ? err.message : 'Search failed. Please try again.');
      }
    } finally {
      setIsSearching(false);
    }
  }, [lastName]);

  const handleSelectBooking = useCallback((booking: Booking) => {
    setSelectedBooking(booking);
    setMode(booking.checked_in ? 'late_guest' : 'check_in');
    setStep('confirm');
  }, []);

  const handleConfirmDetails = useCallback(() => {
    setStep('consent');
    setSubmitError(null);
  }, []);

  const handleDeclineConsent = useCallback(() => setStep('paper'), []);

  const handleAddVehicle = useCallback(() => {
    setVehicles((v) => [...v, { ...emptyVehicle }]);
  }, []);

  const handleVehicleChange = useCallback(
    (index: number, field: keyof VehicleForm, value: string) => {
      setVehicles((v) => {
        const next = [...v];
        const current = next[index]!;
        next[index] = {
          ...current,
          [field]: value,
        };
        return next;
      });
    },
    []
  );

  const handleRemoveVehicle = useCallback(
    (index: number) => {
      if (vehicles.length <= 1) return;
      setVehicles((v) => v.filter((_, i) => i !== index));
    },
    [vehicles.length]
  );

  /** Freeze the waiver text and build the list of people who need to sign. */
  const beginSigning = useCallback(() => {
    if (!selectedBooking) return;
    const doc = (getWaiver ?? (() => buildWaiverDocument(null)))();
    const bookingMinors = buildMinors(selectedBooking);

    setWaiver(doc);
    setHostAgreement(
      mode === 'check_in'
        ? (getHostAgreement ?? (() => buildHostAgreement(selectedBooking.property)))()
        : null
    );
    setReturning([]);
    setMinors(bookingMinors);
    setCoveredMinorKeys([]);
    setSignatures([]);
    setSkippedKeys([]);
    setTaskIndex(0);
    setClientCheckInId(makeId('ci-'));
    setSubmitError(null);
    setTasks(
      mode === 'late_guest'
        ? [lateGuestTask(1)]
        : [
            ...buildAdultTasks(selectedBooking),
            ...(bookingMinors.length > 0 ? [guardianTask(1)] : []),
          ]
    );
    setStep('sign');
  }, [selectedBooking, mode, getWaiver, getHostAgreement]);

  const handleConsent = useCallback(() => {
    if (mode === 'late_guest') {
      beginSigning();
    } else {
      setStep('vehicles');
    }
  }, [mode, beginSigning]);

  /** Record one person's signature. Returns an error message, or null on success. */
  const submitSignature = useCallback(
    (input: SignInput): string | null => {
      const task = tasks[taskIndex];
      if (!task || !waiver) return 'Nothing to sign right now.';

      const role: SignerRole = task.allowRoleChoice ? input.role : task.role;
      const error = validateSignInput(
        { ...input, role },
        { requireHostAgreement: mode === 'check_in' && !!hostAgreement }
      );
      if (error) return error;

      const email = input.email.trim();
      const captured: CapturedSignature = {
        clientSignatureId: makeId('sig-'),
        taskKey: task.key,
        role,
        fullName: input.fullName.trim(),
        email,
        phone: input.phone.trim(),
        receiptEmail: input.wantsCopy && email ? email : null,
        strokes: input.strokes,
        width: input.width,
        height: input.height,
        minors: role === 'parent_guardian' ? input.minors : [],
        hostAgreementAcknowledged: role === 'member' && input.hostAgreementAcknowledged,
        signedAt: new Date().toISOString(),
      };

      setSignatures((prev) => [...prev, captured]);

      if (role === 'parent_guardian' && mode === 'check_in') {
        const covered = [...coveredMinorKeys, ...captured.minors.map((m) => m.key)];
        setCoveredMinorKeys(covered);
        const uncovered = minors.filter((m) => !covered.includes(m.key));
        if (uncovered.length > 0) {
          setTasks((t) => [...t, guardianTask(t.length + 1)]);
        }
      }

      setTaskIndex((i) => i + 1);
      return null;
    },
    [tasks, taskIndex, waiver, hostAgreement, mode, minors, coveredMinorKeys]
  );

  /** Someone isn't here yet: they can sign when they arrive (late-arrival flow). */
  const skipTask = useCallback(() => {
    const task = tasks[taskIndex];
    if (!task || !task.canSkip) return;
    setSkippedKeys((k) => [...k, task.key]);
    setTaskIndex((i) => i + 1);
  }, [tasks, taskIndex]);

  /**
   * Ask the server whether this adult already has a waiver that is still valid
   * (current version, within 12 months). Any failure means "unavailable": the
   * caller falls back to a full signature, never to assuming coverage.
   */
  const lookupCoverage = useCallback(
    async (
      task: SigningTask,
      identity: { fullName: string; email: string; phone: string }
    ): Promise<CoverageOutcome> => {
      if (!waiver || !selectedBooking) return { status: 'unavailable' };
      if (task.role === 'parent_guardian') return { status: 'invalid', reason: 'none' };

      const base = { waiver_sha256: waiver.sha256 };
      const body: Omit<WaiverLookupRequest, 'property'> =
        task.role === 'member'
          ? { ...base, role: 'member', booking_id: selectedBooking.reference_id }
          : {
              ...base,
              role: 'adult_guest',
              full_name: identity.fullName.trim(),
              ...(identity.email.trim() && { email: identity.email.trim() }),
              ...(identity.phone.trim() && { phone: identity.phone.trim() }),
            };

      try {
        const res = await api.waiverLookup({ ...body, property: selectedBooking.property });
        const data = res.data;
        return data.valid
          ? {
              status: 'valid',
              waiverVersion: data.waiver_version,
              signedAt: data.signed_at,
              expiresAt: data.expires_at,
            }
          : { status: 'invalid', reason: data.reason };
      } catch {
        return { status: 'unavailable' };
      }
    },
    [waiver, selectedBooking]
  );

  /** Confirm an adult's arrival against their still-valid waiver (no re-signing). */
  const submitReturning = useCallback(
    (
      form: ReturningInputForm,
      outcome: Extract<CoverageOutcome, { status: 'valid' }>
    ): string | null => {
      const task = tasks[taskIndex];
      if (!task) return 'Nothing to confirm right now.';
      // The arrival is stamped now, so the waiver must still be valid now.
      if (Date.parse(outcome.expiresAt) <= Date.now()) {
        return 'Your waiver has expired. Please review and sign again.';
      }
      const role = task.allowRoleChoice ? 'adult_guest' : task.role;
      const error = validateReturning(role, form, {
        requireHostAgreement: mode === 'check_in' && !!hostAgreement,
      });
      if (error) return error;
      if (role === 'parent_guardian')
        return 'Children are covered by a parent or guardian signature.';

      setReturning((prev) => [
        ...prev,
        {
          clientArrivalId: makeId('arr-'),
          taskKey: task.key,
          role,
          fullName: form.fullName.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          hostAgreementAcknowledged: role === 'member' && form.hostAgreementAcknowledged,
          arrivedAt: new Date().toISOString(),
          waiverVersion: outcome.waiverVersion,
          signedOn: outcome.signedAt,
        },
      ]);
      setTaskIndex((i) => i + 1);
      return null;
    },
    [tasks, taskIndex, mode, hostAgreement]
  );

  /** Late-arrival mode: add one more person before submitting. */
  const addAnotherSigner = useCallback(() => {
    setTasks((t) => [...t, lateGuestTask(t.length + 1)]);
  }, []);

  const handleSubmit = useCallback(async () => {
    if (!selectedBooking || !waiver) return;
    if (signatures.length === 0 && returning.length === 0) {
      setSubmitError('At least one person needs to sign.');
      return;
    }
    if (
      mode === 'check_in' &&
      !signatures.some((s) => s.role === 'member') &&
      !returning.some((r) => r.role === 'member')
    ) {
      setSubmitError('The member who made the booking must sign to check in.');
      return;
    }
    if (mode === 'check_in' && !hostAgreement) return;

    setSubmitError(null);
    setIsSubmitting(true);

    const kioskDeviceId = await getKioskDeviceId();
    const signatureInputs = signatures.map((s) => toSignatureInput(s, kioskDeviceId));
    const returningInputs = returning.map((r) => toReturningInput(r, kioskDeviceId));
    const waiverPayload = { version: waiver.version, sha256: waiver.sha256, text: waiver.text };

    const vehicleInputs: CheckInVehicleInput[] = vehicles
      .map((v) => {
        const type = v.type.trim();
        const color = v.color.trim();
        const make = v.make.trim();
        if (!type && !color && !make) return null;
        const obj: CheckInVehicleInput = {};
        if (type) obj.type = type;
        if (color) obj.color = color;
        if (make) obj.make = make;
        return obj;
      })
      .filter((v): v is CheckInVehicleInput => v !== null);

    const queued: QueuedPayload =
      mode === 'check_in'
        ? {
            kind: 'check_in',
            payload: {
              property: selectedBooking.property,
              booking_ids: [selectedBooking.reference_id],
              rules_agreed: true,
              client_check_in_id: clientCheckInId,
              kiosk_device_id: kioskDeviceId,
              waiver: waiverPayload,
              host_agreement: {
                version: hostAgreement!.version,
                sha256: hostAgreement!.sha256,
                text: hostAgreement!.text,
              },
              signatures: signatureInputs,
              ...(returningInputs.length > 0 && { returning: returningInputs }),
              ...(vehicleInputs.length > 0 && { vehicles: vehicleInputs }),
            } satisfies CheckInRequest,
          }
        : {
            kind: 'late_signatures',
            payload: {
              property: selectedBooking.property,
              booking_id: selectedBooking.reference_id,
              waiver: waiverPayload,
              signatures: signatureInputs,
              ...(returningInputs.length > 0 && { returning: returningInputs }),
            } satisfies AddSignaturesRequest,
          };

    try {
      if (queued.kind === 'check_in') {
        await api.checkIn(queued.payload);
      } else {
        await api.addSignatures(queued.payload);
      }
      setQueuedOffline(false);
      setStep('success');
    } catch (err) {
      if (isRetryableError(err)) {
        // Offline (or the server is struggling): keep the signed record on this
        // tablet and replay it later rather than making people sign again.
        try {
          await enqueue(queued);
          setQueuedOffline(true);
          setStep('success');
        } catch {
          setSubmitError(
            'We couldn’t reach the server or save your sign-in on this tablet. Please sign the paper sign-in book instead.'
          );
        }
      } else {
        setSubmitError(err instanceof Error ? err.message : 'Check-in failed. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }, [
    selectedBooking,
    waiver,
    hostAgreement,
    signatures,
    returning,
    mode,
    vehicles,
    clientCheckInId,
  ]);

  const handleStartOver = useCallback(() => {
    setStep('search');
    setLastName('');
    setSearchError(null);
    setBookings([]);
    setResultsFromSavedCopy(false);
    setSelectedBooking(null);
    setMode('check_in');
    setVehicles([{ ...emptyVehicle }]);
    setWaiver(null);
    setHostAgreement(null);
    setReturning([]);
    setTasks([]);
    setTaskIndex(0);
    setSignatures([]);
    setSkippedKeys([]);
    setMinors([]);
    setCoveredMinorKeys([]);
    setClientCheckInId('');
    setSubmitError(null);
    setQueuedOffline(false);
  }, []);

  const currentTask = tasks[taskIndex] ?? null;
  const uncoveredMinors = useMemo(
    () => minors.filter((m) => !coveredMinorKeys.includes(m.key)),
    [minors, coveredMinorKeys]
  );

  return {
    state: {
      step,
      mode,
      lastName,
      searchError,
      isSearching,
      bookings,
      resultsFromSavedCopy,
      selectedBooking,
      vehicles,
      waiver,
      hostAgreement,
      tasks,
      taskIndex,
      currentTask,
      signatures,
      returning,
      skippedKeys,
      uncoveredMinors,
      submitError,
      isSubmitting,
      queuedOffline,
    },
    actions: {
      setStep,
      setLastName,
      setSearchError,
      handleSearch,
      handleSelectBooking,
      handleConfirmDetails,
      handleConsent,
      handleDeclineConsent,
      handleAddVehicle,
      handleVehicleChange,
      handleRemoveVehicle,
      beginSigning,
      submitSignature,
      skipTask,
      lookupCoverage,
      submitReturning,
      addAnotherSigner,
      handleSubmit,
      handleStartOver,
    },
  };
}
