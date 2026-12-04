import type { PropertyInfo } from '@/api';
import { sha256Hex } from '@/lib/sha256';
import {
  WAIVER_VERSION,
  buildReleaseSection,
  buildHostAgreement,
  buildWaiverDocument,
  hasRules,
  rulesSectionsFromInfo,
} from '@/lib/waiver';

const info: PropertyInfo = {
  property: 'tahoe',
  name: 'Tahoe Cabin',
  content_format: 'markdown',
  check_in_time: '3:00 PM',
  check_out_time: '11:00 AM',
  check_in_instructions: null,
  check_out_instructions: null,
  notices: null,
  wifi_network: 'cabin-wifi',
  wifi_password: 'super-secret-wifi',
  door_code: '1234',
  tabs: [
    {
      id: 'general',
      title: 'General rules',
      sections: [
        { title: 'Quiet hours', content: 'Quiet after 10pm.' },
        { title: '', content: 'No smoking.' },
      ],
    },
    { id: 'empty', title: 'Empty tab', sections: [] },
  ],
  additional_settings: {},
};

describe('buildWaiverDocument', () => {
  it('hashes exactly the text it returns', () => {
    const doc = buildWaiverDocument(info);
    expect(doc.sha256).toBe(sha256Hex(doc.text));
    expect(doc.version).toBe(WAIVER_VERSION);
  });

  it('is deterministic and changes hash when the rules change', () => {
    expect(buildWaiverDocument(info).sha256).toBe(buildWaiverDocument(info).sha256);

    const edited: PropertyInfo = {
      ...info,
      tabs: [
        { ...info.tabs[0]!, sections: [{ title: 'Quiet hours', content: 'Quiet after 9pm.' }] },
      ],
    };
    expect(buildWaiverDocument(edited).sha256).not.toBe(buildWaiverDocument(info).sha256);
  });

  it('orders consent, rules, assumption of risk, release, medical, guardian, governing law', () => {
    const doc = buildWaiverDocument(info);
    expect(doc.sections.map((s) => s.kind)).toEqual([
      'electronic',
      'rules',
      'assumption',
      'release',
      'medical',
      'guardian',
      'general',
    ]);
    expect(doc.text).toContain('Quiet after 10pm.');
    expect(doc.text).toContain('No smoking.');
    expect(hasRules(doc)).toBe(true);
  });

  it('does not put the wifi password or door code into the signed text', () => {
    const { text } = buildWaiverDocument(info);
    expect(text).not.toContain('super-secret-wifi');
    expect(text).not.toContain('1234');
  });

  it('works when rules could not be loaded (no rules sections)', () => {
    const doc = buildWaiverDocument(null);
    expect(hasRules(doc)).toBe(false);
    expect(doc.sections.map((s) => s.kind)).toEqual([
      'electronic',
      'assumption',
      'release',
      'medical',
      'guardian',
      'general',
    ]);
  });

  it('falls back to legacy instructions when there are no rules tabs', () => {
    const sections = rulesSectionsFromInfo({
      ...info,
      tabs: [],
      check_in_instructions: 'Check in at 3.',
      notices: 'Road closed.',
    });
    expect(sections).toHaveLength(1);
    expect(sections[0]?.body).toContain('Check in at 3.');
    expect(sections[0]?.body).toContain('Road closed.');
  });
});

describe('liability release wording (California requirements)', () => {
  const release = buildReleaseSection('Tahoe Cabin').body;

  it('explicitly releases claims arising from the club’s ordinary negligence', () => {
    expect(release).toMatch(/ORDINARY NEGLIGENCE/);
    expect(release).toMatch(/RELEASE, WAIVE, AND AGREE NOT TO SUE/);
  });

  it('does not claim to waive gross negligence, willful misconduct or statutory violations (Civ. Code § 1668)', () => {
    expect(release).toMatch(/does not apply to gross negligence, willful misconduct/);
    expect(release).toMatch(/Civil Code § 1668/);
  });

  it('says each adult signs for themselves', () => {
    expect(release).toMatch(/I am signing for myself/);
    expect(release).toMatch(/no one else.*can sign this release for me/);
  });

  it('is bolded so it stands out from housekeeping text', () => {
    expect(release).toMatch(/\*\*TO THE FULLEST EXTENT PERMITTED BY CALIFORNIA LAW/);
  });

  it('only a parent or legal guardian can sign for a child', () => {
    const { text } = buildWaiverDocument(null);
    expect(text).toMatch(/parent or legal guardian/);
    expect(text).toMatch(/not a minor’s parent or legal guardian cannot sign for that minor/);
  });
});

describe('cabin-specific assumption of risk, released parties, medical authorization', () => {
  const tahoe = buildWaiverDocument({ ...info, name: 'Tahoe Cabin', property: 'tahoe' });

  it('names the actual Tahoe hazards and address', () => {
    const risk = tahoe.sections.find((s) => s.kind === 'assumption')!.body;
    expect(risk).toContain('2685 Cedar Lane, Homewood, CA 96141');
    for (const hazard of [
      'snow, ice',
      'steep interior stairs',
      'wood-burning stove',
      'electric bear-deterrent wire',
      'bears and other wildlife',
      'winter driving',
      'emergency medical services',
    ]) {
      expect(risk).toContain(hazard);
    }
  });

  it('uses a different hazard list for Clear Lake and does not claim the Tahoe address', () => {
    const lake = buildWaiverDocument({ ...info, name: 'Clear Lake', property: 'clear_lake' });
    const risk = lake.sections.find((s) => s.kind === 'assumption')!.body;
    expect(risk).not.toContain('Cedar Lane');
    expect(risk).not.toContain('bear-deterrent');
    expect(risk).toMatch(/water and lake activities/);
  });

  it('releases the board, officers, cabin masters, volunteers, employees and agents, and heirs', () => {
    const release = tahoe.sections.find((s) => s.kind === 'release')!.body;
    expect(release).toMatch(
      /BOARD OF DIRECTORS, OFFICERS, CABIN MASTERS, VOLUNTEERS, EMPLOYEES, AND AGENTS/
    );
    expect(release).toMatch(/MY HEIRS, EXECUTORS, ADMINISTRATORS, AND ASSIGNS/);
  });

  it('includes an emergency medical authorization at the signer’s expense', () => {
    const medical = tahoe.sections.find((s) => s.kind === 'medical')!.body;
    expect(medical).toMatch(/emergency medical care and transportation/);
    expect(medical).toMatch(/at my own expense/);
  });

  it('the guardian clause covers the medical authorization and bars signing for other families’ children', () => {
    const guardian = tahoe.sections.find((s) => s.kind === 'guardian')!.body;
    expect(guardian).toMatch(/emergency medical authorization/);
    expect(guardian).toMatch(/including another family’s children/);
  });

  it('the electronic-signature section cites UETA and the continuing scope', () => {
    const e = tahoe.sections.find((s) => s.kind === 'electronic')!.body;
    expect(e).toMatch(/1633\.1/);
    expect(e).toMatch(/later visits for 12 months/);
  });

  it('has a California governing-law and severability clause', () => {
    expect(tahoe.text).toMatch(/governed by the laws of the State of California/);
  });
});

describe('host responsibility agreement', () => {
  const host = buildHostAgreement('Tahoe Cabin');

  it('hashes exactly its text', () => {
    expect(host.sha256).toBe(sha256Hex(host.text));
  });

  it('covers damage charges, penalties, guest compliance and indemnity without replacing guest signatures', () => {
    expect(host.body).toMatch(/property damage, excessive cleaning/);
    expect(host.body).toMatch(/bear-trash or bear-wire violations/);
    expect(host.body).toMatch(/payment method on file/);
    expect(host.body).toMatch(/every adult guest \(18\+\) completes their own liability waiver/);
    expect(host.body).toMatch(/indemnify, defend, and hold harmless/);
    expect(host.body).toMatch(/does not replace each adult’s own signature/);
    expect(host.body).toMatch(
      /cannot sign the liability release for another adult or for someone else’s child/
    );
  });
});
