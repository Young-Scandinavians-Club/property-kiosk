import type { Booking, CheckInVehicle } from '@/api';

/** "First Last", first-name-only, last-name-only, or "Unknown" when the
 *  booking has no linked member account. */
export function getMemberDisplayName(booking: Booking): string {
  const m = booking.member;
  if (!m) return 'Unknown';
  if (m.first_name || m.last_name) {
    return `${m.first_name} ${m.last_name}`.trim();
  }
  return 'Unknown';
}

/** Vehicles from check-in. API returns them nested in check_ins[].vehicles,
 *  falling back to booking.vehicles when present. */
export function getBookingVehicles(booking: Booking): readonly CheckInVehicle[] {
  if (booking.vehicles && booking.vehicles.length > 0) {
    return booking.vehicles;
  }
  return booking.check_ins?.flatMap((ci) => ci.vehicles ?? []) ?? [];
}

export function formatGuestCount(booking: Booking): string {
  const adults = booking.guests_count ?? 0;
  const children = booking.children_count ?? 0;
  if (children === 0) {
    return `${adults} adult${adults !== 1 ? 's' : ''}`;
  }
  return `${adults} adult${adults !== 1 ? 's' : ''}, ${children} child${children !== 1 ? 'ren' : ''}`;
}
