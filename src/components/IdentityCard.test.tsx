// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { IdentityCard } from './IdentityCard';
import { initialFromName } from '../lib/avatar';

// Minimal owner row for the inline name-editor tests: an unnamed persona.
const unnamedOwnerRow = {
  type: 'owner',
  identity: {
    displayName: '',
    publicKey: 'bb'.repeat(32),
    keypairType: 'persona',
  },
} as never;
const unnamedResolved = {
  displayName: 'Persona',   // fallback applied
  displayNameIsSet: false,
  publicKey: 'bb'.repeat(32),
  type: 'Persona',
  isDependant: false,
};

// Construct a minimal valid `row` that the component accepts.
// Adjust shape to match the actual `IdentityRow` type from carousel-utils.
function dependantRow(overrides: Partial<any> = {}) {
  return {
    type: 'dependant',
    dependant: {
      id: 'dep-1',
      guardianPubkey: '0'.repeat(64),
      displayName: 'Lily',
      naturalPerson: { publicKey: '0'.repeat(64), privateKey: '0'.repeat(64), displayName: 'Lily' },
      persona: { publicKey: '1'.repeat(64), privateKey: '1'.repeat(64), displayName: 'Lily' },
      derivationPath: 'dependant-0',
      createdAt: Date.now(),
      autonomyStage: 'guardian-managed',
      primaryKeypair: 'natural-person',
      ...overrides,
    },
  } as any;
}

function resolvedLily() {
  return {
    displayName: 'Lily',
    displayNameIsSet: true,
    publicKey: '0'.repeat(64),
    type: 'Dependant',
    isDependant: true,
    dependantId: 'dep-1',
  };
}

describe('IdentityCard — image / avatar', () => {
  it('renders the initial when no photoHash is set', () => {
    render(<IdentityCard row={dependantRow({ displayName: 'Lily' })} resolved={resolvedLily()} childMode={false} />);
    expect(screen.getByText(initialFromName('Lily'))).toBeDefined();
  });

  it('renders an img element when photoUrl is provided', () => {
    render(
      <IdentityCard
        row={dependantRow({ displayName: 'Lily' })}
        resolved={resolvedLily()}
       
        childMode={false}
        photoUrl="https://example.com/lily.jpg"
      />
    );
    const img = screen.getByAltText("Lily's image") as HTMLImageElement;
    expect(img).toBeDefined();
    expect(img.src).toContain('lily.jpg');
  });
});

// Minimal props for Pro pill tests using an owner row.
const baseOwnerRow = {
  type: 'owner',
  identity: {
    displayName: 'Alice',
    publicKey: 'aa'.repeat(32),
    keypairType: 'natural-person',
  },
} as never;
const baseResolved = {
  displayName: 'Alice',
  displayNameIsSet: true,
  publicKey: 'aa'.repeat(32),
  type: 'Owner',
  isDependant: false,
};

describe('IdentityCard — Pro pill', () => {
  it('renders Pro pill when proAnchorActive is true', () => {
    render(
      <IdentityCard
        row={baseOwnerRow}
        resolved={baseResolved}
       
        childMode={false}
        proAnchorActive={true}
        onProPillTap={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: /Pro — tap to open Professional Dashboard/i })).toBeDefined();
  });

  it('does not render Pro pill when proAnchorActive is false', () => {
    render(
      <IdentityCard
        row={baseOwnerRow}
        resolved={baseResolved}
       
        childMode={false}
        proAnchorActive={false}
      />
    );
    expect(screen.queryByRole('button', { name: /Pro/i })).toBeNull();
  });

  it('calls onProPillTap when Pro pill is tapped', () => {
    const onProPillTap = vi.fn();
    render(
      <IdentityCard
        row={baseOwnerRow}
        resolved={baseResolved}
       
        childMode={false}
        proAnchorActive={true}
        onProPillTap={onProPillTap}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /Pro — tap to open Professional Dashboard/i }));
    expect(onProPillTap).toHaveBeenCalledOnce();
  });
});

describe('IdentityCard — dependant pairing status', () => {
  it('shows "No phone paired" when unpaired', () => {
    render(<IdentityCard row={dependantRow()} resolved={resolvedLily()} childMode={false} pairingStatus={{ paired: false }} />);
    expect(screen.getByText('No phone paired')).toBeDefined();
  });

  it('shows "Paired" when paired (no timestamp)', () => {
    render(<IdentityCard row={dependantRow()} resolved={resolvedLily()} childMode={false} pairingStatus={{ paired: true }} />);
    expect(screen.getByText(/Paired/)).toBeDefined();
  });

  it('shows nothing pairing-related when pairingStatus is null/undefined', () => {
    render(<IdentityCard row={dependantRow()} resolved={resolvedLily()} childMode={false} />);
    expect(screen.queryByText(/Paired/)).toBeNull();
    expect(screen.queryByText(/No phone paired/)).toBeNull();
  });
});

describe('IdentityCard — inline name editor', () => {
  it('shows the inline input for any unnamed persona with onRenameActive', () => {
    const { container } = render(
      <IdentityCard
        row={unnamedOwnerRow}
        resolved={unnamedResolved}
       
        childMode={false}
        onRenameActive={vi.fn()}
      />,
    );
    const input = screen.getByPlaceholderText('Add your name / handle') as HTMLInputElement;
    expect(input).toBeDefined();
    // The card-name div must NOT exist (replaced by the input)
    expect(container.querySelector('.card-name')).toBeNull();
  });

  it('calls onRenameActive with the typed name on blur', () => {
    const onRenameActive = vi.fn();
    render(
      <IdentityCard
        row={unnamedOwnerRow}
        resolved={unnamedResolved}
       
        childMode={false}
        onRenameActive={onRenameActive}
      />,
    );
    const input = screen.getByPlaceholderText('Add your name / handle') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'DarkWolf99' } });
    fireEvent.blur(input);
    expect(onRenameActive).toHaveBeenCalledWith('DarkWolf99');
  });

  it('calls onRenameActive on Enter key', () => {
    const onRenameActive = vi.fn();
    render(
      <IdentityCard
        row={unnamedOwnerRow}
        resolved={unnamedResolved}
       
        childMode={false}
        onRenameActive={onRenameActive}
      />,
    );
    const input = screen.getByPlaceholderText('Add your name / handle') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'SilverFox' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onRenameActive).toHaveBeenCalledWith('SilverFox');
  });

  it('does NOT call onRenameActive when the input is blank', () => {
    const onRenameActive = vi.fn();
    render(
      <IdentityCard
        row={unnamedOwnerRow}
        resolved={unnamedResolved}
       
        childMode={false}
        onRenameActive={onRenameActive}
      />,
    );
    const input = screen.getByPlaceholderText('Add your name / handle') as HTMLInputElement;
    fireEvent.blur(input); // blur with empty value
    expect(onRenameActive).not.toHaveBeenCalled();
  });

  it('shows the regular card-name text when name is set (displayNameIsSet true)', () => {
    render(
      <IdentityCard
        row={baseOwnerRow}
        resolved={baseResolved}
       
        childMode={false}
        onRenameActive={vi.fn()}
      />,
    );
    // displayNameIsSet = true → card-name text, no input
    expect(screen.queryByPlaceholderText('Add your name / handle')).toBeNull();
    expect(screen.getByText('Alice')).toBeDefined();
  });

  it('shows the regular card-name text when no onRenameActive is supplied', () => {
    const { container } = render(
      <IdentityCard
        row={unnamedOwnerRow}
        resolved={unnamedResolved}
       
        childMode={false}
      />,
    );
    expect(screen.queryByPlaceholderText('Add your name / handle')).toBeNull();
    // The fallback 'Persona' is rendered as the card-name div (not an input)
    const cardName = container.querySelector('.card-name');
    expect(cardName?.textContent).toBe('Persona');
  });
});

describe('IdentityCard — public kind-0 picture', () => {
  const pubResolved = (pictureUrl?: string) => ({ ...baseResolved, displayName: 'Alice', pictureUrl });
  const renderCard = (pictureUrl?: string, extra: Record<string, unknown> = {}) =>
    render(
      <IdentityCard
        row={baseOwnerRow}
        resolved={pubResolved(pictureUrl)}
       
        childMode={false}
        {...extra}
      />,
    );

  it('shows a valid https pictureUrl with no-referrer when there is no in-app avatar', () => {
    renderCard('https://example.com/alice.jpg');
    const img = screen.getByAltText("Alice's image") as HTMLImageElement;
    expect(img.src).toBe('https://example.com/alice.jpg');
    expect(img.getAttribute('referrerpolicy')).toBe('no-referrer');
  });

  it.each(['javascript:alert(1)', 'http://example.com/a.jpg', 'data:image/png;base64,AAAA'])(
    'ignores unsafe pictureUrl %s and shows the initial',
    (url) => {
      renderCard(url);
      expect(screen.queryByAltText("Alice's image")).toBeNull();
      expect(screen.getByText(initialFromName('Alice'))).toBeDefined();
    },
  );

  it('falls back to the initial when the picture fails to load', () => {
    renderCard('https://example.com/alice.jpg');
    fireEvent.error(screen.getByAltText("Alice's image"));
    expect(screen.queryByAltText("Alice's image")).toBeNull();
    expect(screen.getByText(initialFromName('Alice'))).toBeDefined();
  });

  it('retries when the pictureUrl changes after a failure', () => {
    const { rerender } = renderCard('https://example.com/a.jpg');
    fireEvent.error(screen.getByAltText("Alice's image"));
    rerender(
      <IdentityCard row={baseOwnerRow} resolved={pubResolved('https://example.com/b.jpg')} childMode={false} />,
    );
    expect((screen.getByAltText("Alice's image") as HTMLImageElement).src).toBe('https://example.com/b.jpg');
  });

  it('lets the photoUrl prop win over the public picture', () => {
    renderCard('https://example.com/alice.jpg', { photoUrl: 'https://example.com/override.jpg' });
    expect((screen.getByAltText("Alice's image") as HTMLImageElement).src).toBe('https://example.com/override.jpg');
  });

  it('blurs the public picture with the identity area when blurIdentityNames is on', () => {
    renderCard('https://example.com/alice.jpg', { blurIdentityNames: true });
    const blurred = screen.getByLabelText('Tap to reveal identity');
    expect(blurred.style.filter).toContain('blur');
    expect(blurred.querySelector('img')).toHaveAttribute('alt', '');
    fireEvent.keyDown(blurred, { key: 'Enter' });
    expect(within(blurred).getByAltText("Alice's image")).toBeDefined();
  });
});

it('Handshake remains outside the blur layer and works on a dormant child card', () => {
  const onHandshake = vi.fn();
  const { container } = render(<IdentityCard row={dependantRow()} resolved={resolvedLily()}
    childMode childDormant blurIdentityNames onHandshake={onHandshake} />);
  const button = within(container).getByRole('button', { name: 'Handshake' });
  const blur = within(container).getByLabelText('Tap to reveal identity');
  expect(blur).not.toContainElement(button);
  fireEvent.click(button); expect(onHandshake).toHaveBeenCalledExactlyOnceWith();
  expect(blur).toHaveStyle({ filter: 'blur(6px)' });
});

describe('IdentityCard — known-places strip and contacts pill', () => {
  const ownerRow = {
    type: 'owner',
    identity: { displayName: 'Alice', publicKey: 'aa'.repeat(32), keypairType: 'persona' },
  } as never;
  const ownerResolved = {
    displayName: 'Alice',
    displayNameIsSet: true,
    publicKey: 'aa'.repeat(32),
    type: 'Persona',
    isDependant: false,
  };

  const placeOf = (key: string, over: Record<string, unknown> = {}) => ({
    id: `${key}:${'aa'.repeat(32)}`, pubkey: 'aa'.repeat(32), placeKey: key, kind: 'sign-in', name: 'Primal',
    origin: 'https://primal.net', channel: 'browser', signer: 'local', firstAt: 1, lastAt: 2, uses: 1, shared: {}, ...over,
  }) as never as import('../types/known-places').KnownPlace;
  const site = (key = 'https://primal.net', over: Record<string, unknown> = {}) => ({ place: placeOf(key, over), badge: null });

  it('renders a chip per place and reports the id on tap, without opening a window', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const onOpenPlace = vi.fn();
    const s = site();
    render(<IdentityCard row={ownerRow} resolved={ownerResolved} childMode={false}
      knownPlaceItems={[s]} onOpenPlace={onOpenPlace} />);
    fireEvent.click(screen.getByRole('button', { name: 'Primal' }));
    expect(onOpenPlace).toHaveBeenCalledWith(s.place.id);
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });

  it('shows a quiet line when the identity is not known anywhere yet — the Scan tile is the invitation', () => {
    const { container } = render(<IdentityCard row={ownerRow} resolved={ownerResolved} childMode={false} knownPlaceItems={[]} />);
    expect(screen.getByText('Not known anywhere yet')).toBeDefined();
    expect(container.querySelector('.kp-strip')).toBeNull();
    expect(screen.getByRole('button', { name: 'Scan a QR code' })).toBeDefined();
  });

  it('shows no strip at all when no places were supplied', () => {
    render(<IdentityCard row={ownerRow} resolved={ownerResolved} childMode={false} />);
    expect(screen.queryByText('Not known anywhere yet')).toBeNull();
  });

  it('shows the contacts count, or an add-first prompt at zero', () => {
    const { rerender } = render(
      <IdentityCard row={ownerRow} resolved={ownerResolved} childMode={false} contactsCount={3} />);
    expect(screen.getByRole('button', { name: "Open this identity's contacts" }).textContent)
      .toContain('3 contacts');
    rerender(<IdentityCard row={ownerRow} resolved={ownerResolved} childMode={false} contactsCount={0} />);
    expect(screen.getByText('Add your first contact')).toBeDefined();
  });

  it('shows one unlock chip on a locked owner card and asks to unlock on tap', () => {
    const onUnlockRequest = vi.fn();
    render(<IdentityCard row={ownerRow} resolved={ownerResolved} childMode={false}
      knownPlaceItems={[]} placesLocked onUnlockRequest={onUnlockRequest} />);
    const chip = screen.getByRole('button', { name: 'Unlock to see where this identity is known' });
    expect(chip.className).toContain('card-launcher-chip--locked');
    fireEvent.click(chip);
    expect(onUnlockRequest).toHaveBeenCalledTimes(1);
  });

  it('shows no unlock chip when unlocked', () => {
    render(<IdentityCard row={ownerRow} resolved={ownerResolved} childMode={false}
      knownPlaceItems={[]} placesLocked={false} onUnlockRequest={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Unlock to see where this identity is known' })).toBeNull();
  });

  it('shows no unlock chip on a dependant row even when locked', () => {
    render(<IdentityCard row={dependantRow()} resolved={resolvedLily()} childMode={false}
      placesLocked onUnlockRequest={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Unlock to see where this identity is known' })).toBeNull();
  });

  it('hides the places strip, contacts pill and Scan on a dependant card', () => {
    render(<IdentityCard row={dependantRow()} resolved={resolvedLily()} childMode={false}
      knownPlaceItems={[site()]} contactsCount={3} />);
    expect(screen.queryByRole('button', { name: 'Primal' })).toBeNull();
    expect(screen.queryByText('Not known anywhere yet')).toBeNull();
    expect(screen.queryByRole('button', { name: "Open this identity's contacts" })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Scan' })).toBeNull();
  });
});

describe('IdentityCard — backdrop control', () => {
  const ownerRow = {
    type: 'owner',
    identity: { displayName: 'Alice', publicKey: 'aa'.repeat(32), keypairType: 'persona' },
  } as never;
  const ownerResolved = {
    displayName: 'Alice', displayNameIsSet: true, publicKey: 'aa'.repeat(32),
    type: 'Persona', isDependant: false,
  };

  it('offers the customise-backdrop control on an owner card', () => {
    render(<IdentityCard row={ownerRow} resolved={ownerResolved} childMode={false} />);
    expect(screen.getByRole('button', { name: 'Customise card backdrop' })).toBeDefined();
  });

  it('offers the backdrop control on a guardian\'s dependant card and in child mode', () => {
    const { rerender } = render(
      <IdentityCard row={dependantRow()} resolved={resolvedLily()} childMode={false} />);
    expect(screen.getByRole('button', { name: 'Customise card backdrop' })).toBeDefined();
    rerender(<IdentityCard row={dependantRow()} resolved={resolvedLily()} childMode />);
    expect(screen.getByRole('button', { name: 'Customise card backdrop' })).toBeDefined();
  });

  it('offers it on a child\'s own phone, dormant or not', () => {
    const { rerender } = render(
      <IdentityCard row={ownerRow} resolved={ownerResolved} childMode={false} childDormant childSignerKind="heartwood" />);
    expect(screen.getByRole('button', { name: 'Customise card backdrop' })).toBeDefined();
    rerender(<IdentityCard row={ownerRow} resolved={ownerResolved} childMode={false} childDormant childSignerKind="guardian-phone" />);
    expect(screen.getByRole('button', { name: 'Customise card backdrop' })).toBeDefined();
    rerender(<IdentityCard row={ownerRow} resolved={ownerResolved} childMode={false} childSignerKind="heartwood" />);
    expect(screen.getByRole('button', { name: 'Customise card backdrop' })).toBeDefined();
  });

  it('hides it once the guardian has unpaired this phone, on a foreign card and on a card with no key', () => {
    const { rerender } = render(
      <IdentityCard row={ownerRow} resolved={ownerResolved} childMode={false} childDormant childSignerKind="unpaired" />);
    expect(screen.queryByRole('button', { name: 'Customise card backdrop' })).toBeNull();
    rerender(<IdentityCard row={ownerRow} resolved={ownerResolved} childMode foreign />);
    expect(screen.queryByRole('button', { name: 'Customise card backdrop' })).toBeNull();
    rerender(<IdentityCard row={ownerRow} resolved={{ ...ownerResolved, publicKey: '' }} childMode={false} />);
    expect(screen.queryByRole('button', { name: 'Customise card backdrop' })).toBeNull();
  });

  it('shows all three action tiles on an owner card', () => {
    const onHandshake = vi.fn();
    render(<IdentityCard row={ownerRow} resolved={ownerResolved} childMode={false} onHandshake={onHandshake} />);
    expect(screen.getByRole('button', { name: 'Scan a QR code' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Handshake' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Show my QR code' })).toBeDefined();
  });
});

describe('IdentityCard — who signs for a paired child', () => {
  const card = (kind: 'guardian-phone' | 'heartwood' | 'heartwood-connecting' | 'heartwood-unreachable' | 'unpaired') =>
    render(<IdentityCard row={dependantRow()} resolved={resolvedLily()} childMode childDormant childSignerKind={kind} cachedGuardianName="Mum" />);

  it('a phone paired straight to the Heartwood whose router is down is connecting, never told to ask the guardian’s phone', () => {
    card('heartwood-connecting');
    expect(screen.getByText('Your family Heartwood signs for you.')).toBeTruthy();
    expect(screen.getByText('Connecting to your family Heartwood…')).toBeTruthy();
    expect(screen.queryByText('This device is dormant.')).toBeNull();
    expect(screen.queryByText(/sign for you on their phone/)).toBeNull();
  });

  it('still connecting after a minute: says the Heartwood cannot be reached and whom to ask', () => {
    card('heartwood-unreachable');
    expect(screen.getByText('Can\'t reach your family Heartwood')).toBeTruthy();
    expect(screen.getByText('It may be switched off or offline. If this keeps happening, tell Mum.')).toBeTruthy();
    expect(screen.queryByText('Connecting to your family Heartwood…')).toBeNull();
    expect(screen.queryByText('Your family Heartwood signs for you.')).toBeNull();
  });

  it('a child on any other stage is told the Heartwood cannot be reached', () => {
    render(<IdentityCard row={dependantRow()} resolved={resolvedLily()} childMode childSignerKind="heartwood-unreachable" cachedGuardianName="Mum" />);
    expect(screen.getByText('Can\'t reach your family Heartwood')).toBeTruthy();
    expect(screen.getByText('It may be switched off or offline. If this keeps happening, tell Mum.')).toBeTruthy();
    expect(screen.getByRole('status')).toBeTruthy();
  });

  it.each(['heartwood', 'heartwood-connecting'] as const)('a child on any other stage sees no notice while the Heartwood is %s', (kind) => {
    render(<IdentityCard row={dependantRow()} resolved={resolvedLily()} childMode childSignerKind={kind} cachedGuardianName="Mum" />);
    expect(screen.queryByText('Can\'t reach your family Heartwood')).toBeNull();
    expect(screen.queryByText('Your family Heartwood signs for you.')).toBeNull();
    expect(screen.queryByText('Connecting to your family Heartwood…')).toBeNull();
  });

  it('dormant + unpaired shows exactly the unpaired notice with Pair again', async () => {
    const onPairAgain = vi.fn();
    render(<IdentityCard row={dependantRow()} resolved={resolvedLily()} childMode childDormant childSignerKind="unpaired" onPairAgain={onPairAgain} cachedGuardianName="Mum" />);
    expect(screen.getByText('Your guardian has unpaired this phone')).toBeTruthy();
    expect(screen.getByText("This phone can't sign in until it's paired again.")).toBeTruthy();
    expect(screen.queryByText('Your family Heartwood signs for you.')).toBeNull();
    expect(screen.queryByText('Can\'t reach your family Heartwood')).toBeNull();
    expect(screen.queryByText('This device is dormant.')).toBeNull();
    expect(screen.getAllByRole('status')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Pair again' }));
    expect(onPairAgain).toHaveBeenCalledTimes(1);
  });

  it('a child on any other stage sees the unpaired notice too', () => {
    render(<IdentityCard row={dependantRow()} resolved={resolvedLily()} childMode childSignerKind="unpaired" onPairAgain={() => {}} cachedGuardianName="Mum" />);
    expect(screen.getByText('Your guardian has unpaired this phone')).toBeTruthy();
    expect(screen.getByText("This phone can't sign in until it's paired again.")).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pair again' })).toBeTruthy();
    expect(screen.queryByText('Your family Heartwood signs for you.')).toBeNull();
  });

  it('shows no Pair again button when no handler is given', () => {
    card('unpaired');
    expect(screen.getByText('Your guardian has unpaired this phone')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Pair again' })).toBeNull();
  });

  it('a dependant card on the guardian\'s phone shows the ready notice it is given', () => {
    render(<IdentityCard row={dependantRow()} resolved={resolvedLily()} childMode={false} readyNotice={<div data-testid="ready-notice">owed</div>} />);
    expect(screen.getByTestId('ready-notice')).toBeTruthy();
  });

  it('a legacy phone-paired child is unchanged: dormant, ask the guardian', () => {
    card('guardian-phone');
    expect(screen.getByText('This device is dormant.')).toBeTruthy();
    expect(screen.getByText(/sign for you on their phone/)).toBeTruthy();
    expect(screen.queryByText('Connecting to your family Heartwood…')).toBeNull();
  });
});

describe('IdentityCard — an unnamed persona on a child\'s phone', () => {
  it('shows the fallback name plain: the carousel withholds onRenameActive there', () => {
    const { container } = render(<IdentityCard row={unnamedOwnerRow} resolved={unnamedResolved} childMode={false} />);
    expect(screen.queryByPlaceholderText('Add your name / handle')).toBeNull();
    expect(container.querySelector('.card-name')?.textContent).toBe('Persona');
  });
});
