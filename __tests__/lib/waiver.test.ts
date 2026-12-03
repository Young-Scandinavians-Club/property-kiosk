import type { PropertyInfo } from '@/api';
import { sha256Hex } from '@/lib/sha256';
import {
  WAIVER_VERSION,
  buildReleaseSection,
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

  it('shows consent, then the rules, then the release, then the guardian clause', () => {
    const doc = buildWaiverDocument(info);
    expect(doc.sections.map((s) => s.kind)).toEqual(['electronic', 'rules', 'release', 'guardian']);
    expect(doc.text).toContain('Quiet after 10pm.');
    expect(doc.text).toContain('No smoking.');
    expect(hasRules(doc)).toBe(true);
  });

  it('does not put the wifi password or door code into the signed text', () => {
    const { text } = buildWaiverDocument(info);
    expect(text).not.toContain('super-secret-wifi');
    expect(text).not.toContain('1234');
  });

  it('works when rules could not be loaded (release only)', () => {
    const doc = buildWaiverDocument(null);
    expect(hasRules(doc)).toBe(false);
    expect(doc.sections.map((s) => s.kind)).toEqual(['electronic', 'release', 'guardian']);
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
    expect(release).toMatch(/RELEASE AND AGREE NOT TO SUE/);
  });

  it('does not claim to waive gross negligence, willful misconduct or statutory violations (Civ. Code § 1668)', () => {
    expect(release).toMatch(/does not apply to the Club's gross negligence, willful misconduct/);
    expect(release).toMatch(/violations of law/);
  });

  it('says each adult signs for themselves', () => {
    expect(release).toMatch(/I am signing for myself/);
    expect(release).toMatch(/no one else.*can sign this release for me/);
  });

  it('is bolded so it stands out from housekeeping text', () => {
    expect(release).toMatch(/\*\*I RELEASE AND AGREE NOT TO SUE/);
  });

  it('only a parent or legal guardian can sign for a child', () => {
    const { text } = buildWaiverDocument(null);
    expect(text).toMatch(/parent or legal guardian/);
    expect(text).toMatch(/not a minor’s parent or legal guardian cannot sign for that minor/);
  });
});
