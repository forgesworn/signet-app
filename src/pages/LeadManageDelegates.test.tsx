import { shortNpub } from '../lib/signet';
// @vitest-environment jsdom
/**
 * LeadManageDelegates — component tests for delegate manager state machine.
 * Phase 5, Task 9.
 */
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ read: vi.fn(), publish: vi.fn() }));
vi.mock('../lib/published-roster', () => ({ readPublishedRoster: mocks.read }));
vi.mock('../lib/relay-service', () => ({ publishEvent: mocks.publish }));

import { LeadManageDelegates } from './LeadManageDelegates';
import type { AnchorContext } from '../lib/professional/role-anchor';
import type { SigningBackend } from '../lib/signing-backend';

const DELEGATE_D = 'd'.repeat(64);

function makeAnchorCtx(): AnchorContext {
  return {
    registry: 'GIAS',
    identifier: '100000',
    professionKind: 'school',
    entityName: 'Springfield School',
    canonicalDomain: 'springfield-school.example',
    jurisdiction: 'england',
    leadPubkey: 'a'.repeat(64),
  };
}

function makeBackend(): SigningBackend {
  return {
    activePublicKeyHex: 'a'.repeat(64),
    signEvent: vi.fn().mockResolvedValue({
      id: 'test-id',
      sig: 'a'.repeat(128),
      kind: 30202,
      created_at: 1000,
      tags: [],
      content: '',
      pubkey: 'a'.repeat(64),
    }),
    nip44Encrypt: vi.fn(),
  } as unknown as SigningBackend;
}

describe('LeadManageDelegates', () => {
  it('renders existing delegates in a list', () => {
    render(
      <LeadManageDelegates
        currentDelegates={[DELEGATE_D]}
        anchorCtx={makeAnchorCtx()}
        proBackend={makeBackend()}
        onComplete={vi.fn()}
        onBack={vi.fn()}
        requestAuth={vi.fn().mockResolvedValue(null)}
        requestFreshAuth={vi.fn().mockResolvedValue(null)}
      />
    );
    // The address uses npub in the normal workflow
    expect(screen.getByText(shortNpub(DELEGATE_D))).toBeDefined();
  });

  it('shows an empty state when no delegates exist', () => {
    render(
      <LeadManageDelegates
        currentDelegates={[]}
        anchorCtx={makeAnchorCtx()}
        proBackend={makeBackend()}
        onComplete={vi.fn()}
        onBack={vi.fn()}
        requestAuth={vi.fn().mockResolvedValue(null)}
        requestFreshAuth={vi.fn().mockResolvedValue(null)}
      />
    );
    expect(screen.getByText(/No delegates yet/)).toBeDefined();
  });

  it('shows the npub input for adding a new delegate', () => {
    render(
      <LeadManageDelegates
        currentDelegates={[]}
        anchorCtx={makeAnchorCtx()}
        proBackend={makeBackend()}
        onComplete={vi.fn()}
        onBack={vi.fn()}
        requestAuth={vi.fn().mockResolvedValue(null)}
        requestFreshAuth={vi.fn().mockResolvedValue(null)}
      />
    );
    expect(screen.getByPlaceholderText(/npub/)).toBeDefined();
  });
});

describe('LeadManageDelegates: removing a delegate', () => {
  const MEMBER = 'e'.repeat(64);
  beforeEach(() => { cleanup(); mocks.read.mockReset(); mocks.publish.mockReset(); });

  async function confirmRemove() {
    const backend = makeBackend();
    const onComplete = vi.fn();
    render(
      <LeadManageDelegates currentDelegates={[DELEGATE_D]} anchorCtx={makeAnchorCtx()} proBackend={backend}
        onComplete={onComplete} onBack={vi.fn()} requestAuth={vi.fn()} requestFreshAuth={vi.fn().mockResolvedValue('key')} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Yes, remove delegate' }));
    return { backend, onComplete };
  }

  it('keeps staff added since the page loaded', async () => {
    mocks.read.mockResolvedValue({ status: 'found', event: { tags: [['p', MEMBER, 'nurse'], ['delegate', DELEGATE_D]] } });
    mocks.publish.mockResolvedValue({ ok: true, message: '' });
    const { backend, onComplete } = await confirmRemove();
    await waitFor(() => expect(onComplete).toHaveBeenCalled());
    const { tags } = vi.mocked(backend.signEvent).mock.calls[0][0];
    expect(tags.filter(t => t[0] === 'p')).toEqual([['p', MEMBER, 'nurse']]);
    expect(tags.filter(t => t[0] === 'delegate')).toEqual([]);
  });

  it('signs nothing when the current roster cannot be read', async () => {
    mocks.read.mockResolvedValue({ status: 'unknown' });
    const { backend, onComplete } = await confirmRemove();
    await screen.findByText(/Couldn't load your current staff list/);
    expect(backend.signEvent).not.toHaveBeenCalled();
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('does not report success when no relay took the change', async () => {
    mocks.read.mockResolvedValue({ status: 'none' });
    mocks.publish.mockResolvedValue({ ok: false, message: '' });
    const { onComplete } = await confirmRemove();
    await screen.findByText(/wasn't accepted by any relay/);
    expect(onComplete).not.toHaveBeenCalled();
  });
});
