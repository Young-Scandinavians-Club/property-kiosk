import { dateOnlyRange, parseDateOnly, toDateOnlyString } from '@/lib/dateOnly';

describe('parseDateOnly', () => {
  it('parses a date-only string without shifting relative to UTC', () => {
    // The bug this guards against: new Date("2026-08-01") parses as UTC
    // midnight, which is 2026-07-31 17:00 in Pacific time (UTC-7). Reading
    // getDate()/getMonth() off that (local) would report July 31, not
    // August 1. parseDateOnly must report the calendar date as-written.
    const d = parseDateOnly('2026-08-01');
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(7); // 0-indexed: August
    expect(d.getDate()).toBe(1);
  });

  it('passes full ISO datetime strings through untouched', () => {
    const d = parseDateOnly('2026-08-01T10:00:00Z');
    expect(d.toISOString()).toBe('2026-08-01T10:00:00.000Z');
  });
});

describe('toDateOnlyString', () => {
  it('round-trips through parseDateOnly without drifting a day', () => {
    for (const dateStr of ['2026-01-01', '2026-06-15', '2026-12-31', '2026-03-08', '2026-11-01']) {
      expect(toDateOnlyString(parseDateOnly(dateStr))).toBe(dateStr);
    }
  });

  it('does not use toISOString (which reflects the UTC calendar date, not local)', () => {
    // A local midnight moment in a UTC-behind timezone (like Pacific) is the
    // *previous* day in UTC. toDateOnlyString must report the local date.
    const localMidnight = new Date(2026, 7, 1); // August 1, local midnight
    expect(toDateOnlyString(localMidnight)).toBe('2026-08-01');
  });
});

describe('dateOnlyRange', () => {
  it('generates each date once, inclusive of both ends, with no drift', () => {
    expect(dateOnlyRange('2026-07-29', '2026-08-02')).toEqual([
      '2026-07-29',
      '2026-07-30',
      '2026-07-31',
      '2026-08-01',
      '2026-08-02',
    ]);
  });

  it('crosses a DST transition without skipping or repeating a day', () => {
    // US DST ends Nov 1, 2026 (falls back) — a naive ms-based day range
    // could miscount across this boundary.
    const range = dateOnlyRange('2026-10-30', '2026-11-03');
    expect(range).toEqual(['2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02', '2026-11-03']);
  });

  it('returns a single-day range when start equals end', () => {
    expect(dateOnlyRange('2026-08-01', '2026-08-01')).toEqual(['2026-08-01']);
  });
});
