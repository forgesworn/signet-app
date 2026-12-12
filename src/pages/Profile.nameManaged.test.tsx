// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { Profile } from './Profile';
import { CHILD_SIDE_COPY } from '../lib/child-device-copy';

const identity = {
  id: 'a'.repeat(64), primaryKeypair: 'natural-person' as const, mnemonic: '', isChild: false, createdAt: 0,
  naturalPerson: { publicKey: 'a'.repeat(64), privateKey: '', displayName: 'Sam' },
  persona: { publicKey: 'c'.repeat(64), privateKey: '', displayName: 'Sky' },
} as any;

afterEach(() => cleanup());

function renderProfile(nameManagedNote?: string) {
  render(
    <Profile identity={identity} realIdentityActive onUpdateName={vi.fn()} onUpdatePhoto={vi.fn()} ownBadge={null} knownPlaceCount={0}
      onNavigateKnownPlaces={vi.fn()} onNavigateBadgeEmbed={vi.fn()} onGoToProfessional={vi.fn()} nameManagedNote={nameManagedNote} />,
  );
}

describe('Profile name row', () => {
  it('is read-only with the guardian note when nameManagedNote is set (a child\'s phone)', () => {
    renderProfile(CHILD_SIDE_COPY.namesGuardianManaged);
    expect(screen.getByRole('note').textContent).toBe(CHILD_SIDE_COPY.namesGuardianManaged);
    expect(screen.queryByRole('button', { name: /Sam/ })).toBeNull();
    expect(screen.getByText('Sam')).toBeTruthy();
  });

  it('is an edit button with no note otherwise', () => {
    renderProfile();
    expect(screen.queryByRole('note')).toBeNull();
    expect(screen.getByRole('button', { name: /Sam/ })).toBeTruthy();
  });
});

describe('Profile real-identity row', () => {
  const personaFirst = { ...identity, naturalPerson: { ...identity.naturalPerson, displayName: 'Typed earlier' } };
  function renderDormant(onSetUpRealIdentity?: () => void) {
    const onUpdateName = vi.fn();
    render(
      <Profile identity={personaFirst} realIdentityActive={false} onSetUpRealIdentity={onSetUpRealIdentity} onUpdateName={onUpdateName}
        onUpdatePhoto={vi.fn()} ownBadge={null} knownPlaceCount={0} onNavigateKnownPlaces={vi.fn()} onNavigateBadgeEmbed={vi.fn()} />,
    );
    return onUpdateName;
  }

  it('leads to the setup, not to a name field, while it is not set up', () => {
    const onSetUp = vi.fn();
    const onUpdateName = renderDormant(onSetUp);
    fireEvent.click(screen.getByRole('button', { name: /Not set up/ }));
    expect(onSetUp).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByText(/Typed earlier/)).toBeNull();
    expect(onUpdateName).not.toHaveBeenCalled();
  });

  it('offers no setup where there is no key for it', () => {
    renderDormant();
    expect(screen.getByText('Not set up')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Not set up/ })).toBeNull();
  });

  it('names what the row edits once it is set up', () => {
    renderProfile();
    expect(screen.getByText('Real identity name')).toBeTruthy();
  });
});
