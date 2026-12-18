// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ContactsCard } from './ContactsCard';
import type { EffectiveContact } from '../types';
const contacts = [{ contactId: 'a'.repeat(32), displayName: 'Private friend', effectiveTier: 'kith', lifecycle: 'active', updatedAt: 1 }] as EffectiveContact[];
it('does not render private names or counts before the directory is available', () => {
  render(<ContactsCard name="Child" contacts={contacts} available={false} onOpen={vi.fn()} />);
  expect(screen.queryByText('Private friend')).toBeNull();
  expect(screen.queryByText(/^1 contact/)).toBeNull();
  expect(screen.queryByRole('searchbox')).toBeNull();
  expect(screen.getByRole('button', { name: 'View contacts' })).toBeTruthy();
});
it('explains an empty search and clears back to the contact preview', () => {
  render(<ContactsCard name="Persona" contacts={contacts} available onOpen={vi.fn()} />);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Nobody' } });
  expect(screen.getByRole('status').textContent).toContain('No contacts match your search.');
  expect(screen.queryByText('Private friend')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
  expect(screen.getByRole('searchbox')).toHaveValue('');
  expect(screen.getByText('Private friend')).toBeTruthy();
});
it('passes the summary search through to the selected identity list', async () => {
  const onOpen = vi.fn(async () => {});
  render(<ContactsCard name="Persona" contacts={contacts} available onOpen={onOpen} />);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'friend' } });
  fireEvent.click(screen.getByRole('button', { name: 'View contacts' }));
  await waitFor(() => expect(onOpen).toHaveBeenCalledWith('view', 'friend'));
});
it('shows Import following only when the persona has a public profile', async () => {
  const onOpen = vi.fn(async () => {});
  const { rerender } = render(<ContactsCard name="Persona" contacts={contacts} available onOpen={onOpen} />);
  expect(screen.queryByRole('button', { name: 'Import following' })).toBeNull();
  rerender(<ContactsCard name="Persona" contacts={contacts} available followsAvailable onOpen={onOpen} />);
  fireEvent.click(screen.getByRole('button', { name: 'Import following' }));
  await waitFor(() => expect(onOpen).toHaveBeenCalledWith('follows', ''));
});

it('opens the selected contact from the preview with the search intact', async () => {
  const onOpen = vi.fn(async () => {});
  render(<ContactsCard name="Persona" contacts={contacts} available onOpen={onOpen} />);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'friend' } });
  fireEvent.click(screen.getByRole('button', { name: 'Private friend' }));
  await waitFor(() => expect(onOpen).toHaveBeenCalledWith('view', 'friend', contacts[0].contactId));
});
