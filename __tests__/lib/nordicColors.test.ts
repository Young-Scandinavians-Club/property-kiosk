import { NORDIC_COUNTRIES, nordicBackdropColors } from '@/lib/nordicColors';

describe('nordicBackdropColors', () => {
  it('returns two different country colors', () => {
    const palette = NORDIC_COUNTRIES.map((c) => c.color);
    const [a, b] = nordicBackdropColors(new Date(2026, 5, 10));
    expect(palette).toContain(a);
    expect(palette).toContain(b);
    expect(a).not.toBe(b);
  });

  it('is stable within a day', () => {
    expect(nordicBackdropColors(new Date(2026, 5, 10, 0, 5))).toEqual(
      nordicBackdropColors(new Date(2026, 5, 10, 23, 55))
    );
  });

  it('gives every country a turn as the first circle within five days', () => {
    const firsts = new Set<string>();
    for (let d = 1; d <= NORDIC_COUNTRIES.length; d++) {
      firsts.add(nordicBackdropColors(new Date(2026, 5, d))[0]);
    }
    expect(firsts.size).toBe(NORDIC_COUNTRIES.length);
  });

  it('advances by one country each day, wrapping around', () => {
    const colors = NORDIC_COUNTRIES.map((c) => c.color);
    const today = nordicBackdropColors(new Date(2026, 5, 10))[0];
    const tomorrow = nordicBackdropColors(new Date(2026, 5, 11))[0];
    expect(colors.indexOf(tomorrow)).toBe((colors.indexOf(today) + 1) % colors.length);
  });
});
