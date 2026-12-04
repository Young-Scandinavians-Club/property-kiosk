import { getApiConfig } from '@/api';
import type { Event } from '@/api';
import { parseDateOnly } from '@/lib/dateOnly';
import { resolveLocalhostForDevice } from '@/lib/deviceUrl';

/** "Sat, Dec 14" — parsed as a local date so it never drifts a day in Pacific time. */
export function formatEventDate(startDate: string | null): string {
  if (!startDate) return '';
  return parseDateOnly(startDate).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

/** "7 PM" / "7:30 PM" from an "HH:MM[:SS]" string. */
export function formatEventTime(startTime: string | null): string {
  if (!startTime) return '';
  const parts = startTime.split(':').map(Number);
  const hours = parts[0] ?? 0;
  const minutes = parts[1] ?? 0;
  const period = hours >= 12 ? 'PM' : 'AM';
  const displayHour = hours % 12 === 0 ? 12 : hours % 12;
  const displayMinute = minutes > 0 ? `:${String(minutes).padStart(2, '0')}` : '';
  return `${displayHour}${displayMinute} ${period}`;
}

/** Month / day / weekday pieces for a big calendar-style date badge. */
export function formatEventDateBadge(
  startDate: string | null
): { month: string; day: string; weekday: string } | null {
  if (!startDate) return null;
  const date = parseDateOnly(startDate);
  if (Number.isNaN(date.getTime())) return null;
  return {
    month: date.toLocaleDateString('en-US', { month: 'short' }).toUpperCase(),
    day: String(date.getDate()),
    weekday: date.toLocaleDateString('en-US', { weekday: 'long' }),
  };
}

/** Absolute URL for an event cover image path (API-relative or already absolute). */
export function buildCoverUrl(path: string): string {
  if (path.startsWith('http://') || path.startsWith('https://')) {
    return resolveLocalhostForDevice(path);
  }
  try {
    const base = getApiConfig().baseUrl.replace(/\/$/, '');
    return `${base}${path.startsWith('/') ? '' : '/'}${path}`;
  } catch {
    return path;
  }
}

/** The best cover image URL for an event, or null when it has none. */
export function getEventCoverUrl(event: Event): string | null {
  const rawPath = event.cover_image?.optimized_path ?? event.cover_image?.thumbnail_path;
  return rawPath ? buildCoverUrl(rawPath) : null;
}
