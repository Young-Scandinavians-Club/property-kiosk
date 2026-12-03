import { extendStroke, finishStroke, hasMeaningfulInk, startStroke } from '@/lib/strokes';

describe('strokes', () => {
  it('builds SVG path data and rounds to 0.1', () => {
    let d = startStroke(10.04, 20.06);
    d = extendStroke(d, 11.26, 22);
    expect(d).toBe('M10 20.1 L11.3 22');
  });

  it('turns a tap into a visible dot', () => {
    expect(finishStroke(startStroke(5, 5))).toBe('M5 5 l0.1 0');
    expect(finishStroke('M5 5 L6 6')).toBe('M5 5 L6 6');
  });

  it('does not count a stray tap or a tiny scratch as a signature', () => {
    expect(hasMeaningfulInk([])).toBe(false);
    expect(hasMeaningfulInk(['M5 5 l0.1 0'])).toBe(false);
    expect(hasMeaningfulInk(['M0 0 L1 1 L2 2'])).toBe(false);
  });

  it('counts a real signature across several strokes', () => {
    expect(hasMeaningfulInk(['M0 0 L1 1 L2 2 L3 3', 'M5 5 L6 6 L7 7 L8 8'])).toBe(true);
  });
});
