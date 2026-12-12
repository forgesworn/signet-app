/**
 * Read a staff list this device is about to replace.
 *
 * Both roster kinds are replaceable: publishing writes the whole list. A read
 * that fails must therefore never look like "no list yet", or the next publish
 * removes everyone on it. Same rule as the kind-0 lookup (`existing-profile.ts`):
 * a verified event is an answer even if other relays failed; its absence is
 * only believed when every relay answered.
 */
import type { NostrEvent, NostrFilter } from 'signet-protocol';
import { gatherAuthoredEvents, pickNewestVerified } from './existing-profile';
import { getActiveRelayUrls } from './relay-service';

const TIMEOUT_MS = 6000;

export type PublishedRosterRead = { status: 'found'; event: NostrEvent } | { status: 'none' } | { status: 'unknown' };

export async function readPublishedRoster(kind: number, dTag: string, author: string): Promise<PublishedRosterRead> {
  const lead = author.toLowerCase();
  const gathered = await gatherAuthoredEvents({
    filters: [{ kinds: [kind], authors: [lead], '#d': [dTag], limit: 5 } as NostrFilter],
    kinds: [kind],
    authors: new Set([lead]),
    relays: getActiveRelayUrls(),
    timeoutMs: TIMEOUT_MS,
    includeLookupRelays: false,
    detailed: true,
  }).catch(() => null);
  if (!gathered) return { status: 'unknown' };
  const ours = gathered.events.filter(({ event }) => event.tags.some(t => t[0] === 'd' && t[1] === dTag));
  const winner = pickNewestVerified(ours, lead);
  if (winner) return { status: 'found', event: winner.event };
  const outcomes = gathered.outcomes ?? [];
  const allAnswered = outcomes.some(o => o.state === 'eose') && !outcomes.some(o => o.state === 'failed');
  return { status: ours.length === 0 && allAnswered ? 'none' : 'unknown' };
}
