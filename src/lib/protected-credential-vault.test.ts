import { beforeEach, expect, it } from 'vitest';
import { ATTESTATION_KIND, ATTESTATION_TYPES, type NostrEvent } from 'signet-protocol';
import { readVaultHeads, vaultCheckpointShapedTag, vaultPurpose } from 'signet-protocol/experimental';
import type { StoredCredential } from '../types';
import { getAllCredentials, purgeAllUserData, saveCredential } from './db';
import { credentialsVaultAdapter } from './private-vault-credentials';
import { flushVaultBackup } from './private-vault-publish';
import { loadVaultBackup, queueVaultBackup } from './private-vault-store';
import { localVaultBackend, prepareVaultSnapshot, relayVaultReader } from './private-vault';
import { ProtectedCredentialVault, type VaultEventSource } from './protected-credential-vault';
import { LocalSigningBackend } from './signing-backend';

const WORDS = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
const OWNER = 'a'.repeat(64);
const KEY = 'synthetic source unlock key';
const FRESH_KEY = 'synthetic fresh unlock key';
const NOW = 1_700_000_000;
const RELAY = 'wss://relay.example';
const DATASET = 'credentials';
const scope = { purpose: vaultPurpose(DATASET), rotation: 0, now: NOW + 10 };

const adapter = (encryptionKey: string) =>
  credentialsVaultAdapter({ encryptionKey, ownerPubkeys: async () => [OWNER], isCurrent: () => true });

function eventSource(events: Map<string, NostrEvent>): VaultEventSource {
  return {
    checkpoints: async (author, dTag) => [...events.values()].filter(e => e.pubkey === author
      && (dTag === undefined ? vaultCheckpointShapedTag(e) !== null : vaultCheckpointShapedTag(e) === dTag)),
    chunk: async id => events.get(id) ?? null,
  };
}

beforeEach(async () => { await purgeAllUserData(); });

it('recovers a legacy backup, verifies the protected relay copy, then restores credentials into a fresh profile', async () => {
  const device = new LocalSigningBackend('02'.repeat(32));
  const legacy = localVaultBackend(WORDS, DATASET);
  const recoveryKey = crypto.getRandomValues(new Uint8Array(32));
  const writer = await ProtectedCredentialVault.fromRecoveryKey(recoveryKey, OWNER);
  try {
    const event = await device.signEvent({ kind: ATTESTATION_KIND, pubkey: device.activePublicKeyHex,
      created_at: NOW, content: '', tags: [['type', ATTESTATION_TYPES.CREDENTIAL], ['tier', '1'], ['d', `credential:${OWNER}`]] });
    const credential: StoredCredential = {
      id: event.id, documentId: 'synthetic-document', keypairType: 'persona', event: JSON.stringify(event),
      verifierPubkey: event.pubkey, verifiedAt: NOW, verifierStatus: 'confirmed', merkleProofs: '🦊'.repeat(1300),
      merkleLeaves: { name: 'Synthetic credential' },
    };
    await saveCredential(credential, KEY);
    const plaintext = await adapter(KEY).snapshot();
    const snapshotArgs = { plaintext, dataset: DATASET, rotation: 0, sequence: 1, createdAt: NOW, device, maxBucket: 4096 } as const;
    const old = await prepareVaultSnapshot({ ...snapshotArgs, vault: legacy });
    const events = new Map([old.checkpoint, ...old.chunks].map(e => [e.id, e]));
    const source = eventSource(events);
    const recovered = await readVaultHeads(relayVaultReader([], legacy, source), { ...scope, author: legacy.activePublicKeyHex });
    if (recovered.state !== 'ready') throw new Error('Legacy restore failed');
    const migrated = await prepareVaultSnapshot({ ...snapshotArgs, plaintext: recovered.snapshots[0].plaintext, vault: writer });
    expect(migrated.chunks.length).toBeGreaterThan(1);
    expect(writer.activePublicKeyHex).not.toBe(legacy.activePublicKeyHex);
    for (const e of [migrated.checkpoint, ...migrated.chunks]) {
      expect(JSON.parse(e.content)).toMatchObject({ v: 3 });
      expect(JSON.parse(e.content)).not.toHaveProperty('k');
    }
    await queueVaultBackup(writer.activePublicKeyHex, KEY, migrated);
    let hideChunk = true;
    const published: string[] = [];
    const args = { backend: writer, encryptionKey: KEY, relays: [RELAY], now: NOW + 1,
      io: { publish: async (e: NostrEvent) => {
        published.push(e.id);
        events.set(e.id, e);
        return true;
      }, reader: () => ({ ...source,
        chunk: (id: string) => hideChunk && id === migrated.chunks[0].id ? Promise.resolve(null) : source.chunk(id),
      }) },
    };
    expect((await flushVaultBackup(args)).state).toBe('pending');
    expect(published).toEqual([...migrated.chunks.map(e => e.id), migrated.checkpoint.id]);
    expect((await loadVaultBackup(writer.activePublicKeyHex, KEY)).confirmed).toBeUndefined();
    hideChunk = false;
    expect(await flushVaultBackup(args)).toEqual({ state: 'verified', confirmedRelays: [RELAY] });
    writer.destroy();
    await purgeAllUserData();
    expect(await loadVaultBackup(writer.activePublicKeyHex, FRESH_KEY)).toEqual({});

    const fresh = await ProtectedCredentialVault.fromRecoveryKey(recoveryKey, OWNER);
    const wrong = await ProtectedCredentialVault.fromRecoveryKey(crypto.getRandomValues(new Uint8Array(32)), OWNER);
    try {
      expect(fresh.activePublicKeyHex).toBe(migrated.checkpoint.pubkey);
      const read = (vault: ProtectedCredentialVault) =>
        readVaultHeads(relayVaultReader([], vault, source), { ...scope, author: vault.activePublicKeyHex });
      expect(await read(wrong)).toEqual({ state: 'absent' });
      const restored = await read(fresh);
      if (restored.state !== 'ready') throw new Error('Protected restore failed');
      for (const snapshot of restored.snapshots) await adapter(FRESH_KEY).merge(snapshot.plaintext, snapshot.event.created_at);
      expect(await getAllCredentials(FRESH_KEY)).toEqual([credential]);
    } finally { fresh.destroy(); wrong.destroy(); }
  } finally {
    recoveryKey.fill(0);
    writer.destroy();
    legacy.destroy();
    device.destroy();
  }
}, 30_000);

it('rejects substituted legacy envelopes, ciphertext changes and retimestamped checkpoints', async () => {
  const device = new LocalSigningBackend('02'.repeat(32));
  const legacy = localVaultBackend(WORDS, DATASET);
  const recoveryKey = crypto.getRandomValues(new Uint8Array(32));
  const vault = await ProtectedCredentialVault.fromRecoveryKey(recoveryKey, OWNER);
  recoveryKey.fill(0);
  try {
    const args = { plaintext: '{"v":1,"credentials":[]}', dataset: DATASET, rotation: 0, sequence: 1,
      createdAt: NOW, device } as const;
    const old = await prepareVaultSnapshot({ ...args, vault: legacy });
    const protectedCopy = await prepareVaultSnapshot({ ...args, vault });
    const checkpoint = protectedCopy.checkpoint;
    const read = async (event: NostrEvent) => {
      const events = new Map([event, ...protectedCopy.chunks].map(e => [e.id, e]));
      return readVaultHeads(relayVaultReader([], vault, eventSource(events)), { ...scope, author: vault.activePublicKeyHex });
    };
    expect((await read(checkpoint)).state).toBe('ready');
    const envelope = JSON.parse(checkpoint.content);
    const changedCiphertext = (envelope.ct.startsWith('A') ? 'B' : 'A') + envelope.ct.slice(1);
    const tampered = await vault.signEvent({ ...checkpoint, content: JSON.stringify({ ...envelope, ct: changedCiphertext }) });
    expect(await read(tampered)).toEqual({ state: 'unusable', reason: 'checkpoint' });
    const retimestamped = await vault.signEvent({ ...checkpoint, created_at: NOW + 2 });
    expect((await read(retimestamped)).state).toBe('unavailable');
    const editedTimestamp = await vault.signEvent({ ...checkpoint, created_at: NOW + 2,
      content: JSON.stringify({ ...envelope, createdAt: NOW + 2 }) });
    expect(await read(editedTimestamp)).toEqual({ state: 'unusable', reason: 'checkpoint' });
    const downgrade = await vault.signEvent({ ...checkpoint, content: old.checkpoint.content });
    expect((await read(downgrade)).state).toBe('unavailable');
    await expect(prepareVaultSnapshot({ ...args, vault, dataset: 'profiles' })).rejects.toThrow('credentials at rotation zero');
    await expect(prepareVaultSnapshot({ ...args, vault, nextRotation: 1 })).rejects.toThrow('credentials at rotation zero');
    await expect(ProtectedCredentialVault.fromRecoveryKey(new Uint8Array(16), OWNER)).rejects.toThrow('Invalid credential backup recovery input');
  } finally { vault.destroy(); legacy.destroy(); device.destroy(); }
});
