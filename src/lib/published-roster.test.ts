import { beforeEach, describe, expect, it, vi } from 'vitest';
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools/pure';
import type { RelayRead } from './lookup-relay';

const relays = vi.hoisted(() => ({ answers: {} as Record<string, RelayRead> }));
vi.mock('./lookup-relay', () => ({
  fetchFromRelay: vi.fn(),
  fetchFromRelayDetailed: async (url: string) => relays.answers[url],
}));
vi.mock('./relay-service', () => ({ getActiveRelayUrls: () => Object.keys(relays.answers) }));

import { readPublishedRoster } from './published-roster';

const secret = generateSecretKey();
const lead = getPublicKey(secret);
const roster = (createdAt: number, people: number, d = 'staff-roster', key = secret) => finalizeEvent({
  kind: 31920, created_at: createdAt, content: '',
  tags: [['d', d], ...Array.from({ length: people }, (_, i) => ['p', String(i).padStart(64, '0'), 'steward', `Person ${i}`])],
}, key);
const eose = (...events: ReturnType<typeof roster>[]): RelayRead => ({ status: 'eose', events } as RelayRead);
const read = () => readPublishedRoster(31920, 'staff-roster', lead);

beforeEach(() => { relays.answers = {}; });

describe('readPublishedRoster', () => {
  it('says "none" only when every relay answered', async () => {
    relays.answers = { 'wss://a.example': eose(), 'wss://b.example': eose() };
    expect(await read()).toEqual({ status: 'none' });
    relays.answers['wss://b.example'] = { status: 'failed' };
    expect(await read()).toEqual({ status: 'unknown' });
    relays.answers = { 'wss://a.example': { status: 'failed' } };
    expect(await read()).toEqual({ status: 'unknown' });
    relays.answers = {};
    expect(await read()).toEqual({ status: 'unknown' });
  });

  it('takes the newest list, whichever relay has it', async () => {
    const newest = roster(200, 3);
    relays.answers = { 'wss://a.example': eose(roster(100, 1)), 'wss://b.example': eose(newest) };
    expect(await read()).toMatchObject({ status: 'found', event: { id: newest.id } });
  });

  it('reads a long list whole', async () => {
    relays.answers = { 'wss://a.example': eose(roster(100, 150)) };
    const result = await read();
    expect(result.status === 'found' && result.event.tags).toHaveLength(151);
  });

  it('does not take a list it cannot verify as "none"', async () => {
    // Through JSON, as off the wire: nostr-tools remembers a verified object.
    const forged = { ...JSON.parse(JSON.stringify(roster(100, 1))), tags: [['d', 'staff-roster']] };
    relays.answers = { 'wss://a.example': eose(forged) };
    expect(await read()).toEqual({ status: 'unknown' });
  });
});
