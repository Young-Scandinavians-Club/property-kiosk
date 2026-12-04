/**
 * @jest-environment node
 */
import { createHash } from 'crypto';

import { sha256Hex } from '@/lib/sha256';

const reference = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

describe('sha256Hex', () => {
  it('matches the published test vectors', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
    expect(sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')).toBe(
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1'
    );
  });

  it('agrees with node crypto across block boundaries (55, 56, 63, 64, 65 bytes…)', () => {
    for (const n of [1, 54, 55, 56, 57, 63, 64, 65, 119, 120, 1000, 10_000]) {
      const text = 'x'.repeat(n);
      expect(sha256Hex(text)).toBe(reference(text));
    }
  });

  it('hashes UTF-8 bytes, so it matches the server for non-ASCII waiver text', () => {
    const text = 'Release — “ordinary negligence” ’ å ö 😀 \n## Rules\n\n- one';
    expect(sha256Hex(text)).toBe(reference(text));
  });
});
