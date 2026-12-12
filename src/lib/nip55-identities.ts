/**
 * Which of a person's keys the approval screen for phone apps can offer, and
 * what to say when some of them cannot answer yet.
 *
 * A key held on a Heartwood has a route only once the signer link and its
 * router are up. Offering just the keys with a route, and nothing else, left
 * the screen with no persona, "Allow" greyed out and no reason given.
 */
import type { SignerStatus } from '../hooks/useSignerLinkRecovery';
import type { RouterProbeState } from './bunker-router';

/** One of the person's own keys, as the picker shows it. */
export interface Nip55Identity {
  pubkey: string;
  label: string;
}

/**
 * `connecting`  keys are missing and the signer link is still coming up
 * `unavailable` keys are missing and the signer cannot be reached
 * `no-keys`     nothing can answer, and no signer link explains it
 * null          nothing to say
 */
export type Nip55SignerNotice = 'connecting' | 'unavailable' | 'no-keys' | null;

/** The candidates with a route, once each and in order, and the keys of those without one. */
export function splitNip55Identities(
  candidates: ReadonlyArray<Nip55Identity>,
  routedPubkeys: Iterable<string>,
): { identities: Nip55Identity[]; missing: string[] } {
  const routed = new Set([...routedPubkeys].map(pk => pk.toLowerCase()));
  const seen = new Set<string>();
  const identities: Nip55Identity[] = [];
  const missing: string[] = [];
  for (const c of candidates) {
    const pubkey = c.pubkey.toLowerCase();
    if (!pubkey || seen.has(pubkey)) continue;
    seen.add(pubkey);
    if (routed.has(pubkey)) identities.push({ pubkey, label: c.label });
    else missing.push(pubkey);
  }
  return { identities, missing };
}

export function nip55SignerNotice(input: {
  /** The keys live behind a signer link (a Heartwood, another bunker, or a child's pairing). */
  remoteSigner: boolean;
  signerStatus: SignerStatus;
  /** Looking for the Heartwood on its other relays. */
  searching: boolean;
  routerReady: boolean;
  routerProbeState: RouterProbeState | null;
  identityCount: number;
  someMissing: boolean;
}): Nip55SignerNotice {
  if (input.identityCount > 0 && !input.someMissing) return null;
  const nothing = input.identityCount === 0 ? 'no-keys' : null;
  if (!input.remoteSigner) return nothing;
  if (input.signerStatus === 'connecting' || input.searching) return 'connecting';
  if (input.signerStatus !== 'connected') return 'unavailable';
  // Linked, but the per-persona routes come from the router, which is a moment behind.
  if (!input.routerReady && input.routerProbeState !== 'unsupported') return 'connecting';
  return nothing;
}
