/**
 * Pure helpers for the signature pad. A signature is stored as vector strokes:
 * each stroke is SVG path data ("M10 10 L12 14 …"), which keeps it small,
 * resolution independent, and easy to re-render on the receipt/admin side.
 */

const round = (n: number) => Math.round(n * 10) / 10;

export function startStroke(x: number, y: number): string {
  return `M${round(x)} ${round(y)}`;
}

export function extendStroke(path: string, x: number, y: number): string {
  return `${path} L${round(x)} ${round(y)}`;
}

/** A tap with no movement still renders as a dot. */
export function finishStroke(path: string): string {
  return /[Ll]/.test(path) ? path : `${path} l0.1 0`;
}

/**
 * Guards against an accidental tap counting as a signature: require a handful
 * of line segments in total.
 */
export function hasMeaningfulInk(strokes: readonly string[], minSegments = 6): boolean {
  const segments = strokes.reduce((n, s) => n + (s.match(/[Ll]/g)?.length ?? 0), 0);
  return segments >= minSegments;
}
