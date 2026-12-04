import { fireEvent, render, screen } from '@testing-library/react-native';

import { PartyRoster } from '@/components/PartyRoster';
import type { Roster } from '@/lib/roster';

const base: Roster = {
  adults: [],
  children: [],
  guardianTaskKey: null,
  nextTaskKey: null,
  nextName: null,
  memberDone: true,
  allDone: false,
  waiting: 0,
};

const handlers = () => ({
  isSubmitting: false,
  error: null,
  onOpen: jest.fn(),
  onSubmit: jest.fn(),
  onUsePaper: jest.fn(),
});

describe('PartyRoster', () => {
  it('shows who already signed for this stay and who still needs to', () => {
    const roster: Roster = {
      ...base,
      adults: [
        {
          taskKey: 'member',
          name: 'Anna Berg',
          role: 'member',
          status: 'signed',
          done: true,
          earlier: true,
        },
        {
          taskKey: 'adult-g2',
          name: 'Lars Berg',
          role: 'adult_guest',
          status: 'pending',
          done: false,
          earlier: false,
        },
      ],
      nextTaskKey: 'adult-g2',
      nextName: 'Lars Berg',
      waiting: 1,
    };
    const h = handlers();
    render(<PartyRoster roster={roster} {...h} lateGuest />);

    expect(screen.getByText('Everyone on this booking')).toBeTruthy();
    expect(screen.getByText('Already signed for this stay')).toBeTruthy();
    expect(screen.getByText('Adult guest · needs to sign')).toBeTruthy();

    fireEvent.press(screen.getByText('Sign now'));
    expect(h.onOpen).toHaveBeenCalledWith('adult-g2');
  });

  it('does not auto-submit or ask to leave when everyone was already signed', () => {
    const roster: Roster = {
      ...base,
      adults: [
        {
          taskKey: 'member',
          name: 'Anna Berg',
          role: 'member',
          status: 'signed',
          done: true,
          earlier: true,
        },
      ],
      allDone: true,
    };
    const h = handlers();
    const onDone = jest.fn();
    render(
      <PartyRoster roster={roster} {...h} lateGuest hasNewSignatures={false} onDone={onDone} />
    );

    expect(screen.getByText(/already signed. There’s nothing more to do/)).toBeTruthy();
    expect(h.onSubmit).not.toHaveBeenCalled();

    fireEvent.press(screen.getByText('Done'));
    expect(onDone).toHaveBeenCalled();
    expect(h.onSubmit).not.toHaveBeenCalled();
  });

  it('lets a late arrival add someone who is not on the list', () => {
    const h = handlers();
    const onAddPerson = jest.fn();
    render(<PartyRoster roster={base} {...h} lateGuest onAddPerson={onAddPerson} />);

    fireEvent.press(screen.getByText('Someone not listed? Add them'));
    expect(onAddPerson).toHaveBeenCalled();
  });
});
