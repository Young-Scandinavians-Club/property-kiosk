import type { Booking } from '@/api';
import {
  buildAdultTasks,
  buildMinors,
  isFullName,
  lateGuestTask,
  validateReturning,
  validateSignInput,
} from '@/lib/signers';
import type { SignInput } from '@/lib/signers';

const base: Booking = {
  id: '1',
  reference_id: 'BK-1',
  property: 'tahoe',
  status: 'complete',
  checkin_date: '2026-12-01',
  checkout_date: '2026-12-04',
  guests_count: 1,
  children_count: 0,
  checked_in: false,
  booking_mode: 'room',
  member: { id: 'm', first_name: 'Jane', last_name: 'Member', most_connected_country: null },
  rooms: [],
  guests: [
    { id: 'g1', first_name: 'Jane', last_name: 'Member', is_primary: true, is_child: false },
  ],
  check_ins: [],
};

const ink = ['M0 0 L1 1 L2 2 L3 3 L4 4 L5 5 L6 6'];
const input = (o: Partial<SignInput> = {}): SignInput => ({
  role: 'member',
  fullName: 'Jane Member',
  email: '',
  phone: '',
  wantsCopy: false,
  strokes: ink,
  width: 300,
  height: 180,
  minors: [],
  consentElectronic: true,
  releaseAcknowledged: true,
  hostAgreementAcknowledged: false,
  ...o,
});

describe('buildAdultTasks', () => {
  it('member only for a one-adult booking, and the member can never skip', () => {
    const tasks = buildAdultTasks(base);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({
      role: 'member',
      canSkip: false,
      suggestedName: 'Jane Member',
    });
  });

  it('gives every other adult their own task (named or padded to guests_count)', () => {
    const tasks = buildAdultTasks({
      ...base,
      guests_count: 3,
      guests: [
        ...base.guests,
        { id: 'g2', first_name: 'Sam', last_name: 'G', is_primary: false, is_child: false },
      ],
    });
    expect(tasks.map((t) => [t.role, t.suggestedName])).toEqual([
      ['member', 'Jane Member'],
      ['adult_guest', 'Sam G'],
      ['adult_guest', ''],
    ]);
    expect(tasks.slice(1).every((t) => t.canSkip)).toBe(true);
  });

  it('does not treat children as adults', () => {
    const tasks = buildAdultTasks({
      ...base,
      children_count: 1,
      guests: [
        ...base.guests,
        { id: 'c1', first_name: 'Kid', last_name: 'M', is_primary: false, is_child: true },
      ],
    });
    expect(tasks).toHaveLength(1);
  });
});

describe('buildMinors', () => {
  it('lists named children and pads to children_count with blanks', () => {
    const minors = buildMinors({
      ...base,
      children_count: 2,
      guests: [
        ...base.guests,
        { id: 'c1', first_name: 'Kid', last_name: 'M', is_primary: false, is_child: true },
      ],
    });
    expect(minors).toEqual([
      { key: 'child-c1', first_name: 'Kid', last_name: 'M' },
      { key: 'child-extra-2', first_name: '', last_name: '' },
    ]);
  });
});

describe('validateSignInput', () => {
  it('accepts a complete member signature without contact details', () => {
    expect(validateSignInput(input())).toBeNull();
  });

  it('needs two name parts', () => {
    expect(isFullName('Jane')).toBe(false);
    expect(isFullName(' Jane  Member ')).toBe(true);
    expect(validateSignInput(input({ fullName: 'Jane' }))).toMatch(/full name/);
  });

  it('requires explicit consent and release acknowledgment', () => {
    expect(validateSignInput(input({ consentElectronic: false }))).toMatch(/electronically/);
    expect(validateSignInput(input({ releaseAcknowledged: false }))).toMatch(/release/);
  });

  it('requires real ink', () => {
    expect(validateSignInput(input({ strokes: [] }))).toMatch(/sign in the box/);
  });

  it('requires contact info for guests but not members', () => {
    expect(validateSignInput(input({ role: 'adult_guest' }))).toMatch(/email or phone/);
    expect(validateSignInput(input({ role: 'adult_guest', phone: '555' }))).toBeNull();
  });

  it('guardians must list named minors', () => {
    const g = { role: 'parent_guardian' as const, phone: '555' };
    expect(validateSignInput(input({ ...g }))).toMatch(/at least one child/);
    expect(
      validateSignInput(input({ ...g, minors: [{ key: 'k', first_name: 'A', last_name: ' ' }] }))
    ).toMatch(/first and last name/);
    expect(
      validateSignInput(input({ ...g, minors: [{ key: 'k', first_name: 'A', last_name: 'B' }] }))
    ).toBeNull();
  });
});

describe('host agreement and returning adults', () => {
  it('requires the member to accept the host agreement only when asked', () => {
    expect(validateSignInput(input())).toBeNull();
    expect(validateSignInput(input(), { requireHostAgreement: true })).toMatch(
      /host responsibility/
    );
    expect(
      validateSignInput(input({ hostAgreementAcknowledged: true }), { requireHostAgreement: true })
    ).toBeNull();
    // Guests never sign it.
    expect(
      validateSignInput(input({ role: 'adult_guest', phone: '555' }), {
        requireHostAgreement: true,
      })
    ).toBeNull();
  });

  const form = { fullName: 'Sam Smith', email: '', phone: '', hostAgreementAcknowledged: false };

  it('validates a returning guest needs name plus the contact they signed with', () => {
    expect(validateReturning('adult_guest', { ...form, fullName: 'Sam' })).toMatch(/full name/);
    expect(validateReturning('adult_guest', form)).toMatch(/email or phone/);
    expect(validateReturning('adult_guest', { ...form, email: 'bad' })).toMatch(/email/);
    expect(validateReturning('adult_guest', { ...form, phone: '555' })).toBeNull();
  });

  it('a returning member needs the host agreement on a first check-in', () => {
    expect(validateReturning('member', form, { requireHostAgreement: true })).toMatch(/host/);
    expect(
      validateReturning(
        'member',
        { ...form, hostAgreementAcknowledged: true },
        { requireHostAgreement: true }
      )
    ).toBeNull();
  });

  it('children are never "returning"', () => {
    expect(validateReturning('parent_guardian', form)).toMatch(/parent or guardian/);
  });
});

describe('lateGuestTask', () => {
  it('lets the person choose adult guest vs parent/guardian and cannot be skipped', () => {
    expect(lateGuestTask(2)).toMatchObject({
      key: 'late-2',
      allowRoleChoice: true,
      canSkip: false,
    });
  });
});
