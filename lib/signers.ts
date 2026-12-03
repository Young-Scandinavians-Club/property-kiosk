import type { Booking } from '@/api';
import { hasMeaningfulInk } from '@/lib/strokes';

export type SignerRole = 'member' | 'adult_guest' | 'parent_guardian';

export interface Minor {
  key: string;
  first_name: string;
  last_name: string;
}

/** One person (or one parent/guardian block) who still has to sign. */
export interface SigningTask {
  key: string;
  role: SignerRole;
  /** Shown as a hint only; the signer always types their own full name. */
  suggestedName: string;
  /** The member can never be skipped; everyone else may sign on arrival. */
  canSkip: boolean;
  /** Late arrivals pick their own capacity (adult guest vs parent/guardian). */
  allowRoleChoice?: boolean;
}

/** The booking holder's name; falls back to the primary guest when there is no linked member account. */
function memberName(booking: Booking): string {
  if (booking.member) return fullName(booking.member.first_name, booking.member.last_name);
  const primary = booking.guests.find((g) => g.is_primary);
  return primary ? fullName(primary.first_name, primary.last_name) : '';
}

function fullName(first?: string, last?: string): string {
  return [first, last].filter(Boolean).join(' ').trim();
}

/** Minors on the booking: named children first, padded to `children_count`. */
export function buildMinors(booking: Booking): Minor[] {
  const named = booking.guests
    .filter((g) => g.is_child)
    .map((g) => ({ key: `child-${g.id}`, first_name: g.first_name, last_name: g.last_name }));

  const minors = [...named];
  for (let i = named.length; i < (booking.children_count ?? 0); i++) {
    minors.push({ key: `child-extra-${i + 1}`, first_name: '', last_name: '' });
  }
  return minors;
}

/**
 * Adults who each need their own signature: the member, then every other adult
 * guest (padded to `guests_count`). A member cannot sign for another adult.
 */
export function buildAdultTasks(booking: Booking): SigningTask[] {
  const tasks: SigningTask[] = [
    {
      key: 'member',
      role: 'member',
      suggestedName: memberName(booking),
      canSkip: false,
    },
  ];

  const otherAdults = booking.guests.filter((g) => !g.is_child && !g.is_primary);
  otherAdults.forEach((g) => {
    tasks.push({
      key: `adult-${g.id}`,
      role: 'adult_guest',
      suggestedName: fullName(g.first_name, g.last_name),
      canSkip: true,
    });
  });

  for (let i = 1 + otherAdults.length; i < (booking.guests_count ?? 1); i++) {
    tasks.push({ key: `adult-extra-${i}`, role: 'adult_guest', suggestedName: '', canSkip: true });
  }

  return tasks;
}

export function guardianTask(index: number): SigningTask {
  return {
    key: `guardian-${index}`,
    role: 'parent_guardian',
    suggestedName: '',
    canSkip: true,
  };
}

/** Open-ended task for someone arriving after the booking was checked in. */
export function lateGuestTask(index: number): SigningTask {
  return {
    key: `late-${index}`,
    role: 'adult_guest',
    suggestedName: '',
    canSkip: false,
    allowRoleChoice: true,
  };
}

/** What a person entered on the signing screen. */
export interface SignInput {
  role: SignerRole;
  fullName: string;
  email: string;
  phone: string;
  /** Email the signer a copy of what they signed. */
  wantsCopy: boolean;
  /** SVG path data of the drawn signature. */
  strokes: string[];
  width: number;
  height: number;
  /** parent_guardian only. */
  minors: Minor[];
  consentElectronic: boolean;
  releaseAcknowledged: boolean;
  /** Member only: accepted the per-visit host responsibility agreement. */
  hostAgreementAcknowledged: boolean;
}

export interface ValidateOptions {
  /** True for the member on a first check-in: the host agreement must be accepted. */
  requireHostAgreement?: boolean;
}

/** Returns a user-facing message, or null when the input can be accepted. */
export function validateSignInput(
  input: SignInput,
  { requireHostAgreement = false }: ValidateOptions = {}
): string | null {
  if (!input.consentElectronic) return 'Please agree to sign electronically.';
  if (!input.releaseAcknowledged) return 'Please confirm you have read the rules and release.';
  if (requireHostAgreement && input.role === 'member' && !input.hostAgreementAcknowledged) {
    return 'Please accept the host responsibility agreement.';
  }
  if (!isFullName(input.fullName)) return 'Please type your full name (first and last).';
  if (!hasMeaningfulInk(input.strokes)) return 'Please sign in the box.';

  const email = input.email.trim();
  const phone = input.phone.trim();
  if (email && !looksLikeEmail(email)) return 'That email address doesn’t look right.';
  if (input.wantsCopy && !email) return 'Enter your email to receive a copy.';
  // Guests have no member record to point back to, so we need a way to reach them.
  if (input.role !== 'member' && !email && !phone) {
    return 'Please add an email or phone number so the club can reach you.';
  }

  if (input.role === 'parent_guardian') {
    if (input.minors.length === 0) return 'Select at least one child you are signing for.';
    const unnamed = input.minors.some((m) => !m.first_name.trim() || !m.last_name.trim());
    if (unnamed) return 'Enter the first and last name of each child.';
  }

  return null;
}

/** Full name needs at least two words, e.g. "Jane Smith". */
export function isFullName(name: string): boolean {
  return name.trim().split(/\s+/).filter(Boolean).length >= 2;
}

export function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

/** An adult confirming arrival against a waiver that is still valid. */
export interface ReturningInputForm {
  fullName: string;
  email: string;
  phone: string;
  hostAgreementAcknowledged: boolean;
}

export function validateReturning(
  role: SignerRole,
  input: ReturningInputForm,
  { requireHostAgreement = false }: ValidateOptions = {}
): string | null {
  if (role === 'parent_guardian') return 'Children are covered by a parent or guardian signature.';
  if (!isFullName(input.fullName)) return 'Please type your full name (first and last).';
  const email = input.email.trim();
  if (email && !looksLikeEmail(email)) return 'That email address doesn’t look right.';
  if (role !== 'member' && !email && !input.phone.trim()) {
    return 'Please add the email or phone number you signed with.';
  }
  if (requireHostAgreement && role === 'member' && !input.hostAgreementAcknowledged) {
    return 'Please accept the host responsibility agreement.';
  }
  return null;
}
