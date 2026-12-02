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
 *   - `could not persist client policy; request was not applied` — the bind
 *     could not be written to flash (`persist_bind_or_rollback`).
 *   - `fatal storage error: …` — the write failed AND the rollback failed; the
 *     device needs recovering over USB (nip46_handler.rs).
 * Anything else is not a refusal this app can name, so it stays a plain failure.
 */

export type SignerRefusalReason = 'unpaired' | 'storage-full' | 'storage-fault' | 'capacity';

/** Thrown when the signer answered `connect` with a refusal we can name. The
 *  message is plain first-connect copy (`signerRefusalConnectCopy`), because the
 *  pairing screens show `err.message` as-is; the device's own text stays on
 *  `deviceMessage`. The reconnect banner reads `reason`, not the message. */
export class SignerRefusedError extends Error {
  readonly reason: SignerRefusalReason;
  readonly deviceMessage: string;
  constructor(reason: SignerRefusalReason, deviceMessage: string) {
    super(signerRefusalConnectCopy(reason));
    this.name = 'SignerRefusedError';
    this.reason = reason;
    this.deviceMessage = deviceMessage;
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
  if (t.startsWith('fatal storage error')) return 'storage-fault';
  if (t.includes('could not persist client policy')) return 'storage-full';
  return null;
}

/** The reason a rejection carries, if `connect` wrapped it as a refusal. */
export function signerRefusalReason(err: unknown): SignerRefusalReason | null {
  return err instanceof SignerRefusedError ? err.reason : null;
}

/** Banner and approval copy for a refusal (British spelling, no protocol jargon).
 *  `device` is 'signer' when the paired device isn't known to be a Heartwood. */
export function signerRefusalCopy(reason: SignerRefusalReason, device: 'heartwood' | 'signer' = 'heartwood'): string {
  if (device === 'signer') {
    switch (reason) {
      case 'unpaired':
        return "Your signer doesn't recognise this phone any more. Pair this phone with it again.";
      case 'storage-full':
        return "Your signer's storage is full, so it can't accept this phone. Free some space on the signer, then try again.";
      case 'storage-fault':
        return "Your signer hit a storage fault and can't accept this phone. It needs recovering over USB before it can be used again.";
      case 'capacity':
        return 'Your signer has no free app slots for this phone. Remove an app you no longer use on the signer, then try again.';
    }
  }
  switch (reason) {
    case 'unpaired':
      return "Your Heartwood doesn't recognise this phone any more. Pair this phone with it again.";
    case 'storage-full':
      return "Your Heartwood's storage is full, so it can't accept this phone. Free some space on the Heartwood, then try again.";
    case 'storage-fault':
      return "Your Heartwood hit a storage fault and can't accept this phone. It needs recovering over USB before it can be used again.";
    case 'capacity':
      return 'Your Heartwood has no free app slots for this phone. Remove an app you no longer use on the Heartwood, then try again.';
  }
}

/** Copy for a refusal on a FIRST connect (onboarding, Advanced settings, the
 *  migration wizard), where the user has just pasted or scanned a code. There
 *  "unauthorised" means the code itself was refused, not that a pairing was
 *  removed. Says "signer": a generic bunker:// signer can land here too. */
export function signerRefusalConnectCopy(reason: SignerRefusalReason): string {
  switch (reason) {
    case 'unpaired':
      return 'Your signer refused this connection code. It may already have been used, or removed. Make a new code on your signer and try again.';
    case 'storage-full':
      return "Your signer couldn't save this pairing because its storage is full. Free some space on it, then try again.";
    case 'storage-fault':
      return "Your signer hit a storage fault and couldn't save this pairing. It needs recovering over USB before it can take new devices.";
    case 'capacity':
      return 'Your signer has no room for another device on this pairing. Remove one you no longer use, then try again.';
  }
}
