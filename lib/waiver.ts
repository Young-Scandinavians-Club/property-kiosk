import type { PropertyInfo, PropertySlug } from '@/api';
import { sha256Hex } from '@/lib/sha256';

/**
 * The waiver is the exact text a person sees and signs on the kiosk. We hash it
 * (SHA-256 over the UTF-8 text) and send both the text and the hash with every
 * signature so the club can later prove which version a signer saw
 * (Cal. Civ. Code § 1633.9 attribution).
 *
 * ⚠️  The consent / assumption-of-risk / release / medical / guardian wording below
 * is a DRAFT written to match the California requirements in docs/COMPLIANCE.md. It must
 * be reviewed by a California attorney (and the club's insurance broker) before
 * the paper book is retired. Bump WAIVER_VERSION whenever any of it changes.
 */
export const WAIVER_VERSION = '2026-12-03.3';

/** How long a signed waiver keeps covering a returning adult (must match the backend, 365 days). */
export const WAIVER_VALIDITY_MONTHS = 12;

export const CLUB_NAME = 'Young Scandinavians Club (YSC)';

export type WaiverSectionKind =
  'electronic' | 'rules' | 'assumption' | 'release' | 'medical' | 'guardian' | 'general';

export interface WaiverSection {
  id: string;
  kind: WaiverSectionKind;
  title: string;
  /** Markdown. */
  body: string;
}

export interface WaiverDocument {
  version: string;
  sections: readonly WaiverSection[];
  /** Exact text that is hashed and stored; equals what is rendered. */
  text: string;
  sha256: string;
}

/**
 * Courts enforce an express assumption of risk more reliably when the specific,
 * foreseeable hazards are named. Hazards and address are per property.
 * ⚠️ Clear Lake's list is a generic placeholder: the club must supply the real
 * hazards before the Clear Lake kiosk relies on it.
 */
interface PropertyProfile {
  address: string | null;
  hazards: readonly string[];
}

const PROPERTY_PROFILES: Record<PropertySlug, PropertyProfile> = {
  tahoe: {
    address: '2685 Cedar Lane, Homewood, CA 96141',
    hazards: [
      'snow, ice, freezing temperatures, and slippery driveways, decks, walkways, and stairs',
      'steep interior stairs',
      'operation of a wood-burning stove and heating equipment',
      'contact with the cabin’s electric bear-deterrent wire system',
      'encounters with bears and other wildlife',
      'mountain and winter driving hazards',
      'limited or delayed access to emergency medical services, and no staff on site',
    ],
  },
  clear_lake: {
    address: null,
    hazards: [
      'stairs, decks, docks, and uneven ground',
      'water and lake activities',
      'operation of fireplaces, stoves, and heating equipment',
      'fire and wildfire smoke',
      'encounters with wildlife',
      'rural road and driving hazards',
      'limited or delayed access to emergency medical services, and no staff on site',
    ],
  },
};

function profileFor(info: PropertyInfo | undefined | null): PropertyProfile {
  return PROPERTY_PROFILES[info?.property ?? 'tahoe'];
}

export const ELECTRONIC_CONSENT_SECTION: WaiverSection = {
  id: 'electronic-consent',
  kind: 'electronic',
  title: 'Signing electronically',
  body: [
    'By using this kiosk you consent to read and sign this agreement **electronically** (California Uniform Electronic Transactions Act, Civ. Code § 1633.1 et seq.). Your typed name and the signature you draw on this screen have the same legal effect as a handwritten signature on paper.',
    '',
    `This agreement covers your current stay **and your later visits for ${WAIVER_VALIDITY_MONTHS} months from the date you sign**, or until YSC issues an updated version that requires a new signature, whichever comes first.`,
    '',
    'You do **not** have to sign electronically. If you prefer, choose **Use the paper sign-in book** and sign the paper book kept at the cabin instead. You can also choose this before you sign.',
    '',
    'You can get a copy of what you signed: enter your email on the signing screen and we will email it to you. A copy of the rules is also posted next to the kiosk.',
  ].join('\n'),
};

export function buildAssumptionOfRiskSection(
  propertyName: string,
  profile: PropertyProfile
): WaiverSection {
  const where = profile.address ? `${propertyName} (${profile.address})` : propertyName;
  return {
    id: 'assumption-of-risk',
    kind: 'assumption',
    title: 'Express assumption of risk',
    body: [
      `I understand that staying at ${where}, an unstaffed property, involves inherent and substantial risks of personal injury, illness, death, and property damage. These risks include, without limitation:`,
      '',
      ...profile.hazards.map((h) => `- ${h}`),
      '',
      'I knowingly and voluntarily assume all such risks, both known and unknown, from my presence at and use of the property and its grounds.',
    ].join('\n'),
  };
}

export function buildReleaseSection(propertyName: string): WaiverSection {
  return {
    id: 'release',
    kind: 'release',
    title: 'RELEASE OF LIABILITY AND WAIVER OF ORDINARY NEGLIGENCE — PLEASE READ CAREFULLY',
    body: [
      '**By signing, you give up legal rights.**',
      '',
      `**TO THE FULLEST EXTENT PERMITTED BY CALIFORNIA LAW, I, ON BEHALF OF MYSELF, MY HEIRS, EXECUTORS, ADMINISTRATORS, AND ASSIGNS, RELEASE, WAIVE, AND AGREE NOT TO SUE ${CLUB_NAME.toUpperCase()}, ITS BOARD OF DIRECTORS, OFFICERS, CABIN MASTERS, VOLUNTEERS, EMPLOYEES, AND AGENTS (THE "RELEASED PARTIES") FROM ANY CLAIM, DEMAND, OR LIABILITY FOR PERSONAL INJURY, ILLNESS, DEATH, OR LOSS OF PROPERTY ARISING OUT OF MY STAY AT OR USE OF ${propertyName.toUpperCase()}, WHETHER CAUSED BY THE ORDINARY NEGLIGENCE OF THE RELEASED PARTIES OR OTHERWISE.**`,
      '',
      'This release does not apply to gross negligence, willful misconduct, or liability that cannot be waived under California Civil Code § 1668.',
      '',
      'I am responsible for my own conduct and for the conduct of any minors I am responsible for. I have read the property rules above and agree to follow them.',
      '',
      '**I am signing for myself.** I understand that no one else, including the member who made the booking, can sign this release for me if I am an adult.',
    ].join('\n'),
  };
}

export const MEDICAL_SECTION: WaiverSection = {
  id: 'emergency-medical',
  kind: 'medical',
  title: 'Emergency medical authorization',
  body: [
    'If I am injured or ill and cannot communicate my consent, I authorize YSC representatives or emergency personnel to arrange emergency medical care and transportation for me, **at my own expense**.',
  ].join('\n'),
};

export const GUARDIAN_SECTION: WaiverSection = {
  id: 'guardian',
  kind: 'guardian',
  title: 'If you are signing for a child (under 18)',
  body: [
    'This applies only if you are signing as a **parent or legal guardian** of the minors you list.',
    '',
    'On behalf of each minor I list, I consent to the minor staying at the property, and I agree to the property rules, the assumption of risk, the emergency medical authorization, and the release above, **including claims arising from the Released Parties’ ordinary negligence**, for that minor’s claims.',
    '',
    'I confirm that I am the minor’s parent or legal guardian. I understand that an adult who is not a minor’s parent or legal guardian cannot sign for that minor, including another family’s children.',
    '',
    '**This applies to this visit only.** A parent or legal guardian signs again for the minor on each visit.',
  ].join('\n'),
};

export const GENERAL_SECTION: WaiverSection = {
  id: 'general',
  kind: 'general',
  title: 'Severability and governing law',
  body: [
    'This agreement is governed by the laws of the State of California. If any provision is held invalid or unenforceable, the remaining provisions stay in full force and effect.',
  ].join('\n'),
};

/** Rules from the backend: every rules tab, falling back to legacy fields. */
export function rulesSectionsFromInfo(info: PropertyInfo | undefined | null): WaiverSection[] {
  if (!info) return [];

  const sections: WaiverSection[] = [];

  for (const tab of info.tabs ?? []) {
    const body = tab.sections
      .map((s) => (s.title ? `### ${s.title}\n\n${s.content}` : s.content))
      .join('\n\n')
      .trim();
    if (body) sections.push({ id: `rules-${tab.id}`, kind: 'rules', title: tab.title, body });
  }

  if (sections.length === 0) {
    const legacy: string[] = [];
    if (info.check_in_instructions) legacy.push(info.check_in_instructions);
    if (info.check_out_instructions) legacy.push(info.check_out_instructions);
    if (info.notices) legacy.push(info.notices);
    if (legacy.length > 0) {
      sections.push({
        id: 'rules-info',
        kind: 'rules',
        title: 'Property rules',
        body: legacy.join('\n\n'),
      });
    }
  }

  return sections;
}

/**
 * Compose the document a signer sees: consent → rules → assumption of risk →
 * release → emergency medical → guardian addendum → governing law. Everyone sees
 * (and hashes) the same document, so one hash covers every signature in a
 * check-in.
 */
export function buildWaiverDocument(info: PropertyInfo | undefined | null): WaiverDocument {
  const propertyName = info?.name ?? CLUB_NAME;
  const sections: WaiverSection[] = [
    ELECTRONIC_CONSENT_SECTION,
    ...rulesSectionsFromInfo(info),
    buildAssumptionOfRiskSection(propertyName, profileFor(info)),
    buildReleaseSection(propertyName),
    MEDICAL_SECTION,
    GUARDIAN_SECTION,
    GENERAL_SECTION,
  ];

  const text = [
    `${CLUB_NAME} — ${propertyName} — Property Rules and Liability Release (version ${WAIVER_VERSION})`,
    ...sections.map((s) => `## ${s.title}\n\n${s.body}`),
  ].join('\n\n');

  return { version: WAIVER_VERSION, sections, text, sha256: sha256Hex(text) };
}

/** True when the document includes club rules from the backend (not just the release). */
export function hasRules(doc: WaiverDocument): boolean {
  return doc.sections.some((s) => s.kind === 'rules');
}

// ─── Host responsibility agreement ───────────────────────────────────────────

/**
 * The reserving member signs this on every stay, separately from the liability
 * release. It covers property damage and rule compliance for the whole party and
 * a guest-claim indemnity, but it never replaces each adult's own signature.
 *
 * ⚠️ DRAFT wording: needs California counsel review (indemnity clauses are
 * strictly construed). Bump HOST_AGREEMENT_VERSION when it changes.
 */
export const HOST_AGREEMENT_VERSION = '2026-12-03.2';

export interface HostAgreementDocument {
  version: string;
  title: string;
  /** Markdown shown on screen. */
  body: string;
  /** Exact text that is hashed and stored. */
  text: string;
  sha256: string;
}

export function buildHostAgreement(propertyName: string | undefined): HostAgreementDocument {
  const place = propertyName ?? 'the property';
  const title = 'Host responsibility for this reservation';
  const body = [
    `As the member who reserved ${place}, I agree that for this stay:`,
    '',
    '- **Financial responsibility.** I am responsible for all registered and unregistered guests in my party. I will reimburse YSC for property damage, excessive cleaning, towing or municipal fines, bear-trash or bear-wire violations, and unpaid or unauthorized guests caused by me or my guests, and I authorize YSC to charge my payment method on file or assess member penalties under club policy.',
    '- **Rules.** I will make sure everyone in my party follows the property rules.',
    '- **Everyone signs for themselves.** Before they use the cabin, I will make sure **every adult guest (18+) completes their own liability waiver**, and that a **parent or legal guardian signs for each minor**. I understand I cannot sign the liability release for another adult or for someone else’s child.',
    '- **Indemnity.** To the extent California law allows, I will indemnify, defend, and hold harmless the Released Parties from claims, losses, and expenses (including reasonable attorneys’ fees) brought by third parties, including unregistered or unsigned guests I permit on the property, arising from my breach of this agreement or the negligent or willful acts of me or my guests. This does not replace each adult’s own signature.',
    '',
    'This host agreement applies to this reservation only.',
  ].join('\n');
  const text = `${CLUB_NAME} — Host Responsibility Agreement (version ${HOST_AGREEMENT_VERSION})\n\n## ${title}\n\n${body}`;
  return { version: HOST_AGREEMENT_VERSION, title, body, text, sha256: sha256Hex(text) };
}
