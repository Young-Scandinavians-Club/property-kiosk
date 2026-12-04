# Replacing the paper sign-in book: compliance notes

The club (a California not-for-profit) rents cabins to members, who may bring
guests. Every person used to sign a paper book on arrival to acknowledge the
rules and the liability release. The kiosk replaces that book.

> **Not legal advice.** This maps the kiosk to the California requirements the
> club's counsel-style checklist raised (UETA, Civ. Code §§ 1633.1–1633.17; ESIGN,
> 15 U.S.C. § 7001; waiver law). Have a California attorney and the club's
> insurance broker review the final screen text **before the paper book is
> retired** (see [What still needs a human](#what-still-needs-a-human)).

## How the flow works

1. **Search → select → confirm** the booking (unchanged).
2. **Consent screen**: plain-language notice that signing here is electronic and
   legally equal to paper, with a **"Use the paper book"** button next to
   **"I consent — continue"**. Declining ends the electronic flow and points the
   person to the paper book.
3. **Vehicles** (first arrival only).
4. **One signing session per person.** For each adult (the member, then every
   other adult guest) the app shows the full rules and liability release **on
   screen** (not behind a link), requires scrolling to the end, then asks for:
   typed full legal name, contact (email or phone for guests), two explicit
   checkboxes (rules + e-sign consent; **separate** release acknowledgment), a
   drawn signature, and an **"I Agree & Sign"** button.
5. **Children (under 18)** are covered by a **parent/legal guardian** signing as
   such and naming each child. An adult who is not the child's parent/guardian
   cannot sign for them.
6. **Review → Complete Check-In.** Anyone not present yet can sign later: search
   the booking's last name and pick the already-checked-in stay ("late arrival").
7. **Returning visitors.** Before reading the waiver, the member is looked up
   automatically through their booking, and each adult guest is asked "Have you
   signed in here before?" (name plus the email they signed with; the kiosk
   doesn't ask for a phone number, though the server can still match on one). If
   they have a valid waiver, they get **"Welcome back — waiver vX signed on
   [date]"**, the current seasonal notice, and a single **"Check in for this
   stay"** tap (an arrival is logged; nothing is re-signed). Otherwise they read
   and sign as above, with a message saying why (new version / older than 12
   months / nothing on file). Children are never "returning".
8. **Host agreement (member, every stay).** The reserving member also accepts a
   separate host responsibility agreement (damage, rule compliance, guest-claim
   indemnity) with its own checkbox, whether they sign fresh or are returning.
9. **Success** screen. If the internet is down the signed record is saved on the
   tablet and uploaded automatically later.

## Requirement → implementation

| Requirement (from the checklist) | Where it is handled |
| --- | --- |
| **Consent to transact electronically** (Civ. Code § 1633.5) | Consent step in `CheckInScreen` using `ELECTRONIC_CONSENT_SECTION` (`lib/waiver.ts`); consent is also the first section of the document each signer reads, is restated under the sign button, and is stored per signature as `consent_electronic`. A declining/failed path to the paper book exists at the consent step, while reading, while signing, and when saving fails. |
| **Clickwrap, not browsewrap** (§ 1633.2) | Rules and release render inline (`components/SignFlow.tsx`); "continue" is disabled until scrolled to the end; two explicit checkboxes plus a drawn signature plus an "I Agree & Sign" button. |
| **Attribution + audit trail** (§ 1633.9, *Ruiz v. Moss Bros.*) | Each signature row stores UTC device timestamp (`signed_at`), server receipt time (`inserted_at`), kiosk id, property/booking via the check-in, typed name, role, contact, drawn signature as vector strokes, and the **waiver version + SHA-256**. The full waiver text is stored once per hash (`waiver_versions`) and the server **recomputes the hash** from the text it receives. Rows carry a `record_hash` for tamper evidence, and a Postgres trigger rejects `UPDATE`s on `check_in_signatures` and `waiver_versions` (append-only). |
| **Copy access / retention** (§ 1633.12) | Optional "Email me a copy": the backend (`CheckInReceiptWorker`) emails the signer their name, role, time, waiver version/hash, and the full text they agreed to. Only sent to an address the signer typed. |
| **Member can't sign for the group** | Unchanged: the member's signature never covers other adults or other people's children. The member's group-level promises live in the separate **host responsibility agreement** (property damage, rule compliance, guest-claim indemnity), accepted every stay and stored by hash on the member's arrival row. It is explicitly *not* a substitute for each adult's signature. |
| **Reusable waiver vs per-visit arrival** | `waiver_versions` / `check_in_signatures` hold the reusable signature; `check_in_arrivals` is the per-stay headcount (who is in the cabin, `signed` or `returning`, with the host agreement). The release text says it covers visits for 12 months or until the club changes it. |
| **Re-sign when…** | **Version changes**: coverage requires the signature's waiver hash to equal the hash of the text the kiosk is about to show, so any edit to the release *or the rules content* forces a re-sign. **12 months**: coverage requires the signature to be younger than 365 days (server time). **Minor turns 18**: children are never matched; a parent/guardian signs for them every visit, so no birth dates are collected. **Identity can't be matched**: guests are matched only on full name (case/space-insensitive) **and** a matching email or phone; the member only through the booking's owner. Anything else, or any lookup failure (offline), falls back to a full signature. The server re-verifies coverage at check-in, so a kiosk can't assert it. |
| **Every adult signs for themselves** | One signing task per adult (`buildAdultTasks`); the member can't sign for guests. The sign step opens on a "Who's checking in?" list (`lib/roster.ts`, `PartyRoster`) showing every adult and child on the booking and whether they've signed; the main button always leads to the next unsigned person, and there is no per-person skip. The only way to finish with people unsigned is a deliberate link that opens a warning naming each of them (they then sign on the tablet when they arrive). |
| **Minors** (Fam. Code § 6710; *Hohe*) | `parent_guardian` role requires naming each child; the guardian clause is shown to every signer; the app loops until every child on the booking is covered or explicitly deferred. |
| **Cabin-specific assumption of risk** | Its own section naming the real hazards per property (`PROPERTY_PROFILES` in `lib/waiver.ts`): Tahoe lists snow/ice, steep interior stairs, wood-burning stove, electric bear-deterrent wire, bears/wildlife, winter driving, no on-site staff or quick medical care. **Clear Lake's list is a generic placeholder: the club must supply the real hazards.** |
| **Emergency medical authorization** | Its own section (signer's expense); the guardian clause extends it to listed minors. |
| **Ordinary negligence release** (Civ. Code § 1668) | Release is its own highlighted card with the ordinary-negligence release in bold capitals, plus an explicit carve-out for gross negligence / willful misconduct / violations of law, plus its own acknowledgment checkbox (`buildReleaseSection`). It releases the board, officers, cabin masters, volunteers, employees and agents, and binds heirs/assigns; a closing section states California governing law and severability. |
| **Offline-first** | Failed submits (network error, 5xx, 408, 429) are persisted with their device-clock timestamps (`lib/checkInQueue.ts`, AsyncStorage) and replayed on launch, when connectivity returns, and every minute. Replays are idempotent (`client_check_in_id`, `client_signature_id`). Permanent rejections are kept and flagged on the home screen for staff — a signed record is never silently dropped. |
| **Paper backup binder** | Operational: see below. The consent text promises one exists. |

## Not covered by the kiosk

- **The website's cabin-rules modal** (booking/checkout) still shows "I Understand" and the old guest-book line. Per the advice we received, change the registration line to "All adult guests (and parents/guardians of minor guests) must complete digital registration and sign the liability waiver prior to or immediately upon arrival", and replace the button with the agree checkbox + signature + "I Agree & Sign". That lives in the web app, not here.
- **Members signing at online booking** (so they sign once before receiving the door code) is not built.
- **A shorter guest-only document** is not used: everyone currently reads and hashes the same document (the host agreement is the only member-only text).

## Limits of returning-visitor matching

- A guest's "waiver on file" is found by **typed name + email** (the kiosk's lookup form no longer asks for a phone
  number, so guests who signed with only a phone are asked to sign again), so someone
  who types another guest's name and contact can be treated as that guest. The
  record still shows who tapped, when, on which kiosk, and the earlier signature
  it relied on, but it is weaker than a fresh signature. Counsel/insurer should
  decide whether that is acceptable for guests (the alternative is guests always
  sign, members get "welcome back").
- Editing the rules content on the backend changes the waiver hash and therefore
  makes **everyone** re-sign on their next visit. Batch rule edits.

## What still needs a human

1. **Attorney review of the wording.** `lib/waiver.ts` contains a plain-language
   *draft* of the consent, release and guardian text. Replace/approve it, then
   bump `WAIVER_VERSION`. Confirm the legal entity name (`CLUB_NAME`).
2. **Insurance broker sign-off** that electronic waivers satisfy the club's
   general-liability policy, and that guardian-signed releases for minors fit
   the policy.
3. **Keep a paper binder on site** for anyone who declines, and for tablet
   failure. The kiosk tells people to use it.
4. **Post a laminated copy of the cabin rules next to the tablet** (the consent
   screen says one is there).
5. **Local registers.** If the county Transient Occupancy Tax or the fire
   marshal expects an on-site occupancy log, make sure someone who can open the
   admin Bookings page can show the current guest list when asked. Each booking's
   admin view lists everyone who signed (name, role, time) and flags check-ins
   that predate the kiosk signatures as "legacy".
6. **Retention policy.** The tables are append-only and there is no delete
   code. Decide how long to keep records (typically at least the statute of
   limitations for personal injury claims; ask counsel) and who may purge them.
7. **Pre-arrival waiver links** (email/text each adult guest a link to sign
   before the trip) are *not* built; they need a separate web signing page and
   outbound messaging.
8. **Receipt emails** go through the existing mailer; check the "from" address and
   delivery reputation before relying on them.

## Operating notes

- **Rollout order.** Deploy the backend first (`POST /check-in` now *requires*
  `client_check_in_id`, `waiver`, and `signatures`, including the member's own
  signature), then update the tablets. An old kiosk build will get `422`s until
  updated.
- **Idle timeout.** The check-in flow gets a 3-minute idle window (45 s
  elsewhere) so people can read the release; going home still wipes the
  in-memory form.
- **Native rebuild.** `@react-native-async-storage/async-storage` is a native
  module: rebuild the tablet app (`npm run ios` / `npm run android`) after
  pulling.
- **Data on the tablet.** Queued records (names, contact info, signature
  strokes) live in app storage until they upload. Treat the tablet like any
  device holding PII (passcode/MDM; no personal use).
- **Backend API.** See `CheckInsController` in the `ysc-redesign-ex` repo for the
  request shapes (`POST /api/v1/mobile/check-in` and
  `POST /api/v1/mobile/check-in/signatures` for late arrivals).

## Known limits

- The signature is a drawn image + typed name tied to a device/time/hash; it
  does not verify the signer's identity. That is the same trust level as the
  paper book but with a stronger record of *what* was signed and *when*.
- If the backend returns no rules content, the signed document contains only the
  consent, release and guardian text (the signature record shows which hash that
  was).
- The kiosk bearer key is shared across tablets, so the API echoes only a
  minimal receipt (names, roles, times, waiver hash), never signature images or
  contact details.
