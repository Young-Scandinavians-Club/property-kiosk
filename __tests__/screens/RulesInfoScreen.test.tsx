import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { fireEvent, render, screen } from '@testing-library/react-native';

import type { RootStackParamList } from '@/components/navigation/types';
import { LandingScreen } from '@/components/screens/LandingScreen';
import { RulesInfoScreen } from '@/components/screens/RulesInfoScreen';
import { useBookingsCalendar } from '@/lib/useBookingsCalendar';
import { usePropertyInfo } from '@/lib/usePropertyInfo';

jest.mock('@/components/VehicleIcon', () => ({ VehicleIcon: () => null }));

jest.mock('@/lib/useBookingsCalendar', () => ({
  useBookingsCalendar: jest.fn(),
}));

const mockPropertyInfo = {
  property: 'tahoe' as const,
  name: 'Lake Tahoe Cabin',
  content_format: 'markdown' as const,
  check_in_time: '3:00 PM',
  check_out_time: '11:00 AM',
  check_in_instructions: 'Use the lockbox at the front door. Code is 1234.',
  check_out_instructions: 'Leave keys in the lockbox and strip the beds.',
  notices: 'Quiet hours 10 PM - 8 AM.',
  wifi_network: 'TahoeGuest',
  wifi_password: 'welcome123',
  door_code: '5678',
  tabs: [
    {
      id: 'welcome',
      title: 'Welcome',
      sections: [
        {
          title: 'TL;DR',
          content:
            '**Wi-Fi:** Welcome2024! | **Payment** required before arrival | Bring your own linens & towels',
        },
        {
          title: 'Wi-Fi Password',
          content: '**Network:** YSC-Tahoe\n\n**Password:** Welcome2024!',
        },
      ],
    },
    {
      id: 'pets',
      title: 'Pet Policy',
      sections: [
        { title: 'Dogs', content: 'Dogs are welcome with a $50 pet fee.' },
        { title: 'Cats', content: 'Cats are not allowed.' },
      ],
    },
    {
      id: 'parking',
      title: 'Parking',
      sections: [{ title: '', content: 'Park in designated spots only. Max 2 vehicles.' }],
    },
  ],
  additional_settings: {},
};

const mockPropertyInfoMinimal = {
  property: 'tahoe' as const,
  name: 'Minimal Property',
  content_format: 'markdown' as const,
  check_in_time: '4:00 PM',
  check_out_time: '10:00 AM',
  check_in_instructions: null,
  check_out_instructions: null,
  notices: null,
  wifi_network: null,
  wifi_password: null,
  door_code: null,
  tabs: [] as const,
  additional_settings: {},
};

const mockPropertyInfoEmptyTabs = {
  ...mockPropertyInfoMinimal,
  name: 'Clear Lake Property',
  check_in_instructions: 'Check in at the office.',
  check_out_instructions: 'Leave keys at the front desk.',
  notices: 'Pool closes at 10 PM.',
  wifi_network: 'ClearLakeGuest',
  wifi_password: 'lake123',
  door_code: '9999',
};

jest.mock('@/lib/usePropertyInfo', () => ({
  usePropertyInfo: jest.fn(),
}));

const Stack = createNativeStackNavigator<RootStackParamList>();

function renderRulesInfo() {
  return render(
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Landing" component={LandingScreen} />
        <Stack.Screen name="RulesInfo" component={RulesInfoScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

describe('RulesInfoScreen', () => {
  beforeEach(() => {
    (usePropertyInfo as jest.Mock).mockReturnValue({
      data: mockPropertyInfo,
      error: null,
      isLoading: false,
      mutate: jest.fn(),
    });
  });

  describe('loading state', () => {
    it('shows skeleton when loading', async () => {
      (usePropertyInfo as jest.Mock).mockReturnValue({
        data: undefined,
        error: null,
        isLoading: true,
        mutate: jest.fn(),
      });

      await render(
        <NavigationContainer>
          <Stack.Navigator initialRouteName="RulesInfo" screenOptions={{ headerShown: false }}>
            <Stack.Screen name="RulesInfo" component={RulesInfoScreen} />
          </Stack.Navigator>
        </NavigationContainer>
      );

      expect(screen.getByText('Rules & info')).toBeTruthy();
      expect(screen.queryByText('Welcome')).toBeNull();
    });
  });

  describe('error state', () => {
    it('shows error message when API fails', async () => {
      (usePropertyInfo as jest.Mock).mockReturnValue({
        data: undefined,
        error: new Error('Network request failed'),
        isLoading: false,
        mutate: jest.fn(),
      });

      await render(
        <NavigationContainer>
          <Stack.Navigator initialRouteName="RulesInfo" screenOptions={{ headerShown: false }}>
            <Stack.Screen name="RulesInfo" component={RulesInfoScreen} />
          </Stack.Navigator>
        </NavigationContainer>
      );

      expect(screen.getByText('Rules & info')).toBeTruthy();
      expect(screen.getByText('Network request failed')).toBeTruthy();
    });

    it('shows generic error when error is not an Error instance', async () => {
      (usePropertyInfo as jest.Mock).mockReturnValue({
        data: undefined,
        error: 'string error',
        isLoading: false,
        mutate: jest.fn(),
      });

      await render(
        <NavigationContainer>
          <Stack.Navigator initialRouteName="RulesInfo" screenOptions={{ headerShown: false }}>
            <Stack.Screen name="RulesInfo" component={RulesInfoScreen} />
          </Stack.Navigator>
        </NavigationContainer>
      );

      expect(screen.getByText('Failed to load property information.')).toBeTruthy();
    });
  });

  describe('success state with tabs', () => {
    it('renders split view with tab navigation and content', async () => {
      await renderRulesInfo();
      fireEvent.press(screen.getByText('Rules & cabin info'));

      expect(await screen.findByText('Rules & info')).toBeTruthy();
      expect(screen.getByRole('tab', { name: 'Welcome' })).toBeTruthy();
      expect(screen.getByText('TL;DR')).toBeTruthy();
    });

    it('renders all tab nav items from API', async () => {
      await renderRulesInfo();
      fireEvent.press(screen.getByText('Rules & cabin info'));

      await screen.findByRole('tab', { name: 'Welcome' });
      expect(screen.getByRole('tab', { name: 'Welcome' })).toBeTruthy();
      expect(screen.getByRole('tab', { name: 'Pet Policy' })).toBeTruthy();
      expect(screen.getByRole('tab', { name: 'Parking' })).toBeTruthy();
    });

    it('shows first tab content by default', async () => {
      await renderRulesInfo();
      fireEvent.press(screen.getByText('Rules & cabin info'));

      await screen.findByText('TL;DR');
      expect(screen.getByText('Wi-Fi Password')).toBeTruthy();
      expect(screen.getByText('YSC-Tahoe')).toBeTruthy();
      expect(screen.getByText('Welcome2024!')).toBeTruthy();
    });

    it('switches to Pet Policy content when Pet Policy tab is pressed', async () => {
      await renderRulesInfo();
      fireEvent.press(screen.getByText('Rules & cabin info'));
      await screen.findByRole('tab', { name: 'Welcome' });

      fireEvent.press(screen.getByRole('tab', { name: 'Pet Policy' }));
      expect(screen.getByText('Dogs')).toBeTruthy();
      expect(screen.getByText('Dogs are welcome with a $50 pet fee.')).toBeTruthy();
      expect(screen.getByText('Cats')).toBeTruthy();
      expect(screen.getByText('Cats are not allowed.')).toBeTruthy();
    });

    it('switches to Parking content when Parking tab is pressed', async () => {
      await renderRulesInfo();
      fireEvent.press(screen.getByText('Rules & cabin info'));
      await screen.findByRole('tab', { name: 'Welcome' });

      fireEvent.press(screen.getByRole('tab', { name: 'Parking' }));
      expect(screen.getByText('Park in designated spots only. Max 2 vehicles.')).toBeTruthy();
    });

    it('renders markdown section content', async () => {
      await renderRulesInfo();
      fireEvent.press(screen.getByText('Rules & cabin info'));
      await screen.findByRole('tab', { name: 'Welcome' });

      // Section content is rendered via Markdown (Welcome2024! appears in Wi-Fi Password section)
      expect(screen.getByText('Welcome2024!')).toBeTruthy();
    });

    it('renders back button', async () => {
      await renderRulesInfo();
      fireEvent.press(screen.getByText('Rules & cabin info'));
      expect(await screen.findByLabelText('Go back')).toBeTruthy();
    });

    it('navigates back when back button is pressed', async () => {
      await renderRulesInfo();
      fireEvent.press(screen.getByText('Rules & cabin info'));
      await screen.findByRole('tab', { name: 'Welcome' });

      fireEvent.press(screen.getByLabelText('Go back'));
      expect(screen.getByLabelText('Young Scandinavians Club logo')).toBeTruthy();
    });
  });

  describe('empty tabs (e.g. Clear Lake)', () => {
    beforeEach(() => {
      (usePropertyInfo as jest.Mock).mockReturnValue({
        data: mockPropertyInfoEmptyTabs,
        error: null,
        isLoading: false,
        mutate: jest.fn(),
      });
    });

    it('shows an Overview tab with times, Wi-Fi, door code and legacy instructions with check-in/out instructions', async () => {
      await renderRulesInfo();
      fireEvent.press(screen.getByText('Rules & cabin info'));

      await screen.findByRole('tab', { name: 'Overview' });
      expect(screen.getAllByText('Clear Lake Property').length).toBeGreaterThan(0);
      expect(screen.getByText('Check in at the office.')).toBeTruthy();
      expect(screen.getByText('Leave keys at the front desk.')).toBeTruthy();
      expect(screen.getByText('Pool closes at 10 PM.')).toBeTruthy();
      expect(screen.getByText('ClearLakeGuest')).toBeTruthy();
      expect(screen.getByText('lake123')).toBeTruthy();
      expect(screen.getByText('9999')).toBeTruthy();
    });
  });

  describe('minimal content (all null)', () => {
    beforeEach(() => {
      (usePropertyInfo as jest.Mock).mockReturnValue({
        data: mockPropertyInfoMinimal,
        error: null,
        isLoading: false,
        mutate: jest.fn(),
      });
    });

    it('shows placeholder when tabs empty and no instructions', async () => {
      await renderRulesInfo();
      fireEvent.press(screen.getByText('Rules & cabin info'));

      await screen.findByRole('tab', { name: 'Overview' });
      expect(screen.getAllByText('Minimal Property').length).toBeGreaterThan(0);
      // Check-in/out times rendered in markdown (may be in same text node)
      expect(screen.getByText(/4:00 PM/)).toBeTruthy();
      expect(screen.getByText(/10:00 AM/)).toBeTruthy();
    });
  });

  describe('Cabin Master contact', () => {
    const withCabinMaster = {
      ...mockPropertyInfo,
      cabin_master: { name: 'Anna Svensson', phone: '(415) 900-9004', email: 'tahoe@ysc.org' },
      tabs: [
        ...mockPropertyInfo.tabs,
        {
          id: 'emergency',
          title: 'Emergency',
          sections: [
            { title: 'Call 911', content: '**Call 911** for emergencies.' },
            {
              title: 'Cabin Master',
              content: 'Contact the Cabin Master.\n\n**Email:** `tahoe@ysc.org`',
            },
          ],
        },
      ],
    };

    it('is always visible in the navigation panel', async () => {
      (usePropertyInfo as jest.Mock).mockReturnValue({
        data: withCabinMaster,
        error: null,
        isLoading: false,
        mutate: jest.fn(),
      });
      await renderRulesInfo();
      fireEvent.press(screen.getByText('Rules & cabin info'));
      await screen.findByRole('tab', { name: 'Welcome' });

      expect(screen.getByLabelText('Cabin Master contact')).toBeTruthy();
      expect(screen.getByText('Anna Svensson')).toBeTruthy();
      expect(screen.getByText('(415) 900-9004')).toBeTruthy();
      expect(screen.getByText('tahoe@ysc.org')).toBeTruthy();
    });

    it('replaces the Emergency tab section with the live name and phone', async () => {
      (usePropertyInfo as jest.Mock).mockReturnValue({
        data: withCabinMaster,
        error: null,
        isLoading: false,
        mutate: jest.fn(),
      });
      await renderRulesInfo();
      fireEvent.press(screen.getByText('Rules & cabin info'));
      await screen.findByRole('tab', { name: 'Welcome' });

      fireEvent.press(screen.getByRole('tab', { name: 'Emergency' }));

      // Footer + card.
      expect(screen.getAllByText('Anna Svensson')).toHaveLength(2);
      expect(screen.getAllByText('(415) 900-9004')).toHaveLength(2);
      expect(screen.queryByText('Contact the Cabin Master.')).toBeNull();
    });

    it('falls back to the rules text when the backend sends no contact', async () => {
      (usePropertyInfo as jest.Mock).mockReturnValue({
        data: { ...withCabinMaster, cabin_master: undefined },
        error: null,
        isLoading: false,
        mutate: jest.fn(),
      });
      await renderRulesInfo();
      fireEvent.press(screen.getByText('Rules & cabin info'));
      await screen.findByRole('tab', { name: 'Welcome' });

      expect(screen.queryByLabelText('Cabin Master contact')).toBeNull();
      fireEvent.press(screen.getByRole('tab', { name: 'Emergency' }));
      expect(screen.getByText('Contact the Cabin Master.')).toBeTruthy();
    });
  });

  describe('Whose car?', () => {
    const mockCalendarWithVehicles = {
      data: {
        '2025-03-15': [
          {
            id: 'booking1',
            reference_id: 'YSC-1',
            property: 'tahoe' as const,
            status: 'confirmed',
            checkin_date: '2025-03-14',
            checkout_date: '2025-03-18',
            guests_count: 2,
            children_count: 0,
            booking_mode: 'room',
            checked_in: true,
            member: {
              id: 'm1',
              first_name: 'Jane',
              last_name: 'Doe',
              most_connected_country: 'SE',
            },
            rooms: [{ id: 'room1', name: 'Room 1' }],
            guests: [],
            check_ins: [
              {
                id: 'ci1',
                checked_in_at: '2025-03-15T15:00:00Z',
                vehicles: [{ id: 'v1', type: 'Sedan', color: 'Blue', make: 'Toyota Camry' }],
              },
            ],
          },
          {
            id: 'booking2',
            reference_id: 'YSC-2',
            property: 'tahoe' as const,
            status: 'confirmed',
            checkin_date: '2025-03-13',
            checkout_date: '2025-03-20',
            guests_count: 4,
            children_count: 0,
            booking_mode: 'buyout',
            checked_in: true,
            member: {
              id: 'm2',
              first_name: 'Erik',
              last_name: 'Berg',
              most_connected_country: 'NO',
            },
            rooms: [],
            guests: [],
            check_ins: [
              {
                id: 'ci2',
                checked_in_at: '2025-03-13T15:00:00Z',
                vehicles: [{ id: 'v2', type: 'SUV', color: 'Red', make: 'Honda CR-V' }],
              },
            ],
          },
        ],
      },
      start_date: '2025-03-15',
      end_date: '2025-03-15',
    };

    beforeEach(() => {
      (useBookingsCalendar as jest.Mock).mockReturnValue({
        data: mockCalendarWithVehicles,
        error: null,
        isLoading: false,
        mutate: jest.fn(),
      });
    });

    it('is always visible in the nav, even alongside real content tabs', async () => {
      await renderRulesInfo();
      fireEvent.press(screen.getByText('Rules & cabin info'));
      await screen.findByRole('tab', { name: 'Welcome' });

      expect(screen.getByRole('tab', { name: 'Whose car?' })).toBeTruthy();
    });

    it('lists every currently-registered vehicle with its owner', async () => {
      await renderRulesInfo();
      fireEvent.press(screen.getByText('Rules & cabin info'));
      await screen.findByRole('tab', { name: 'Welcome' });

      fireEvent.press(screen.getByRole('tab', { name: 'Whose car?' }));

      expect(await screen.findByText('Blue Sedan')).toBeTruthy();
      expect(screen.getByText('Toyota Camry')).toBeTruthy();
      expect(screen.getByText('Jane Doe')).toBeTruthy();
      expect(screen.getByText('Room 1')).toBeTruthy();

      expect(screen.getByText('Red SUV')).toBeTruthy();
      expect(screen.getByText('Honda CR-V')).toBeTruthy();
      expect(screen.getByText('Erik Berg')).toBeTruthy();
      expect(screen.getByText('Full Buyout')).toBeTruthy();
    });

    it('filters results when a color chip is tapped', async () => {
      await renderRulesInfo();
      fireEvent.press(screen.getByText('Rules & cabin info'));
      await screen.findByRole('tab', { name: 'Welcome' });
      fireEvent.press(screen.getByRole('tab', { name: 'Whose car?' }));
      await screen.findByText('Blue Sedan');

      fireEvent.press(screen.getByText('Blue'));

      expect(screen.getByText('Blue Sedan')).toBeTruthy();
      expect(screen.queryByText('Red SUV')).toBeNull();

      // Tapping the same chip again clears the filter.
      fireEvent.press(screen.getByText('Blue'));
      expect(screen.getByText('Red SUV')).toBeTruthy();
    });

    it('filters results when a type chip is tapped', async () => {
      await renderRulesInfo();
      fireEvent.press(screen.getByText('Rules & cabin info'));
      await screen.findByRole('tab', { name: 'Welcome' });
      fireEvent.press(screen.getByRole('tab', { name: 'Whose car?' }));
      await screen.findByText('Blue Sedan');

      fireEvent.press(screen.getByText('SUV'));

      expect(screen.getByText('Red SUV')).toBeTruthy();
      expect(screen.queryByText('Blue Sedan')).toBeNull();
    });

    it('shows an empty state when nothing is registered today', async () => {
      (useBookingsCalendar as jest.Mock).mockReturnValue({
        data: { data: {}, start_date: '2025-03-15', end_date: '2025-03-15' },
        error: null,
        isLoading: false,
        mutate: jest.fn(),
      });

      await renderRulesInfo();
      fireEvent.press(screen.getByText('Rules & cabin info'));
      await screen.findByRole('tab', { name: 'Welcome' });
      fireEvent.press(screen.getByRole('tab', { name: 'Whose car?' }));

      expect(await screen.findByText('No vehicles are registered today.')).toBeTruthy();
    });
  });
});
