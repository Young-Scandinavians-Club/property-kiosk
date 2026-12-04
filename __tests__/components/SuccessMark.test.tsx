import { render, screen } from '@testing-library/react-native';

import { SuccessMark } from '@/components/SuccessMark';

describe('SuccessMark', () => {
  it('renders an accessible success image', () => {
    render(<SuccessMark />);
    expect(screen.getByLabelText('Success')).toBeTruthy();
  });
});
