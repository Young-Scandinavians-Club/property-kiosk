import AsyncStorage from '@react-native-async-storage/async-storage';

import { ApiClientError } from '@/api/client';
import type { AddSignaturesRequest, CheckInRequest } from '@/api/types';
import { makeId } from '@/lib/ids';

/**
 * Offline-first store for signed check-ins. Cabin internet drops often, and a
 * signed record must never be lost, so when a submit can't reach the server we
 * persist the whole signed payload (with the device-clock `signed_at`) to disk
 * and replay it later. Replays are idempotent on the server
 * (`client_check_in_id` / `client_signature_id`).
 */

export type QueuedPayload =
  | { kind: 'check_in'; payload: CheckInRequest }
  | { kind: 'late_signatures'; payload: AddSignaturesRequest };

export type QueuedItem = QueuedPayload & {
  id: string;
  createdAt: string;
  attempts: number;
  /** Set when the server rejected it permanently (needs staff attention). */
  failed?: boolean;
  lastError?: string;
};

export interface QueueCounts {
  pending: number;
  failed: number;
}

const PREFIX = 'pending-check-in:';
const keyFor = (id: string) => `${PREFIX}${id}`;

/** Network failures and transient server errors are worth retrying; 4xx are not. */
export function isRetryableError(err: unknown): boolean {
  if (err instanceof ApiClientError) {
    return err.status >= 500 || err.status === 408 || err.status === 429;
  }
  return true; // fetch() rejected: offline, DNS, timeout…
}

export async function enqueue(item: QueuedPayload): Promise<QueuedItem> {
  const queued: QueuedItem = {
    ...item,
    id: makeId('q-'),
    createdAt: new Date().toISOString(),
    attempts: 0,
  };
  await AsyncStorage.setItem(keyFor(queued.id), JSON.stringify(queued));
  notify();
  return queued;
}

export async function listQueue(): Promise<QueuedItem[]> {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIX));
    if (keys.length === 0) return [];
    const pairs = await AsyncStorage.multiGet(keys);
    const items: QueuedItem[] = [];
    for (const [, value] of pairs) {
      if (!value) continue;
      try {
        items.push(JSON.parse(value) as QueuedItem);
      } catch {
        // Unreadable entry: leave it in storage rather than deleting a signed record.
      }
    }
    return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch {
    return [];
  }
}

export async function getQueueCounts(): Promise<QueueCounts> {
  const items = await listQueue();
  return {
    pending: items.filter((i) => !i.failed).length,
    failed: items.filter((i) => i.failed).length,
  };
}

export type Sender = (item: QueuedItem) => Promise<unknown>;

let flushing = false;

/**
 * Try to send everything that is waiting. Successful items are deleted;
 * retryable failures stay queued; permanent rejections are kept but flagged so
 * a person can look at them (we never silently drop a signed record).
 */
export async function flushQueue(
  send: Sender
): Promise<{ sent: number; stillPending: number; failed: number }> {
  if (flushing) return { sent: 0, stillPending: 0, failed: 0 };
  flushing = true;
  let sent = 0;
  try {
    for (const item of await listQueue()) {
      if (item.failed) continue;
      try {
        await send(item);
        await AsyncStorage.removeItem(keyFor(item.id));
        sent += 1;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const updated: QueuedItem = {
          ...item,
          attempts: item.attempts + 1,
          lastError: message,
          failed: !isRetryableError(err),
        };
        await AsyncStorage.setItem(keyFor(item.id), JSON.stringify(updated));
        // Keep going: one bad record must not block the rest.
      }
    }
  } finally {
    flushing = false;
  }
  const counts = await getQueueCounts();
  notify();
  return { sent, stillPending: counts.pending, failed: counts.failed };
}

// ── tiny pub/sub so the UI can show "N sign-ins waiting to sync" ─────────────

type Listener = () => void;
const listeners = new Set<Listener>();

export function subscribeQueue(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(): void {
  listeners.forEach((l) => l());
}
