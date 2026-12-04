import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Booking } from '@/api';
import {
  loadSavedVehicles,
  mostRecentIds,
  rememberVehicles,
  vehicleKey,
  vehicleOwnerKey,
} from '@/lib/savedVehicles';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 6, 1);

const subaru = { type: 'SUV', color: 'Gray', make: 'Subaru Outback' };
const tesla = { type: 'Sedan', color: 'White', make: 'Tesla Model 3' };

function booking(overrides: Partial<Booking> = {}): Booking {
  return {
    member: { id: 'm1', first_name: 'Jane', last_name: 'Smith' },
    guests: [
      { id: 'g1', first_name: 'Jane', last_name: 'Smith', is_primary: true, is_child: false },
    ],
    ...overrides,
  } as Booking;
}

describe('savedVehicles', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  describe('vehicleOwnerKey', () => {
    it('uses the member id when there is one', () => {
      expect(vehicleOwnerKey(booking())).toBe('member:m1');
    });

    it('falls back to the primary guest name, case-insensitively', () => {
      expect(vehicleOwnerKey(booking({ member: null }))).toBe('guest:jane smith');
    });

    it('is null when nothing stable identifies the holder', () => {
      expect(vehicleOwnerKey(booking({ member: null, guests: [] }))).toBeNull();
    });
  });

  it('round-trips a car for its owner only', async () => {
    await rememberVehicles('member:m1', [subaru], NOW);

    expect(await loadSavedVehicles('member:m1', NOW)).toEqual([
      { ...subaru, id: vehicleKey(subaru), lastUsedAt: NOW },
    ]);
    expect(await loadSavedVehicles('member:m2', NOW)).toEqual([]);
    expect(await loadSavedVehicles(null, NOW)).toEqual([]);
  });

  it('treats the same car typed differently as one car and refreshes its time', async () => {
    await rememberVehicles('member:m1', [subaru], NOW);
    await rememberVehicles(
      'member:m1',
      [{ type: 'suv', color: ' gray ', make: 'subaru  outback' }],
      NOW + DAY
    );

    const saved = await loadSavedVehicles('member:m1', NOW + DAY);
    expect(saved).toHaveLength(1);
    expect(saved[0]!.lastUsedAt).toBe(NOW + DAY);
  });

  it('lists the most recently used first and preselects the latest check-in’s cars', async () => {
    await rememberVehicles('member:m1', [subaru], NOW);
    await rememberVehicles('member:m1', [tesla], NOW + DAY);

    const saved = await loadSavedVehicles('member:m1', NOW + DAY);
    expect(saved.map((v) => v.make)).toEqual(['Tesla Model 3', 'Subaru Outback']);
    expect(mostRecentIds(saved)).toEqual([vehicleKey(tesla)]);
  });

  it('ignores blank cars', async () => {
    await rememberVehicles('member:m1', [{ type: '', color: ' ', make: '' }], NOW);
    expect(await AsyncStorage.getItem('saved-vehicles:v1')).toBeNull();
  });

  it('keeps at most six cars per holder', async () => {
    for (let i = 0; i < 8; i++) {
      await rememberVehicles(
        'member:m1',
        [{ type: 'Sedan', color: 'Blue', make: `Car ${i}` }],
        NOW + i
      );
    }
    const saved = await loadSavedVehicles('member:m1', NOW + 8);
    expect(saved).toHaveLength(6);
    expect(saved[0]!.make).toBe('Car 7');
  });

  it('forgets cars not used for a year', async () => {
    await rememberVehicles('member:m1', [subaru], NOW);
    expect(await loadSavedVehicles('member:m1', NOW + 366 * DAY)).toEqual([]);
  });

  it('survives corrupt storage', async () => {
    await AsyncStorage.setItem('saved-vehicles:v1', '{not json');
    expect(await loadSavedVehicles('member:m1', NOW)).toEqual([]);
    await rememberVehicles('member:m1', [subaru], NOW);
    expect(await loadSavedVehicles('member:m1', NOW)).toHaveLength(1);
  });
});
