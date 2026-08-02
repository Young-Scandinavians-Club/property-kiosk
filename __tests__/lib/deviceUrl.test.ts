/**
 * @jest-environment node
 */

import { resetConfigForTesting, setApiConfig } from '@/api/config';
import { resolveLocalhostForDevice } from '@/lib/deviceUrl';

const platform = { OS: 'ios' as 'ios' | 'android' };
jest.mock('react-native', () => ({ Platform: platform }));

describe('resolveLocalhostForDevice', () => {
  beforeEach(() => {
    resetConfigForTesting();
    platform.OS = 'ios';
  });

  it('returns non-localhost URLs unchanged', () => {
    expect(resolveLocalhostForDevice('https://ysc-sandbox.fly.dev/events/1.jpg')).toBe(
      'https://ysc-sandbox.fly.dev/events/1.jpg'
    );
  });

  it('leaves localhost URLs unchanged on iOS/web when the API is also on localhost', () => {
    setApiConfig({ baseUrl: 'http://localhost:4000', apiKey: 'k' });
    expect(resolveLocalhostForDevice('http://localhost:9000/bucket/cover.jpg')).toBe(
      'http://localhost:9000/bucket/cover.jpg'
    );
  });

  it('swaps only the hostname on Android, preserving a different port than the API', () => {
    platform.OS = 'android';
    setApiConfig({ baseUrl: 'http://10.0.2.2:4000', apiKey: 'k' });
    // Image host (MinIO, :9000) differs from the API host's port (:4000) — the
    // port must be preserved, not overwritten with the API's port.
    expect(resolveLocalhostForDevice('http://localhost:9000/bucket/cover.jpg')).toBe(
      'http://10.0.2.2:9000/bucket/cover.jpg'
    );
  });

  it('falls back to 10.0.2.2 on Android when the API config is unavailable', () => {
    platform.OS = 'android';
    expect(resolveLocalhostForDevice('http://localhost:9000/bucket/cover.jpg')).toBe(
      'http://10.0.2.2:9000/bucket/cover.jpg'
    );
  });

  it('reuses the API host when it has been pointed at a LAN IP instead of localhost', () => {
    setApiConfig({ baseUrl: 'http://192.168.1.50:4000', apiKey: 'k' });
    expect(resolveLocalhostForDevice('http://localhost:9000/bucket/cover.jpg')).toBe(
      'http://192.168.1.50:9000/bucket/cover.jpg'
    );
  });
});
