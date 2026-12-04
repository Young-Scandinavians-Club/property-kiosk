/**
 * @jest-environment node
 */
import { ApiClientError, request } from '@/api/client';

const config = { baseUrl: 'https://test.example.com', apiKey: 'k' };

describe('request deadline', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
    jest.useRealTimers();
  });

  it('aborts a stalled request so callers (and the offline queue) are not stuck', async () => {
    jest.useFakeTimers();
    global.fetch = jest.fn(
      (_url: unknown, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        })
    ) as unknown as typeof fetch;

    const pending = request(config, '/x', { timeoutMs: 1000 });
    const assertion = expect(pending).rejects.toThrow('aborted');
    await jest.advanceTimersByTimeAsync(1000);
    await assertion;
  });

  it('clears the deadline once the response is read', async () => {
    jest.useFakeTimers();
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: new Headers(),
      text: async () => '{"ok":true}',
    })) as unknown as typeof fetch;

    await expect(request(config, '/x', { timeoutMs: 1000 })).resolves.toEqual({ ok: true });
    expect(jest.getTimerCount()).toBe(0);
  });

  it('still surfaces API errors', async () => {
    global.fetch = jest.fn(async () => ({
      ok: false,
      status: 422,
      statusText: 'Unprocessable',
      headers: new Headers({ 'content-type': 'application/json' }),
      text: async () => '{"error":"nope"}',
    })) as unknown as typeof fetch;

    await expect(request(config, '/x')).rejects.toBeInstanceOf(ApiClientError);
  });
});
