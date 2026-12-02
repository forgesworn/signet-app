/**
 * Pure helpers for "Pair this phone again": a bunker-mode owner whose signer
 * dropped this phone's pairing gets a fresh code for the SAME signer and the
 * SAME identity, reconnecting under the existing client secret.
 */
import { BunkerPubkeyMismatchError } from './signing-backend';
import { SignerRefusedError } from './signer-refusal';

export const REPAIR_INVALID_COPY = "That isn't a pairing code. Paste or scan the bunker:// code your signer shows.";
export const REPAIR_DIFFERENT_SIGNER_COPY = 'That code is for a different signer or identity. Make the code on the Heartwood this phone was paired with, for the same identity.';
export const REPAIR_MISMATCH_COPY = 'That code answers as a different identity. Make the code on the Heartwood this phone was paired with, for the same identity.';
export const REPAIR_TIMEOUT_COPY = "Your signer didn't answer. Check it's online, then try again.";
export const REPAIR_FALLBACK_COPY = "Couldn't pair this phone. Try again.";

const BUNKER_URI = /^bunker:\/\/([0-9a-f]{64})\?(.*)$/i;

/** The remote-signer pubkey (lowercase hex) of a `bunker://<pubkey>?…` URI, or
 *  null when it isn't one (same shape the paste validators accept: a 64-hex
 *  host and a relay). */
export function bunkerUriSignerPubkey(uri: string): string | null {
  const m = BUNKER_URI.exec((uri ?? '').trim());
  if (!m) return null;
  if (!/(^|&)relay=(wss(:\/\/|%3a%2f%2f)|ws(:\/\/|%3a%2f%2f)(localhost|127\.0\.0\.1))/i.test(m[2])) return null;
  return m[1].toLowerCase();
}

function hasSecret(uri: string): boolean {
  const query = uri.trim().slice(uri.trim().indexOf('?') + 1);
  return new URLSearchParams(query).has('secret') && (new URLSearchParams(query).get('secret') ?? '') !== '';
}

export type RepairCodeCheck =
  | { ok: true; signerPubkey: string }
  | { ok: false; reason: 'invalid' | 'different-signer' };

/** Is `newUri` a usable replacement for `storedUri`? The stored URI is the
 *  trusted one: the new code must name the same signer pubkey. */
export function checkRepairCode(newUri: string, storedUri: string): RepairCodeCheck {
  const next = bunkerUriSignerPubkey(newUri);
  if (!next || !hasSecret(newUri)) return { ok: false, reason: 'invalid' };
  const stored = bunkerUriSignerPubkey(storedUri);
  if (!stored || stored !== next) return { ok: false, reason: 'different-signer' };
  return { ok: true, signerPubkey: next };
}

/** Thrown before any network contact when the pasted code can't be used; the
 *  message is the user-facing copy. */
export class RepairCodeError extends Error {
  readonly reason: 'invalid' | 'different-signer';
  constructor(reason: 'invalid' | 'different-signer') {
    super(repairCheckCopy(reason));
    this.name = 'RepairCodeError';
    this.reason = reason;
  }
}

export function repairCheckCopy(reason: 'invalid' | 'different-signer'): string {
  return reason === 'invalid' ? REPAIR_INVALID_COPY : REPAIR_DIFFERENT_SIGNER_COPY;
}

/** 'heartwood' when the paired device is known to be one: an owner style was
 *  chosen, or the bunker URI names a different key from the natural person (a
 *  family Heartwood pairs to its master, never the NP). Otherwise 'signer'. */
export function refusalDeviceKind(input: {
  bunkerUri?: string;
  naturalPersonPubkey?: string;
  heartwoodOwnerStyle?: string;
}): 'heartwood' | 'signer' {
  if (input.heartwoodOwnerStyle) return 'heartwood';
  const signer = input.bunkerUri ? bunkerUriSignerPubkey(input.bunkerUri) : null;
  const np = input.naturalPersonPubkey?.toLowerCase();
  if (signer && np && signer !== np) return 'heartwood';
  return 'signer';
}

/** Plain copy for a failed "Pair again" attempt. */
export function repairErrorCopy(err: unknown): string {
  if (err instanceof RepairCodeError || err instanceof SignerRefusedError) return err.message;
  if (err instanceof BunkerPubkeyMismatchError) return REPAIR_MISMATCH_COPY;
  const text = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (/timed out/i.test(text)) return REPAIR_TIMEOUT_COPY;
  return REPAIR_FALLBACK_COPY;
}
