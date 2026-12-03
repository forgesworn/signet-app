import { runPrivateVaultRotation, type PrivateVaultRotationResult } from './private-vault-rotation';
import { loadVaultRotation, advanceVaultRotation, loadSeenVaultRotation, markVaultRotationSeen, type VaultRotationIntent } from './private-vault-rotation-store';
import { checkVaultDestination, resumeVaultForwarding } from './private-vault-forward';

/** Best-effort pointer publication: bounded exponential backoff per signed
 * pointer, re-attempted on later syncs, never a gate once the destination is
 * complete. In-memory only; a reload simply retries sooner. */
const FORWARD_RETRY_BASE_SECONDS = 60, FORWARD_RETRY_MAX_SECONDS = 6 * 3600, FORWARD_RETRY_ENTRIES = 64;
const forwardRetries = new Map<string, { attempts: number; nextAt: number }>();
function forwardRetryDue(key: string, now: number): boolean { return (forwardRetries.get(key)?.nextAt ?? 0) <= now; }
function noteForwardFailure(key: string, now: number): void {
  const attempts = (forwardRetries.get(key)?.attempts ?? 0) + 1;
  forwardRetries.delete(key);
  if (forwardRetries.size >= FORWARD_RETRY_ENTRIES) forwardRetries.delete(forwardRetries.keys().next().value!);
  forwardRetries.set(key, { attempts, nextAt: now + Math.min(FORWARD_RETRY_BASE_SECONDS * 2 ** (attempts - 1), FORWARD_RETRY_MAX_SECONDS) });
}
import { withPrivateVaultLock, supportsPrivateVaultRotationLock } from './private-vault-lock';
import { readVaultHeadRotations, readVaultHeads, vaultPurpose, vaultContentHash } from 'signet-protocol/experimental';
import type { VaultDataset } from 'signet-protocol/experimental';
import type { DecryptingSigningBackend } from './signing-backend';
import { prepareVaultSnapshot, relayVaultReader, type VaultBackupBackend } from './private-vault';
import { loadVaultBackup, replaceVaultBackup, vaultDeviceKey, type CredentialRestoreWrites } from './private-vault-store';
import { flushVaultBackup } from './private-vault-publish';
import { LocalSigningBackend } from './signing-backend';
import { ProtectedCredentialVault } from './protected-credential-vault';
import { loadCredentialBackupState, RETIRED_CREDENTIAL_WORDS, saveCredentialBackupState } from './credential-backup-state';
import { protectedBackend, resumeCredentialBackupRotation, stageCredentialBackupRotation } from './credential-backup-rotation';

export interface PrivateVaultDatasetAdapter {
  dataset: VaultDataset;
  /** Validate the complete remote schema, merge durably, or throw. Never replace blindly. */
  merge(plaintext: string, createdAt: number): Promise<void>;
  /** Read current durable state, including any edits made during merge/signing. */
  snapshot(): Promise<string>;
  prepareCredentialRestore?(plaintexts: readonly string[]): Promise<CredentialRestoreWrites>;
}
export type PrivateVaultSyncResult = {
  state: 'verified' | 'pending' | 'waiting-legacy' | 'unavailable' | 'unusable' | 'cancelled';
  canonical?: boolean;
  rotation?: number;
  rotationPending?: number;
  merged?: boolean;
  confirmedAt?: number;
  confirmedRelays?: string[];
  /** On `verified`: vaultContentHash of the local snapshot that was verified. */
  revision?: string;
  /** On `unavailable`: the write relays that did not answer, when the protocol named them. */
  failedRelays?: string[];
  /** On `unavailable`: the relays holding this device's stored confirmed copy, when it has one. */
  heldOn?: string[];
  /**
   * This cycle prepared and sent a snapshot (a first backup or a changed one),
   * rather than finding the relay copy already verified. The status line's
   * "Backing up N of M" counter keys off it, so a quiet re-check never reads
   * as a backup.
   */
  published?: boolean;
};

/** One bounded sync cycle. Scheduling and UI stay with the caller. */
export type PrivateVaultSyncOptions = {
  adapter: PrivateVaultDatasetAdapter; ownerPubkey: string; encryptionKey: string;
  relays: { read: string[]; write: string[] };
  resolve(rotation: number): Promise<DecryptingSigningBackend>;
  isCurrent(): boolean;
  now: number;
  allowInitialPublish?: boolean;
  protectedCredentialsOnly?: true;
};
export async function syncPrivateVaultDataset(args: PrivateVaultSyncOptions): Promise<PrivateVaultSyncResult> {
  try {
    return await withPrivateVaultLock(args.ownerPubkey, args.adapter.dataset, async () => {
      if (!args.isCurrent()) return { state: 'cancelled' };
      if (args.adapter.dataset === 'credentials') {
        const state = await loadCredentialBackupState(args.ownerPubkey, args.encryptionKey);
        if (!args.isCurrent()) return { state: 'cancelled' };
        if (state.mode === 'choose') return { state: 'waiting-legacy' };
        if (state.mode === 'retired') return { state: 'unusable', canonical: true };
        if (state.mode === 'rotating') return resumeCredentialBackupRotation(args, state);
        if ('words' in state) return syncProtectedCredentials(args, state);
      }
      if (args.protectedCredentialsOnly) return { state: 'waiting-legacy' };
      const result = await syncPrivateVaultDatasetLocked(args);
      if (args.isCurrent()) {
        const intent = await loadVaultRotation(args.ownerPubkey, args.adapter.dataset, args.encryptionKey);
        if (intent && !['complete', 'cancelled'].includes(intent.phase)) {
          if (result.state === 'verified' && result.rotation !== undefined && result.rotation >= intent.to) {
            if (args.isCurrent()) await advanceVaultRotation(args.ownerPubkey, args.adapter.dataset, args.encryptionKey, intent.id, { phase: 'complete' });
          } else result.rotationPending = intent.to;
        }
      }
      return result;
    });
  } catch { return { state: args.isCurrent() ? 'unavailable' : 'cancelled' }; }
}
/** Explicit user action only; normal sync never starts a new key rotation. */
export async function rotatePrivateVaultDataset(args: PrivateVaultSyncOptions): Promise<PrivateVaultRotationResult> {
  if (!supportsPrivateVaultRotationLock()) throw new Error('This browser cannot coordinate private key rotation across tabs.');
  return withPrivateVaultLock(args.ownerPubkey, args.adapter.dataset, async () => {
    if (args.adapter.dataset === 'credentials'
      && (await loadCredentialBackupState(args.ownerPubkey, args.encryptionKey)).mode !== 'legacy') return { state: 'unusable' };
    return runPrivateVaultRotation(args, syncPrivateVaultDatasetLocked);
  });
}

export function changeProtectedCredentialBackupWords(args: PrivateVaultSyncOptions, replacementWords?: string): Promise<PrivateVaultSyncResult> {
  if (args.adapter.dataset !== 'credentials') throw new Error('Credential backup adapter required');
  return withPrivateVaultLock(args.ownerPubkey, 'credentials', async () => {
    if (!args.isCurrent()) return { state: 'cancelled' };
    const state = await loadCredentialBackupState(args.ownerPubkey, args.encryptionKey);
    if (state.mode === 'rotating') {
      if (replacementWords !== undefined) throw new Error('A change is already in progress. Resume it with the words you already saved.');
      return resumeCredentialBackupRotation(args, state);
    }
    if (state.mode !== 'protected' || replacementWords === undefined) throw new Error('Check the current credential backup status.');
    const rotation = await stageCredentialBackupRotation(args, state, replacementWords, async backend => {
      if (await retireCredentialBackupIfSeen(args, backend, 'protected')) return { state: 'unusable' };
      return syncPrivateVaultDatasetLocked(args, { backend, enrolling: false, readOnly: true });
    });
    return resumeCredentialBackupRotation(args, rotation);
  });
}

async function retireCredentialBackupIfSeen(args: PrivateVaultSyncOptions, backend: ProtectedCredentialVault,
  previous: 'enrolling' | 'protected',
): Promise<boolean> {
  const found = await backend.readRetirements(relayVaultReader(args.relays.write, backend));
  if (!found.length) return false;
  await saveCredentialBackupState(args.ownerPubkey, args.encryptionKey,
    { mode: 'retired', retiredAuthors: [backend.activePublicKeyHex] }, [previous], args.isCurrent);
  return true;
}

async function syncProtectedCredentials(args: PrivateVaultSyncOptions, state: {
  mode: 'enrolling' | 'protected'; words: string;
}): Promise<PrivateVaultSyncResult> {
  const backend = await protectedBackend(state.words, args.ownerPubkey);
  try {
    if (!args.isCurrent()) return { state: 'cancelled' };
    if (await retireCredentialBackupIfSeen(args, backend, state.mode)) return { state: 'unusable', canonical: true };
    const result = await syncPrivateVaultDatasetLocked(args, { backend, enrolling: state.mode === 'enrolling' });
    if (result.state === 'verified' && state.mode === 'enrolling') {
      await saveCredentialBackupState(args.ownerPubkey, args.encryptionKey,
        { mode: 'protected', words: state.words }, ['enrolling'], args.isCurrent);
    }
    return { ...result, canonical: true };
  } finally { backend.destroy(); }
}

/** Set the durable write barrier before any data from the protected vault is
 * merged. Legacy migration first checks and merges the current source under
 * the lock, with its writers paused for the duration of this operation.
 */
export function enrolProtectedCredentials(
  args: PrivateVaultSyncOptions, words: string, restore: boolean, mergeOlderBackup?: () => Promise<void>,
): Promise<PrivateVaultSyncResult> {
  if (args.adapter.dataset !== 'credentials') throw new Error('Credential backup adapter required');
  const { ownerPubkey, encryptionKey, isCurrent } = args;
  return withPrivateVaultLock(ownerPubkey, 'credentials', async () => {
    const current = () => { if (!isCurrent()) throw new Error('Credential backup session ended'); };
    current();
    const state = await loadCredentialBackupState(ownerPubkey, encryptionKey);
    if ('words' in state) throw new Error('This device already has credential backup words.');
    const backend = await protectedBackend(words, ownerPubkey);
    try {
      if (state.retiredAuthors?.includes(backend.activePublicKeyHex)) throw new Error(RETIRED_CREDENTIAL_WORDS);
      const reader = relayVaultReader(args.relays.write, backend);
      const checkRetirement = async () => {
        current();
        const retired = await backend.readRetirements(reader).catch(() => {
          throw new Error(restore ? 'Could not check the credential backup relays. Try again when connected.'
            : 'Could not start a new credential backup on these relays.');
        });
        if (!retired.length) return;
        await saveCredentialBackupState(ownerPubkey, encryptionKey,
          { ...state, retiredAuthors: [backend.activePublicKeyHex] }, [state.mode], isCurrent);
        throw new Error(RETIRED_CREDENTIAL_WORDS);
      };
      await checkRetirement();
      const remote = await readVaultHeads(reader, {
        author: backend.activePublicKeyHex, purpose: vaultPurpose('credentials'), rotation: 0, now: args.now,
      });
      current();
      if (restore) {
        if (remote.state !== 'ready' || remote.snapshots.some(s => s.checkpoint.nextRotation !== undefined)) {
          throw new Error('Could not verify a backup with these words and relays. Check both and try again.');
        }
        if (!args.adapter.prepareCredentialRestore) throw new Error('Credential backup restore is unavailable.');
        const writes = await args.adapter.prepareCredentialRestore(remote.snapshots.map(s => s.plaintext)).catch(() => {
          current();
          throw new Error('Signet could not import the credentials in this backup. Check that your identity and its profiles are available, then try again.');
        });
        await checkRetirement();
        // The choice and credentials reach storage together. Legacy writers see
        // the protected mode as soon as any restored credential is visible.
        await saveCredentialBackupState(ownerPubkey, encryptionKey, { mode: 'protected', words }, [state.mode], isCurrent, writes);
        return { state: 'verified', canonical: true, merged: writes.rows.length > 0 };
      }
      if (state.mode !== 'legacy' || remote.state !== 'absent') throw new Error('Could not start a new credential backup on these relays.');
      const source = await syncPrivateVaultDatasetLocked(args, { readOnly: true });
      if (source.state !== 'verified') throw new Error('The existing credential backup could not be checked. Try again when connected.');
      await mergeOlderBackup?.();
      current();
      const next = { mode: 'enrolling' as const, words };
      await saveCredentialBackupState(ownerPubkey, encryptionKey, next, [state.mode], isCurrent);
      current();
      return syncProtectedCredentials(args, next);
    } finally { backend.destroy(); }
  });
}
/** The rotation this device has already reached, from its own recorded
 * rotation intent: `to` once a rotation is confirmed `complete`, otherwise
 * `from` (the device has not yet proven it can read the newer rotation).
 * No recorded intent means the device has never rotated: 0. */
function recordedVaultRotation(intent: VaultRotationIntent | null): number {
  if (!intent) return 0;
  return intent.phase === 'complete' ? intent.to : intent.from;
}
/** Caller holds the installation-wide dataset lock. */
async function syncPrivateVaultDatasetLocked(args: PrivateVaultSyncOptions,
  options?: { readOnly: true } | { backend: ProtectedCredentialVault; enrolling: boolean; readOnly?: true },
): Promise<PrivateVaultSyncResult> {
  const protectedVault = options && 'backend' in options ? options : undefined;
  const readOnly = options?.readOnly === true;
  let canonical = false;
  let merged = false;
  const backends = new Map<number, VaultBackupBackend>();
  let heldOn: string[] = [];
  const current = () => { if (!args.isCurrent()) throw new Error('Vault session changed'); };
  try {
    current();
    const deviceKey = await vaultDeviceKey(args.ownerPubkey, args.encryptionKey);
    const intent = protectedVault ? null : await loadVaultRotation(args.ownerPubkey, args.adapter.dataset, args.encryptionKey);
    const seenRotation = protectedVault ? 0 : await loadSeenVaultRotation(args.ownerPubkey, args.adapter.dataset, args.encryptionKey);
    current();
    // The high-water mark is independent of `intent`: it also catches a
    // rotation this device only ever learned about by reading it (never
    // initiated locally), which a rotation intent alone cannot record.
    const minRotation = Math.max(seenRotation, recordedVaultRotation(intent));
    const restored = protectedVault ? await (async () => {
      const { backend } = protectedVault;
      backends.set(0, backend);
      const pending = await loadVaultBackup(backend.activePublicKeyHex, args.encryptionKey);
      if (pending.pending && !readOnly) {
        // A checkpoint can be visible before all its chunks are readable.
        // Drain the durable outbox so a partial upload cannot block its retry.
        current();
        await flushVaultBackup({ backend, encryptionKey: args.encryptionKey, relays: args.relays.write, now: args.now, isCurrent: args.isCurrent });
        current();
      }
      const state = await loadVaultBackup(backend.activePublicKeyHex, args.encryptionKey);
      if (state.confirmed) heldOn = state.confirmed.relays;
      return readVaultHeads(relayVaultReader(args.relays.write, backend), {
        author: backend.activePublicKeyHex, purpose: vaultPurpose(args.adapter.dataset), rotation: 0, now: args.now,
        sequenceFloors: { [deviceKey.publicKey]: state.confirmed?.sequence ?? 0 },
      });
    })() : await readVaultHeadRotations(async rotation => {
      current();
      const backend = await args.resolve(rotation);
      backends.set(rotation, backend);
      let state = await loadVaultBackup(backend.activePublicKeyHex, args.encryptionKey);
      canonical ||= !!state.confirmed;
      if (state.confirmed) heldOn = state.confirmed.relays; // a probe of an unconfirmed successor must not clear it
      const next = state.pending?.manifest.nextRotation;
      if (!readOnly && next !== undefined && state.pending) {
        const forwarding = { backend, dataset: args.adapter.dataset, from: rotation, to: next,
          key: args.encryptionKey, relays: args.relays, devicePubkey: deviceKey.publicKey,
          resolve: args.resolve, isCurrent: args.isCurrent, now: args.now };
        const retryKey = `${backend.activePublicKeyHex}:${state.pending.checkpoint.id}`;
        const due = forwardRetryDue(retryKey, args.now);
        const resumed = due && await resumeVaultForwarding(forwarding);
        current();
        if (resumed) {
          forwardRetries.delete(retryKey);
          state = await loadVaultBackup(backend.activePublicKeyHex, args.encryptionKey);
          canonical ||= !!state.confirmed;
          if (state.confirmed) heldOn = state.confirmed.relays; // a probe of an unconfirmed successor must not clear it
        } else {
          if (due) noteForwardFailure(retryKey, args.now);
          // The pointer is optional once rotation `next` is complete and newest:
          // recovery never reads this rotation again and sync writes to `next`,
          // so the signed pointer outbox here cannot be overwritten. Before
          // that, writing to this rotation could race the pointer: wait.
          if (!await checkVaultDestination(forwarding)) throw new Error('Vault rotation is waiting for its verified destination');
          current();
        }
      }
      // Vault reads use the relays the vault writes to: a relay this device never writes backups to holds none of them, and the protocol requires every queried relay to answer.
      return { author: backend.activePublicKeyHex, reader: relayVaultReader(args.relays.write, backend),
        sequenceFloors: { [deviceKey.publicKey]: state.confirmed?.sequence ?? 0 } };
    }, vaultPurpose(args.adapter.dataset), args.now, minRotation);
    current();
    if (restored.state === 'unavailable') return { state: 'unavailable', canonical, ...(restored.failedRelays?.length ? { failedRelays: restored.failedRelays } : {}),
      ...(heldOn.length ? { heldOn } : {}) };
    if (restored.state === 'unusable') return { state: 'unusable', canonical };
    canonical ||= restored.state === 'ready';
    if (protectedVault && ((restored.state === 'absent' && !protectedVault.enrolling)
      || (restored.state === 'ready' && restored.snapshots.some(s => s.checkpoint.nextRotation !== undefined)))) {
      return { state: 'unusable', canonical };
    }
    if (!protectedVault && !readOnly && restored.state === 'absent' && args.allowInitialPublish === false) return { state: 'waiting-legacy', canonical };
    const rotation = restored.state === 'ready' ? Math.max(...restored.snapshots.map(s => s.checkpoint.rotation)) : 0;
    // Record the mark as soon as a rotation is proven authentic and newest,
    // regardless of what happens later in this cycle (a merge or publish
    // failure below must not un-teach this device a rotation it has verified).
    if (restored.state === 'ready' && !protectedVault && !readOnly) {
      await markVaultRotationSeen(args.ownerPubkey, args.adapter.dataset, args.encryptionKey, rotation);
      current();
    }
    const snapshots = restored.state === 'ready' ? restored.snapshots : [];
    const maxSequence = Math.max(0, ...snapshots.filter(s => s.checkpoint.rotation === rotation).map(s => s.checkpoint.sequence));
    const maxCreatedAt = Math.max(0, ...snapshots.map(s => s.event.created_at));
    const backend = backends.get(rotation)!;
    const before = await loadVaultBackup(backend.activePublicKeyHex, args.encryptionKey);
    current();
    if (restored.state === 'absent' && before.confirmed) return { state: 'unusable', canonical };
    const priorPlaintext = snapshots.length ? await args.adapter.snapshot() : undefined;
    // A snapshot carrying the revision this device last confirmed or queued
    // holds nothing it lacks. Merging it anyway lets that older copy win every
    // wire field over an edit made since (a dependant's stage reverting, #197).
    const own = new Set([before.confirmed?.revision, before.pending?.manifest.revision].filter(Boolean));
    for (const snapshot of snapshots) {
      if (own.has(snapshot.checkpoint.revision)) continue;
      try { await args.adapter.merge(snapshot.plaintext, snapshot.event.created_at); }
      catch { return { state: args.isCurrent() ? 'unusable' : 'cancelled', canonical }; }
      current();
    }
    const plaintext = await args.adapter.snapshot();
    current();
    merged = priorPlaintext !== undefined && priorPlaintext !== plaintext;
    const revision = vaultContentHash(plaintext);
    if (readOnly) return { state: 'verified', canonical, merged, rotation, revision };
    if (!before.pending && before.confirmed?.revision === revision && snapshots.some(s => s.checkpoint.revision === revision)) {
      return { state: 'verified', canonical: true, merged, rotation, revision,
        confirmedAt: before.confirmed?.confirmedAt, confirmedRelays: before.confirmed?.relays };
    }
    if (!before.pending || before.pending.manifest.revision !== revision
      || maxSequence >= before.pending.manifest.sequence) {
      current();
      const device = new LocalSigningBackend(deviceKey.privateKey);
      try {
        const sequence = Math.max(before.confirmed?.sequence ?? 0, before.pending?.manifest.sequence ?? 0,
          maxSequence) + 1;
        const prepared = await prepareVaultSnapshot({ plaintext, dataset: args.adapter.dataset, rotation, sequence,
          createdAt: Math.max(args.now, maxCreatedAt + 1), vault: backend, device });
        current();
        await replaceVaultBackup(backend.activePublicKeyHex, args.encryptionKey, before.pending?.checkpoint.id, prepared);
      } finally { device.destroy(); }
    }
    current();
    const result = await flushVaultBackup({ backend, encryptionKey: args.encryptionKey,
      relays: args.relays.write, now: args.now, isCurrent: args.isCurrent });
    current();
    return { state: result.state === 'verified' ? 'verified' : 'pending', canonical: canonical || result.state === 'verified', merged, rotation, published: true,
      ...(result.state === 'verified' ? { confirmedAt: args.now, confirmedRelays: result.confirmedRelays, revision } : {}) };
  } catch {
    return { state: args.isCurrent() ? 'unavailable' : 'cancelled', canonical, merged };
  } finally {
    for (const backend of backends.values()) if (backend !== protectedVault?.backend) backend.destroy?.();
  }
}
