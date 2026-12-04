import AsyncStorage from '@react-native-async-storage/async-storage';

import { ApiClientError } from '@/api/client';
import type { CheckInRequest } from '@/api/types';
import {
  enqueue,
  flushQueue,
  getQueueCounts,
  isRetryableError,
  listQueue,
  subscribeQueue,
} from '@/lib/checkInQueue';

const body = (id: string): CheckInRequest => ({
  property: 'tahoe',
  booking_ids: ['BK-1'],
  rules_agreed: true,
  client_check_in_id: id,
  waiver: { version: 'v1', sha256: 'a'.repeat(64), text: 'text' },
  host_agreement: { version: 'h1', sha256: 'b'.repeat(64), text: 'host' },
  signatures: [],
});

describe('checkInQueue', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  describe('isRetryableError', () => {
    it('retries network failures and transient server errors only', () => {
      expect(isRetryableError(new TypeError('Network request failed'))).toBe(true);
      expect(isRetryableError(new ApiClientError('x', 500))).toBe(true);
      expect(isRetryableError(new ApiClientError('x', 503))).toBe(true);
      expect(isRetryableError(new ApiClientError('x', 408))).toBe(true);
      expect(isRetryableError(new ApiClientError('x', 429))).toBe(true);
      // A wrong or rotated kiosk key can be fixed in setup; the record must still go out.
      expect(isRetryableError(new ApiClientError('x', 401))).toBe(true);
      expect(isRetryableError(new ApiClientError('x', 403))).toBe(true);
      expect(isRetryableError(new ApiClientError('x', 404))).toBe(false);
      expect(isRetryableError(new ApiClientError('x', 422))).toBe(false);
    });
  });

  it('persists signed payloads oldest-first and notifies listeners', async () => {
    const listener = jest.fn();
    const unsubscribe = subscribeQueue(listener);

    await enqueue({ kind: 'check_in', payload: body('ci-aaaaaaaa') });
    await enqueue({ kind: 'check_in', payload: body('ci-bbbbbbbb') });
    unsubscribe();

    const items = await listQueue();
    expect(items.map((i) => (i.payload as CheckInRequest).client_check_in_id)).toEqual([
      'ci-aaaaaaaa',
      'ci-bbbbbbbb',
    ]);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(await getQueueCounts()).toEqual({ pending: 2, failed: 0 });
  });

  it('flushes successful items and removes them', async () => {
    await enqueue({ kind: 'check_in', payload: body('ci-aaaaaaaa') });
    const send = jest.fn().mockResolvedValue({});

    const result = await flushQueue(send);

    expect(send).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ sent: 1, stillPending: 0, failed: 0 });
    expect(await listQueue()).toEqual([]);
  });

  it('keeps items that fail for a retryable reason and counts the attempt', async () => {
    await enqueue({ kind: 'check_in', payload: body('ci-aaaaaaaa') });

    const result = await flushQueue(jest.fn().mockRejectedValue(new TypeError('offline')));

    expect(result).toEqual({ sent: 0, stillPending: 1, failed: 0 });
    const [item] = await listQueue();
    expect(item?.attempts).toBe(1);
    expect(item?.failed).toBeFalsy();
    expect(item?.lastError).toBe('offline');
  });

  it('flags permanently rejected items for staff but never deletes the signed record', async () => {
    await enqueue({ kind: 'check_in', payload: body('ci-aaaaaaaa') });

    const result = await flushQueue(
      jest.fn().mockRejectedValue(new ApiClientError('booking not found', 422))
    );

    expect(result).toEqual({ sent: 0, stillPending: 0, failed: 1 });
    const [item] = await listQueue();
    expect(item?.failed).toBe(true);

    // A flagged item is not retried forever.
    const send = jest.fn();
    await flushQueue(send);
    expect(send).not.toHaveBeenCalled();
  });

  it('one bad record does not block the ones behind it', async () => {
    await enqueue({ kind: 'check_in', payload: body('ci-aaaaaaaa') });
    await enqueue({ kind: 'check_in', payload: body('ci-bbbbbbbb') });
    const send = jest
      .fn()
      .mockRejectedValueOnce(new ApiClientError('nope', 422))
      .mockResolvedValueOnce({});

    const result = await flushQueue(send);

    expect(send).toHaveBeenCalledTimes(2);
    expect(result).toEqual({ sent: 1, stillPending: 0, failed: 1 });
  });

  it('ignores a second flush while one is running', async () => {
    await enqueue({ kind: 'check_in', payload: body('ci-aaaaaaaa') });
    let release: () => void = () => undefined;
    const slow = jest.fn(
      () =>
        new Promise<unknown>((resolve) => {
          release = () => resolve({});
        })
    );

    const first = flushQueue(slow);
    await new Promise((r) => setTimeout(r, 0));
    const second = await flushQueue(slow);
    release();
    await first;

    expect(second).toEqual({ sent: 0, stillPending: 0, failed: 0 });
    expect(slow).toHaveBeenCalledTimes(1);
  });

  describe('backend identity', () => {
    const tag = async (id: string, backend: string | null) => {
      const item = await enqueue({ kind: 'check_in', payload: body(id) });
      await AsyncStorage.setItem(
        `pending-check-in:${item.id}`,
        JSON.stringify({ ...item, backend })
      );
    };

    it('replays a record only to the backend that created it', async () => {
      await tag('ci-aaaaaaaa', 'https://prod.example.com');
      await tag('ci-bbbbbbbb', 'https://sandbox.example.com');
      const send = jest.fn().mockResolvedValue({});

      const result = await flushQueue(send, 'https://sandbox.example.com');

      expect(send).toHaveBeenCalledTimes(1);
      expect(send.mock.calls[0]![0].payload.client_check_in_id).toBe('ci-bbbbbbbb');
      expect(result).toEqual({ sent: 1, stillPending: 1, failed: 0 });
      const left = await listQueue();
      expect(left).toHaveLength(1);
      expect(left[0]?.backend).toBe('https://prod.example.com');
    });

    it('sends everything when no backend filter is given', async () => {
      await tag('ci-aaaaaaaa', 'https://prod.example.com');
      const send = jest.fn().mockResolvedValue({});
      await flushQueue(send);
      expect(send).toHaveBeenCalledTimes(1);
    });
  });

  describe('storage failures', () => {
    it('does not report an unreadable queue as empty', async () => {
      await enqueue({ kind: 'check_in', payload: body('ci-aaaaaaaa') });
      (AsyncStorage.getAllKeys as jest.Mock).mockRejectedValueOnce(new Error('disk'));

      await expect(getQueueCounts()).rejects.toThrow('disk');
      expect(await getQueueCounts()).toEqual({ pending: 1, failed: 0 });
    });
  });
});
