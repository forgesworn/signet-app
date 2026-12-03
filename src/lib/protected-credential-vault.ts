import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { finalizeEvent, getPublicKey } from 'nostr-tools/pure';
import { verifyEvent, type NostrEvent, type UnsignedEvent } from 'signet-protocol';
import { MAX_VAULT_CONTROL_BYTES, VAULT_EVENT_KIND, vaultCheckpointTag, vaultContentHash } from 'signet-protocol/experimental';
import type { VaultReader } from 'signet-protocol/experimental';
import { importAesKeyRaw, IV_LENGTH } from './aes-crypto';
import { BUCKETS, MAX_ENVELOPE_CHARS, decodeVaultBase64, encodeVaultBase64, padToBucket, unpad } from './vault-envelope';

const encoder = new TextEncoder();
const DOMAIN = 'signet:protected-credential-backup:v3';
const HEX_KEY = /^[a-f0-9]{64}$/;
const CHECKPOINT_TAG = /^[a-f0-9]{32}$/;
const TAG_BYTES = 16;
const RETIREMENT = 'signet:credential-backup:retired:v1';
type EnvelopeContext = { role: 'checkpoint' | 'chunk'; route: string; createdAt: number };
type Envelope = EnvelopeContext & { v: 3; b: number; iv: string; ct: string };
export type VaultEventSource = Pick<VaultReader, 'checkpoints' | 'chunk'>;

function parseEnvelope(content: string): Envelope | null {
  if (content.length > MAX_ENVELOPE_CHARS) return null;
  try {
    const e = JSON.parse(content) as Partial<Envelope> | null;
    if (e?.v !== 3 || Object.keys(e).length !== 7 || (e.role !== 'checkpoint' && e.role !== 'chunk')
      || typeof e.route !== 'string' || !(e.role === 'checkpoint' ? CHECKPOINT_TAG : HEX_KEY).test(e.route)
      || typeof e.createdAt !== 'number' || !Number.isSafeInteger(e.createdAt) || e.createdAt < 0
      || typeof e.b !== 'number' || !BUCKETS.includes(e.b)
      || typeof e.iv !== 'string' || e.iv.length !== 16
      || typeof e.ct !== 'string' || e.ct.length !== Math.ceil((e.b + TAG_BYTES) / 3) * 4) return null;
    return { v: 3, role: e.role, route: e.route, createdAt: e.createdAt, b: e.b, iv: e.iv, ct: e.ct };
  } catch {
    return null;
  }
}

/** Experimental credentials backup. Recovery takes the same independent random
 * 32-byte secret and owner pubkey. The relay signer and AES key are separate
 * HKDF outputs. The Schnorr key routes events and cannot decrypt their bodies.
 */
export class ProtectedCredentialVault {
  private constructor(
    readonly activePublicKeyHex: string,
    private signingKey: Uint8Array | null,
    private encryptionKey: CryptoKey | null,
  ) {}

  /** The caller owns and wipes the input. Generate it with a CSPRNG. */
  static async fromRecoveryKey(recoveryKey: Uint8Array, ownerPubkey: string): Promise<ProtectedCredentialVault> {
    if (recoveryKey.length !== 32 || !HEX_KEY.test(ownerPubkey)) throw new Error('Invalid credential backup recovery input');
    const derive = (usage: string) => hkdf(sha256, recoveryKey, encoder.encode(DOMAIN),
      encoder.encode(JSON.stringify([ownerPubkey, usage])), 32);
    const signingKey = derive('relay-signing');
    const encryptionBytes = derive('encryption');
    try {
      return new ProtectedCredentialVault(getPublicKey(signingKey), signingKey, await importAesKeyRaw(encryptionBytes));
    } catch (error) {
      signingKey.fill(0);
      throw error;
    } finally {
      encryptionBytes.fill(0);
    }
  }

  destroy(): void {
    this.signingKey?.fill(0);
    this.signingKey = null;
    this.encryptionKey = null;
  }

  async signEvent(event: UnsignedEvent): Promise<NostrEvent> {
    if (!this.signingKey || event.pubkey !== this.activePublicKeyHex) throw new Error('Credential backup signer unavailable');
    return finalizeEvent(event, this.signingKey);
  }

  // A fixed tag in this old vault makes retirement visible before any device
  // replays its pending writes. The body carries no information about the new vault.
  private get retirementTag(): string {
    return vaultCheckpointTag(this.activePublicKeyHex, this.activePublicKeyHex);
  }

  async prepareRetirement(createdAt: number): Promise<NostrEvent> {
    const author = this.activePublicKeyHex;
    const content = await this.seal(RETIREMENT, 'checkpoint', author, createdAt, 4096);
    if (!content) throw new Error('Could not encrypt credential backup retirement');
    return this.signEvent({ kind: VAULT_EVENT_KIND, pubkey: author, created_at: createdAt,
      tags: [['d', this.retirementTag]], content });
  }

  async isRetirement(event: NostrEvent): Promise<boolean> {
    return this.matchesEvent(event, 'checkpoint') && event.tags[0][1] === this.retirementTag
      && await verifyEvent(event) && await this.open(event.content, event.pubkey) === RETIREMENT;
  }

  async readRetirements(reader: VaultEventSource): Promise<NostrEvent[]> {
    const candidates = await reader.checkpoints(this.activePublicKeyHex, this.retirementTag);
    const verified = await Promise.all(candidates.map(event => this.isRetirement(event)));
    return candidates.filter((_, index) => verified[index]);
  }

  private aad(e: EnvelopeContext, bucket: number): Uint8Array<ArrayBuffer> {
    return encoder.encode(JSON.stringify([DOMAIN, this.activePublicKeyHex, e.role, e.route, e.createdAt, bucket]));
  }

  async seal(plaintext: string, role: EnvelopeContext['role'], publisher: string, createdAt: number, maxBucket: number): Promise<string | null> {
    if (!this.encryptionKey) throw new Error('Credential backup key unavailable');
    if (!HEX_KEY.test(publisher) || !Number.isSafeInteger(createdAt) || createdAt < 0) {
      throw new Error('Invalid protected credential event context');
    }
    const route = role === 'checkpoint' ? vaultCheckpointTag(this.activePublicKeyHex, publisher) : publisher;
    const context = { role, route, createdAt };
    const padded = padToBucket(plaintext, maxBucket);
    if (!padded) return null;
    const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
    try {
      const ciphertext = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: this.aad(context, padded.length) }, this.encryptionKey, padded,
      );
      return JSON.stringify({ v: 3, ...context, b: padded.length, iv: encodeVaultBase64(iv), ct: encodeVaultBase64(new Uint8Array(ciphertext)) });
    } finally {
      padded.fill(0);
    }
  }

  async open(content: string, author: string): Promise<string | null> {
    if (!this.encryptionKey || author !== this.activePublicKeyHex) return null;
    const e = parseEnvelope(content);
    if (!e) return null;
    try {
      const iv = decodeVaultBase64(e.iv);
      const ct = decodeVaultBase64(e.ct);
      if (iv.length !== IV_LENGTH || ct.length !== e.b + TAG_BYTES) return null;
      const padded = new Uint8Array(await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv, additionalData: this.aad(e, e.b) }, this.encryptionKey, ct,
      ));
      try { return unpad(padded); }
      finally { padded.fill(0); }
    } catch {
      return null;
    }
  }

  /** The protocol's open callback receives content and vault author. Check the
   * envelope's authenticated context against the fetched event before it can
   * reach that callback, including when the source is the local outbox.
   */
  reader(source: VaultEventSource): VaultReader {
    return {
      checkpoints: async (author, dTag) => {
        if (author !== this.activePublicKeyHex) throw new Error('Wrong credential backup author');
        const events = await source.checkpoints(author, dTag);
        if (events.some(event => !this.matchesEvent(event, 'checkpoint'))) throw new Error('Invalid protected credential checkpoint');
        return events;
      },
      chunk: async id => {
        const event = await source.chunk(id);
        return event && this.matchesEvent(event, 'chunk') ? event : null;
      },
      open: (content, author) => this.open(content, author),
    };
  }

  private matchesEvent(event: NostrEvent, role: EnvelopeContext['role']): boolean {
    if (!event || event.kind !== VAULT_EVENT_KIND || typeof event.content !== 'string') return false;
    if (role === 'checkpoint' && event.content.length > MAX_VAULT_CONTROL_BYTES) return false;
    const e = parseEnvelope(event.content);
    if (!e || e.role !== role || e.createdAt !== event.created_at) return false;
    const author = role === 'checkpoint' ? this.activePublicKeyHex : e.route;
    const tag = role === 'checkpoint' ? e.route : vaultContentHash(event.content);
    return event.pubkey === author && Array.isArray(event.tags) && event.tags.length === 1
      && Array.isArray(event.tags[0]) && event.tags[0].length === 2 && event.tags[0][0] === 'd' && event.tags[0][1] === tag;
  }
}
