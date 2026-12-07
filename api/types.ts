// =============================================================================
// Shared / primitives
// =============================================================================

/** Supported property slugs for mobile API. */
export type PropertySlug = 'tahoe' | 'clear_lake';

/** ISO 8601 date string (YYYY-MM-DD) as used in API query params and responses. */
export type IsoDateString = string;

/** Booking identifier: reference_id (e.g. "BK-ABC123") or numeric id. */
export type BookingIdInput = string | number;

// =============================================================================
// Error responses (400, 401, 404, 422)
// =============================================================================

/** Validation errors object (422); keys are field names. */
export interface ApiValidationErrors {
  [field: string]: string[] | string | undefined;
}

/** API error payload (400, 401, 404, 422). */
export interface ApiErrorBody {
  /** Human-readable error message. */
  error: string;
  /** Present when error is "validation failed" (422). */
  errors?: ApiValidationErrors;
}

// =============================================================================
// Booking (shared across bookings, lookup, calendar)
// =============================================================================

export interface BookingMember {
  id: string;
  first_name: string;
  last_name: string;
  /** Nordic country code (SE, NO, DK, FI, IS); used for the flag-badge avatar treatment. */
  most_connected_country: string | null;
  /** Full URL to profile picture (Gravatar or country default). Load directly in Image. */
  avatar_url?: string;
}

export interface BookingRoom {
  id: string;
  name: string;
}

/**
 * Where a person stands on the waiver for this stay, as recorded by the club:
 * `signed` (signed at a check-in), `on_file` (confirmed against an earlier valid
 * waiver), `covered` (a child named on a parent/guardian signature) or `pending`.
 */
export type GuestWaiverStatus = 'pending' | 'signed' | 'on_file' | 'covered';

export interface GuestWaiver {
  status: GuestWaiverStatus;
  /** When they signed / arrived; null while pending. */
  at: string | null;
}

export interface BookingGuest {
  id: string;
  first_name: string;
  last_name: string;
  is_primary: boolean;
  /** True for a minor (under 18); minors are covered by a parent/guardian signature. */
  is_child: boolean;
  /** Absent on older servers and on offline copies saved before this existed. */
  waiver?: GuestWaiver | null;
}

/** Someone who signed for this stay under a name that matches nobody on the guest list. */
export interface ExtraSigner {
  full_name: string;
  role: string;
  status: 'signed' | 'on_file';
  at: string | null;
}

/** Single check-in record nested in a booking. */
export interface CheckInRecord {
  id: string;
  checked_in_at: string;
  rules_agreed: boolean;
  /** Vehicles from this check-in (API nests vehicles here, not at booking level). */
  vehicles?: readonly CheckInVehicle[];
}

export interface Booking {
  id: string;
  reference_id: string;
  property: PropertySlug;
  status: string;
  checkin_date: IsoDateString;
  checkout_date: IsoDateString;
  guests_count: number;
  children_count: number;
  checked_in: boolean;
  booking_mode: string;
  /** Null when the booking has no linked member account (e.g. an admin-created guest booking). */
  member: BookingMember | null;
  rooms: BookingRoom[];
  guests: BookingGuest[];
  /** Signers not matched to a listed guest; they fill unnamed guest slots. */
  extra_signers?: readonly ExtraSigner[];
  check_ins: CheckInRecord[];
  /** Vehicles from check-in; present when booking has been checked in. */
  vehicles?: readonly CheckInVehicle[];
}

// =============================================================================
// GET /bookings/lookup — request & response
// =============================================================================

export interface BookingsLookupParams {
  /** Required. Last name to search. */
  last_name: string;
  /** Optional; defaults to "tahoe". */
  property?: PropertySlug;
}

export interface BookingsResponse {
  data: readonly Booking[];
}

// =============================================================================
// GET /bookings — request & response
// =============================================================================

export interface BookingsListParams {
  property: PropertySlug;
  /** Optional ISO date (YYYY-MM-DD). */
  start_date?: IsoDateString;
  /** Optional ISO date (YYYY-MM-DD). */
  end_date?: IsoDateString;
}

// =============================================================================
// GET /bookings/calendar — request & response
// =============================================================================

export interface BookingsCalendarParams {
  property: PropertySlug;
  /** Optional; defaults to today. */
  start_date?: IsoDateString;
  /** Optional; defaults to today + 30 days. */
  end_date?: IsoDateString;
}

export interface BookingsCalendarResponse {
  /** Map of date (YYYY-MM-DD) to bookings on that date. */
  data: Readonly<Record<string, readonly Booking[]>>;
  start_date: IsoDateString;
  end_date: IsoDateString;
}

// =============================================================================
// GET /properties/:property/info — response
// =============================================================================

export interface PropertyInfoSection {
  title: string;
  content: string;
}

export interface PropertyInfoTab {
  id: string;
  title: string;
  sections: readonly PropertyInfoSection[];
}

/**
 * How to reach the cabin master. `email` is the cabin mailbox and is always set
 * for a known property; `name` and `phone` are null when no one holds the role.
 */
export interface PropertyCabinMaster {
  name: string | null;
  phone: string | null;
  email: string | null;
}

export interface PropertyInfo {
  property: PropertySlug;
  name: string;
  content_format: 'markdown';
  check_in_time: string;
  check_out_time: string;
  check_in_instructions: string | null;
  check_out_instructions: string | null;
  notices: string | null;
  wifi_network: string | null;
  wifi_password: string | null;
  door_code: string | null;
  /** Absent from older backends. */
  cabin_master?: PropertyCabinMaster | null;
  tabs: readonly PropertyInfoTab[];
  /** Rooms for calendar row labels; may be absent for properties without rooms. */
  rooms?: readonly { id: string; name: string }[];
  additional_settings: Readonly<Record<string, unknown>>;
}

export interface PropertyInfoResponse {
  data: PropertyInfo;
}

// =============================================================================
// POST /check-in — request & response
// =============================================================================

export interface CheckInVehicleInput {
  type?: string;
  color?: string;
  make?: string;
}

/** Who signed, and in what capacity. */
export type SignatureRole = 'member' | 'adult_guest' | 'parent_guardian';

export interface SignatureMinor {
  first_name: string;
  last_name: string;
}

/**
 * One person's electronic signature, captured on the kiosk in place of the
 * paper sign-in book. Strokes are SVG path data (vector) of the drawn signature.
 */
export interface SignatureInput {
  /** Idempotency key for this signature. */
  client_signature_id: string;
  role: SignatureRole;
  full_name: string;
  email?: string;
  phone?: string;
  /** If set, the backend emails this signer a copy of what they signed. */
  receipt_email?: string;
  signature_strokes: string[];
  signature_width: number;
  signature_height: number;
  /** parent_guardian only: the minors covered by this signature. */
  minors: SignatureMinor[];
  consent_electronic: true;
  liability_release_acknowledged: true;
  /** Member only: accepted the per-visit host responsibility agreement. */
  host_agreement_acknowledged?: true;
  /** Device clock (UTC ISO 8601) at the moment of signing; the kiosk may be offline. */
  signed_at: string;
  kiosk_device_id?: string;
}

/** The exact text displayed when people signed, with its SHA-256 (hex). */
export interface WaiverPayload {
  version: string;
  sha256: string;
  text: string;
}

/**
 * An adult whose earlier signature is still valid (current waiver version,
 * within 12 months): confirms arrival for this stay without re-signing. The
 * server re-verifies coverage. Children are never "returning".
 */
export interface ReturningInput {
  client_arrival_id: string;
  role: 'member' | 'adult_guest';
  full_name: string;
  email?: string;
  phone?: string;
  /** Device clock (UTC ISO 8601). */
  arrived_at: string;
  kiosk_device_id?: string;
  host_agreement_acknowledged?: true;
}

/** Request body for POST /api/v1/mobile/check-in. */
export interface CheckInRequest {
  property: PropertySlug;
  /** Non-empty list of booking reference_ids or numeric ids. */
  booking_ids: BookingIdInput[];
  /** Must be true to complete check-in. */
  rules_agreed: true;
  /** Idempotency key: replaying the same id returns the original check-in. */
  client_check_in_id: string;
  kiosk_device_id?: string;
  waiver: WaiverPayload;
  /** The member's per-visit host responsibility agreement (exact text shown). */
  host_agreement: WaiverPayload;
  /** The member must appear here or in `returning`. */
  signatures: SignatureInput[];
  returning?: ReturningInput[];
  vehicles?: CheckInVehicleInput[];
}

/** Request body for POST /api/v1/mobile/check-in/signatures (late arrivals). */
export interface AddSignaturesRequest {
  property: PropertySlug;
  booking_id: BookingIdInput;
  waiver: WaiverPayload;
  signatures: SignatureInput[];
  returning?: ReturningInput[];
}

/** Request body for POST /api/v1/mobile/waivers/lookup. */
export interface WaiverLookupRequest {
  property: PropertySlug;
  /** SHA-256 of the waiver version the kiosk is about to show. */
  waiver_sha256: string;
  role: 'member' | 'adult_guest';
  /** Member lookups: matched through the booking's owner. */
  booking_id?: BookingIdInput;
  /** Guest lookups: full name plus email or phone. */
  full_name?: string;
  email?: string;
  phone?: string;
}

export type WaiverLookupData =
  | { valid: true; signed_at: string; waiver_version: string; expires_at: string }
  | { valid: false; reason: 'none' | 'outdated' | 'expired' };

export interface WaiverLookupResponse {
  data: WaiverLookupData;
}

export interface CheckInVehicle {
  id: string;
  type: string;
  color: string;
  make: string;
}

/** Receipt for a stored signature (no image or contact details are echoed back). */
export interface SignatureReceipt {
  id: string;
  client_signature_id: string;
  role: SignatureRole;
  full_name: string;
  signed_at: string;
  waiver_version: string | null;
  waiver_sha256: string | null;
}

/** One adult's arrival for this stay (signed now, or confirmed against an earlier signature). */
export interface ArrivalReceipt {
  id: string;
  kind: 'signed' | 'returning';
  role: SignatureRole;
  full_name: string;
  arrived_at: string;
}

export interface CheckInResult {
  id: string;
  checked_in_at: string;
  rules_agreed: boolean;
  booking_ids: string[];
  vehicles: readonly CheckInVehicle[];
  signatures?: readonly SignatureReceipt[];
  arrivals?: readonly ArrivalReceipt[];
}

export interface CheckInResponse {
  data: CheckInResult;
}

// =============================================================================
// GET /events — response
// =============================================================================

export interface EventPricingInfo {
  display_text: string;
  has_free_tiers: boolean;
  lowest_price: string | null;
}

export interface EventTicketTier {
  id: string;
  name: string;
  description: string | null;
  type: string;
  price: string | null;
  quantity: number | null;
  tickets_sold: number;
  /** Remaining quantity (quantity - tickets_sold); null when quantity is unlimited/unset. */
  available: number | null;
  requires_registration: boolean;
  start_date: string | null;
  end_date: string | null;
}

export interface EventCoverImage {
  id: string;
  optimized_path: string | null;
  thumbnail_path: string | null;
  blur_hash: string | null;
  width: number | null;
  height: number | null;
  alt_text: string | null;
}

export interface Event {
  id: string | null;
  reference_id: string | null;
  state: string | null;
  title: string;
  description: string | null;
  start_date: string | null;
  start_time: string | null;
  end_date: string | null;
  end_time: string | null;
  location_name: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  age_restriction: string | null;
  max_attendees: number | null;
  tickets_tbd: boolean | null;
  partiful_link: string | null;
  selling_fast: boolean | null;
  recent_tickets_count: number | null;
  ticket_count: number | null;
  pricing_info: EventPricingInfo | null;
  ticket_tiers: readonly EventTicketTier[] | null;
  cover_image: EventCoverImage | null;
}

export interface EventsMeta {
  page: number;
  page_size: number;
  total_count: number;
  total_pages: number;
  has_next_page: boolean;
  has_prev_page: boolean;
}

export interface EventsResponse {
  data: readonly Event[];
  meta: EventsMeta;
}

export interface EventsListParams {
  page?: number;
  page_size?: number;
}
