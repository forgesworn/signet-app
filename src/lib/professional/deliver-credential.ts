import type { NostrEvent } from 'signet-protocol';
import type { SigningBackend } from '../signing-backend';
import { giftWrap } from '../relay-publish';
import { publishEvent } from '../relay-service';
import { PRO_CREDENTIAL } from './kinds';

/**
 * Send a signed professional credential to the person it is about, and nobody
 * else. It names them, the organisation and how the two are related, so only
 * the NIP-59 wrap ever reaches a relay. The signed event travels whole inside
 * the wrap: the recipient can show it to whoever they choose.
 *
 * False when it could not be encrypted or no relay took it. There is no
 * unencrypted fallback.
 */
export async function deliverProCredential(
  signed: NostrEvent, recipientPubkey: string, backend: SigningBackend,
): Promise<boolean> {
  try {
    const wrapped = await giftWrap({
      kind: PRO_CREDENTIAL, pubkey: backend.activePublicKeyHex, created_at: signed.created_at,
      tags: [], content: JSON.stringify(signed),
    }, recipientPubkey, backend);
    return (await publishEvent(wrapped)).ok;
  } catch {
    return false;
  }
}

export const CREDENTIAL_NOT_SENT_COPY = "It's saved on this phone, but it couldn't be sent to them.";
