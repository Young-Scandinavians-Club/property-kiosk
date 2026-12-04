import { isChristmasSeason } from '@/lib/season';

describe('isChristmasSeason', () => {
  it('is true throughout December', () => {
    expect(isChristmasSeason(new Date(2026, 11, 1))).toBe(true);
    expect(isChristmasSeason(new Date(2026, 11, 24))).toBe(true);
    expect(isChristmasSeason(new Date(2026, 11, 31, 23, 59))).toBe(true);
  });

  it('is false in every other month', () => {
    expect(isChristmasSeason(new Date(2026, 10, 30, 23, 59))).toBe(false);
    expect(isChristmasSeason(new Date(2027, 0, 1))).toBe(false);
    expect(isChristmasSeason(new Date(2026, 6, 15))).toBe(false);
  });
});
