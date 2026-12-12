import { beforeEach, describe, expect, it, vi } from 'vitest';
import { generateSecretKey, getPublicKey } from 'nostr-tools/pure';
import { bytesToHex } from '@noble/hashes/utils.js';
import { verifyEvent, type NostrEvent } from 'signet-protocol';
import { LocalSigningBackend } from '../signing-backend';

const publishEvent = vi.hoisted(() => vi.fn());
vi.mock('../relay-service', () => ({ publishEvent }));
import { deliverProCredential } from './deliver-credential';
import { buildSelfCertCredentialEvent } from './cold-start';

const key = () => { const sk = generateSecretKey(); return { pub: getPublicKey(sk), backend: new LocalSigningBackend(bytesToHex(sk)) }; };

async function setup() {
  const issuer = key(), recipient = key();
  const signed = await issuer.backend.signEvent({ ...buildSelfCertCredentialEvent({
    recipientPubkey: recipient.pub, credentialType: 'patient-of-practice', claimedFirm: 'Example Practice',
    claimedFirmKind: 'CQC-ProviderID', claimedRole: 'nurse', pendingIssuedAt: 1_760_000_000,
  }), pubkey: issuer.pub }) as NostrEvent;
  return { issuer, recipient, signed };
}

describe('deliverProCredential', () => {
  beforeEach(() => { publishEvent.mockReset().mockResolvedValue({ ok: true, message: '' }); });

  it('puts only an encrypted wrap on the relay, which the recipient can open and check', async () => {
    const { issuer, recipient, signed } = await setup();
    expect(await deliverProCredential(signed, recipient.pub, issuer.backend)).toBe(true);
    expect(publishEvent).toHaveBeenCalledTimes(1);
    const wire = publishEvent.mock.calls[0][0] as NostrEvent;
    expect(wire.kind).toBe(1059);
    expect(wire.tags).toEqual([['p', recipient.pub]]);
    for (const secret of [issuer.pub, 'patient-of-practice', 'Example Practice', 'nurse']) expect(JSON.stringify(wire)).not.toContain(secret);

    const seal = JSON.parse(await recipient.backend.nip44Decrypt(wire.pubkey, wire.content)) as NostrEvent;
    const rumor = JSON.parse(await recipient.backend.nip44Decrypt(seal.pubkey, seal.content)) as NostrEvent;
    const inner = JSON.parse(rumor.content) as NostrEvent;
    expect(inner).toEqual(signed);
    expect(await verifyEvent(inner)).toBe(true);
  });

  it('never falls back to sending it unencrypted', async () => {
    const { issuer, recipient, signed } = await setup();
    vi.spyOn(issuer.backend, 'nip44Encrypt').mockRejectedValue(new Error('no'));
    expect(await deliverProCredential(signed, recipient.pub, issuer.backend)).toBe(false);
    expect(publishEvent).not.toHaveBeenCalled();
  });

  it('says so when no relay took it', async () => {
    const { issuer, recipient, signed } = await setup();
    publishEvent.mockResolvedValue({ ok: false, message: '' });
    expect(await deliverProCredential(signed, recipient.pub, issuer.backend)).toBe(false);
  });
});
