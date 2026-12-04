import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import type { Event } from '@/api';
import {
  SCREENSAVER_IDLE_MS,
  ScreensaverProvider,
} from '@/components/screensaver/ScreensaverProvider';

// Capture the props the provider hands to the camera sensor so tests can simulate it.
let sensorProps: { onMotion: () => void; onUnavailable?: () => void } | null = null;
jest.mock('@/components/screensaver/CameraMotionSensor', () => ({
  CameraMotionSensor: (props: { onMotion: () => void; onUnavailable?: () => void }) => {
    sensorProps = props;
    return null;
  },
}));

const mockEvents: { current: Event[] | undefined } = { current: undefined };
jest.mock('@/lib/useUpcomingEvents', () => ({
  useUpcomingEvents: () => ({ data: mockEvents.current, error: undefined, isLoading: false }),
}));

function makeEvent(overrides: Partial<Event> = {}): Event {
  return {
    id: 'evt-1',
    reference_id: null,
    state: 'published',
    title: 'Midsummer Celebration',
    description: null,
    start_date: '2099-06-21',
    start_time: '18:30:00',
    end_date: null,
    end_time: null,
    location_name: 'Lake Tahoe',
    address: null,
    latitude: null,
    longitude: null,
    age_restriction: null,
    max_attendees: null,
    tickets_tbd: false,
    partiful_link: null,
    selling_fast: true,
    recent_tickets_count: null,
    ticket_count: null,
    pricing_info: { display_text: 'From $25', has_free_tiers: false, lowest_price: '25' },
    ticket_tiers: null,
    cover_image: null,
    ...overrides,
  };
}

function makeNavRef(route: string | null) {
  const state = { route };
  const ref = {
    current: {
      getCurrentRoute: () => (state.route ? { name: state.route } : undefined),
    },
  } as never;
  return { ref, state };
}

function renderProvider(route: string | null = 'Landing') {
  const nav = makeNavRef(route);
  const utils = render(
    <ScreensaverProvider navigationRef={nav.ref}>
      <Text>home screen</Text>
    </ScreensaverProvider>
  );
  return { ...utils, nav };
}

const advance = (ms: number) =>
  act(() => {
    jest.advanceTimersByTime(ms);
  });

describe('ScreensaverProvider', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    sensorProps = null;
    mockEvents.current = [makeEvent()];
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('does not show the screensaver before the idle period has passed', () => {
    renderProvider();
    advance(SCREENSAVER_IDLE_MS - 5_000);
    expect(screen.queryByTestId('screensaver')).toBeNull();
  });

  it('shows the upcoming events once the home screen has been idle long enough', () => {
    renderProvider();
    advance(SCREENSAVER_IDLE_MS + 2_000);

    expect(screen.getByTestId('screensaver')).toBeTruthy();
    expect(screen.getByText('Midsummer Celebration')).toBeTruthy();
    expect(screen.getByText('Lake Tahoe')).toBeTruthy();
    expect(screen.getByText('From $25')).toBeTruthy();
  });

  it('makes it clear that touching the screen ends the screensaver', () => {
    renderProvider();
    advance(SCREENSAVER_IDLE_MS + 2_000);

    expect(screen.getByText('Touch anywhere to check in')).toBeTruthy();
    expect(screen.getByText(/Tap the screen to end this screensaver/)).toBeTruthy();
    expect(screen.getByLabelText(/Touch anywhere to close it/)).toBeTruthy();
  });

  it('shows a welcome slide when there are no upcoming events', () => {
    mockEvents.current = [];
    renderProvider();
    advance(SCREENSAVER_IDLE_MS + 2_000);

    expect(screen.getByText('Welcome to the cabin')).toBeTruthy();
    expect(screen.getByText('Touch anywhere to check in')).toBeTruthy();
  });

  it('ends when the screen is touched, and stays off for another full idle period', () => {
    renderProvider();
    advance(SCREENSAVER_IDLE_MS + 2_000);

    fireEvent.press(screen.getByTestId('screensaver'));
    expect(screen.queryByTestId('screensaver')).toBeNull();
    expect(screen.getByText('home screen')).toBeTruthy();

    advance(SCREENSAVER_IDLE_MS - 5_000);
    expect(screen.queryByTestId('screensaver')).toBeNull();

    advance(10_000);
    expect(screen.getByTestId('screensaver')).toBeTruthy();
  });

  it('runs the camera only while the screensaver is showing, and ends on motion', () => {
    renderProvider();
    expect(sensorProps).toBeNull();

    advance(SCREENSAVER_IDLE_MS + 2_000);
    expect(sensorProps).not.toBeNull();
    expect(screen.getByText(/also wakes when you walk up/)).toBeTruthy();

    act(() => sensorProps!.onMotion());
    expect(screen.queryByTestId('screensaver')).toBeNull();
  });

  it('falls back to touch-only when the camera is unavailable', () => {
    renderProvider();
    advance(SCREENSAVER_IDLE_MS + 2_000);

    act(() => sensorProps!.onUnavailable?.());

    // Screensaver stays up, but no longer promises to wake on movement.
    expect(screen.getByTestId('screensaver')).toBeTruthy();
    expect(screen.queryByText(/also wakes when you walk up/)).toBeNull();
    expect(screen.getByText(/Tap the screen to end this screensaver/)).toBeTruthy();
  });

  it('never starts while a guest is on another screen', () => {
    renderProvider('CheckIn');
    advance(SCREENSAVER_IDLE_MS * 3);
    expect(screen.queryByTestId('screensaver')).toBeNull();
  });

  it('waits a full idle period after returning to the home screen', () => {
    const { nav } = renderProvider('CheckIn');
    advance(SCREENSAVER_IDLE_MS * 2);

    nav.state.route = 'Landing'; // e.g. IdleTimeoutProvider sent the guest home
    advance(2_000);
    expect(screen.queryByTestId('screensaver')).toBeNull();

    advance(SCREENSAVER_IDLE_MS);
    expect(screen.getByTestId('screensaver')).toBeTruthy();
  });

  it('treats touches as activity and keeps postponing the screensaver', () => {
    renderProvider();
    advance(SCREENSAVER_IDLE_MS - 10_000);

    const root = screen.getByText('home screen').parent!.parent!;
    const captured = root.props.onStartShouldSetResponderCapture;
    expect(captured).toBeDefined();
    act(() => {
      expect(captured()).toBe(false); // observes the touch without claiming it
    });

    advance(SCREENSAVER_IDLE_MS - 10_000);
    expect(screen.queryByTestId('screensaver')).toBeNull();
  });
});
