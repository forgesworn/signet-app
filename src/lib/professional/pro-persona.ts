// Professional Persona keypair derivation helpers.
// Spec: 2026-04-25-pro-surface-architecture-design.md §4.5
//
// The Professional Persona is derived from the same mnemonic as the NP and
// anonymous Persona via the nsec-tree path token 'professional'. Derivation
// is one-directional: knowing a sibling's pubkey does not allow derivation
// of any other sibling's pubkey.

import { deriveExtraPersona } from '../signet';
import type { SigningBackend } from '../signing-backend';
import { publishEvent } from '../relay-service';
import { fetchExistingProfile } from '../existing-profile';
import { renameOnlyKindZero, PROFILE_CHECK_FAILED_MESSAGE } from '../public-profile-publish';

/** The canonical nsec-tree path token for the Professional Persona. */
const PRO_PERSONA_DERIVATION_TOKEN = 'professional';

export interface ProPersonaKeypair {
  publicKey: string;
  privateKey: string;
  displayName: string;
}

/**
 * Derive the Professional Persona keypair from the user's mnemonic.
 * Stable: calling this multiple times with the same mnemonic returns
 * identical keys. The displayName is left as an empty string here —
 * callers set it from NP displayName on first derivation (§4.5.4).
 */
export function deriveProfessionalPersona(mnemonic: string): ProPersonaKeypair {
  const { publicKey, privateKey } = deriveExtraPersona(mnemonic, PRO_PERSONA_DERIVATION_TOKEN);
  return { publicKey, privateKey, displayName: '' };
}

/**
 * Check whether Pro mode is blocked because the encrypted mnemonic has been
 * deleted (Heartwood-connect path, §4.5.10).
 *
 * Returns null when Pro mode is available, or a human-readable reason string
 * when it is blocked. The reason string is displayed in the Pro entry UI;
 * do NOT emit it to the console.
 *
 * Spec: 2026-04-25-pro-surface-architecture-design.md §4.5.10 — Pro-context
 * signing prefers the local mnemonic-derived key (`LocalSigningBackend`) when
 * present. When the mnemonic has been deleted (Heartwood-connect path), Pro
 * mode is unavailable UNLESS the connected bunker is Heartwood-capable (i.e.
 * it serves per-persona keys via `bunker-router.ts`'s per-slot routing) AND
 * the Professional Persona's pubkey is already known — in that case the
 * router serves the Professional key directly and Pro mode stays available.
 * A generic (non-Heartwood) bunker, or a Heartwood bunker whose Pro pubkey
 * hasn't been derived/discovered yet, still blocks.
 */
export function proModeBlockedReason(
  state: {
    hasMnemonic: boolean;
    bunkerActive: boolean;
    /** True when the connected bunker can serve per-persona keys (e.g. Heartwood router). */
    bunkerServesPersonas?: boolean;
    /** True when the Professional Persona's pubkey is already known/derived. */
    proPubkeyKnown?: boolean;
  }
): string | null {
  if (!state.hasMnemonic && state.bunkerActive && state.bunkerServesPersonas && state.proPubkeyKnown) {
    return null; // Heartwood serves the Professional key directly
  }
  if (!state.hasMnemonic && state.bunkerActive) {
    return (
      'Pro mode requires your recovery phrase to be stored on this device. ' +
      'You connected a Heartwood remote signer, which removes the local phrase. ' +
      'Heartwood support for Pro persona signing will arrive in a later phase.'
    );
  }
  return null;
}

/**
 * Pro rename for a Pro profile that is NOT published through Signet's card
 * (`publicProfile.enabled` is not true): publish the NAME only. Looks up the
 * latest kind-0 and renames within it (every other key and tag kept verbatim).
 * With none, it publishes `{ name, display_name }` ONLY when the lookup
 * confirmed there is none (at least two relays answered EOSE empty, none timed
 * out or errored). A lookup that threw, was unreachable or could not confirm
 * absence refuses with a "couldn't check" error before anything is signed.
 * Never touches card fields, the stored base or the publication state. Throws
 * on refusal or publish failure.
 */
export async function publishProNameOnly(
  proPublicKey: string,
  displayName: string,
  proBackend: SigningBackend,
  lookupRelays: string[],
  relayUrl?: string,
): Promise<void> {
  let found: Awaited<ReturnType<typeof fetchExistingProfile>>;
  try {
    found = await fetchExistingProfile(
      proPublicKey,
      relayUrl ? [relayUrl, ...lookupRelays] : lookupRelays,
      undefined,
      { confirmAbsence: true },
    );
  } catch {
    throw new Error(PROFILE_CHECK_FAILED_MESSAGE);
  }
  if (found === 'unreachable') throw new Error(PROFILE_CHECK_FAILED_MESSAGE);
  const base = found ? found.event : undefined;
  const renamed = renameOnlyKindZero(base, displayName);
  if (!renamed) return;
  const now = Math.floor(Date.now() / 1000);
  const event = await proBackend.signEvent({
    kind: 0,
    pubkey: proPublicKey,
    // A replaceable event only replaces an OLDER one.
    created_at: base ? Math.max(now, base.created_at + 1) : now,
    tags: renamed.tags,
    content: renamed.content,
  });
  const result = await publishEvent(event, relayUrl ? { relays: [relayUrl] } : undefined);
  if (!result.ok) throw new Error(result.message || 'Could not publish the name.');
}
