import { useEffect, useState } from 'react';

/** True for any date in December (local time). */
export function isChristmasSeason(date: Date = new Date()): boolean {
  return date.getMonth() === 11;
}

const RECHECK_MS = 60 * 60 * 1000;

/**
 * Whether the festive theme should be on. The kiosk can sit on the home screen for weeks,
 * so re-check hourly to flip on 1 December and off again on 1 January without a restart.
 */
export function useChristmasSeason(): boolean {
  const [active, setActive] = useState(() => isChristmasSeason());

  useEffect(() => {
    const id = setInterval(() => setActive(isChristmasSeason()), RECHECK_MS);
    return () => clearInterval(id);
  }, []);

  return active;
}
