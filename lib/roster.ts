import type { Booking } from '@/api';
import type { Minor, SignerRole, SigningTask } from '@/lib/signers';

/**
 * Everyone on the booking and where they stand, derived from the signing state.
 * Pure on purpose: the screen just renders it.
 */

/** A signature captured on screen (only the parts the roster needs). */
interface SignedEntry {
  taskKey: string;
  fullName: string;
  minors: Minor[];
}

/** An adult confirmed against a waiver already on file. */
interface OnFileEntry {
  taskKey: string;
  fullName: string;
  waiverVersion: string;
}

export type PersonStatus =
  /** Signed on this tablet just now. */
  | 'signed'
  /** Has a valid waiver on file; confirmed without re-signing. */
  | 'on_file'
  /** Nothing recorded yet. */
  | 'pending';

export interface RosterAdult {
  taskKey: string;
  name: string;
  role: Extract<SignerRole, 'member' | 'adult_guest'>;
  status: PersonStatus;
  /** True once there is nothing left for this person to do. */
  done: boolean;
  /** The club already has this person on record for this stay (not signed on this tablet just now). */
  earlier: boolean;
}

export interface RosterChild {
  key: string;
  name: string;
  covered: boolean;
  /** Who signed for them, when covered. */
  coveredBy: string | null;
}

export interface Roster {
  adults: RosterAdult[];
  children: RosterChild[];
  /** The parent/guardian signing task to open for children not yet covered. */
  guardianTaskKey: string | null;
  /** The next signing task to offer, and whose it is (for the main button). */
  nextTaskKey: string | null;
  nextName: string | null;
  /** The member who made the booking has signed (or confirmed a waiver on file). */
  memberDone: boolean;
  /** Every adult is done and every child is covered. */
  allDone: boolean;
  /** People (adults, plus uncovered children) who still haven't signed. */
  waiting: number;
}

/** Who the club already has on record for this stay, mapped onto the signing tasks. */
export interface PriorRecord {
  /** Adults already signed or on file, by signing task key. */
  adults: Record<string, { status: 'signed' | 'on_file'; name: string | null }>;
  /** Keys of children already named on a parent/guardian signature. */
  coveredChildren: string[];
}

export const NO_PRIOR: PriorRecord = { adults: {}, coveredChildren: [] };

export interface RosterInput {
  tasks: readonly SigningTask[];
  minors: readonly Minor[];
  signatures: readonly SignedEntry[];
  returning: readonly OnFileEntry[];
  prior?: PriorRecord | undefined;
}

function fullName(m: { first_name: string; last_name: string }): string {
  return `${m.first_name} ${m.last_name}`.trim();
}

/**
 * Map the club's per-guest waiver status onto the signing tasks. Unnamed guest
 * slots (the booking has more guests than names) are filled by signers who
 * matched nobody on the list. `includeMember` is false on a first check-in,
 * where the member always signs or confirms.
 */
export function buildPrior(
  booking: Pick<Booking, 'guests' | 'extra_signers'>,
  tasks: readonly SigningTask[],
  { includeMember }: { includeMember: boolean }
): PriorRecord {
  const adults: PriorRecord['adults'] = {};
  const extras = [...(booking.extra_signers ?? [])];
  const recorded = (w: { status: string } | null | undefined) =>
    w?.status === 'signed' || w?.status === 'on_file' ? w.status : null;
  const takeExtra = (match: (role: string) => boolean) => {
    const i = extras.findIndex((e) => match(e.role));
    return i >= 0 ? extras.splice(i, 1)[0]! : null;
  };

  for (const t of tasks) {
    if (t.role === 'parent_guardian') continue;
    if (t.key === 'member') {
      if (!includeMember) continue;
      const status = recorded(booking.guests.find((g) => g.is_primary)?.waiver);
      if (status) adults[t.key] = { status, name: null };
      else {
        const extra = takeExtra((role) => role === 'member');
        if (extra) adults[t.key] = { status: extra.status, name: extra.full_name };
      }
    } else if (!t.key.startsWith('adult-extra-')) {
      const id = t.key.replace(/^adult-/, '');
      const status = recorded(booking.guests.find((g) => g.id === id)?.waiver);
      if (status) adults[t.key] = { status, name: null };
    }
  }

  for (const t of tasks) {
    if (t.role === 'parent_guardian' || !t.key.startsWith('adult-extra-')) continue;
    const extra = takeExtra(() => true);
    if (extra) adults[t.key] = { status: extra.status, name: extra.full_name };
  }

  const coveredChildren = booking.guests
    .filter((g) => g.is_child && g.waiver?.status === 'covered')
    .map((g) => `child-${g.id}`);

  return { adults, coveredChildren };
}

export function buildRoster({
  tasks,
  minors,
  signatures,
  returning,
  prior = NO_PRIOR,
}: RosterInput): Roster {
  let guestNumber = 0;
  const adults: RosterAdult[] = tasks
    .filter(
      (t): t is SigningTask & { role: 'member' | 'adult_guest' } => t.role !== 'parent_guardian'
    )
    .map((t) => {
      if (t.role === 'adult_guest') guestNumber += 1;
      const sig = signatures.find((s) => s.taskKey === t.key);
      const ret = returning.find((r) => r.taskKey === t.key);
      const before = sig || ret ? undefined : prior.adults[t.key];
      const status: PersonStatus = sig ? 'signed' : ret ? 'on_file' : (before?.status ?? 'pending');
      return {
        taskKey: t.key,
        name:
          sig?.fullName.trim() ||
          ret?.fullName.trim() ||
          before?.name?.trim() ||
          t.suggestedName ||
          (t.role === 'member' ? 'Booking member' : `Adult guest ${guestNumber}`),
        role: t.role,
        status,
        done: status === 'signed' || status === 'on_file',
        earlier: before !== undefined,
      };
    });

  // Children named on the booking, plus any a guardian added while signing.
  const signerOf = (key: string) =>
    signatures.find((s) => s.minors.some((m) => m.key === key))?.fullName.trim() ?? null;
  const children: RosterChild[] = minors.map((m, i) => {
    const coveredBy = signerOf(m.key);
    return {
      key: m.key,
      name: fullName(m) || `Child ${i + 1}`,
      covered: coveredBy !== null || prior.coveredChildren.includes(m.key),
      coveredBy,
    };
  });
  const known = new Set(minors.map((m) => m.key));
  for (const sig of signatures) {
    for (const m of sig.minors) {
      if (known.has(m.key)) continue;
      known.add(m.key);
      children.push({
        key: m.key,
        name: fullName(m),
        covered: true,
        coveredBy: sig.fullName.trim(),
      });
    }
  }

  const uncovered = children.filter((c) => !c.covered).length;
  const guardianTaskKey =
    uncovered > 0
      ? (tasks.find(
          (t) => t.role === 'parent_guardian' && !signatures.some((s) => s.taskKey === t.key)
        )?.key ?? null)
      : null;

  const memberTask = tasks.find((t) => t.role === 'member');
  const memberDone = adults.some((a) => a.taskKey === memberTask?.key && a.done);
  const waiting = adults.filter((a) => !a.done).length + uncovered;

  const firstPending = adults.find((a) => !a.done);
  const nextTaskKey = firstPending?.taskKey ?? guardianTaskKey;
  const nextName = firstPending
    ? firstPending.name
    : guardianTaskKey
      ? 'a parent or legal guardian'
      : null;

  return {
    adults,
    children,
    guardianTaskKey,
    nextTaskKey,
    nextName,
    memberDone,
    allDone: adults.length > 0 && waiting === 0,
    waiting,
  };
}
