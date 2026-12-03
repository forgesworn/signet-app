import { generateSecretKey, getPublicKey } from 'nostr-tools/pure';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { getDb } from './db';
import type { encryptCredentialRecord } from './db';
import { encryptSecret, encryptSecretAhead, encryptsAhead, decryptSecret } from './crypto-store';
import { privateVaultQueue } from './private-vault-queue';
import type { PreparedVaultSnapshot } from './private-vault';

export interface VaultBackupState {
  pending?: PreparedVaultSnapshot;
  confirmed?: { eventId: string; revision: string; sequence: number; confirmedAt: number; relays: string[] };
}
interface StateRow { id: string; generation: number; encrypted: string }
const HEX = /^[0-9a-f]{64}$/;

export interface CredentialRestoreWrites {
  expectedRows: string;
  rows: ReadonlyArray<Awaited<ReturnType<typeof encryptCredentialRecord>>>;
}

/** Optional for callers that keep a decoded copy keyed by ciphertext. */
export interface PrivateStateCodec<T> {
  /** Read the stored ciphertext; defaults to decrypt + JSON.parse. */
  decode?(encrypted: string): Promise<T>;
  /** The ciphertext just committed and the value it holds. */
  committed?(encrypted: string, value: T): void;
  /** Apply verified restore records with the protected backup choice. */
  credentialRestore?: CredentialRestoreWrites;
}

/** Crypto happens outside IDB transactions. Generation compare-and-swap protects
 * another tab's pending backup or confirmation from a stale asynchronous write.
 */
export async function updateEncryptedPrivateState<T>(id: string, key: string, change: (value: T | undefined) => T | Promise<T>, beforeCommit?: () => void, codec?: PrivateStateCodec<T>): Promise<T> {
  const db = await getDb();
  for (let retry = 0; retry < 8; retry++) {
    const old: StateRow | undefined = await db.get('privateVaultState', id);
    const previous = old ? codec?.decode ? await codec.decode(old.encrypted) : JSON.parse(await decryptSecret(old.encrypted, key)) as T : undefined;
    const value = await change(previous);
    if (previous !== undefined && value === previous) return value;
    const encrypted = await (encryptsAhead(key) ? encryptSecretAhead : encryptSecret)(JSON.stringify(value), key);
    const restore = codec?.credentialRestore;
    const tx = db.transaction(restore ? ['privateVaultState', 'credentials'] : ['privateVaultState'], 'readwrite');
    const stateStore = tx.objectStore('privateVaultState');
    if (id.startsWith('contact-invites:') && await stateStore.get(`independence:closed:${id.slice('contact-invites:'.length)}`)) {
      tx.abort(); await tx.done.catch(() => {});
      throw new Error('This contact directory was transferred');
    }
    const current: StateRow | undefined = await stateStore.get(id);
    if (current?.generation !== old?.generation) {
      await tx.done;
      continue;
    }
    const generation = (old?.generation ?? 0) + 1;
    if (!Number.isSafeInteger(generation)) { await tx.done; throw new Error('Vault storage generation overflow'); }
    try {
      const credentials = restore && tx.objectStore('credentials');
      if (restore && credentials && JSON.stringify(await credentials.getAll()) !== restore.expectedRows) {
        throw new Error('Credentials changed during restore. Try again.');
      }
      // A lock or account switch can invalidate the write while encryption or IDB reads are pending.
      beforeCommit?.();
      await Promise.all([stateStore.put({ id, generation, encrypted }),
        ...(restore && credentials ? restore.rows.map(row => credentials.put(row)) : [])]);
      await tx.done;
    } catch (error) {
      // A failed IDB request can already have aborted the transaction.
      try { tx.abort(); } catch { /* Already closed. */ }
      await tx.done.catch(() => {});
      throw error;
    }
    codec?.committed?.(encrypted, value);
    return value;
  }
  throw new Error('Private backup changed concurrently; retry');
}

function vaultId(author: string): string {
  if (!HEX.test(author)) throw new Error('Invalid vault author');
  return `vault:${author}`;
}

export async function loadVaultBackup(author: string, key: string): Promise<VaultBackupState> {
  const row: StateRow | undefined = await (await getDb()).get('privateVaultState', vaultId(author));
  if (!row) return {};
  const value: unknown = JSON.parse(await decryptSecret(row.encrypted, key));
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid private backup state');
  return value as VaultBackupState;
}

export function queueVaultBackup(author: string, key: string, pending: PreparedVaultSnapshot): Promise<VaultBackupState> {
  if (pending.checkpoint.pubkey !== author) return Promise.reject(new Error('Wrong vault backup author'));
  return privateVaultQueue.run(() => updateEncryptedPrivateState<VaultBackupState>(vaultId(author), key, old => {
    // Never replace an unsent snapshot implicitly; the caller must drain it first.
    if (old?.pending && old.pending.checkpoint.id !== pending.checkpoint.id) throw new Error('A private backup is already pending');
    return { ...old, pending };
  }));
}

/** Confirm only the pending event actually read back; never clear a newer outbox. */
export function confirmVaultBackup(author: string, key: string, eventId: string, confirmedAt: number, relays: string[]): Promise<VaultBackupState> {
  return privateVaultQueue.run(() => updateEncryptedPrivateState<VaultBackupState>(vaultId(author), key, old => {
    if (!old?.pending || old.pending.checkpoint.id !== eventId) throw new Error('Private backup changed before confirmation');
    const { revision, sequence } = old.pending.manifest;
    return { confirmed: { eventId, revision, sequence, confirmedAt, relays: [...new Set(relays)] } };
  }));
}

/** Random per-installation signer, encrypted at rest and never backed up. */
export function vaultDeviceKey(ownerPubkey: string, key: string): Promise<{ privateKey: string; publicKey: string }> {
  if (!HEX.test(ownerPubkey)) return Promise.reject(new Error('Invalid backup owner'));
  return privateVaultQueue.run(() => updateEncryptedPrivateState<{ privateKey: string; publicKey: string }>(`device:${ownerPubkey}`, key, old => {
    if (old) {
      if (!HEX.test(old.privateKey)) throw new Error('Invalid backup device key');
      const secret = hexToBytes(old.privateKey);
      try {
        if (getPublicKey(secret) !== old.publicKey) throw new Error('Invalid backup device key');
      } finally { secret.fill(0); }
      return old;
    }
    const secret = generateSecretKey();
    try { return { privateKey: bytesToHex(secret), publicKey: getPublicKey(secret) }; }
    finally { secret.fill(0); }
  }));
}

/** Replace only after the caller has merged remote state and re-read local data. */
export function replaceVaultBackup(author: string, key: string, expectedPendingId: string | undefined,
  pending: PreparedVaultSnapshot): Promise<VaultBackupState> {
  if (pending.checkpoint.pubkey !== author) return Promise.reject(new Error('Wrong vault backup author'));
  return privateVaultQueue.run(() => updateEncryptedPrivateState<VaultBackupState>(vaultId(author), key, old => {
    if (old?.pending?.checkpoint.id !== expectedPendingId) throw new Error('Private backup changed concurrently');
    return { ...old, pending };
  }));
}
