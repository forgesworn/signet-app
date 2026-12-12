// @vitest-environment jsdom
/**
 * M6 (2026-07-02 audit): the roster is read again immediately before publish,
 * so a concurrent change made while the lead sat on the scan/preview/confirm
 * screens is merged rather than silently clobbered. The event replaces the
 * whole roster, so a read that failed must stop the publish.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ read: vi.fn(), publish: vi.fn() }));
vi.mock('../lib/published-roster', () => ({ readPublishedRoster: mocks.read }));
vi.mock('../lib/relay-service', () => ({ publishEvent: mocks.publish }));
vi.mock('../components/QRScanner', () => ({
  QRScanner: ({ onScan }: { onScan: (data: string) => void }) => <button onClick={() => onScan('c'.repeat(64))}>scan</button>,
}));

import type { AnchorContext } from '../lib/professional/role-anchor';
import type { SigningBackend } from '../lib/signing-backend';
import { fetchLatestRoster, LeadAddStaff } from './LeadAddStaff';

const LEAD = 'a'.repeat(64);
const EXISTING_MEMBER = 'b'.repeat(64);
const NEW_MEMBER = 'c'.repeat(64);
const DELEGATE = 'd'.repeat(64);

const anchorContext: AnchorContext = {
  registry: 'CQC',
  identifier: 'RXL',
  professionKind: 'gp-practice',
  entityName: 'Springfield Practice',
  canonicalDomain: 'springfield.gp.nhs.uk',
  jurisdiction: 'england',
  leadPubkey: LEAD,
};
const found = (tags: string[][]) => ({ status: 'found', event: { tags } });

beforeEach(() => { cleanup(); vi.clearAllMocks(); });

describe('fetchLatestRoster', () => {
  it('reads members (role and scope) and delegates', async () => {
    mocks.read.mockResolvedValue(found([['p', EXISTING_MEMBER, 'gp', 'branch-a'], ['delegate', DELEGATE]]));
    expect(await fetchLatestRoster(anchorContext, LEAD)).toEqual({
      members: [{ pubkey: EXISTING_MEMBER, role: 'gp', scope: 'branch-a' }], delegates: [DELEGATE],
    });
    expect(mocks.read).toHaveBeenCalledWith(30202, 'CQC:RXL', LEAD);
  });

  it('is empty when no roster has ever been published, and null when that is not known', async () => {
    mocks.read.mockResolvedValue({ status: 'none' });
    expect(await fetchLatestRoster(anchorContext, LEAD)).toEqual({ members: [], delegates: [] });
    mocks.read.mockResolvedValue({ status: 'unknown' });
    expect(await fetchLatestRoster(anchorContext, LEAD)).toBeNull();
  });
});

describe('LeadAddStaff: publishing', () => {
  async function addStaff() {
    const signEvent = vi.fn(async (ev: object) => ({ ...ev, id: 'id', sig: 'sig' }));
    render(
      <LeadAddStaff anchorContext={anchorContext} proBackend={{ activePublicKeyHex: LEAD, signEvent } as unknown as SigningBackend}
        requestAuth={vi.fn()} requestFreshAuth={vi.fn().mockResolvedValue('key')} onComplete={vi.fn()} onBack={vi.fn()} />,
    );
    fireEvent.click(screen.getByText('scan'));
    fireEvent.click(screen.getByTestId('lead-add-staff-confirm-btn'));
    fireEvent.click(await screen.findByTestId('lead-add-staff-double-confirm-btn'));
    return signEvent;
  }

  it('keeps everyone already on the roster, delegates included', async () => {
    mocks.read.mockResolvedValue(found([['p', EXISTING_MEMBER, 'gp'], ['delegate', DELEGATE]]));
    mocks.publish.mockResolvedValue({ ok: true, message: '' });
    const signEvent = await addStaff();
    await screen.findByText('Staff added to roster');
    const { tags } = signEvent.mock.calls[0][0] as { tags: string[][] };
    expect(tags.filter(t => t[0] === 'p').map(t => t[1])).toEqual([EXISTING_MEMBER, NEW_MEMBER]);
    expect(tags).toContainEqual(['delegate', DELEGATE]);
  });

  it('signs nothing when the current roster cannot be read', async () => {
    mocks.read.mockResolvedValue({ status: 'unknown' });
    const signEvent = await addStaff();
    await screen.findByText(/Couldn't load your current staff list/);
    expect(signEvent).not.toHaveBeenCalled();
  });

  it('does not report success when no relay took the change', async () => {
    mocks.read.mockResolvedValue({ status: 'none' });
    mocks.publish.mockResolvedValue({ ok: false, message: '' });
    await addStaff();
    await screen.findByText(/wasn't accepted by any relay/);
    expect(screen.queryByText('Staff added to roster')).toBeNull();
  });
});
