import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook } from '@testing-library/react-native/pure';

import { useCheckIn } from '@/hooks/useCheckIn';
import { listQueue } from '@/lib/checkInQueue';
import { sha256Hex } from '@/lib/sha256';
import type { ReturningInputForm, SignInput } from '@/lib/signers';

const mockBookingsLookup = jest.fn();
const mockCheckIn = jest.fn();
const mockAddSignatures = jest.fn();
const mockWaiverLookup = jest.fn();

jest.mock('@/api', () => ({
  api: {
    bookingsLookup: (...args: unknown[]) => mockBookingsLookup(...args),
    checkIn: (...args: unknown[]) => mockCheckIn(...args),
    addSignatures: (...args: unknown[]) => mockAddSignatures(...args),
    waiverLookup: (...args: unknown[]) => mockWaiverLookup(...args),
  },
}));

jest.mock('@/lib/deviceId', () => ({
  getKioskDeviceId: () => Promise.resolve('kiosk-test'),
}));

const mockBooking = {
  id: '1',
  reference_id: 'BK-ABC123',
  property: 'tahoe' as const,
  status: 'confirmed',
  checkin_date: '2025-03-20',
  checkout_date: '2025-03-22',
  guests_count: 1,
  children_count: 0,
  checked_in: false,
  booking_mode: 'direct',
  member: {
    id: 'm1',
    first_name: 'Jane',
    last_name: 'Smith',
    most_connected_country: 'SE',
  },
  rooms: [{ id: 'r1', name: 'Cabin A' }],
  guests: [
    {
      id: 'g1',
      first_name: 'Jane',
      last_name: 'Smith',
      is_primary: true,
      is_child: false,
    },
  ],
  check_ins: [],
};

/** Jane (member) + Sam (adult guest) + Kid (child). */
const familyBooking = {
  ...mockBooking,
  guests_count: 2,
  children_count: 1,
  guests: [
    ...mockBooking.guests,
    { id: 'g2', first_name: 'Sam', last_name: 'Smith', is_primary: false, is_child: false },
    { id: 'g3', first_name: 'Kid', last_name: 'Smith', is_primary: false, is_child: true },
  ],
};

const INK = ['M0 0 L1 1 L2 2 L3 3 L4 4 L5 5 L6 6'];

function signInput(overrides: Partial<SignInput> = {}): SignInput {
  return {
    role: 'member',
    fullName: 'Jane Smith',
    email: '',
    phone: '',
    wantsCopy: false,
    strokes: INK,
    width: 300,
    height: 180,
    minors: [],
    consentElectronic: true,
    releaseAcknowledged: true,
    hostAgreementAcknowledged: true,
    ...overrides,
  };
}

type Hook = ReturnType<typeof renderHook<ReturnType<typeof useCheckIn>, unknown>>['result'];

async function reachConsent(result: Hook, booking: typeof mockBooking = mockBooking) {
  mockBookingsLookup.mockResolvedValue({ data: [booking] });
  act(() => {
    result.current.actions.setLastName('Smith');
  });
  await act(async () => {
    await result.current.actions.handleSearch();
  });
  act(() => {
    result.current.actions.handleSelectBooking(booking);
  });
  act(() => {
    result.current.actions.handleConfirmDetails();
  });
}

async function reachSigning(result: Hook, booking: typeof mockBooking = mockBooking) {
  await reachConsent(result, booking);
  act(() => {
    result.current.actions.handleConsent();
  });
  if (result.current.state.step === 'vehicles') {
    act(() => {
      result.current.actions.beginSigning();
    });
  }
}

function sign(result: Hook, overrides: Partial<SignInput> = {}): string | null {
  let error: string | null = null;
  act(() => {
    error = result.current.actions.submitSignature(signInput(overrides));
  });
  return error;
}

describe('useCheckIn', () => {
  beforeEach(async () => {
    mockBookingsLookup.mockReset();
    mockCheckIn.mockReset();
    mockAddSignatures.mockReset();
    mockWaiverLookup.mockReset();
    await AsyncStorage.clear();
  });

  describe('initial state', () => {
    it('starts on search step with empty form', () => {
      const { result } = renderHook(() => useCheckIn());

      expect(result.current.state.step).toBe('search');
      expect(result.current.state.mode).toBe('check_in');
      expect(result.current.state.lastName).toBe('');
      expect(result.current.state.searchError).toBeNull();
      expect(result.current.state.isSearching).toBe(false);
      expect(result.current.state.bookings).toEqual([]);
      expect(result.current.state.selectedBooking).toBeNull();
      expect(result.current.state.vehicles).toEqual([{ type: '', color: '', make: '' }]);
      expect(result.current.state.signatures).toEqual([]);
      expect(result.current.state.submitError).toBeNull();
      expect(result.current.state.isSubmitting).toBe(false);
      expect(result.current.state.queuedOffline).toBe(false);
    });
  });

  describe('handleSearch', () => {
    it('sets error when lastName is empty', async () => {
      const { result } = renderHook(() => useCheckIn());

      await act(async () => {
        await result.current.actions.handleSearch();
      });

      expect(result.current.state.searchError).toBe('Please enter your last name.');
      expect(mockBookingsLookup).not.toHaveBeenCalled();
    });

    it('moves to results when bookings are found', async () => {
      mockBookingsLookup.mockResolvedValue({ data: [mockBooking] });
      const { result } = renderHook(() => useCheckIn());

      act(() => {
        result.current.actions.setLastName('  Smith ');
      });
      await act(async () => {
        await result.current.actions.handleSearch();
      });

      expect(mockBookingsLookup).toHaveBeenCalledWith({ last_name: 'Smith' });
      expect(result.current.state.step).toBe('results');
      expect(result.current.state.bookings).toHaveLength(1);
    });

    it('keeps already checked-in stays so late arrivals can sign in', async () => {
      mockBookingsLookup.mockResolvedValue({
        data: [{ ...mockBooking, checked_in: true }],
      });
      const { result } = renderHook(() => useCheckIn());

      act(() => {
        result.current.actions.setLastName('Smith');
      });
      await act(async () => {
        await result.current.actions.handleSearch();
      });

      expect(result.current.state.step).toBe('results');
      expect(result.current.state.bookings[0]?.checked_in).toBe(true);
    });

    it('shows an error when nothing is found', async () => {
      mockBookingsLookup.mockResolvedValue({ data: [] });
      const { result } = renderHook(() => useCheckIn());

      act(() => {
        result.current.actions.setLastName('Nobody');
      });
      await act(async () => {
        await result.current.actions.handleSearch();
      });

      expect(result.current.state.searchError).toBe('No reservations found for that name.');
      expect(result.current.state.step).toBe('search');
    });

    it('shows the API error message on failure', async () => {
      mockBookingsLookup.mockRejectedValue(new Error('Network error'));
      const { result } = renderHook(() => useCheckIn());

      act(() => {
        result.current.actions.setLastName('Smith');
      });
      await act(async () => {
        await result.current.actions.handleSearch();
      });

      expect(result.current.state.searchError).toBe('Network error');
    });
  });

  describe('selecting a booking and consent', () => {
    it('selecting a fresh booking starts a normal check-in', async () => {
      const { result } = renderHook(() => useCheckIn());
      await reachConsent(result);

      expect(result.current.state.mode).toBe('check_in');
      expect(result.current.state.step).toBe('consent');
      expect(result.current.state.selectedBooking).toEqual(mockBooking);
    });

    it('selecting an already checked-in booking starts the late-arrival flow', async () => {
      const { result } = renderHook(() => useCheckIn());
      await reachConsent(result, { ...mockBooking, checked_in: true });

      expect(result.current.state.mode).toBe('late_guest');
    });

    it('declining electronic signing sends people to the paper book', async () => {
      const { result } = renderHook(() => useCheckIn());
      await reachConsent(result);

      act(() => {
        result.current.actions.handleDeclineConsent();
      });

      expect(result.current.state.step).toBe('paper');
      expect(mockCheckIn).not.toHaveBeenCalled();
    });

    it('consenting moves on to vehicles for a first check-in', async () => {
      const { result } = renderHook(() => useCheckIn());
      await reachConsent(result);

      act(() => {
        result.current.actions.handleConsent();
      });

      expect(result.current.state.step).toBe('vehicles');
    });

    it('consenting goes straight to signing for a late arrival', async () => {
      const { result } = renderHook(() => useCheckIn());
      await reachConsent(result, { ...mockBooking, checked_in: true });

      act(() => {
        result.current.actions.handleConsent();
      });

      expect(result.current.state.step).toBe('sign');
      expect(result.current.state.currentTask?.allowRoleChoice).toBe(true);
    });
  });

  describe('vehicles', () => {
    it('adds, edits and removes vehicles', () => {
      const { result } = renderHook(() => useCheckIn());

      act(() => {
        result.current.actions.handleAddVehicle();
      });
      expect(result.current.state.vehicles).toHaveLength(2);

      act(() => {
        result.current.actions.handleVehicleChange(0, 'type', 'Sedan');
      });
      act(() => {
        result.current.actions.handleVehicleChange(0, 'color', 'Blue');
      });
      act(() => {
        result.current.actions.handleVehicleChange(0, 'make', 'Subaru Outback');
      });
      expect(result.current.state.vehicles[0]).toEqual({
        type: 'Sedan',
        color: 'Blue',
        make: 'Subaru Outback',
      });

      act(() => {
        result.current.actions.handleRemoveVehicle(1);
      });
      expect(result.current.state.vehicles).toHaveLength(1);
    });

    it('does not remove the only vehicle', () => {
      const { result } = renderHook(() => useCheckIn());
      act(() => {
        result.current.actions.handleRemoveVehicle(0);
      });
      expect(result.current.state.vehicles).toHaveLength(1);
    });
  });

  describe('beginSigning', () => {
    it('freezes the waiver (text + SHA-256) and lists the member first', async () => {
      const { result } = renderHook(() => useCheckIn());
      await reachSigning(result);

      const { waiver, tasks, step } = result.current.state;
      expect(step).toBe('sign');
      expect(waiver).not.toBeNull();
      expect(waiver!.sha256).toBe(sha256Hex(waiver!.text));
      expect(tasks.map((t) => t.role)).toEqual(['member']);
      expect(tasks[0]?.canSkip).toBe(false);
    });

    it('asks every adult guest to sign for themselves and adds a guardian block for children', async () => {
      const { result } = renderHook(() => useCheckIn());
      await reachSigning(result, familyBooking);

      expect(result.current.state.tasks.map((t) => t.role)).toEqual([
        'member',
        'adult_guest',
        'parent_guardian',
      ]);
      expect(result.current.state.tasks[1]?.suggestedName).toBe('Sam Smith');
    });

    it('uses the injected waiver builder', async () => {
      const getWaiver = jest.fn(() => ({
        version: 'v-test',
        sections: [],
        text: 'hello',
        sha256: sha256Hex('hello'),
      }));
      const { result } = renderHook(() => useCheckIn({ getWaiver }));
      await reachSigning(result);

      expect(getWaiver).toHaveBeenCalledTimes(1);
      expect(result.current.state.waiver?.version).toBe('v-test');
    });
  });

  describe('submitSignature', () => {
    it('rejects incomplete signatures with a helpful message', async () => {
      const { result } = renderHook(() => useCheckIn());
      await reachSigning(result);

      expect(sign(result, { consentElectronic: false })).toMatch(/sign electronically/);
      expect(sign(result, { releaseAcknowledged: false })).toMatch(/rules and release/);
      expect(sign(result, { fullName: 'Jane' })).toMatch(/full name/);
      expect(sign(result, { strokes: [] })).toMatch(/sign in the box/);
      expect(sign(result, { strokes: ['M0 0 l0.1 0'] })).toMatch(/sign in the box/);
      expect(sign(result, { hostAgreementAcknowledged: false })).toMatch(/host responsibility/);
      expect(sign(result, { email: 'nope' })).toMatch(/email/);
      expect(sign(result, { wantsCopy: true })).toMatch(/Enter your email/);
      expect(result.current.state.signatures).toHaveLength(0);
      expect(result.current.state.taskIndex).toBe(0);
    });

    it('records the signature, advances, and shows the review when done', async () => {
      const { result } = renderHook(() => useCheckIn());
      await reachSigning(result);

      expect(sign(result, { email: 'jane@example.com', wantsCopy: true })).toBeNull();

      const [sig] = result.current.state.signatures;
      expect(sig?.role).toBe('member');
      expect(sig?.fullName).toBe('Jane Smith');
      expect(sig?.receiptEmail).toBe('jane@example.com');
      expect(new Date(sig!.signedAt).toISOString()).toBe(sig!.signedAt);
      expect(result.current.state.currentTask).toBeNull();
    });

    it('requires a way to reach adult guests (email or phone)', async () => {
      const { result } = renderHook(() => useCheckIn());
      await reachSigning(result, familyBooking);
      sign(result);

      expect(sign(result, { fullName: 'Sam Smith' })).toMatch(/email or phone/);
      expect(sign(result, { fullName: 'Sam Smith', phone: '530-555-0100' })).toBeNull();
      expect(result.current.state.signatures[1]?.role).toBe('adult_guest');
    });

    it('a guardian must name each child they sign for', async () => {
      const { result } = renderHook(() => useCheckIn());
      await reachSigning(result, familyBooking);
      sign(result);
      act(() => {
        result.current.actions.skipTask();
      });

      const guardian: Partial<SignInput> = {
        role: 'parent_guardian',
        fullName: 'Pat Parent',
        phone: '530-555-0101',
      };
      expect(sign(result, { ...guardian, minors: [] })).toMatch(/at least one child/);
      expect(
        sign(result, {
          ...guardian,
          minors: [{ key: 'child-g3', first_name: 'Kid', last_name: '' }],
        })
      ).toMatch(/first and last name/);
      expect(
        sign(result, {
          ...guardian,
          minors: [{ key: 'child-g3', first_name: 'Kid', last_name: 'Smith' }],
        })
      ).toBeNull();

      const last = result.current.state.signatures.at(-1);
      expect(last?.role).toBe('parent_guardian');
      expect(last?.minors).toEqual([{ key: 'child-g3', first_name: 'Kid', last_name: 'Smith' }]);
    });

    it('adds another guardian block while children remain uncovered', async () => {
      const twoKids = {
        ...mockBooking,
        children_count: 2,
        guests: [
          ...mockBooking.guests,
          { id: 'c1', first_name: 'A', last_name: 'Kid', is_primary: false, is_child: true },
          { id: 'c2', first_name: 'B', last_name: 'Kid', is_primary: false, is_child: true },
        ],
      };
      const { result } = renderHook(() => useCheckIn());
      await reachSigning(result, twoKids);
      sign(result);

      expect(
        sign(result, {
          role: 'parent_guardian',
          fullName: 'Pat Parent',
          phone: '530-555-0101',
          minors: [{ key: 'child-c1', first_name: 'A', last_name: 'Kid' }],
        })
      ).toBeNull();

      expect(result.current.state.currentTask?.role).toBe('parent_guardian');
      expect(result.current.state.uncoveredMinors.map((m) => m.key)).toEqual(['child-c2']);
    });
  });

  describe('skipTask', () => {
    it('never lets the member skip', async () => {
      const { result } = renderHook(() => useCheckIn());
      await reachSigning(result);

      act(() => {
        result.current.actions.skipTask();
      });

      expect(result.current.state.taskIndex).toBe(0);
      expect(result.current.state.skippedKeys).toEqual([]);
    });

    it('lets guests who have not arrived yet sign later', async () => {
      const { result } = renderHook(() => useCheckIn());
      await reachSigning(result, familyBooking);
      sign(result);

      act(() => {
        result.current.actions.skipTask();
      });

      expect(result.current.state.skippedKeys).toEqual(['adult-g2']);
      expect(result.current.state.currentTask?.role).toBe('parent_guardian');
    });
  });

  describe('handleSubmit', () => {
    it('refuses to submit when nobody has signed', async () => {
      const { result } = renderHook(() => useCheckIn());
      await reachSigning(result);

      await act(async () => {
        await result.current.actions.handleSubmit();
      });

      expect(result.current.state.submitError).toBe('At least one person needs to sign.');
      expect(mockCheckIn).not.toHaveBeenCalled();
    });

    it('submits signatures, waiver hash, idempotency key and vehicles, then succeeds', async () => {
      mockCheckIn.mockResolvedValue({ data: { id: 'ci1' } });
      const { result } = renderHook(() => useCheckIn());
      await reachConsent(result);
      act(() => {
        result.current.actions.handleConsent();
      });
      act(() => {
        result.current.actions.handleVehicleChange(0, 'type', 'Sedan');
      });
      act(() => {
        result.current.actions.handleVehicleChange(0, 'color', 'Blue');
      });
      act(() => {
        result.current.actions.beginSigning();
      });
      sign(result, { email: 'jane@example.com', wantsCopy: true });

      await act(async () => {
        await result.current.actions.handleSubmit();
      });

      expect(mockCheckIn).toHaveBeenCalledTimes(1);
      const body = mockCheckIn.mock.calls[0]![0];
      expect(body).toMatchObject({
        property: 'tahoe',
        booking_ids: ['BK-ABC123'],
        rules_agreed: true,
        kiosk_device_id: 'kiosk-test',
        vehicles: [{ type: 'Sedan', color: 'Blue' }],
      });
      expect(body.host_agreement.sha256).toBe(sha256Hex(body.host_agreement.text));
      expect(body.host_agreement.text).toMatch(/Host Responsibility Agreement/);
      expect(body.client_check_in_id.length).toBeGreaterThanOrEqual(8);
      expect(body.waiver.sha256).toBe(sha256Hex(body.waiver.text));
      expect(body.signatures).toHaveLength(1);
      expect(body.signatures[0]).toMatchObject({
        role: 'member',
        full_name: 'Jane Smith',
        email: 'jane@example.com',
        receipt_email: 'jane@example.com',
        signature_strokes: INK,
        signature_width: 300,
        signature_height: 180,
        minors: [],
        consent_electronic: true,
        liability_release_acknowledged: true,
        host_agreement_acknowledged: true,
        kiosk_device_id: 'kiosk-test',
      });
      expect(body.signatures[0].client_signature_id.length).toBeGreaterThanOrEqual(8);
      expect(result.current.state.step).toBe('success');
      expect(result.current.state.queuedOffline).toBe(false);
      expect(await listQueue()).toEqual([]);
    });

    it('shows a permanent API rejection and does not queue it', async () => {
      const { ApiClientError } = jest.requireActual('@/api/client');
      mockCheckIn.mockRejectedValue(new ApiClientError('booking is already checked in', 422));
      const { result } = renderHook(() => useCheckIn());
      await reachSigning(result);
      sign(result);

      await act(async () => {
        await result.current.actions.handleSubmit();
      });

      expect(result.current.state.submitError).toBe('booking is already checked in');
      expect(result.current.state.step).toBe('sign');
      expect(await listQueue()).toEqual([]);
    });

    it('saves the signed record on the tablet when offline and shows success', async () => {
      mockCheckIn.mockRejectedValue(new TypeError('Network request failed'));
      const { result } = renderHook(() => useCheckIn());
      await reachSigning(result);
      sign(result);

      await act(async () => {
        await result.current.actions.handleSubmit();
      });

      expect(result.current.state.step).toBe('success');
      expect(result.current.state.queuedOffline).toBe(true);

      const queue = await listQueue();
      expect(queue).toHaveLength(1);
      expect(queue[0]?.kind).toBe('check_in');
      // The device-clock signing time travels with the queued record.
      expect(queue[0]!.payload.signatures[0]!.signed_at).toBe(
        result.current.state.signatures[0]!.signedAt
      );
    });

    it('queues on transient server errors (5xx)', async () => {
      const { ApiClientError } = jest.requireActual('@/api/client');
      mockCheckIn.mockRejectedValue(new ApiClientError('bad gateway', 502));
      const { result } = renderHook(() => useCheckIn());
      await reachSigning(result);
      sign(result);

      await act(async () => {
        await result.current.actions.handleSubmit();
      });

      expect(result.current.state.queuedOffline).toBe(true);
    });

    it('reuses the same idempotency key when a failed submit is retried', async () => {
      const { ApiClientError } = jest.requireActual('@/api/client');
      mockCheckIn.mockRejectedValueOnce(new ApiClientError('nope', 422));
      mockCheckIn.mockResolvedValueOnce({ data: { id: 'ci1' } });
      const { result } = renderHook(() => useCheckIn());
      await reachSigning(result);
      sign(result);

      await act(async () => {
        await result.current.actions.handleSubmit();
      });
      await act(async () => {
        await result.current.actions.handleSubmit();
      });

      const [first, second] = mockCheckIn.mock.calls.map((c) => c[0]);
      expect(first.client_check_in_id).toBe(second.client_check_in_id);
      expect(first.signatures[0].client_signature_id).toBe(
        second.signatures[0].client_signature_id
      );
    });

    it('late arrivals are added with addSignatures, not a new check-in', async () => {
      mockAddSignatures.mockResolvedValue({ data: { id: 'ci1' } });
      const { result } = renderHook(() => useCheckIn());
      await reachSigning(result, { ...mockBooking, checked_in: true });

      expect(
        sign(result, { role: 'adult_guest', fullName: 'Late Guest', phone: '530-555-0102' })
      ).toBeNull();
      act(() => {
        result.current.actions.addAnotherSigner();
      });
      expect(result.current.state.currentTask?.allowRoleChoice).toBe(true);
      expect(
        sign(result, { role: 'adult_guest', fullName: 'Other Guest', email: 'o@example.com' })
      ).toBeNull();

      await act(async () => {
        await result.current.actions.handleSubmit();
      });

      expect(mockCheckIn).not.toHaveBeenCalled();
      expect(mockAddSignatures).toHaveBeenCalledTimes(1);
      const body = mockAddSignatures.mock.calls[0]![0];
      expect(body.booking_id).toBe('BK-ABC123');
      expect(body).not.toHaveProperty('host_agreement');
      expect(body.signatures.map((s: { full_name: string }) => s.full_name)).toEqual([
        'Late Guest',
        'Other Guest',
      ]);
      expect(result.current.state.step).toBe('success');
    });
  });

  describe('returning visitors', () => {
    const valid = {
      data: {
        valid: true,
        signed_at: '2026-06-01T12:00:00Z',
        waiver_version: '2026-12-03.2',
        expires_at: '2099-06-01T12:00:00Z',
      },
    };
    const form = (o: Partial<ReturningInputForm> = {}): ReturningInputForm => ({
      fullName: 'Jane Smith',
      email: '',
      phone: '',
      hostAgreementAcknowledged: true,
      ...o,
    });

    it('looks the member up through the booking, using the frozen waiver hash', async () => {
      mockWaiverLookup.mockResolvedValue(valid);
      const { result } = renderHook(() => useCheckIn());
      await reachSigning(result);

      let outcome: unknown;
      await act(async () => {
        outcome = await result.current.actions.lookupCoverage(result.current.state.tasks[0]!, {
          fullName: 'Jane Smith',
          email: '',
          phone: '',
        });
      });

      expect(mockWaiverLookup).toHaveBeenCalledWith({
        waiver_sha256: result.current.state.waiver!.sha256,
        role: 'member',
        booking_id: 'BK-ABC123',
        property: 'tahoe',
      });
      expect(outcome).toEqual({
        status: 'valid',
        waiverVersion: '2026-12-03.2',
        signedAt: '2026-06-01T12:00:00Z',
        expiresAt: '2099-06-01T12:00:00Z',
      });
    });

    it('looks guests up by name plus the contact they typed', async () => {
      mockWaiverLookup.mockResolvedValue({ data: { valid: false, reason: 'outdated' } });
      const { result } = renderHook(() => useCheckIn());
      await reachSigning(result, familyBooking);

      let outcome: unknown;
      await act(async () => {
        outcome = await result.current.actions.lookupCoverage(result.current.state.tasks[1]!, {
          fullName: ' Sam Smith ',
          email: 'sam@example.com',
          phone: '',
        });
      });

      expect(mockWaiverLookup).toHaveBeenCalledWith(
        expect.objectContaining({
          role: 'adult_guest',
          full_name: 'Sam Smith',
          email: 'sam@example.com',
        })
      );
      expect(mockWaiverLookup.mock.calls[0]![0]).not.toHaveProperty('phone');
      expect(outcome).toEqual({ status: 'invalid', reason: 'outdated' });
    });

    it('never assumes coverage when the lookup fails', async () => {
      mockWaiverLookup.mockRejectedValue(new TypeError('Network request failed'));
      const { result } = renderHook(() => useCheckIn());
      await reachSigning(result);

      let outcome: unknown;
      await act(async () => {
        outcome = await result.current.actions.lookupCoverage(result.current.state.tasks[0]!, {
          fullName: 'Jane Smith',
          email: '',
          phone: '',
        });
      });

      expect(outcome).toEqual({ status: 'unavailable' });
    });

    it('does not look up guardians: children are covered by a signature every visit', async () => {
      const { result } = renderHook(() => useCheckIn());
      await reachSigning(result, familyBooking);

      let outcome: unknown;
      await act(async () => {
        outcome = await result.current.actions.lookupCoverage(result.current.state.tasks[2]!, {
          fullName: 'Pat Parent',
          email: 'p@example.com',
          phone: '',
        });
      });

      expect(mockWaiverLookup).not.toHaveBeenCalled();
      expect(outcome).toEqual({ status: 'invalid', reason: 'none' });
    });

    it('a returning member must accept the host agreement; a guest needs contact info', async () => {
      const { result } = renderHook(() => useCheckIn());
      await reachSigning(result, familyBooking);
      const outcome = {
        status: 'valid' as const,
        waiverVersion: 'v',
        signedAt: '2026-06-01T12:00:00Z',
        expiresAt: '2099-06-01T12:00:00Z',
      };

      let error: string | null = null;
      act(() => {
        error = result.current.actions.submitReturning(
          form({ hostAgreementAcknowledged: false }),
          outcome
        );
      });
      expect(error).toMatch(/host responsibility/);

      act(() => {
        error = result.current.actions.submitReturning(form(), outcome);
      });
      expect(error).toBeNull();
      expect(result.current.state.returning[0]).toMatchObject({
        role: 'member',
        fullName: 'Jane Smith',
        hostAgreementAcknowledged: true,
        waiverVersion: 'v',
      });

      act(() => {
        error = result.current.actions.submitReturning(form({ fullName: 'Sam Smith' }), outcome);
      });
      expect(error).toMatch(/email or phone/);
      act(() => {
        error = result.current.actions.submitReturning(
          form({ fullName: 'Sam Smith', email: 'sam@example.com' }),
          outcome
        );
      });
      expect(error).toBeNull();
      expect(result.current.state.returning[1]?.role).toBe('adult_guest');
    });

    it('refuses a one-tap arrival if the waiver expired before they confirmed', async () => {
      const { result } = renderHook(() => useCheckIn());
      await reachSigning(result);

      let error: string | null = null;
      act(() => {
        error = result.current.actions.submitReturning(form(), {
          status: 'valid',
          waiverVersion: 'v',
          signedAt: '2025-01-01T12:00:00Z',
          expiresAt: new Date(Date.now() - 1000).toISOString(),
        });
      });

      expect(error).toMatch(/expired/);
      expect(result.current.state.returning).toEqual([]);
    });

    it('checks in with a returning member and no new signatures', async () => {
      mockCheckIn.mockResolvedValue({ data: { id: 'ci1' } });
      const { result } = renderHook(() => useCheckIn());
      await reachSigning(result);

      act(() => {
        result.current.actions.submitReturning(form({ email: 'jane@example.com' }), {
          status: 'valid',
          waiverVersion: 'v',
          signedAt: '2026-06-01T12:00:00Z',
          expiresAt: '2099-06-01T12:00:00Z',
        });
      });
      await act(async () => {
        await result.current.actions.handleSubmit();
      });

      const body = mockCheckIn.mock.calls[0]![0];
      expect(body.signatures).toEqual([]);
      expect(body.returning).toEqual([
        expect.objectContaining({
          role: 'member',
          full_name: 'Jane Smith',
          email: 'jane@example.com',
          host_agreement_acknowledged: true,
          kiosk_device_id: 'kiosk-test',
        }),
      ]);
      expect(body.returning[0].client_arrival_id.length).toBeGreaterThanOrEqual(3);
      expect(result.current.state.step).toBe('success');
    });

    it('late arrivals can be confirmed as returning via addSignatures', async () => {
      mockAddSignatures.mockResolvedValue({ data: { id: 'ci1' } });
      const { result } = renderHook(() => useCheckIn());
      await reachSigning(result, { ...mockBooking, checked_in: true });

      act(() => {
        result.current.actions.submitReturning(
          form({ fullName: 'Late Guest', email: 'late@example.com' }),
          {
            status: 'valid',
            waiverVersion: 'v',
            signedAt: '2026-06-01T12:00:00Z',
            expiresAt: '2099-06-01T12:00:00Z',
          }
        );
      });
      await act(async () => {
        await result.current.actions.handleSubmit();
      });

      const body = mockAddSignatures.mock.calls[0]![0];
      expect(body.signatures).toEqual([]);
      expect(body.returning[0]).toMatchObject({ role: 'adult_guest', full_name: 'Late Guest' });
      expect(body.returning[0]).not.toHaveProperty('host_agreement_acknowledged');
    });
  });

  describe('handleStartOver', () => {
    it('wipes everything, including captured signatures', async () => {
      const { result } = renderHook(() => useCheckIn());
      await reachSigning(result);
      sign(result);

      act(() => {
        result.current.actions.handleStartOver();
      });

      expect(result.current.state.step).toBe('search');
      expect(result.current.state.lastName).toBe('');
      expect(result.current.state.bookings).toEqual([]);
      expect(result.current.state.selectedBooking).toBeNull();
      expect(result.current.state.signatures).toEqual([]);
      expect(result.current.state.waiver).toBeNull();
      expect(result.current.state.tasks).toEqual([]);
      expect(result.current.state.vehicles).toHaveLength(1);
      expect(result.current.state.submitError).toBeNull();
    });
  });
});
