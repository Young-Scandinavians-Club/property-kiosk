/**
 * @jest-environment node
 */

import { api } from '@/api';
import type { PropertySlug } from '@/api/types';

const mockGetApiConfig = jest.fn(() => ({
  baseUrl: 'https://test.example.com',
  apiKey: 'test-key',
}));
const mockGetSelectedProperty = jest.fn<PropertySlug, []>(() => 'tahoe');

jest.mock('@/api/config', () => ({
  ...jest.requireActual('@/api/config'),
  getApiConfig: () => mockGetApiConfig(),
  getSelectedProperty: () => mockGetSelectedProperty(),
}));

const mockBookingsLookup = jest.fn().mockResolvedValue({ data: [] });
const mockBookingsList = jest.fn().mockResolvedValue({ data: [] });
const mockBookingsCalendar = jest
  .fn()
  .mockResolvedValue({ data: {}, start_date: '', end_date: '' });
const mockPropertyInfo = jest.fn().mockResolvedValue({ data: {} });
const mockCheckIn = jest.fn().mockResolvedValue({ data: {} });
const mockAddSignatures = jest.fn().mockResolvedValue({ data: {} });

jest.mock('@/api/endpoints', () => ({
  bookingsLookup: (...args: unknown[]) => mockBookingsLookup(...args),
  bookingsList: (...args: unknown[]) => mockBookingsList(...args),
  bookingsCalendar: (...args: unknown[]) => mockBookingsCalendar(...args),
  propertyInfo: (...args: unknown[]) => mockPropertyInfo(...args),
  checkIn: (...args: unknown[]) => mockCheckIn(...args),
  addSignatures: (...args: unknown[]) => mockAddSignatures(...args),
}));

describe('api (default instance)', () => {
  const testConfig = { baseUrl: 'https://test.example.com', apiKey: 'test-key' };

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetApiConfig.mockReturnValue(testConfig);
    mockGetSelectedProperty.mockReturnValue('tahoe');
  });

  describe('property injection', () => {
    it('bookingsLookup injects getSelectedProperty when property omitted', async () => {
      await api.bookingsLookup({ last_name: 'Smith' });
      expect(mockBookingsLookup).toHaveBeenCalledWith(testConfig, {
        last_name: 'Smith',
        property: 'tahoe',
      });
    });

    it('bookingsLookup uses explicit property when provided', async () => {
      await api.bookingsLookup({ last_name: 'Smith', property: 'clear_lake' });
      expect(mockBookingsLookup).toHaveBeenCalledWith(testConfig, {
        last_name: 'Smith',
        property: 'clear_lake',
      });
    });

    it('bookingsList injects getSelectedProperty when property omitted', async () => {
      await api.bookingsList({ start_date: '2026-01-01', end_date: '2026-01-31' });
      expect(mockBookingsList).toHaveBeenCalledWith(testConfig, {
        start_date: '2026-01-01',
        end_date: '2026-01-31',
        property: 'tahoe',
      });
    });

    it('bookingsCalendar injects getSelectedProperty when property omitted', async () => {
      await api.bookingsCalendar({ start_date: '2026-01-01' });
      expect(mockBookingsCalendar).toHaveBeenCalledWith(testConfig, {
        start_date: '2026-01-01',
        property: 'tahoe',
      });
    });

    it('propertyInfo uses getSelectedProperty when called with no arg', async () => {
      await api.propertyInfo();
      expect(mockPropertyInfo).toHaveBeenCalledWith(testConfig, 'tahoe');
    });

    it('propertyInfo uses explicit property when provided', async () => {
      await api.propertyInfo('clear_lake');
      expect(mockPropertyInfo).toHaveBeenCalledWith(testConfig, 'clear_lake');
    });

    const signing = {
      client_check_in_id: 'ci-12345678',
      waiver: { version: 'v1', sha256: 'a'.repeat(64), text: 'text' },
      host_agreement: { version: 'h1', sha256: 'b'.repeat(64), text: 'host' },
      signatures: [
        {
          client_signature_id: 'sig-12345678',
          role: 'member' as const,
          full_name: 'Jane Smith',
          signature_strokes: ['M0 0 L1 1'],
          signature_width: 300,
          signature_height: 180,
          minors: [],
          consent_electronic: true as const,
          liability_release_acknowledged: true as const,
          signed_at: '2026-12-03T12:00:00.000Z',
        },
      ],
    };

    it('checkIn injects getSelectedProperty when property omitted in body', async () => {
      await api.checkIn({
        booking_ids: ['BK-123'],
        rules_agreed: true,
        ...signing,
      });
      expect(mockCheckIn).toHaveBeenCalledWith(testConfig, {
        booking_ids: ['BK-123'],
        rules_agreed: true,
        property: 'tahoe',
        ...signing,
      });
    });

    it('checkIn uses explicit property when provided', async () => {
      await api.checkIn({
        property: 'clear_lake',
        booking_ids: ['BK-123'],
        rules_agreed: true,
        ...signing,
      });
      expect(mockCheckIn).toHaveBeenCalledWith(testConfig, {
        property: 'clear_lake',
        booking_ids: ['BK-123'],
        rules_agreed: true,
        ...signing,
      });
    });

    it('addSignatures injects getSelectedProperty when property omitted', async () => {
      await api.addSignatures({
        booking_id: 'BK-123',
        waiver: signing.waiver,
        signatures: signing.signatures,
      });
      expect(mockAddSignatures).toHaveBeenCalledWith(testConfig, {
        booking_id: 'BK-123',
        waiver: signing.waiver,
        signatures: signing.signatures,
        property: 'tahoe',
      });
    });

    it('uses clear_lake when getSelectedProperty returns clear_lake', async () => {
      mockGetSelectedProperty.mockReturnValue('clear_lake');
      await api.bookingsList({});
      expect(mockBookingsList).toHaveBeenCalledWith(testConfig, {
        property: 'clear_lake',
      });
    });
  });
});
