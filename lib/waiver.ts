import type { PropertyInfo } from '@/api';
import { sha256Hex } from '@/lib/sha256';

/**
 * The waiver is the exact text a person sees and signs on the kiosk. We hash it
 * (SHA-256 over the UTF-8 text) and send both the text and the hash with every
 * signature so the club can later prove which version a signer saw
 * (Cal. Civ. Code § 1633.9 attribution).
 *
 * ⚠️  The release / consent / guardian wording below is a plain-language DRAFT
 * written to match the California requirements in docs/COMPLIANCE.md. It must
 * be reviewed by a California attorney (and the club's insurance broker) before
 * the paper book is retired. Bump WAIVER_VERSION whenever any of it changes.
 */
export const WAIVER_VERSION = '2026-12-03.2';

/** How long a signed waiver keeps covering a returning adult (must match the backend, 365 days). */
export const WAIVER_VALIDITY_MONTHS = 12;

export const CLUB_NAME = 'Young Scandinavians Club (YSC)';

export type WaiverSectionKind = 'electronic' | 'rules' | 'release' | 'guardian';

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

export const ELECTRONIC_CONSENT_SECTION: WaiverSection = {
  id: 'electronic-consent',
  kind: 'electronic',
  title: 'Signing electronically',
  body: [
    'By using this kiosk you agree to read and sign the property rules and the liability release below **electronically**. Your typed name and the signature you draw on this screen have the same legal effect as a handwritten signature on paper.',
    '',
    'You do **not** have to sign electronically. If you prefer, choose **Use the paper sign-in book** and sign the paper book kept at the cabin instead. You can also choose this before you sign.',
    '',
    'You can get a copy of what you signed: enter your email on the signing screen and we will email it to you. A copy of the rules is also posted next to the kiosk.',
  ].join('\n'),
};

export function buildReleaseSection(propertyName: string): WaiverSection {
  return {
    id: 'release',
    kind: 'release',
    title: 'RELEASE OF LIABILITY AND ASSUMPTION OF RISK — PLEASE READ CAREFULLY',
    body: [
      '**By signing, you give up legal rights.**',
      '',
      `I understand that staying at and using ${propertyName}, including its buildings, grounds, parking, roads, stairs, decks, heating and fireplaces, kitchen and water systems, and surrounding outdoor areas, involves risks of injury, illness, death and property damage. These include risks from weather, snow and ice, falling trees and branches, wildlife, fire, and the condition of the property. I voluntarily accept these risks.`,
      '',
      `**I RELEASE AND AGREE NOT TO SUE ${CLUB_NAME.toUpperCase()}, ITS DIRECTORS, OFFICERS, VOLUNTEERS, EMPLOYEES, MEMBERS AND AGENTS (THE "CLUB") FROM ANY CLAIM FOR INJURY, ILLNESS, DEATH OR LOSS OF PROPERTY ARISING FROM MY STAY OR MY USE OF THE PROPERTY, INCLUDING CLAIMS ARISING FROM THE CLUB'S ORDINARY NEGLIGENCE.**`,
      '',
      "This release does not apply to the Club's gross negligence, willful misconduct, or violations of law, or to anything California law does not allow to be released.",
      '',
      'I am responsible for my own conduct and for the conduct of any minors I am responsible for. I have read the property rules above and agree to follow them.',
      '',
      `**This release covers this visit and my later visits to the property for ${WAIVER_VALIDITY_MONTHS} months from the date I sign,** unless the Club changes the rules or this release, in which case I will be asked to sign the new version on my next visit.`,
      '',
      '**I am signing for myself.** I understand that no one else, including the member who made the booking, can sign this release for me if I am an adult.',
    ].join('\n'),
  };
}

export const GUARDIAN_SECTION: WaiverSection = {
  id: 'guardian',
  kind: 'guardian',
  title: 'If you are signing for a child (under 18)',
  body: [
    'This applies only if you are signing as a **parent or legal guardian** of the minors you list.',
    '',
    'On behalf of each minor I list, I agree to the property rules and I give the release above, **including claims arising from the Club’s ordinary negligence**, for that minor’s claims.',
    '',
    'I confirm that I am the minor’s parent or legal guardian. I understand that an adult who is not a minor’s parent or legal guardian cannot sign for that minor.',
    '',
    '**This applies to this visit only.** A parent or legal guardian signs again for the minor on each visit.',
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
 * Compose the document a signer sees: consent → rules → release → guardian
 * addendum. Everyone sees (and hashes) the same document, so one hash covers
 * every signature in a check-in.
 */
export function buildWaiverDocument(info: PropertyInfo | undefined | null): WaiverDocument {
  const propertyName = info?.name ?? CLUB_NAME;
  const sections: WaiverSection[] = [
    ELECTRONIC_CONSENT_SECTION,
    ...rulesSectionsFromInfo(info),
    buildReleaseSection(propertyName),
    GUARDIAN_SECTION,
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
export const HOST_AGREEMENT_VERSION = '2026-12-03.1';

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
    '- I am responsible for **damage to the property** and for **extra cleaning** caused by me or anyone in my party, and I will pay the Club’s reasonable costs.',
    '- I am responsible for making sure everyone in my party **follows the property rules**, and I understand the Club may charge for or act on violations.',
    '- I will make sure **every adult in my party signs for themselves**, and that a parent or legal guardian signs for each child. I understand that I cannot sign the liability release for another adult or for someone else’s child.',
    `- To the extent California law allows, if a person in my party who has not signed the liability release brings a claim against the Club, I will indemnify the Club for that claim. I understand this does not replace each adult’s own signature.`,
    '',
    'This host agreement applies to this reservation only.',
  ].join('\n');
  const text = `${CLUB_NAME} — Host Responsibility Agreement (version ${HOST_AGREEMENT_VERSION})\n\n## ${title}\n\n${body}`;
  return { version: HOST_AGREEMENT_VERSION, title, body, text, sha256: sha256Hex(text) };
}
