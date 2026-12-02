/**
 * Why a Heartwood answered a `connect` with a refusal rather than going quiet.
 *
 * nostr-tools' BunkerSigner rejects a request with the reply's raw `error`
 * string (not an Error) whenever the reply carries one. The firmware sends the
 * message only — the numeric code is not on the wire — so the classifier reads
 * text:
 *   - `unauthorised` — this phone's client pubkey is not authorised (its
 *     pairing was removed on the device). nip46_handler.rs, many call sites.
 *   - `client_capacity: remove an unused device …` — the slot has no free
 *     client entries (nip46_handler.rs `assign_pubkey_to_slot` refusals).
 *   - `could not persist client policy; request was not applied` /
 *     `fatal storage error: …` — the bind could not be written to flash
 *     (`persist_bind_or_rollback`).
 * Anything else is not a refusal this app can name, so it stays a plain failure.
 */

export type SignerRefusalReason = 'unpaired' | 'storage-full' | 'capacity';

/** Thrown when the Heartwood answered `connect` with a refusal we can name. The
 *  message stays the device's own text so existing error handling reads the same. */
export class SignerRefusedError extends Error {
  readonly reason: SignerRefusalReason;
  constructor(reason: SignerRefusalReason, deviceMessage: string) {
    super(deviceMessage);
    this.name = 'SignerRefusedError';
    this.reason = reason;
  }
}

function rejectionText(err: unknown): string | null {
  if (typeof err === 'string') return err;
  if (err instanceof Error) return err.message;
  return null;
}

/** Classify a rejection from the `connect` request. `null` = not a named refusal. */
export function classifySignerRefusal(err: unknown): SignerRefusalReason | null {
  const text = rejectionText(err);
  if (text === null) return null;
  const t = text.trim().toLowerCase();
  if (t === 'unauthorised' || t === 'unauthorized') return 'unpaired';
  if (t.startsWith('client_capacity')) return 'capacity';
  if (t.includes('could not persist client policy') || t.startsWith('fatal storage error')) return 'storage-full';
  return null;
}

/** The reason a rejection carries, if `connect` wrapped it as a refusal. */
export function signerRefusalReason(err: unknown): SignerRefusalReason | null {
  return err instanceof SignerRefusedError ? err.reason : null;
}

/** Banner and approval copy for a refusal (British spelling, no protocol jargon). */
export function signerRefusalCopy(reason: SignerRefusalReason): string {
  switch (reason) {
    case 'unpaired':
      return "Your Heartwood doesn't recognise this phone any more. Pair this phone with it again.";
    case 'storage-full':
      return "Your Heartwood's storage is full, so it can't accept this phone. Free some space on the Heartwood, then try again.";
    case 'capacity':
      return 'Your Heartwood has no free app slots for this phone. Remove an app you no longer use on the Heartwood, then try again.';
  }
}
