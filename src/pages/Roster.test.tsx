// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ read: vi.fn(), publish: vi.fn() }));
vi.mock('../lib/published-roster', () => ({ readPublishedRoster: mocks.read }));
vi.mock('../lib/relay-service', () => ({ publishEvent: mocks.publish }));

import type { SigningBackend } from '../lib/signing-backend';
import { Roster } from './Roster';

const signEvent = vi.fn(async (ev: object) => ({ ...ev, id: 'id', sig: 'sig' }));
const backend = { activePublicKeyHex: 'a'.repeat(64), signEvent } as unknown as SigningBackend;
const onePerson = { status: 'found', event: { tags: [['d', 'staff-roster'], ['p', 'b'.repeat(64), 'steward', 'Sam']] } };
const publishButton = () => screen.getByRole('button', { name: /publish roster/i }) as HTMLButtonElement;

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  mocks.publish.mockResolvedValue({ ok: true, message: '' });
});

describe('Roster', () => {
  it('offers no editing or publishing until the current list has loaded', async () => {
    mocks.read.mockResolvedValueOnce({ status: 'unknown' }).mockResolvedValueOnce(onePerson);
    render(<Roster backend={backend} onBack={vi.fn()} />);
    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.queryByRole('button', { name: /publish roster/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Add member/ })).toBeNull();
    fireEvent.click(retry);
    await screen.findByText('Sam');
  });

  it('publishes an emptied list, but only after confirming', async () => {
    mocks.read.mockResolvedValue(onePerson);
    render(<Roster backend={backend} onBack={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    fireEvent.click(publishButton());
    expect(signEvent).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(signEvent).not.toHaveBeenCalled();
    fireEvent.click(publishButton());
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove everyone' }));
    await waitFor(() => expect(mocks.publish).toHaveBeenCalledTimes(1));
    expect(signEvent.mock.calls[0][0]).toMatchObject({ kind: 31920, tags: [['d', 'staff-roster']] });
    // Nobody is published now, so there is nothing left to empty.
    await waitFor(() => expect(publishButton().disabled).toBe(true));
  });

  it('cannot publish an empty list when none was ever published', async () => {
    mocks.read.mockResolvedValue({ status: 'none' });
    render(<Roster backend={backend} onBack={vi.fn()} />);
    await screen.findByText('No roster members yet.');
    expect(publishButton().disabled).toBe(true);
  });
});
