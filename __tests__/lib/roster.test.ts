import type { Booking } from '@/api';
import { buildPrior, buildRoster } from '@/lib/roster';
import { buildAdultTasks, buildMinors, guardianTask } from '@/lib/signers';

type GuestInput = Partial<Booking['guests'][number]> & { id: string; first_name: string };

function booking(guests: GuestInput[], extra: Partial<Booking> = {}): Booking {
  return {
    id: '1',
    reference_id: 'BK-1',
    property: 'tahoe',
    status: 'confirmed',
    checkin_date: '2026-12-04',
    checkout_date: '2026-12-06',
    guests_count: guests.filter((g) => !g.is_child).length,
    children_count: guests.filter((g) => g.is_child).length,
    checked_in: true,
    booking_mode: 'direct',
    member: null,
    rooms: [],
    guests: guests.map((g) => ({
      last_name: 'Berg',
      is_primary: false,
      is_child: false,
      ...g,
    })),
    check_ins: [],
    ...extra,
  } as Booking;
}

const AT = '2026-12-04T18:30:00.000Z';
const signed = { status: 'signed', at: AT } as const;
const pending = { status: 'pending', at: null } as const;

function rosterFor(b: Booking, includeMember = true) {
  const adultTasks = buildAdultTasks(b);
  const minors = buildMinors(b);
  const tasks = minors.length > 0 ? [...adultTasks, guardianTask(1)] : adultTasks;
  const prior = buildPrior(b, tasks, { includeMember });
  return buildRoster({ tasks, minors, signatures: [], returning: [], prior });
}

describe('buildPrior', () => {
  it('maps each guest status onto their signing task', () => {
    const b = booking([
      { id: 'g1', first_name: 'Anna', is_primary: true, waiver: signed },
      { id: 'g2', first_name: 'Lars', waiver: { status: 'on_file', at: AT } },
      { id: 'g3', first_name: 'Maja', waiver: pending },
    ]);
    const prior = buildPrior(b, buildAdultTasks(b), { includeMember: true });
    expect(prior.adults).toEqual({
      member: { status: 'signed', name: null },
      'adult-g2': { status: 'on_file', name: null },
    });
  });

  it('leaves the member out on a first check-in', () => {
    const b = booking([{ id: 'g1', first_name: 'Anna', is_primary: true, waiver: signed }]);
    const prior = buildPrior(b, buildAdultTasks(b), { includeMember: false });
    expect(prior.adults).toEqual({});
  });

  it('lists children a guardian already signed for', () => {
    const b = booking([
      { id: 'g1', first_name: 'Anna', is_primary: true },
      { id: 'g4', first_name: 'Mia', is_child: true, waiver: { status: 'covered', at: AT } },
      { id: 'g5', first_name: 'Otto', is_child: true, waiver: pending },
    ]);
    expect(buildPrior(b, buildAdultTasks(b), { includeMember: true }).coveredChildren).toEqual([
      'child-g4',
    ]);
  });

  it('puts extra signers into unnamed guest slots, in order', () => {
    const b = booking([{ id: 'g1', first_name: 'Anna', is_primary: true, waiver: signed }], {
      guests_count: 3,
      extra_signers: [
        { full_name: 'Sven Holm', role: 'adult_guest', status: 'signed', at: AT },
        { full_name: 'Eva Lind', role: 'adult_guest', status: 'on_file', at: AT },
      ],
    });
    const prior = buildPrior(b, buildAdultTasks(b), { includeMember: true });
    expect(prior.adults['adult-extra-1']).toEqual({ status: 'signed', name: 'Sven Holm' });
    expect(prior.adults['adult-extra-2']).toEqual({ status: 'on_file', name: 'Eva Lind' });
  });

  it('copes with servers that send no waiver data', () => {
    const b = booking([{ id: 'g1', first_name: 'Anna', is_primary: true }]);
    expect(buildPrior(b, buildAdultTasks(b), { includeMember: true })).toEqual({
      adults: {},
      coveredChildren: [],
    });
  });
});

describe('buildRoster with a prior record', () => {
  it('counts people already on record as done, and keeps the rest waiting', () => {
    const roster = rosterFor(
      booking([
        { id: 'g1', first_name: 'Anna', is_primary: true, waiver: signed },
        { id: 'g2', first_name: 'Lars', waiver: pending },
        { id: 'g4', first_name: 'Mia', is_child: true, waiver: pending },
      ])
    );
    expect(roster.adults.map((a) => [a.name, a.done, a.earlier])).toEqual([
      ['Anna Berg', true, true],
      ['Lars Berg', false, false],
    ]);
    expect(roster.waiting).toBe(2);
    expect(roster.nextName).toBe('Lars Berg');
    expect(roster.memberDone).toBe(true);
  });

  it('is all done when everyone and every child is already on record', () => {
    const roster = rosterFor(
      booking([
        { id: 'g1', first_name: 'Anna', is_primary: true, waiver: signed },
        { id: 'g4', first_name: 'Mia', is_child: true, waiver: { status: 'covered', at: AT } },
      ])
    );
    expect(roster.allDone).toBe(true);
    expect(roster.children[0]).toMatchObject({ covered: true, coveredBy: null });
  });
});
