import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { SignFlow, SignReview } from '@/components/SignFlow';
import type { CoverageOutcome } from '@/hooks/useCheckIn';
import { guardianTask, lateGuestTask } from '@/lib/signers';
import type { SigningTask } from '@/lib/signers';
import { buildHostAgreement, buildWaiverDocument } from '@/lib/waiver';

// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('@/components/SignaturePad', () => require('../../test/__mocks__/signaturePadMock'));

const waiver = buildWaiverDocument(null);
const hostAgreement = buildHostAgreement('Tahoe Cabin');
const SCROLL_TO_END = {
  nativeEvent: {
    layoutMeasurement: { height: 600, width: 800 },
    contentOffset: { y: 2000, x: 0 },
    contentSize: { height: 2500, width: 800 },
  },
};

const NONE: CoverageOutcome = { status: 'invalid', reason: 'none' };
const VALID: CoverageOutcome = {
  status: 'valid',
  waiverVersion: '2026-12-03.2',
  signedAt: '2026-06-01T12:00:00Z',
  expiresAt: '2099-06-01T12:00:00Z',
};

const member: SigningTask = {
  key: 'member',
  role: 'member',
  suggestedName: 'Jane Member',
};
const guest: SigningTask = {
  key: 'adult-1',
  role: 'adult_guest',
  suggestedName: 'Sam Smith',
};

type Props = Parameters<typeof SignFlow>[0];

function renderFlow(task: SigningTask, extra: Partial<Props> = {}) {
  const onLookup = jest.fn(async () => NONE as CoverageOutcome);
  const onReturning = jest.fn(() => null as string | null);
  const onSubmit = jest.fn(() => null as string | null);
  const onBack = jest.fn();
  const onUsePaper = jest.fn();
  render(
    <SignFlow
      waiver={waiver}
      task={task}
      uncoveredMinors={[]}
      hostAgreement={null}
      onLookup={onLookup}
      onReturning={onReturning}
      onSubmit={onSubmit}
      onBack={onBack}
      onUsePaper={onUsePaper}
      {...extra}
    />
  );
  return { onLookup, onReturning, onSubmit, onBack, onUsePaper };
}

/** Get past the "have you signed before?" step (guests) to the reader. */
async function toReader() {
  const firstVisit = screen.queryByText(/First visit, or signing for a child/);
  if (firstVisit) fireEvent.press(firstVisit);
  await screen.findByTestId('waiver-scroll');
}

async function readToEnd() {
  await toReader();
  fireEvent.scroll(screen.getByTestId('waiver-scroll'), SCROLL_TO_END);
  fireEvent.press(screen.getByText('I’ve read it — continue'));
}

function tickBoth() {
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
}

describe('SignFlow: reading and signing', () => {
  it('shows the electronic consent, rules and release on screen before any signing', async () => {
    renderFlow(guardianTask(1));
    await toReader();

    expect(screen.getByText('Signing electronically')).toBeTruthy();
    expect(screen.getByText(/RELEASE OF LIABILITY AND WAIVER OF ORDINARY NEGLIGENCE/)).toBeTruthy();
    expect(screen.getByText(/If you are signing for a child/)).toBeTruthy();
    expect(screen.getByText(/later visits for 12 months/)).toBeTruthy();
    expect(screen.queryByText('I Agree & Sign')).toBeNull();
  });

  it('offers the paper book while reading', async () => {
    const { onUsePaper } = renderFlow(guardianTask(1));
    await toReader();
    fireEvent.press(screen.getByText('Use the paper book'));
    expect(onUsePaper).toHaveBeenCalled();
  });

  it('lets a guardian remove a child they added, but not the children from the booking', async () => {
    const { onSubmit } = renderFlow(guardianTask(1), {
      uncoveredMinors: [{ key: 'child-g3', first_name: 'Kid', last_name: 'Smith' }],
    });
    await readToEnd();

    // The child named on the booking can be unticked but not removed.
    expect(screen.queryByLabelText('Remove child')).toBeNull();

    fireEvent.press(screen.getByText('+ Add a child'));
    fireEvent.press(screen.getByText('+ Add a child'));
    expect(screen.getAllByLabelText('Child first name')).toHaveLength(2);
    expect(screen.getAllByLabelText('Remove child')).toHaveLength(2);

    // Remove the first added row, keeping what was typed into the second.
    fireEvent.changeText(screen.getAllByLabelText('Child first name')[1]!, 'Second');
    fireEvent.press(screen.getAllByLabelText('Remove child')[0]!);
    expect(screen.getAllByLabelText('Child first name')).toHaveLength(1);
    expect(screen.getByLabelText('Child first name').props.value).toBe('Second');

    // A row added after a removal doesn't clash with the one that is left.
    fireEvent.press(screen.getByText('+ Add a child'));
    fireEvent.changeText(screen.getAllByLabelText('Child first name')[1]!, 'Third');
    expect(screen.getAllByLabelText('Child first name').map((i) => i.props.value)).toEqual([
      'Second',
      'Third',
    ]);

    fireEvent.press(screen.getAllByLabelText('Remove child')[0]!);
    fireEvent.press(screen.getAllByLabelText('Remove child')[0]!);
    expect(screen.queryByLabelText('Remove child')).toBeNull();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('lets a late arrival choose to sign as a parent/guardian and list their children', async () => {
    const { onSubmit } = renderFlow(lateGuestTask(1));
    await readToEnd();

    expect(screen.queryByText('Children you are signing for')).toBeNull();
    fireEvent.press(screen.getByText('Parent / guardian of a child'));
    expect(screen.getByText('Children you are signing for')).toBeTruthy();

    fireEvent.press(screen.getByText('+ Add a child'));
    fireEvent.changeText(screen.getByLabelText('Child first name'), 'Kid');
    fireEvent.changeText(screen.getByLabelText('Child last name'), 'Parent');
    fireEvent.changeText(screen.getByLabelText('Full name'), 'Pat Parent');
    fireEvent.changeText(screen.getByLabelText('Phone'), '530-555-0101');
    tickBoth();
    fireEvent.press(screen.getByLabelText('Draw signature'));
    fireEvent.press(screen.getByText('I Agree & Sign'));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        role: 'parent_guardian',
        fullName: 'Pat Parent',
        consentElectronic: true,
        releaseAcknowledged: true,
        minors: [{ key: 'child-manual-1', first_name: 'Kid', last_name: 'Parent' }],
      })
    );
  });

  it('prefills uncovered children for a guardian block and shows the validation message', async () => {
    const onSubmit = jest.fn(() => 'Enter the first and last name of each child.');
    renderFlow(guardianTask(1), {
      onSubmit,
      uncoveredMinors: [{ key: 'child-1', first_name: 'Kid', last_name: '' }],
    });
    await readToEnd();

    fireEvent.press(screen.getByText('I Agree & Sign'));
    expect(screen.getByText('Enter the first and last name of each child.')).toBeTruthy();
  });

  it('has no way to skip someone: the only exits are back to the list or paper', async () => {
    renderFlow(guest);
    expect(screen.getByText(/Hand the tablet to Sam Smith/)).toBeTruthy();
    expect(screen.queryByText(/isn’t here yet/)).toBeNull();
    expect(screen.getByText('Use the paper sign-in book instead')).toBeTruthy();

    fireEvent.press(screen.getByText(/First visit, or signing for a child/));
    await screen.findByTestId('waiver-scroll');
    expect(screen.queryByText(/isn’t here yet/)).toBeNull();
  });

  it('lets people go back to the list of everyone without signing', async () => {
    const { onBack } = renderFlow(guest);
    fireEvent.press(screen.getByText('‹ Back to everyone'));
    expect(onBack).toHaveBeenCalled();
  });

  it('shows no back bar when there is no list to go back to (late arrivals)', async () => {
    renderFlow(guest, { onBack: undefined });
    expect(screen.queryByText('‹ Back to everyone')).toBeNull();
  });

  it('shows the member sign-in heading', async () => {
    renderFlow(member);
    await readToEnd();
    expect(screen.getByText('Member sign-in')).toBeTruthy();
  });

  it('states the electronic-signature consent next to the sign button', async () => {
    renderFlow(lateGuestTask(1));
    await readToEnd();
    expect(screen.getByText(/you consent to sign electronically/)).toBeTruthy();
  });

  it('puts the host responsibility agreement in front of the member, with its own checkbox', async () => {
    const { onSubmit } = renderFlow(member, { hostAgreement });
    await readToEnd();

    expect(screen.getByText('Host responsibility for this reservation')).toBeTruthy();
    expect(screen.getByText(/I cannot sign the liability release for another adult/i)).toBeTruthy();

    fireEvent.changeText(screen.getByLabelText('Full name'), 'Jane Member');
    tickBoth();
    fireEvent.press(
      screen.getByLabelText('I accept the host responsibility agreement for this reservation')
    );
    fireEvent.press(screen.getByLabelText('Draw signature'));
    fireEvent.press(screen.getByText('I Agree & Sign'));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ role: 'member', hostAgreementAcknowledged: true })
    );
  });

  it('does not show the host agreement to guests', async () => {
    renderFlow(guest, { hostAgreement });
    await readToEnd();
    expect(screen.queryByText('Host responsibility for this reservation')).toBeNull();
  });
});

describe('SignFlow: returning visitors', () => {
  it('looks the member up automatically and says welcome back, with the host agreement', async () => {
    const onLookup = jest.fn(async () => VALID);
    const { onReturning } = renderFlow(member, {
      hostAgreement,
      seasonalNotice: 'Fire ban in effect.',
      onLookup,
    });

    expect(await screen.findByText('Welcome back, Jane Member')).toBeTruthy();
    expect(onLookup).toHaveBeenCalled();
    expect(screen.getByText(/Waiver v2026-12-03.2 signed/)).toBeTruthy();
    expect(screen.getByText('Fire ban in effect.')).toBeTruthy();
    expect(screen.getByText('Host responsibility for this reservation')).toBeTruthy();

    // The member's host agreement is still required on every stay.
    onReturning.mockReturnValueOnce('Please accept the host responsibility agreement.');
    fireEvent.press(screen.getByText('Check in for this stay'));
    expect(
      await screen.findByText('Please accept the host responsibility agreement.')
    ).toBeTruthy();

    fireEvent.press(
      screen.getByLabelText('I accept the host responsibility agreement for this reservation')
    );
    fireEvent.press(screen.getByText('Check in for this stay'));
    expect(onReturning).toHaveBeenLastCalledWith(
      expect.objectContaining({ fullName: 'Jane Member', hostAgreementAcknowledged: true }),
      expect.objectContaining({ status: 'valid' })
    );
  });

  it('falls back to the full waiver when the member has no valid signature', async () => {
    renderFlow(member, { onLookup: jest.fn(async () => NONE) });
    expect(await screen.findByTestId('waiver-scroll')).toBeTruthy();
    expect(screen.queryByText(/Welcome back/)).toBeNull();
  });

  it('never skips the waiver when the lookup is unavailable (offline)', async () => {
    renderFlow(member, { onLookup: jest.fn(async () => ({ status: 'unavailable' }) as const) });
    expect(await screen.findByText(/couldn’t check for an earlier signature/)).toBeTruthy();
    expect(screen.getByTestId('waiver-scroll')).toBeTruthy();
  });

  it('explains why they must sign again when the waiver changed or expired', async () => {
    renderFlow(member, {
      onLookup: jest.fn(async () => ({ status: 'invalid', reason: 'outdated' }) as const),
    });
    expect(await screen.findByText(/rules or release have changed/)).toBeTruthy();
  });

  it('says the signature is more than 12 months old when it expired', async () => {
    renderFlow(member, {
      onLookup: jest.fn(async () => ({ status: 'invalid', reason: 'expired' }) as const),
    });
    expect(await screen.findByText(/more than 12 months old/)).toBeTruthy();
  });

  it('asks guests who they are, matching on name plus email, then welcomes them back', async () => {
    const onLookup = jest.fn(async () => VALID);
    const { onReturning } = renderFlow(guest, { onLookup });

    expect(screen.getByText('Have you signed in here before?')).toBeTruthy();

    // Needs a name and a way to match.
    fireEvent.press(screen.getByText('Find my waiver'));
    expect(screen.getByText('Please type your full name (first and last).')).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText('Full name to look up'), 'Sam Smith');
    fireEvent.press(screen.getByText('Find my waiver'));
    expect(screen.getByText('Please add the email you signed with.')).toBeTruthy();
    expect(screen.queryByLabelText('Phone to look up')).toBeNull();
    expect(onLookup).not.toHaveBeenCalled();

    fireEvent.changeText(screen.getByLabelText('Email to look up'), 'not-an-email');
    fireEvent.press(screen.getByText('Find my waiver'));
    expect(screen.getByText('That email address doesn’t look right.')).toBeTruthy();
    expect(onLookup).not.toHaveBeenCalled();

    fireEvent.changeText(screen.getByLabelText('Email to look up'), 'sam@example.com');
    fireEvent.press(screen.getByText('Find my waiver'));

    expect(await screen.findByText('Welcome back, Sam Smith')).toBeTruthy();
    expect(onLookup).toHaveBeenCalledWith(
      expect.objectContaining({ role: 'adult_guest' }),
      expect.objectContaining({ fullName: 'Sam Smith', email: 'sam@example.com' })
    );
    // Guests do not see the host agreement.
    expect(screen.queryByText('Host responsibility for this reservation')).toBeNull();

    fireEvent.press(screen.getByText('Check in for this stay'));
    expect(onReturning).toHaveBeenCalledWith(
      expect.objectContaining({ fullName: 'Sam Smith', email: 'sam@example.com' }),
      expect.objectContaining({ status: 'valid' })
    );
  });

  it('sends a guest with no waiver on file to the reader and keeps what they typed', async () => {
    renderFlow(guest, { onLookup: jest.fn(async () => NONE) });
    fireEvent.changeText(screen.getByLabelText('Full name to look up'), 'Sam Smith');
    fireEvent.changeText(screen.getByLabelText('Email to look up'), 'sam@example.com');
    fireEvent.press(screen.getByText('Find my waiver'));

    await waitFor(() => expect(screen.getByTestId('waiver-scroll')).toBeTruthy());
    fireEvent.scroll(screen.getByTestId('waiver-scroll'), SCROLL_TO_END);
    fireEvent.press(screen.getByText('I’ve read it — continue'));

    expect(screen.getByLabelText('Full name').props.value).toBe('Sam Smith');
    expect(screen.getByLabelText('Email').props.value).toBe('sam@example.com');
  });

  it('lets a returning adult choose to review and sign again', async () => {
    renderFlow(member, { onLookup: jest.fn(async () => VALID) });
    fireEvent.press(await screen.findByText('Review and sign the waiver again'));
    expect(await screen.findByTestId('waiver-scroll')).toBeTruthy();
  });

  it('never offers the quick path for a parent/guardian signing for children', async () => {
    const { onLookup } = renderFlow(guardianTask(1));
    expect(await screen.findByTestId('waiver-scroll')).toBeTruthy();
    expect(screen.queryByText('Have you signed in here before?')).toBeNull();
    expect(onLookup).not.toHaveBeenCalled();
  });
});

describe('SignFlow: review fixes', () => {
  it('enables Continue when the waiver fits on screen, whichever measurement arrives first', async () => {
    renderFlow(guardianTask(1));
    const scroll = await screen.findByTestId('waiver-scroll');

    // Content size first, then layout: previously this left Continue disabled forever.
    fireEvent(scroll, 'contentSizeChange', 800, 400);
    fireEvent(scroll, 'layout', { nativeEvent: { layout: { width: 800, height: 600 } } });

    expect(screen.queryByText('Scroll to the bottom to continue.')).toBeNull();
    fireEvent.press(screen.getByText('I’ve read it — continue'));
    expect(await screen.findByText('I Agree & Sign')).toBeTruthy();
  });

  it('still requires scrolling when the waiver is taller than the screen', async () => {
    renderFlow(guardianTask(1));
    const scroll = await screen.findByTestId('waiver-scroll');
    fireEvent(scroll, 'layout', { nativeEvent: { layout: { width: 800, height: 600 } } });
    fireEvent(scroll, 'contentSizeChange', 800, 2500);
    expect(screen.getByText('Scroll to the bottom to continue.')).toBeTruthy();
  });

  it('enables Continue when the fling ends at the bottom without a final throttled scroll event', async () => {
    renderFlow(guardianTask(1));
    const scroll = await screen.findByTestId('waiver-scroll');
    fireEvent(scroll, 'layout', { nativeEvent: { layout: { width: 800, height: 600 } } });
    fireEvent(scroll, 'contentSizeChange', 800, 2500);

    // Last throttled onScroll stopped well short of the end.
    fireEvent.scroll(scroll, {
      nativeEvent: {
        layoutMeasurement: { height: 600, width: 800 },
        contentOffset: { y: 1700, x: 0 },
        contentSize: { height: 2500, width: 800 },
      },
    });
    expect(screen.getByText('Scroll to the bottom to continue.')).toBeTruthy();

    // Momentum end reports the real resting position at the bottom.
    fireEvent(scroll, 'momentumScrollEnd', SCROLL_TO_END);
    expect(screen.queryByText('Scroll to the bottom to continue.')).toBeNull();
  });

  it('keeps children named on the booking bound to their names; blanks and new children are editable', async () => {
    const { onSubmit } = renderFlow(guardianTask(1), {
      uncoveredMinors: [
        { key: 'child-1', first_name: 'Alex', last_name: 'Smith' },
        { key: 'child-extra-2', first_name: '', last_name: '' },
      ],
    });
    await readToEnd();

    // Alex is shown as fixed text, not an input that could be retyped as another child.
    expect(screen.getByText('Alex Smith')).toBeTruthy();
    expect(screen.getAllByLabelText('Child first name')).toHaveLength(1);

    // A guardian can leave a named child out.
    fireEvent.press(screen.getByLabelText('Include Alex'));
    fireEvent.changeText(screen.getByLabelText('Child first name'), 'Sam');
    fireEvent.changeText(screen.getByLabelText('Child last name'), 'Smith');
    fireEvent.changeText(screen.getByLabelText('Full name'), 'Pat Parent');
    fireEvent.changeText(screen.getByLabelText('Phone'), '530-555-0101');
    tickBoth();
    fireEvent.press(screen.getByLabelText('Draw signature'));
    fireEvent.press(screen.getByText('I Agree & Sign'));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        minors: [{ key: 'child-extra-2', first_name: 'Sam', last_name: 'Smith' }],
      })
    );
  });

  describe('pending lookups', () => {
    const deferred = () => {
      let resolve!: (v: CoverageOutcome) => void;
      const promise = new Promise<CoverageOutcome>((r) => {
        resolve = r;
      });
      return { promise, resolve };
    };

    it('lets the member skip a stalled check and ignores its late result', async () => {
      const lookup = deferred();
      renderFlow(member, { onLookup: jest.fn(() => lookup.promise) });

      fireEvent.press(await screen.findByText('Skip the check and sign instead'));
      expect(await screen.findByTestId('waiver-scroll')).toBeTruthy();

      await act(async () => {
        lookup.resolve(VALID);
      });

      // Still reading; the late "valid" did not yank them to Welcome.
      expect(screen.queryByText(/Welcome back/)).toBeNull();
      expect(screen.getByTestId('waiver-scroll')).toBeTruthy();
    });

    it('offers the paper book while the member check is pending', async () => {
      const { onUsePaper } = renderFlow(member, { onLookup: jest.fn(() => new Promise(() => {})) });
      fireEvent.press(await screen.findByText('Use the paper sign-in book'));
      expect(onUsePaper).toHaveBeenCalled();
    });

    it('a guest who picks "first visit" is not moved by a lookup that finishes afterwards', async () => {
      const lookup = deferred();
      renderFlow(guest, { onLookup: jest.fn(() => lookup.promise) });
      fireEvent.changeText(screen.getByLabelText('Full name to look up'), 'Sam Smith');
      fireEvent.changeText(screen.getByLabelText('Email to look up'), 'sam@example.com');
      fireEvent.press(screen.getByText('Find my waiver'));

      fireEvent.press(screen.getByText(/First visit, or signing for a child/));
      expect(await screen.findByTestId('waiver-scroll')).toBeTruthy();

      await act(async () => {
        lookup.resolve(VALID);
      });

      expect(screen.queryByText(/Welcome back/)).toBeNull();
      expect(screen.getByTestId('waiver-scroll')).toBeTruthy();
    });
  });

  it('keeps what a guest typed on the "signed before?" page when they pick "first visit"', async () => {
    renderFlow(guest);
    fireEvent.changeText(screen.getByLabelText('Full name to look up'), 'Sam Smith');
    fireEvent.changeText(screen.getByLabelText('Email to look up'), 'sam@example.com');
    fireEvent.press(screen.getByText(/First visit, or signing for a child/));

    await screen.findByTestId('waiver-scroll');
    fireEvent.scroll(screen.getByTestId('waiver-scroll'), SCROLL_TO_END);
    fireEvent.press(screen.getByText('I’ve read it — continue'));

    expect((await screen.findByLabelText('Full name')).props.value).toBe('Sam Smith');
    expect(screen.getByLabelText('Email').props.value).toBe('sam@example.com');
  });

  it('sends a returning adult back to the waiver if it expired while the welcome screen was open', async () => {
    const onReturning = jest.fn(() => null as string | null);
    renderFlow(member, {
      onReturning,
      onLookup: jest.fn(async () => ({
        ...VALID,
        expiresAt: new Date(Date.now() - 1000).toISOString(),
      })),
    });

    fireEvent.press(await screen.findByText('Check in for this stay'));

    expect(onReturning).not.toHaveBeenCalled();
    expect(await screen.findByText(/more than 12 months old/)).toBeTruthy();
    expect(screen.getByTestId('waiver-scroll')).toBeTruthy();
  });
});

describe('SignReview', () => {
  const base = {
    signatures: [],
    returning: [],
    error: null,
    onSubmit: jest.fn(),
    onAddAnother: jest.fn(),
  } as const;

  it('disables "+ Add another person" while the save is in flight', () => {
    const onAddAnother = jest.fn();
    render(<SignReview {...base} mode="late_guest" isSubmitting onAddAnother={onAddAnother} />);
    fireEvent.press(screen.getByText('+ Add another person'));
    expect(onAddAnother).not.toHaveBeenCalled();
  });

  it('allows adding another person when nothing is being saved', () => {
    const onAddAnother = jest.fn();
    render(
      <SignReview {...base} mode="late_guest" isSubmitting={false} onAddAnother={onAddAnother} />
    );
    fireEvent.press(screen.getByText('+ Add another person'));
    expect(onAddAnother).toHaveBeenCalled();
  });
});
