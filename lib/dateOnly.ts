/**
 * Helpers for working with date-only strings ("YYYY-MM-DD", as returned for
 * `checkin_date`/`checkout_date`/calendar range bounds) without ever going
 * through a UTC round-trip.
 *
 * `new Date("YYYY-MM-DD")` parses as UTC midnight (per the ECMA-262 date-only
 * form), but `.getDate()`/`.setDate()`/`.toLocaleDateString()` without an
 * explicit `timeZone` operate in the *device's local* timezone. Mixing the
 * two silently shifts dates by a day for any timezone behind UTC — including
 * Pacific, where both YSC properties (and their kiosks) actually are.
 */

/** Parses a date-only string as local midnight, so getDate/setDate/toLocaleDateString
 *  stay consistent with how it was parsed. Full ISO datetime strings (with a `T`)
 *  are parsed as-is, since those already carry real timezone information. */
export function parseDateOnly(dateStr: string): Date {
  if (dateStr.includes('T')) return new Date(dateStr);
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(year ?? 0, (month ?? 1) - 1, day ?? 1);
}

/** Formats a Date back to "YYYY-MM-DD" using its local calendar date
 *  (never `.toISOString()`, which reflects the UTC calendar date instead). */
export function toDateOnlyString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Every "YYYY-MM-DD" from `start` through `end`, inclusive. */
export function dateOnlyRange(start: string, end: string): string[] {
  const dates: string[] = [];
  const d = parseDateOnly(start);
  const endD = parseDateOnly(end);
  while (d <= endD) {
    dates.push(toDateOnlyString(d));
    d.setDate(d.getDate() + 1);
  }
  return dates;
}

/** Today's date in the given IANA time zone, as "YYYY-MM-DD". Defaults to
 *  Pacific — where both YSC properties (and their kiosks) actually are, so
 *  "today" reflects the property's local day regardless of the device's own
 *  timezone setting. */
export function getTodayInTimeZone(timeZone = 'America/Los_Angeles'): string {
  return new Date().toLocaleDateString('en-CA', { timeZone });
}
