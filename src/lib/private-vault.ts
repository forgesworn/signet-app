/** Dedicated-key vault transport. Legacy rails remain separate and readable. */
import { bytesToHex } from '@noble/hashes/utils.js';
import { zeroise, verifyEvent } from 'signet-protocol';
import type { NostrEvent } from 'signet-protocol';
import { vaultIdentityFromMnemonic, vaultPurpose, vaultCheckpointTag, vaultContentHash,
  readVaultSnapshot, parseVaultCheckpoint, MAX_VAULT_CHUNKS, MAX_VAULT_CONTROL_BYTES,
  VAULT_EVENT_KIND, createVaultRelayReader } from 'signet-protocol/experimental';
import type { VaultDataset, VaultReader, VaultCheckpoint } from 'signet-protocol/experimental';
import { LocalSigningBackend } from './signing-backend';
import type { DecryptingSigningBackend } from './signing-backend';
import { sealVaultPayload, openVaultPayload } from './vault-envelope';
import { relayTimeout } from './relay-operations';
import { ProtectedCredentialVault, type VaultEventSource } from './protected-credential-vault';

export type VaultBackupBackend = DecryptingSigningBackend | ProtectedCredentialVault;

export function localVaultBackend(mnemonic: string, dataset: VaultDataset, rotation = 0): LocalSigningBackend {
  const child = vaultIdentityFromMnemonic(mnemonic, dataset, rotation);
  try { return new LocalSigningBackend(bytesToHex(child.privateKey)); }
  finally { zeroise(child); }
}

/** Bounded, code-point-safe pieces: never split a UTF-8 character between chunks. */
export function splitVaultPlaintext(plaintext: string, maxBytes: number): string[] {
  if (!Number.isInteger(maxBytes) || maxBytes < 4 || maxBytes > 65532) throw new Error('Invalid vault chunk size');
  if (new TextEncoder().encode(plaintext).length > maxBytes * MAX_VAULT_CHUNKS) throw new Error('Vault exceeds chunk limit');
  const parts: string[] = [];
  let chars: string[] = [], bytes = 0;
  for (const char of plaintext) {
    const length = new TextEncoder().encode(char).length;
    if (bytes + length > maxBytes) { parts.push(chars.join('')); chars = []; bytes = 0; }
    chars.push(char); bytes += length;
  }
  parts.push(chars.join(''));
  if (parts.length > MAX_VAULT_CHUNKS) throw new Error('Vault exceeds chunk limit');
  return parts;
}

export interface PreparedVaultSnapshot { checkpoint: NostrEvent; chunks: NostrEvent[]; manifest: VaultCheckpoint }

/** Preparation has no relay writes. All chunks must publish before the checkpoint. */
export async function prepareVaultSnapshot(args: {
  plaintext: string; dataset: VaultDataset; rotation: number; sequence: number; createdAt: number;
  vault: VaultBackupBackend; device: DecryptingSigningBackend; maxBucket?: number; nextRotation?: number;
}): Promise<PreparedVaultSnapshot> {
  const { plaintext, vault, device } = args;
  if (vault instanceof ProtectedCredentialVault
    && (args.dataset !== 'credentials' || args.rotation !== 0 || args.nextRotation !== undefined)) {
    throw new Error('Protected backups currently support credentials at rotation zero');
  }
  if (args.nextRotation !== undefined && (!Number.isSafeInteger(args.nextRotation)
    || args.nextRotation <= args.rotation || args.nextRotation > 0xffff_ffff)) throw new Error('Invalid next vault rotation');
  if (vault.activePublicKeyHex === device.activePublicKeyHex) throw new Error('Vault and device keys must differ');
  const maxBucket = args.maxBucket ?? 65536;
  if (![4096, 8192, 16384, 32768, 65536].includes(maxBucket)) throw new Error('Invalid vault padding bucket');
  const seal = (body: string, role: 'checkpoint' | 'chunk', limit: number) =>
    vault instanceof ProtectedCredentialVault
      ? vault.seal(body, role, device.activePublicKeyHex, args.createdAt, limit)
      : sealVaultPayload(body, vault, { maxBucket: limit });
  const parts = splitVaultPlaintext(plaintext, maxBucket - 4);
  const chunks: NostrEvent[] = [];
  for (const part of parts) {
    const content = await seal(part, 'chunk', maxBucket);
    if (!content) throw new Error('Could not encrypt vault chunk');
    const event = await device.signEvent({ kind: VAULT_EVENT_KIND, pubkey: device.activePublicKeyHex,
      created_at: args.createdAt, tags: [['d', vaultContentHash(content)]], content });
    if (event.pubkey !== device.activePublicKeyHex || !await verifyEvent(event)) throw new Error('Invalid device signature');
    chunks.push(event);
  }
  const manifest: VaultCheckpoint = { v: 1, purpose: vaultPurpose(args.dataset), rotation: args.rotation,
    sequence: args.sequence, publisher: device.activePublicKeyHex, revision: vaultContentHash(plaintext), devicePubkeys: [device.activePublicKeyHex],
    ...(args.nextRotation === undefined ? {} : { nextRotation: args.nextRotation }),
    chunks: chunks.map(e => ({ eventId: e.id, author: e.pubkey, contentHash: vaultContentHash(e.content),
      contentBytes: new TextEncoder().encode(e.content).length })) };
  const raw = JSON.stringify(manifest);
  if (!parseVaultCheckpoint(raw, manifest)) throw new Error('Invalid vault checkpoint');
  const content = await seal(raw, 'checkpoint', 8192);
  if (!content || new TextEncoder().encode(content).length > MAX_VAULT_CONTROL_BYTES) throw new Error('Vault checkpoint exceeds signer limit');
  const checkpoint = await vault.signEvent({ kind: VAULT_EVENT_KIND, pubkey: vault.activePublicKeyHex,
    created_at: args.createdAt, tags: [['d', vaultCheckpointTag(vault.activePublicKeyHex, device.activePublicKeyHex)]], content });
  if (checkpoint.pubkey !== vault.activePublicKeyHex || !await verifyEvent(checkpoint)) throw new Error('Invalid vault signature');
  return { checkpoint, chunks, manifest };
}

/**
 * Upper bound on one relay read. A socket that closes without an error during
 * connect never settles in the protocol reader, and the caller is holding the
 * dataset's lock, so every read needs an end. Must exceed connect (5 s) plus
 * query (10 s) so a slow relay that would have answered still can.
 */
export const VAULT_RELAY_READ_TIMEOUT_MS = 20_000;

/** `open` stays unbounded: it can wait on a device approval for up to 60 s. */
export function relayVaultReader(relays: readonly string[], backend: VaultBackupBackend, source?: VaultEventSource): VaultReader {
  const open: VaultReader['open'] = (content, author) => backend instanceof ProtectedCredentialVault
    ? backend.open(content, author)
    : openVaultPayload(content, backend, author, { legacyFallback: false });
  const reader = source ? { ...source, open } : createVaultRelayReader(relays, open);
  const events: VaultEventSource = {
    checkpoints: (author, dTag) => relayTimeout(reader.checkpoints(author, dTag), VAULT_RELAY_READ_TIMEOUT_MS),
    chunk: eventId => relayTimeout(reader.chunk(eventId), VAULT_RELAY_READ_TIMEOUT_MS),
  };
  return backend instanceof ProtectedCredentialVault ? backend.reader(events) : { ...events, open: reader.open };
}
export { fetchVaultEvents } from 'signet-protocol/experimental';

export { readVaultSnapshot };
