// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools/pure';
import type { NostrEvent } from 'signet-protocol';

// End to end through the REAL lookup (only the socket reader is faked), so the
// per-relay EOSE / CLOSED / timeout rule is what decides whether a kind-0 write
// may happen. Events are real signed events; the signature check runs unmocked.
const relays = vi.hoisted(() => ({ answers: {} as Record<string, unknown> }));
vi.mock('./lookup-relay', () => ({
  fetchFromRelay: async () => null,
  fetchFromRelayDetailed: async (url: string) => relays.answers[url] ?? { status: 'failed' },
}));
vi.mock('./relay-service', () => ({
  publishEvent: vi.fn().mockResolvedValue({ ok: true, message: 'ok' }),
}));

import { publishEvent } from './relay-service';
import { publishProNameOnly } from './professional/pro-persona';
import { publishPublicProfile } from './public-profile-publish';
import type { SigningBackend } from './signing-backend';

const sk = generateSecretKey();
const pk = getPublicKey(sk);
const A = 'wss://a.example';
const B = 'wss://b.example';
const C = 'wss://c.example';
const CHECK_FAILED = "Couldn't check your current profile, so nothing was changed. Try again.";

const signEvent = vi.fn(async (u: Record<string, unknown>) => ({ ...u, id: 'd'.repeat(64), sig: 'e'.repeat(128), pubkey: pk }));
const backend = { activePublicKeyHex: pk, signEvent, destroy: vi.fn() } as unknown as SigningBackend;

const eose = (...events: NostrEvent[]) => ({ status: 'eose', events });
const closed = (reason: string) => ({ status: 'closed', reason, events: [] });
const kind0 = (content: object, createdAt: number, tags: string[][] = []) =>
  finalizeEvent({ kind: 0, created_at: createdAt, tags, content: JSON.stringify(content) }, sk) as unknown as NostrEvent;

const FULL = { name: 'handle', display_name: 'Old', about: 'Bio', picture: 'https://img.example/p.png', nip05: 'me@example.com', lud16: 'me@pay.example', bot: false };
const TAGS = [['i', 'github:me', 'proof'], ['client', 'other']];

/** The relay set is exactly A, B, C: the lookup relays are switched off by giving every public one a failure-free empty EOSE. */
function answer(map: Record<string, unknown>) {
  relays.answers = { ...map };
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(publishEvent).mockResolvedValue({ ok: true, message: 'ok' });
  relays.answers = {};
});

// Public lookup relays (purplepag.es, damus, primal) are always queried too: an
// unlisted relay answers `failed`, which is what makes "unknown" the default here.
const PUBLIC = ['wss://purplepag.es', 'wss://relay.damus.io', 'wss://relay.primal.net'];
const allEmpty = () => Object.fromEntries([A, B, C, ...PUBLIC].map(u => [u, eose()]));

describe('Pro name-only rename through the real lookup', () => {
  const run = () => publishProNameOnly(pk, 'Dr New', backend, [B, C], A);

  it('every relay unreachable: refuses, nothing signed or published', async () => {
    answer({});
    await expect(run()).rejects.toThrow(CHECK_FAILED);
    expect(signEvent).not.toHaveBeenCalled();
    expect(publishEvent).not.toHaveBeenCalled();
  });

  it('only one relay answered (empty): unknown, refuses', async () => {
    answer({ [A]: eose() });
    await expect(run()).rejects.toThrow(CHECK_FAILED);
    expect(signEvent).not.toHaveBeenCalled();
    expect(publishEvent).not.toHaveBeenCalled();
  });

  it('two relays empty but one timed out: unknown, refuses', async () => {
    answer({ ...allEmpty(), [C]: { status: 'failed' } });
    await expect(run()).rejects.toThrow(CHECK_FAILED);
    expect(publishEvent).not.toHaveBeenCalled();
  });

  it('confirmed absent (all EOSE empty, a refusing relay excluded): publishes name only', async () => {
    answer({ ...allEmpty(), [C]: closed('auth-required: sign in') });
    await run();
    const ev = vi.mocked(publishEvent).mock.calls[0][0] as unknown as { content: string; tags: string[][] };
    expect(JSON.parse(ev.content)).toEqual({ name: 'Dr New', display_name: 'Dr New' });
    expect(ev.tags).toEqual([]);
  });

  it('found (others failing): keeps every other field and tag', async () => {
    answer({ [A]: eose(kind0(FULL, 1000, TAGS)) });
    await run();
    const ev = vi.mocked(publishEvent).mock.calls[0][0] as unknown as { content: string; tags: string[][]; created_at: number };
    expect(JSON.parse(ev.content)).toEqual({ ...FULL, display_name: 'Dr New' });
    expect(ev.tags).toEqual(TAGS);
    expect(ev.created_at).toBeGreaterThan(1000);
  });
});

describe('publishPublicProfile through the real lookup', () => {
  // The card matches the relay on the fields it manages; only the website is an edit.
  const card = { displayName: 'Old', about: 'Bio', pictureUrl: FULL.picture, nip05: FULL.nip05, lud16: FULL.lud16, website: 'https://new.example' };
  const go = (state?: Parameters<typeof publishPublicProfile>[1]) =>
    publishPublicProfile(card, state, 'Alice', backend, A, undefined, { lookupRelays: [B, C] });

  it('unreachable or single-relay empty: ok false, nothing signed or published', async () => {
    for (const a of [{}, { [A]: eose() }, { ...allEmpty(), [B]: closed('error: busy') }]) {
      answer(a);
      const res = await go();
      expect(res.ok).toBe(false);
      expect(res.message).toMatch(/Couldn't check your current profile/);
    }
    expect(signEvent).not.toHaveBeenCalled();
    expect(publishEvent).not.toHaveBeenCalled();
  });

  it('confirmed absent on a first publish: builds from the card', async () => {
    answer(allEmpty());
    const res = await go();
    expect(res.ok).toBe(true);
    expect(signEvent).toHaveBeenCalledTimes(1);
  });

  it('confirmed absent after an earlier publish with no stored base: refuses', async () => {
    answer(allEmpty());
    const res = await go({ enabled: true, lastEventId: 'a'.repeat(64), lastPublishedAt: 10 });
    expect(res.ok).toBe(false);
    expect(signEvent).not.toHaveBeenCalled();
  });

  it('found: preserves the fields and tags the card does not touch', async () => {
    answer({ [A]: eose(kind0(FULL, 1000, TAGS)) });
    const res = await go();
    expect(res.ok).toBe(true);
    const sent = signEvent.mock.calls[0][0] as { content: string; tags: string[][] };
    expect(JSON.parse(sent.content)).toMatchObject({ picture: FULL.picture, nip05: FULL.nip05, lud16: FULL.lud16, bot: false, website: 'https://new.example' });
    expect(sent.tags).toEqual(TAGS);
  });
});
