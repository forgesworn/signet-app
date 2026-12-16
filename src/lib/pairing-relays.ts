/**
 * The relays a pairing was made through.
 *
 * A relay that asks for AUTH learns, from each sign-in, that this device holds
 * that key. So the listener signs in to such a relay only as a key that has a
 * pairing (a connected app or client) recorded on that relay. A record from
 * before relays were recorded names none, and signs in nowhere.
 *
 * Relays are stored as they were given and compared in one normalised form
 * (`normaliseRelay`: lower-case scheme and host, no trailing slash).
 */
import { normaliseRelay } from './signer-relay-recovery';

/** Most relays one pairing keeps; the oldest goes first. */
export const MAX_PAIRING_RELAYS = 8;

/** True when a pairing's recorded relays include `relayUrl`. No list, or an entry that is not a relay URL, matches nothing. */
export function pairingUsesRelay(relays: unknown, relayUrl: string): boolean {
  const want = normaliseRelay(relayUrl);
  if (!want || !Array.isArray(relays)) return false;
  return relays.some(r => typeof r === 'string' && normaliseRelay(r) === want);
}

/**
 * `relays` with `relayUrl` recorded as the newest entry, one entry per relay,
 * at most MAX_PAIRING_RELAYS. Entries that are not relay URLs are dropped. A
 * `relayUrl` that is not a relay URL adds nothing.
 */
export function withPairingRelay(relays: readonly unknown[] | undefined, relayUrl: string): string[] {
  const added = normaliseRelay(relayUrl);
  const seen = new Set<string>(added ? [added] : []);
  const kept = (Array.isArray(relays) ? relays : []).filter((r): r is string => {
    const key = typeof r === 'string' ? normaliseRelay(r) : null;
    if (key === null || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return (added ? [...kept, relayUrl.trim()] : kept).slice(-MAX_PAIRING_RELAYS);
}
