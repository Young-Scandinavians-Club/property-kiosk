/**
 * Nordic country colors from the YSC brand guide (https://ysc.org/brand).
 *
 * The guide says no single country is "the" brand color: rotate through all five. White is shared
 * by every flag so it's a neutral, not a country color, and isn't listed here.
 */
export const NORDIC_COUNTRIES: readonly { country: string; color: string }[] = [
  { country: 'Denmark', color: '#C8102E' },
  { country: 'Sweden', color: '#FECB00' },
  { country: 'Finland', color: '#002F6C' },
  { country: 'Norway', color: '#BA0C2F' },
  { country: 'Iceland', color: '#02529C' },
];

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole local calendar days since the Unix epoch (DST-safe, unlike dividing a timestamp). */
function localDayNumber(date: Date): number {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
}

/**
 * Two different country colors for the home screen's background circles. The pair advances one
 * country per day, so every country gets a turn as the kiosk sits on the home screen.
 */
export function nordicBackdropColors(date: Date = new Date()): [string, string] {
  const n = NORDIC_COUNTRIES.length;
  const i = localDayNumber(date) % n;
  const first = NORDIC_COUNTRIES[i] ?? NORDIC_COUNTRIES[0]!;
  const second = NORDIC_COUNTRIES[(i + 1) % n] ?? NORDIC_COUNTRIES[0]!;
  return [first.color, second.color];
}
