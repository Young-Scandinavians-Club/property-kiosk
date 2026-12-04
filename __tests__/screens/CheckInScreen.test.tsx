import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import type { RootStackParamList } from '@/components/navigation/types';
import { CheckInScreen } from '@/components/screens/CheckInScreen';
import { LandingScreen } from '@/components/screens/LandingScreen';

const mockBookingsLookup = jest.fn();
const mockCheckIn = jest.fn();
const mockWaiverLookup = jest.fn();

jest.mock('@/api', () => ({
  api: {
    bookingsLookup: (...args: unknown[]) => mockBookingsLookup(...args),
    checkIn: (...args: unknown[]) => mockCheckIn(...args),
    waiverLookup: (...args: unknown[]) => mockWaiverLookup(...args),
  },
  getSelectedProperty: () => 'tahoe' as const,
  isApiConfigured: () => false,
}));

jest.mock('@/components/VehicleIcon', () => ({ VehicleIcon: () => null }));

jest.mock('@/lib/deviceId', () => ({
  getKioskDeviceId: () => Promise.resolve('kiosk-test'),
}));

// Drawing needs real touch gestures; the stand-in "signs" when pressed.
// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('@/components/SignaturePad', () => require('../../test/__mocks__/signaturePadMock'));

jest.mock('@/lib/usePropertyInfo', () => ({
  usePropertyInfo: () => ({
    data: {
      property: 'tahoe',
      name: 'Test Property',
      content_format: 'markdown',
      check_in_time: '3:00 PM',
      check_out_time: '11:00 AM',
      check_in_instructions: null,
      check_out_instructions: null,
      notices: null,
      wifi_network: null,
      wifi_password: null,
      door_code: null,
      tabs: [
        {
          id: 'overview',
          title: 'Cabin Rules',
          sections: [{ title: 'Quiet hours', content: 'Quiet after 10pm.' }],
        },
      ],
      rooms: [{ id: 'room1', name: 'Room 1' }],
      additional_settings: {},
    },
    error: null,
    isLoading: false,
    mutate: jest.fn(),
  }),
}));

const Stack = createNativeStackNavigator<RootStackParamList>();

function renderCheckIn() {
  return render(
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Landing" component={LandingScreen} />
        <Stack.Screen name="CheckIn" component={CheckInScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const mockBooking = {
  id: '1',
  reference_id: 'BK-ABC123',
  property: 'tahoe' as const,
  status: 'confirmed',
  checkin_date: '2025-03-20',
  checkout_date: '2025-03-22',
  guests_count: 1,
  children_count: 0,
  checked_in: false,
  booking_mode: 'direct',
  member: {
    id: 'm1',
    first_name: 'Jane',
    last_name: 'Smith',
    most_connected_country: 'SE',
  },
  rooms: [{ id: 'r1', name: 'Cabin A' }],
  guests: [
    {
      id: 'g1',
      first_name: 'Jane',
      last_name: 'Smith',
      is_primary: true,
      is_child: false,
    },
  ],
  check_ins: [],
};

const SCROLL_TO_END = {
  nativeEvent: {
    layoutMeasurement: { height: 600, width: 800 },
    contentOffset: { y: 2000, x: 0 },
    contentSize: { height: 2500, width: 800 },
  },
};

async function openConsent() {
  mockBookingsLookup.mockResolvedValue({ data: [mockBooking] });
  renderCheckIn();
  fireEvent.press(screen.getByText('Check in to cabin'));
  fireEvent.changeText(screen.getByPlaceholderText('e.g. Smith'), 'Smith');
  fireEvent.press(screen.getByText('Search Reservation'));
  await waitFor(() => expect(screen.getByText('Jane Smith')).toBeTruthy());
  fireEvent.press(screen.getByText('Jane Smith'));
  await screen.findByText('I consent — continue');
}

/** From the vehicles step: continue to the list of everyone, then start the member's sign-in. */
async function startMemberSigning() {
  fireEvent.press(screen.getByText('Continue to sign'));
  fireEvent.press(await screen.findByText('Next: Jane Smith signs'));
}

async function openVehicles() {
  await openConsent();
  fireEvent.press(screen.getByText('I consent — continue'));
  await screen.findByText('Vehicle Registration');
}

describe('CheckInScreen', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    mockBookingsLookup.mockReset();
    mockCheckIn.mockReset();
    mockWaiverLookup.mockReset();
    mockWaiverLookup.mockResolvedValue({ data: { valid: false, reason: 'none' } });
  });

  it('renders the Check in title when navigated from landing', async () => {
    renderCheckIn();
    fireEvent.press(screen.getByText('Check in to cabin'));
    expect(await screen.findByText('Check in')).toBeTruthy();
  });

  it('renders the search step with last name input and search button', async () => {
    renderCheckIn();
    fireEvent.press(screen.getByText('Check in to cabin'));

    expect(await screen.findByPlaceholderText('e.g. Smith')).toBeTruthy();
    expect(await screen.findByText('Search Reservation')).toBeTruthy();
    expect(
      screen.getByText('Enter the last name on your booking to pull up your reservation.')
    ).toBeTruthy();
  });

  it('renders the breadcrumb timeline with all steps', async () => {
    renderCheckIn();
    fireEvent.press(screen.getByText('Check in to cabin'));

    expect(await screen.findByText('Search')).toBeTruthy();
    expect(screen.getByText('Select')).toBeTruthy();
    expect(screen.getByText('Consent')).toBeTruthy();
    expect(screen.getByText('Vehicles')).toBeTruthy();
    expect(screen.getByText('Sign')).toBeTruthy();
    expect(screen.getByText('Done')).toBeTruthy();
  });

  it('renders the back button with correct accessibility', async () => {
    renderCheckIn();
    fireEvent.press(screen.getByText('Check in to cabin'));
    expect(await screen.findByLabelText('Go back')).toBeTruthy();
  });

  it('navigates back when back button is pressed', async () => {
    renderCheckIn();
    fireEvent.press(screen.getByText('Check in to cabin'));
    expect(await screen.findByPlaceholderText('e.g. Smith')).toBeTruthy();

    fireEvent.press(screen.getByLabelText('Go back'));
    expect(screen.getByLabelText('Young Scandinavians Club logo')).toBeTruthy();
    expect(screen.queryByPlaceholderText('e.g. Smith')).toBeNull();
  });

  it('shows error when searching with empty last name', async () => {
    renderCheckIn();
    fireEvent.press(screen.getByText('Check in to cabin'));
    fireEvent.press(await screen.findByText('Search Reservation'));

    expect(await screen.findByText('Please enter your last name.')).toBeTruthy();
    expect(mockBookingsLookup).not.toHaveBeenCalled();
  });

  it('shows results when search finds matching bookings', async () => {
    mockBookingsLookup.mockResolvedValue({ data: [mockBooking] });

    renderCheckIn();
    fireEvent.press(screen.getByText('Check in to cabin'));
    fireEvent.changeText(screen.getByPlaceholderText('e.g. Smith'), 'Smith');
    fireEvent.press(screen.getByText('Search Reservation'));

    await waitFor(() => {
      expect(mockBookingsLookup).toHaveBeenCalledWith(
        expect.objectContaining({ last_name: 'Smith' })
      );
    });

    expect(await screen.findByText('Jane Smith')).toBeTruthy();
    expect(screen.getByText('Select your stay:')).toBeTruthy();
  });

  it('shows error when no reservations found', async () => {
    mockBookingsLookup.mockResolvedValue({ data: [] });

    renderCheckIn();
    fireEvent.press(screen.getByText('Check in to cabin'));
    fireEvent.changeText(screen.getByPlaceholderText('e.g. Smith'), 'Nobody');
    fireEvent.press(screen.getByText('Search Reservation'));

    await waitFor(() => {
      expect(mockBookingsLookup).toHaveBeenCalledWith(
        expect.objectContaining({ last_name: 'Nobody' })
      );
    });

    expect(await screen.findByText('No reservations found for that name.')).toBeTruthy();
  });

  it('allows going back to search from results', async () => {
    mockBookingsLookup.mockResolvedValue({ data: [mockBooking] });

    renderCheckIn();
    fireEvent.press(screen.getByText('Check in to cabin'));
    fireEvent.changeText(screen.getByPlaceholderText('e.g. Smith'), 'Smith');
    fireEvent.press(screen.getByText('Search Reservation'));

    await waitFor(() => {
      expect(screen.getByText('Jane Smith')).toBeTruthy();
    });

    fireEvent.press(screen.getByText('Try a different name'));

    await waitFor(() => {
      expect(screen.getByPlaceholderText('e.g. Smith')).toBeTruthy();
      expect(screen.getByText('Search Reservation')).toBeTruthy();
    });
  });

  it('goes straight from choosing a stay to consent, with the stay shown on the results card', async () => {
    mockBookingsLookup.mockResolvedValue({ data: [mockBooking] });

    renderCheckIn();
    fireEvent.press(screen.getByText('Check in to cabin'));
    fireEvent.changeText(screen.getByPlaceholderText('e.g. Smith'), 'Smith');
    fireEvent.press(screen.getByText('Search Reservation'));

    expect(await screen.findByText(/1 adult · Cabin A/)).toBeTruthy();
    fireEvent.press(screen.getByText('Jane Smith'));

    expect(await screen.findByText('Signing electronically')).toBeTruthy();
    expect(screen.queryByText('Does this look correct?')).toBeNull();
  });

  it('lets the guest go back and pick a different stay from consent', async () => {
    await openConsent();
    fireEvent.press(screen.getByText('Not your stay? Choose another'));
    expect(await screen.findByText('Select your stay:')).toBeTruthy();
  });

  it('asks for consent to sign electronically before anything else', async () => {
    await openConsent();

    expect(await screen.findByText('Signing electronically')).toBeTruthy();
    expect(screen.getByText(/same legal effect as a handwritten signature/)).toBeTruthy();
    expect(screen.getByText('Use the paper book')).toBeTruthy();
    expect(screen.getByText('I consent — continue')).toBeTruthy();
    expect(mockCheckIn).not.toHaveBeenCalled();
  });

  it('offers the paper book when electronic signing is declined', async () => {
    await openConsent();
    fireEvent.press(await screen.findByText('Use the paper book'));

    expect(await screen.findByText('No problem — use the paper book')).toBeTruthy();
    expect(screen.getByText('Actually, I’ll sign on the tablet')).toBeTruthy();
    expect(mockCheckIn).not.toHaveBeenCalled();
  });

  it('shows vehicles step after consenting, without a rules checkbox', async () => {
    await openVehicles();

    expect(
      screen.getByText('Registering your vehicles helps us manage parking capacity.')
    ).toBeTruthy();
    expect(screen.getByText('+ Add another vehicle')).toBeTruthy();
    expect(screen.getByText('Continue to sign')).toBeTruthy();
    expect(screen.queryByText(/I agree to the property rules and acknowledge/)).toBeNull();
  });

  it('shows remembered vehicles preselected, so returning guests only tap Continue', async () => {
    await AsyncStorage.setItem(
      'saved-vehicles:v1',
      JSON.stringify({
        backend: null,
        owners: {
          'member:m1': [
            {
              id: 'suv|gray|subaru outback',
              type: 'SUV',
              color: 'Gray',
              make: 'Subaru Outback',
              lastUsedAt: Date.now(),
            },
          ],
        },
      })
    );
    await openConsent();
    fireEvent.press(screen.getByText('I consent — continue'));

    expect(await screen.findByText('Your vehicles · tap to include')).toBeTruthy();
    const card = screen.getByLabelText('Gray Subaru Outback SUV');
    expect(card.props.accessibilityState).toMatchObject({ checked: true });
    // No blank form in the way; adding a different car is opt-in.
    expect(screen.queryByText('Vehicle 1')).toBeNull();

    fireEvent.press(card);
    expect(screen.getByLabelText('Gray Subaru Outback SUV').props.accessibilityState).toMatchObject(
      { checked: false }
    );

    fireEvent.press(screen.getByText('+ Add a different vehicle'));
    expect(await screen.findByText('Vehicle 1')).toBeTruthy();
  });

  it('shows the full rules and liability release on screen and gates Continue on scrolling', async () => {
    await openVehicles();
    await startMemberSigning();

    expect(
      await screen.findByText(/RELEASE OF LIABILITY AND WAIVER OF ORDINARY NEGLIGENCE/)
    ).toBeTruthy();
    expect(screen.getByText('Quiet after 10pm.')).toBeTruthy();
    expect(screen.getByText(/ORDINARY NEGLIGENCE OF THE RELEASED PARTIES/)).toBeTruthy();
    expect(screen.getByText('Scroll to the bottom to continue.')).toBeTruthy();

    const next = screen.getByText('I’ve read it — continue');
    fireEvent.press(next);
    expect(screen.queryByText('I Agree & Sign')).toBeNull();

    fireEvent.scroll(screen.getByTestId('waiver-scroll'), SCROLL_TO_END);
    fireEvent.press(screen.getByText('I’ve read it — continue'));
    expect(await screen.findByText('I Agree & Sign')).toBeTruthy();
  });

  it('allows selecting a booking and completing the full flow with a signature', async () => {
    mockCheckIn.mockResolvedValue({
      data: { id: 'ci1', checked_in_at: new Date().toISOString() },
    });
    await openVehicles();
    await startMemberSigning();

    await screen.findByText('Scroll to the bottom to continue.');
    fireEvent.scroll(screen.getByTestId('waiver-scroll'), SCROLL_TO_END);
    fireEvent.press(screen.getByText('I’ve read it — continue'));

    await screen.findByText('Member sign-in');
    // Signing without doing anything explains what is missing and sends nothing.
    fireEvent.press(screen.getByText('I Agree & Sign'));
    expect(await screen.findByText('Please agree to sign electronically.')).toBeTruthy();

    fireEvent.changeText(screen.getByLabelText('Full name'), 'Jane Smith');
    fireEvent.press(
      screen.getByLabelText(
        'I have read and agree to the property rules and agree to sign electronically'
      )
    );
    fireEvent.press(
      screen.getByLabelText(
        'I understand I am releasing the club from claims including ordinary negligence'
      )
    );
    fireEvent.press(screen.getByText('I Agree & Sign'));
    expect(
      await screen.findByText('Please accept the host responsibility agreement.')
    ).toBeTruthy();

    fireEvent.press(
      screen.getByLabelText('I accept the host responsibility agreement for this reservation')
    );
    fireEvent.press(screen.getByText('I Agree & Sign'));
    expect(await screen.findByText('Please sign in the box.')).toBeTruthy();

    fireEvent.press(screen.getByLabelText('Draw signature'));
    fireEvent.press(screen.getByText('I Agree & Sign'));

    // Everyone has signed, so the check-in saves by itself: no extra tap.
    await waitFor(() => {
      expect(mockCheckIn).toHaveBeenCalledWith(
        expect.objectContaining({
          booking_ids: ['BK-ABC123'],
          rules_agreed: true,
          kiosk_device_id: 'kiosk-test',
          signatures: [
            expect.objectContaining({
              role: 'member',
              full_name: 'Jane Smith',
              consent_electronic: true,
              liability_release_acknowledged: true,
            }),
          ],
        })
      );
    });

    const body = mockCheckIn.mock.calls[0]![0];
    expect(body.waiver.text).toContain('Quiet after 10pm.');
    expect(body.waiver.text).toContain('ORDINARY NEGLIGENCE');
    expect(body.waiver.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(body.host_agreement.text).toMatch(/Host Responsibility Agreement/);
    expect(body.signatures[0].host_agreement_acknowledged).toBe(true);

    expect(await screen.findByText(/You're all set!/)).toBeTruthy();
    expect(screen.getByText('Return to Home')).toBeTruthy();
    expect(screen.getByText('Check in another guest')).toBeTruthy();
  });

  it('a returning member taps once: welcome back, host agreement, no re-signing', async () => {
    mockWaiverLookup.mockResolvedValue({
      data: {
        valid: true,
        signed_at: '2026-06-01T12:00:00Z',
        waiver_version: '2026-12-03.2',
        expires_at: '2027-06-01T12:00:00Z',
      },
    });
    mockCheckIn.mockResolvedValue({ data: { id: 'ci1' } });
    await openVehicles();
    await startMemberSigning();

    expect(await screen.findByText('Welcome back, Jane Smith')).toBeTruthy();
    expect(mockWaiverLookup).toHaveBeenCalledWith(
      expect.objectContaining({ role: 'member', booking_id: 'BK-ABC123' })
    );
    expect(screen.queryByText('I Agree & Sign')).toBeNull();

    fireEvent.press(
      screen.getByLabelText('I accept the host responsibility agreement for this reservation')
    );
    fireEvent.press(screen.getByText('Check in for this stay'));

    await waitFor(() => expect(mockCheckIn).toHaveBeenCalledTimes(1));
    const body = mockCheckIn.mock.calls[0]![0];
    expect(body.signatures).toEqual([]);
    expect(body.returning[0]).toMatchObject({
      role: 'member',
      full_name: 'Jane Smith',
      host_agreement_acknowledged: true,
    });
    expect(await screen.findByText(/You're all set!/)).toBeTruthy();
  });

  it('"Return to Home" from the paper-book screen discards the signing session', async () => {
    await openConsent();
    fireEvent.press(await screen.findByText('Use the paper book'));
    fireEvent.press(await screen.findByText('Return to Home'));

    expect(await screen.findByLabelText('Young Scandinavians Club logo')).toBeTruthy();

    // Going back into check-in starts from a blank search, not the previous session.
    fireEvent.press(screen.getByText('Check in to cabin'));
    const input = await screen.findByPlaceholderText('e.g. Smith');
    expect(input.props.value).toBe('');
  });

  it('tells people their sign-in was saved when the kiosk is offline', async () => {
    mockCheckIn.mockRejectedValue(new TypeError('Network request failed'));
    await openVehicles();
    await startMemberSigning();
    await screen.findByText('Scroll to the bottom to continue.');
    fireEvent.scroll(screen.getByTestId('waiver-scroll'), SCROLL_TO_END);
    fireEvent.press(screen.getByText('I’ve read it — continue'));
    await screen.findByText('Member sign-in');

    fireEvent.changeText(screen.getByLabelText('Full name'), 'Jane Smith');
    fireEvent.press(
      screen.getByLabelText(
        'I have read and agree to the property rules and agree to sign electronically'
      )
    );
    fireEvent.press(
      screen.getByLabelText(
        'I understand I am releasing the club from claims including ordinary negligence'
      )
    );
    fireEvent.press(
      screen.getByLabelText('I accept the host responsibility agreement for this reservation')
    );
    fireEvent.press(screen.getByLabelText('Draw signature'));
    fireEvent.press(screen.getByText('I Agree & Sign'));

    expect(await screen.findByText(/saved on this tablet/)).toBeTruthy();
  });

  describe('who is checking in', () => {
    const familyBooking = {
      ...mockBooking,
      guests_count: 2,
      children_count: 1,
      guests: [
        ...mockBooking.guests,
        { id: 'g2', first_name: 'Sam', last_name: 'Smith', is_primary: false, is_child: false },
        { id: 'g3', first_name: 'Kid', last_name: 'Smith', is_primary: false, is_child: true },
      ],
    };

    async function toRoster() {
      mockBookingsLookup.mockResolvedValue({ data: [familyBooking] });
      mockWaiverLookup.mockResolvedValue({
        data: {
          valid: true,
          signed_at: '2026-06-01T12:00:00Z',
          waiver_version: '2026-12-03.2',
          expires_at: '2099-06-01T12:00:00Z',
        },
      });
      mockCheckIn.mockResolvedValue({ data: { id: 'ci1' } });
      renderCheckIn();
      fireEvent.press(screen.getByText('Check in to cabin'));
      fireEvent.changeText(screen.getByPlaceholderText('e.g. Smith'), 'Smith');
      fireEvent.press(screen.getByText('Search Reservation'));
      fireEvent.press(await screen.findByText('Jane Smith'));
      expect(
        await screen.findByText(/Everyone staying signs for themselves \(2 adults, 1 child\)/)
      ).toBeTruthy();
      fireEvent.press(screen.getByText('I consent — continue'));
      fireEvent.press(await screen.findByText('Continue to sign'));
      await screen.findByText('Who’s checking in?');
    }

    async function memberSignsViaWaiverOnFile() {
      fireEvent.press(screen.getByText('Next: Jane Smith signs'));
      await screen.findByText('Welcome back, Jane Smith');
      fireEvent.press(
        screen.getByLabelText('I accept the host responsibility agreement for this reservation')
      );
      fireEvent.press(screen.getByText('Check in for this stay'));
      await screen.findByText('Who’s checking in?');
    }

    it('shows everyone on the booking and makes clear that everyone needs to sign', async () => {
      await toRoster();

      expect(
        screen.getByText(/Everyone staying needs to sign: 3 people still need to/)
      ).toBeTruthy();
      expect(screen.getByText('Jane Smith')).toBeTruthy();
      expect(screen.getByText('Sam Smith')).toBeTruthy();
      expect(screen.getByText('Kid Smith')).toBeTruthy();
      expect(screen.getByText('Booking member · needs to sign')).toBeTruthy();
      expect(screen.getByText('Adult guest · needs to sign')).toBeTruthy();
      expect(screen.getByText('Needs a parent or legal guardian to sign')).toBeTruthy();
      // Skipping is not on offer until the member has signed.
      expect(screen.queryByText('Some of these people aren’t here yet')).toBeNull();
      expect(mockCheckIn).not.toHaveBeenCalled();
    });

    it('takes each person into their own sign-in and back to the list', async () => {
      await toRoster();

      fireEvent.press(screen.getByLabelText('Sam Smith signs now'));
      expect(await screen.findByText('Have you signed in here before?')).toBeTruthy();
      expect(screen.getByText(/Hand the tablet to Sam Smith/)).toBeTruthy();

      fireEvent.press(screen.getByText('‹ Back to everyone'));
      expect(await screen.findByText('Who’s checking in?')).toBeTruthy();
      expect(screen.getByLabelText('Sam Smith signs now')).toBeTruthy();
    });

    it('moves the main button on to the next person who still has to sign', async () => {
      await toRoster();
      await memberSignsViaWaiverOnFile();

      expect(screen.getByText('Waiver on file')).toBeTruthy();
      expect(screen.getByText(/2 people still need to/)).toBeTruthy();
      expect(screen.getByText('Next: Sam Smith signs')).toBeTruthy();
      expect(mockCheckIn).not.toHaveBeenCalled();
    });

    it('only lets people finish without everyone after a clear warning naming who is left', async () => {
      await toRoster();
      await memberSignsViaWaiverOnFile();

      fireEvent.press(screen.getByText('Some of these people aren’t here yet'));
      expect(await screen.findByText('Finish without everyone?')).toBeTruthy();
      expect(
        screen.getByText('Everyone staying needs to sign. These people haven’t yet:')
      ).toBeTruthy();
      expect(screen.getByText(/• Sam Smith/)).toBeTruthy();
      expect(screen.getByText(/• the children/)).toBeTruthy();
      expect(mockCheckIn).not.toHaveBeenCalled();

      // The easy choice is to go back and sign.
      fireEvent.press(screen.getByText('Go back and sign'));
      expect(await screen.findByText('Who’s checking in?')).toBeTruthy();
      expect(mockCheckIn).not.toHaveBeenCalled();

      fireEvent.press(screen.getByText('Some of these people aren’t here yet'));
      fireEvent.press(await screen.findByText('Finish without them'));
      await waitFor(() => expect(mockCheckIn).toHaveBeenCalledTimes(1));
      expect(
        await screen.findByText(/Anyone who hasn’t signed yet can sign on this tablet/)
      ).toBeTruthy();
    });
  });

  it('allows adding and removing vehicles', async () => {
    mockBookingsLookup.mockResolvedValue({ data: [mockBooking] });

    renderCheckIn();
    fireEvent.press(screen.getByText('Check in to cabin'));
    fireEvent.changeText(screen.getByPlaceholderText('e.g. Smith'), 'Smith');
    fireEvent.press(screen.getByText('Search Reservation'));

    await waitFor(() => {
      expect(screen.getByText('Jane Smith')).toBeTruthy();
    });

    fireEvent.press(screen.getByText('Jane Smith'));
    fireEvent.press(await screen.findByText('I consent — continue'));

    await waitFor(() => {
      expect(screen.getByText('Vehicle 1')).toBeTruthy();
    });

    fireEvent.press(screen.getByText('+ Add another vehicle'));

    await waitFor(() => {
      expect(screen.getByText('Vehicle 2')).toBeTruthy();
    });

    const removeButtons = screen.getAllByText('Remove');
    fireEvent.press(removeButtons[1]!);

    await waitFor(() => {
      expect(screen.queryByText('Vehicle 2')).toBeNull();
    });
  });
});
