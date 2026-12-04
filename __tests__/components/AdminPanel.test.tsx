import { fireEvent, render, screen } from '@testing-library/react-native';

import { AdminPanel } from '@/components/AdminPanel';
import * as kiosk from '@/modules/kiosk-lock';

jest.mock('@/modules/kiosk-lock', () => ({
  getKioskStatus: jest.fn(() => ({ isDeviceOwner: true, isLocked: true, suspended: false })),
  exitKioskMode: jest.fn(),
  releaseDeviceOwner: jest.fn(),
}));

describe('AdminPanel', () => {
  beforeEach(() => jest.clearAllMocks());

  it('opens without a PIN in development when none is configured', () => {
    render(<AdminPanel onClose={jest.fn()} />);
    expect(screen.getByText('Exit kiosk mode')).toBeTruthy();
    expect(screen.getByText(/Device owner: yes/)).toBeTruthy();
  });

  it('exits kiosk mode when asked', () => {
    render(<AdminPanel onClose={jest.fn()} />);
    fireEvent.press(screen.getByText('Exit kiosk mode'));
    expect(kiosk.exitKioskMode).toHaveBeenCalledTimes(1);
  });

  it('closes from the Close button', () => {
    const onClose = jest.fn();
    render(<AdminPanel onClose={onClose} />);
    fireEvent.press(screen.getByText('Close'));
    expect(onClose).toHaveBeenCalled();
  });
});
