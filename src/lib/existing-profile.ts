/**
 * Look up the kind-0 a Nostr key already has public, across several relays.
 *
 * Used when an nsec is imported (so Signet can offer to "match" a profile that
 * is already public), by "Check Nostr for an existing profile" on a persona's
 * Advanced page, and by the lossless publish path (which needs the relay's
 * CURRENT kind-0 to merge onto).
 *
 * One relay is not enough: a key's profile often lives only on the big public
 * indexers, not on the relay Signet is configured for. So the lookup fans out
 * to the caller's relays plus `PROFILE_LOOKUP_RELAYS`.
 *
 * Trust: a relay is free to answer with anything, so every event is dropped
 * unless its `pubkey` is the one asked for AND its signature verifies, BEFORE
 * the newest-wins sort — a bad-signature or stranger-authored event can never
 * win and hide the real record. Nothing is ever fetched from a URL inside the
 * profile (no images).
 *
 * Each relay gets its own short-lived socket (`fetchFromRelay`), not the app's
 * persistent relay pool: the indexers are queried once and must not linger in
 * that pool. It is not `signet-protocol`'s `RelayClient`, which drops any event
 * with more than 100 tags (a real follow list has far more).
 */

import type { NostrEvent, NostrFilter } from 'signet-protocol';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import type { PersonaPublicProfile, PublicProfileBase, PublicProfileConfig } from '../types';
import { isValidRelayUrl } from './relay-url';
import { verifiedAuthoredEvents } from './event-verify';
import { fetchFromRelay, fetchFromRelayDetailed, type RelayRead } from './lookup-relay';
import { parseKindZeroContent, toPublicProfileBase } from './public-profile-publish';

/** Public relays that commonly carry profiles for keys that never touched ours. */
export const PROFILE_LOOKUP_RELAYS: readonly string[] = [
  'wss://purplepag.es',
  'wss://relay.damus.io',
  'wss://relay.primal.net',
];

const DEFAULT_TIMEOUT_MS = 4000;
const HEX64 = /^[0-9a-f]{64}$/i;

export interface ExistingProfile {
  /** The winning kind-0, signature verified and author pinned. */
  event: NostrEvent;
  /** Its content, parsed and validated (invalid fields dropped, never the whole profile). */
  profile: Partial<PublicProfileConfig>;
  /** The event as a device-local base; `undefined` when it is too big to store. */
  base: PublicProfileBase | undefined;
  /** A relay the winning event was seen on (a caller-supplied relay is preferred over a lookup relay). */
  relay: string;
}

/** Query one relay; `null` means it could not be reached (or timed out). */
async function queryRelay(url: string, filter: NostrFilter | NostrFilter[], timeoutMs: number): Promise<NostrEvent[] | null> {
  return fetchFromRelay(url, Array.isArray(filter) ? filter : [filter], timeoutMs);
}

/**
 * The relay set for a lookup: the caller's own relays plus the public lookup
 * relays, validated and deduped. `callerRelays` is the subset the caller
 * supplied, so a result can prefer a relay the user actually uses.
 */
export function resolveLookupRelays(
  relays: string[],
  includeLookupRelays: boolean = true,
): { all: string[]; callerRelays: string[] } {
  const callerRelays: string[] = [];
  const all: string[] = [];
  const add = (url: string, caller: boolean) => {
    if (typeof url !== 'string' || !isValidRelayUrl(url) || all.includes(url)) return;
    all.push(url);
    if (caller) callerRelays.push(url);
  };
  for (const url of relays) add(url, true);
  if (includeLookupRelays) for (const url of PROFILE_LOOKUP_RELAYS) add(url, false);
  return { all, callerRelays };
}

/**
 * How one relay answered, for a caller that must tell "nothing there" from
 * "could not tell". `eose`: finished, so an empty result is a real answer.
 * `excluded`: refused by policy (CLOSED `auth-required:` / `restricted:`),
 * which says nothing either way. `failed`: timed out, errored or CLOSED for
 * any other reason, so its silence proves nothing.
 */
export type RelayOutcome = { url: string; state: 'eose' | 'excluded' | 'failed' };

/** CLOSED reasons that mean "not for you" rather than "something went wrong" (NIP-01 / NIP-42). */
const POLICY_CLOSE_RE = /^(auth-required|restricted):/i;

function toOutcome(url: string, read: RelayRead): RelayOutcome {
  if (read.status === 'eose') return { url, state: 'eose' };
  if (read.status === 'closed' && POLICY_CLOSE_RE.test(read.reason)) return { url, state: 'excluded' };
  return { url, state: 'failed' };
}

/**
 * True only when absence is confirmed: at least two relays finished with EOSE
 * and found nothing, and none timed out or errored. Policy refusals
 * (`excluded`) count towards neither side. Anything else is "unknown".
 */
export function confirmsAbsence(outcomes: readonly RelayOutcome[]): boolean {
  return outcomes.filter(o => o.state === 'eose').length >= 2 && !outcomes.some(o => o.state === 'failed');
}

/** One event seen on the relays, with where it was seen. */
export interface GatheredEvent {
  event: NostrEvent;
  seenOn: string[];
}

/**
 * The shared multi-relay fan-out behind every "what does Nostr say about
 * these keys" lookup (a profile, a follow list, a batch of names).
 *
 * Queries every relay in the lookup set with `filters`, then keeps only
 * events of one of `kinds` whose `pubkey` is in `authors` (the author pin —
 * a relay may answer with anything), deduped by id with the relays each was
 * seen on. It does NOT verify signatures: callers pick a winner per author
 * with `pickNewestVerified`, so a signature is checked only on the events
 * that could actually win.
 *
 * `null` means no relay could be reached at all; an empty result means at
 * least one answered and none had anything usable.
 *
 * `budgetMs` (optional) caps each relay's WHOLE exchange (connect + fetch) —
 * a relay still working when it expires counts as unreachable and its
 * partial answer is dropped, while relays that finished keep theirs.
 */
export async function gatherAuthoredEvents(args: {
  filters: NostrFilter[];
  kinds: readonly number[];
  authors: ReadonlySet<string>;
  relays: string[];
  timeoutMs: number;
  includeLookupRelays?: boolean;
  budgetMs?: number;
  /** Also report how each relay answered (`outcomes`); off by default. */
  detailed?: boolean;
}): Promise<{ events: GatheredEvent[]; callerRelays: string[]; outcomes?: RelayOutcome[] } | null> {
  const { all, callerRelays } = resolveLookupRelays(args.relays, args.includeLookupRelays !== false);
  if (all.length === 0) return null;

  const read = args.detailed
    ? (url: string): Promise<RelayRead> => fetchFromRelayDetailed(url, args.filters, args.timeoutMs)
    : async (url: string): Promise<RelayRead> => {
        const events = await queryRelay(url, args.filters, args.timeoutMs);
        return events === null ? { status: 'failed' } : { status: 'eose', events };
      };
  const results = await Promise.all(all.map(async (url) => {
    const query = read(url);
    if (args.budgetMs === undefined) return { url, read: await query };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const expired = new Promise<RelayRead>(resolve => { timer = setTimeout(() => resolve({ status: 'failed' }), args.budgetMs); });
    try {
      return { url, read: await Promise.race([query, expired]) };
    } finally {
      clearTimeout(timer);
    }
  }));

  const reached = results.filter(r => r.read.status !== 'failed');
  if (reached.length === 0) return null;

  // Dedupe by id across relays, remembering where each id was seen.
  const byId = new Map<string, GatheredEvent>();
  for (const { url, read: r } of reached) {
    for (const ev of r.status === 'failed' ? [] : r.events) {
      if (!ev || typeof ev.id !== 'string' || !args.kinds.includes(ev.kind)) continue;
      if (typeof ev.pubkey !== 'string' || !args.authors.has(ev.pubkey.toLowerCase())) continue;
      const existing = byId.get(ev.id);
      if (existing) existing.seenOn.push(url);
      else byId.set(ev.id, { event: ev, seenOn: [url] });
    }
  }
  return {
    events: Array.from(byId.values()),
    callerRelays,
    ...(args.detailed ? { outcomes: results.map(r => toOutcome(r.url, r.read)) } : {}),
  };
}

/**
 * The newest SIGNATURE-VALID event among `candidates` (all by `author`):
 * newest `created_at` wins, tie: lowest id. Candidates are tried newest-first
 * and only until one verifies, so a forged event can never be the "newest"
 * that hides the genuine one, and a batch of authors costs about one
 * signature check each rather than one per event seen.
 */
export function pickNewestVerified(candidates: GatheredEvent[], author: string): GatheredEvent | null {
  const ordered = [...candidates].sort((a, b) =>
    b.event.created_at - a.event.created_at || (a.event.id < b.event.id ? -1 : a.event.id > b.event.id ? 1 : 0),
  );
  for (const c of ordered) {
    try { if (verifiedAuthoredEvents([c.event], author).length === 1) return c; } catch { /* unverifiable: skip */ }
  }
  return null;
}

/**
 * Find the newest valid kind-0 for `pubkey`.
 *
 * Returns `null` when at least one relay answered and none had a usable
 * profile, `'unreachable'` when no relay could be reached at all (so callers
 * can say "couldn't check" rather than "nothing there"), else the profile.
 *
 * `relays` are the caller's own (the user's read relays; onboarding has none
 * and passes the default relay). `includeLookupRelays: false` restricts the
 * lookup to exactly `relays` (the dev-relay onboarding branch).
 *
 * `confirmAbsence: true` is for a caller that will WRITE the replaceable
 * kind-0 from what it reads, where "no profile" must never be a guess. The
 * result then means: a profile = found (any valid event from the author, even
 * if other relays failed); `null` = absence CONFIRMED (see `confirmsAbsence`);
 * `'unreachable'` = UNKNOWN (a single empty answer, a timeout or error, or
 * events that would not verify), and an unknown must never sign or publish.
 * A malformed pubkey is unknown too. A verified event whose content is not a
 * JSON object has nothing to preserve, so it reads as `null` only when the
 * relays' answers would confirm absence anyway.
 */
export async function fetchExistingProfile(
  pubkey: string,
  relays: string[],
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
  opts?: { includeLookupRelays?: boolean; confirmAbsence?: boolean },
): Promise<ExistingProfile | null | 'unreachable'> {
  const strict = opts?.confirmAbsence === true;
  if (typeof pubkey !== 'string' || !HEX64.test(pubkey)) return strict ? 'unreachable' : null;
  const author = pubkey.toLowerCase();

  const filter = { kinds: [0], authors: [author], limit: 5 } as NostrFilter;
  const gathered = await gatherAuthoredEvents({
    filters: [filter], kinds: [0], authors: new Set([author]), relays, timeoutMs,
    includeLookupRelays: opts?.includeLookupRelays,
    detailed: strict,
  });
  if (!gathered) return 'unreachable';

  // Signature check AFTER the author pin and BEFORE the sort's winner is
  // taken, so a forged event can never be the "newest" that hides the genuine one.
  const winner = pickNewestVerified(gathered.events, author);
  if (!winner) {
    if (!strict) return null;
    // Events exist but none verified: not an absence. Otherwise absent only
    // when the relays' answers confirm it.
    return gathered.events.length === 0 && confirmsAbsence(gathered.outcomes ?? []) ? null : 'unreachable';
  }
  const profile = parseKindZeroContent(winner.event.content);
  // Content that is not a JSON object has nothing to preserve, but it is only
  // the newest event relays showed us: when writing, treat it as absent only if
  // the answers would have confirmed absence anyway.
  if (!profile) return strict && !confirmsAbsence(gathered.outcomes ?? []) ? 'unreachable' : null;

  const relay = winner.seenOn.find(u => gathered.callerRelays.includes(u)) ?? winner.seenOn[0];
  return { event: winner.event, profile, base: toPublicProfileBase(winner.event), relay };
}

/**
 * What "Match it in My Signet" writes to a slot: the profile's values as the
 * card, the publication state of the event that is ALREADY on the relay (so
 * nothing is published), and the event itself as the device-local base the
 * lossless publish merges against. `displayName` is the name the user settled
 * on (prefilled from the profile, editable).
 *
 * `lastPublishedContentHash` is the hash of the event's own content, so a
 * Republish with nothing edited short-circuits instead of minting a duplicate.
 * `lastPublishedRelay` is a relay the event was actually seen on — the only
 * place a later kind-5 retraction is sent.
 */
export function buildMatchSeed(found: ExistingProfile, displayName: string): {
  config: PublicProfileConfig;
  state: PersonaPublicProfile;
  base: PublicProfileBase | undefined;
} {
  const p = found.profile;
  return {
    config: {
      displayName: displayName.trim(),
      about: p.about,
      pictureUrl: p.pictureUrl,
      bannerUrl: p.bannerUrl,
      nip05: p.nip05,
      lud16: p.lud16,
      website: p.website,
    },
    state: {
      enabled: true,
      lastEventId: found.event.id,
      lastPublishedAt: found.event.created_at,
      lastPublishedRelay: found.relay,
      lastPublishedContentHash: bytesToHex(sha256(new TextEncoder().encode(found.event.content))),
    },
    base: found.base ? { ...found.base, matched: true } : undefined,
  };
}
