import { DURATION, stagger } from '@/lib/motion';

describe('stagger', () => {
  it('delays each item by one step', () => {
    expect(stagger(0)).toBe(0);
    expect(stagger(2)).toBe(90);
  });

  it('caps the delay so long lists stay snappy', () => {
    expect(stagger(50)).toBe(stagger(5));
  });
});

describe('DURATION', () => {
  it('keeps screen transitions under a third of a second', () => {
    expect(DURATION.base).toBeLessThanOrEqual(300);
  });
});
