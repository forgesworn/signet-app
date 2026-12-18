// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ContactsRolodex } from './ContactsRolodex';
import type { EffectiveContact } from '../types';

function contact(over: Partial<EffectiveContact> & { contactId: string }): EffectiveContact {
  return {
    directoryId: 'owner', type: 'person', displayName: 'Dave',
    tier: 'kin', roles: [], identities: [], contactMethods: [], accessGrants: [],
    lifecycle: 'active', createdAt: 1, updatedAt: 2,
    createdByActorRole: 'owner', createdByOperationId: 'op-1',
    vouches: [], ceilings: [], blocks: [],
    effectiveTier: 'kin', tierSource: 'direct', blocked: false, blockedBy: [],
    ...over,
  } as EffectiveContact;
}

/**
 * `relayUrl=''` is deliberately invalid: `fetchContactAvatarPointers` bails
 * out on an invalid relay URL before touching the network, so the page's
 * avatar-batch effect never opens a real connection in this test.
 */
function renderRolodex(contacts: EffectiveContact[], extra: Record<string, unknown> = {}) {
  render(
    <ContactsRolodex
      contacts={contacts}
      loading={false}
      actorPubkey={'1'.repeat(64)}
      guardianName={null}
      subjectName={null}
      relayUrl=""
      encryptionKey={null}
      onSelectContact={() => {}}
      onNewContact={() => {}}
      {...extra}
    />,
  );
}

describe('ContactsRolodex', () => {
  it('sorts A to Z under All and puts a blocked contact last', () => {
    const dave = contact({ contactId: 'dave', displayName: 'Dave' });
    const amy = contact({ contactId: 'amy', displayName: 'Amy' });
    const bad = contact({ contactId: 'bad', displayName: 'Bad Bob', blocked: true });
    renderRolodex([dave, amy, bad]);
    const rows = screen.getAllByRole('button', { name: /^Open / });
    expect(rows.map(r => r.getAttribute('aria-label'))).toEqual(['Open Amy', 'Open Dave', 'Open Bad Bob']);
  });

  it('excludes a blocked contact from a tier filter, and shows it only under Blocked', () => {
    const dave = contact({ contactId: 'dave', displayName: 'Dave', effectiveTier: 'kin' });
    const bad = contact({ contactId: 'bad', displayName: 'Bad Bob', effectiveTier: 'kin', blocked: true });
    renderRolodex([dave, bad]);

    fireEvent.click(screen.getByRole('button', { name: 'Kin' }));
    expect(screen.getByRole('button', { name: 'Open Dave' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Open Bad Bob' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Blocked' }));
    expect(screen.getByRole('button', { name: 'Open Bad Bob' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Open Dave' })).toBeNull();
  });

  it('counts each eligible key once and keeps other lists’ Handshakes out of the tally', () => {
    const owner = 'a'.repeat(64);
    const row = (name: string, key: string, checkedBy: string) => contact({
      contactId: name, displayName: name,
      identities: [{ itemId: key.slice(0, 32), pubkey: key, provenance: 'direct', verification: 'proven', addedAt: 1 }],
      checks: [{ id: '1'.repeat(32), identityPubkey: key, ownerIdentityPubkey: checkedBy,
        method: 'in-person', checkedAt: 1, evidence: 'signet:handshake:v1:mutual:' + 'f'.repeat(64) }],
    });
    renderRolodex([
      row('First', 'b'.repeat(64), owner), row('Duplicate', 'b'.repeat(64), owner),
      row('Elsewhere', 'c'.repeat(64), 'd'.repeat(64)), contact({ contactId: 'no-key' }),
      { ...row('Blocked', 'e'.repeat(64), owner), blocked: true },
    ], { selectedList: owner });
    fireEvent.click(screen.getByRole('button', { name: /Together now.*1\/2/ }));
    expect(screen.getByRole('button', { name: 'Open Elsewhere' }).textContent).toContain('No check yet');
    expect(screen.queryByRole('button', { name: 'Open First' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open Blocked' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open Dave' })).toBeNull();
  });

  it('has a Not confirmed filter and marks contacts with a confirmed key', () => {
    const id = (pubkey: string, verification: 'unverified' | 'proven' | 'mutual') =>
      ({ itemId: pubkey.slice(0, 32), pubkey, provenance: 'direct' as const, verification, addedAt: 1 });
    const sure = contact({ contactId: 'sure', displayName: 'Sure', identities: [id('a'.repeat(64), 'proven')] });
    const maybe = contact({ contactId: 'maybe', displayName: 'Maybe', identities: [id('b'.repeat(64), 'unverified')] });
    renderRolodex([sure, maybe]);
    // The confirmed mark is on the confirmed contact's row only.
    expect(screen.getByRole('button', { name: 'Open Sure' }).querySelector('title')?.textContent).toBe('Key confirmed');
    expect(screen.getByRole('button', { name: 'Open Maybe' }).querySelector('title')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Not confirmed' }));
    expect(screen.getByRole('button', { name: 'Open Maybe' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Open Sure' })).toBeNull();
  });

  it('shows the empty state with an add prompt when there are no contacts at all', () => {
    renderRolodex([]);
    expect(screen.getByText('No contacts yet')).toBeDefined();
    expect(screen.getByText('Add someone to see them here.')).toBeDefined();
  });

  it('shows the no-matches state, without the add prompt, for a query with no hits', () => {
    renderRolodex([contact({ contactId: 'dave', displayName: 'Dave' })]);
    fireEvent.change(screen.getByLabelText('Search contacts'), { target: { value: 'zzz' } });
    expect(screen.getByText('No matches')).toBeDefined();
    expect(screen.queryByText('Add someone to see them here.')).toBeNull();
    // Still offered, so a no-match search doesn't strand the user.
    expect(screen.getByRole('button', { name: 'New contact' })).toBeDefined();
  });

  it('sanitises the interpolated dependant name in the subject heading', () => {
    const malicious = 'Eve‮Joe'; // LRO bidi override
    renderRolodex([], { subjectName: malicious });
    expect(screen.getByText("EveJoe's contacts")).toBeDefined();
  });

  describe('Import following', () => {
    const handlers = { onImportFollows: async () => ({ status: 'unreachable' as const }), onUnlinkFollows: async () => 0 };

    it('is absent without props', () => {
      renderRolodex([contact({ contactId: 'a' })]);
      expect(screen.queryByRole('button', { name: 'More contact actions' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Import following' })).toBeNull();
    });

    it('sits behind the More button and toggles the panel', () => {
      renderRolodex([contact({ contactId: 'a' })], { ...handlers, followsPersonaName: 'Alex' });
      expect(screen.queryByRole('button', { name: 'Import following' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'More contact actions' }));
      const btn = screen.getByRole('button', { name: 'Import following' });
      expect(screen.queryByText('Nostr follows')).toBeNull();
      fireEvent.click(btn);
      expect(screen.getByText('Nostr follows')).toBeDefined();
      expect(screen.getByRole('button', { name: 'Import who this account follows' })).toBeDefined();
      fireEvent.click(btn);
      expect(screen.queryByText('Nostr follows')).toBeNull();
    });

    it('closes the follows panel with the rest of the More panel on Less', () => {
      renderRolodex([contact({ contactId: 'a' })], { ...handlers, followsPersonaName: 'Alex' });
      const more = screen.getByRole('button', { name: 'More contact actions' });
      fireEvent.click(more);
      fireEvent.click(screen.getByRole('button', { name: 'Import following' }));
      expect(screen.getByText('Nostr follows')).toBeDefined();

      fireEvent.click(more); // Less

      expect(screen.queryByRole('button', { name: 'Import following' })).toBeNull();
      expect(screen.queryByText('Nostr follows')).toBeNull();
    });

    it('shows the disabled reason with Import disabled', () => {
      renderRolodex([contact({ contactId: 'a' })], { followsDisabledReason: 'Loading your contacts…' });
      fireEvent.click(screen.getByRole('button', { name: 'More contact actions' }));
      fireEvent.click(screen.getByRole('button', { name: 'Import following' }));
      expect(screen.getByText('Loading your contacts…')).toBeDefined();
      expect((screen.getByRole('button', { name: 'Import who this account follows' }) as HTMLButtonElement).disabled).toBe(true);
    });
  });

  it('shows a short npub, never a hex prefix, for a contact stored with a hex label', () => {
    const key = '66dd41aa' + 'b'.repeat(56);
    renderRolodex([contact({ contactId: 'h1', displayName: '66dd41aa…',
      identities: [{ itemId: 'i1', pubkey: key, provenance: 'direct', verification: 'unverified', addedAt: 1 } as never] })]);
    expect(screen.queryByText('66dd41aa…')).toBeNull();
    expect(screen.getByRole('button', { name: /^Open npub1/ })).toBeTruthy();
  });
});

describe('ContactsRolodex — Refresh pictures', () => {
  it('is absent without the handler (paired-child install)', () => {
    renderRolodex([contact({ contactId: 'a' })]);
    expect(screen.queryByRole('button', { name: 'Refresh pictures' })).toBeNull();
  });

  it('asks before downloading anything; "Not now" downloads nothing', () => {
    const onRefreshPictures = vi.fn(async () => ({ downloaded: 1, failed: 0, removed: 0, unchanged: 0 }));
    renderRolodex([contact({ contactId: 'a' })], { onRefreshPictures });
    fireEvent.click(screen.getByRole('button', { name: 'More contact actions' }));
    fireEvent.click(screen.getByRole('button', { name: 'Refresh pictures' }));
    expect(screen.getByText('Download their profile pictures?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(onRefreshPictures).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Refresh pictures' })).toBeTruthy();
  });

  it('downloads after consent and reports the result', async () => {
    const onRefreshPictures = vi.fn(async () => ({ downloaded: 4, failed: 2, removed: 1, unchanged: 3 }));
    renderRolodex([contact({ contactId: 'a' })], { onRefreshPictures });
    fireEvent.click(screen.getByRole('button', { name: 'More contact actions' }));
    fireEvent.click(screen.getByRole('button', { name: 'Refresh pictures' }));
    fireEvent.click(screen.getByRole('button', { name: 'Download pictures' }));
    expect(await screen.findByText("Downloaded 4 pictures, 2 couldn't be downloaded.")).toBeTruthy();
    expect(onRefreshPictures).toHaveBeenCalledTimes(1);
  });

  it('says no relay could be reached instead of "Downloaded 0 pictures."', async () => {
    const onRefreshPictures = vi.fn(async () => ({ downloaded: 0, failed: 0, removed: 0, unchanged: 0, unreachable: true as const }));
    renderRolodex([contact({ contactId: 'a' })], { onRefreshPictures });
    fireEvent.click(screen.getByRole('button', { name: 'More contact actions' }));
    fireEvent.click(screen.getByRole('button', { name: 'Refresh pictures' }));
    fireEvent.click(screen.getByRole('button', { name: 'Download pictures' }));
    expect(await screen.findByText("Couldn't reach Nostr relays, so no pictures were checked. Try again in a moment.")).toBeTruthy();
    expect(screen.queryByText(/Downloaded/)).toBeNull();
  });
});

it('counts only pending requests for this persona and excludes exchanges', async () => {
  const owner = 'a'.repeat(64);
  const inviteService = { read: vi.fn(async () => ({ arrivals: [
    { identityPubkey: owner }, { identityPubkey: owner, channel: 'exchange' },
    { identityPubkey: 'b'.repeat(64) }, { identityPubkey: owner, dismissedAt: 100 },
  ] })) };
  renderRolodex([], { selectedList: owner, encryptionKey: 'test', inviteService, onInvites: vi.fn() });
  expect(await screen.findByRole('button', { name: 'Invites and requests (1)' })).toBeEnabled();
});
