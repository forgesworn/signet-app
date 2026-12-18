// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { nip19 } from 'nostr-tools';
import type { ContactRecord } from '../types';
import { ContactShare } from './ContactShare';

vi.mock('./QRCode', () => ({ QRCode: ({ data }: { data: string }) => <output>{data}</output> }));

it('shows just the selected public key and keeps it out of the initial vCard', () => {
  const keys = ['a'.repeat(64), 'b'.repeat(64)];
  const contact: ContactRecord = {
    directoryId: 'owner', contactId: 'id', type: 'person', tier: 'kith', roles: [], lifecycle: 'active',
    createdAt: 1, updatedAt: 1, createdByActorRole: 'owner', createdByOperationId: 'op',
    vouches: [], ceilings: [], blocks: [], accessGrants: [],
    displayName: 'A private label', contactMethods: [], notes: 'A private note',
    identities: keys.map((pubkey, index) => ({ itemId: String(index), pubkey,
      provenance: 'direct', verification: 'unverified', addedAt: 1 })),
  };
  render(<ContactShare contact={contact} />);
  expect(screen.queryByRole('status')).toBeNull();
  fireEvent.click(screen.getAllByRole('button', { name: /Show npub only/ })[1]);
  expect(screen.getByRole('status').textContent).toBe(nip19.npubEncode(keys[1]));
  fireEvent.click(screen.getByRole('button', { name: 'Choose fields to share' }));
  expect(screen.queryByRole('status')).toBeNull();
  const link = screen.getByRole('link', { name: /Download/ });
  const card = decodeURIComponent(link.getAttribute('href')!);
  expect(card).toContain('FN:A private label');
  expect(card).not.toMatch(/npub|private note/);
});
