/** Flag emoji for Nordic country codes, matching ysc.org's normalize_nordic_country_code/country_flag_colors. */
const COUNTRY_TO_FLAG: Record<string, string> = {
  SE: '🇸🇪',
  NO: '🇳🇴',
  DK: '🇩🇰',
  FI: '🇫🇮',
  IS: '🇮🇸',
};

/** Default when country is unknown/missing (matches ysc.org's fallback to Sweden). */
const DEFAULT_COUNTRY = 'SE';

/** Returns the flag emoji for a Nordic country code; falls back to Sweden's flag. */
export function getCountryFlagEmoji(country: string | null | undefined): string {
  const code = (country ?? DEFAULT_COUNTRY).trim().toUpperCase().slice(0, 2);
  return COUNTRY_TO_FLAG[code] ?? COUNTRY_TO_FLAG[DEFAULT_COUNTRY]!;
}
