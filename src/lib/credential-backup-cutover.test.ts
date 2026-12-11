import { beforeEach, expect, it, vi } from 'vitest';
import { ATTESTATION_KIND, ATTESTATION_TYPES, type NostrEvent } from 'signet-protocol';
import { vaultCheckpointShapedTag, vaultCheckpointTag } from 'signet-protocol/experimental';
import type { StoredCredential } from '../types';
import { getAllCredentials, getDb, purgeAllUserData, saveCredential } from './db';
import { credentialsVaultAdapter } from './private-vault-credentials';
import { localVaultBackend, prepareVaultSnapshot } from './private-vault';
import { changeProtectedCredentialBackupWords, enrolProtectedCredentials, syncPrivateVaultDataset } from './private-vault-sync';
import { protectedBackend } from './credential-backup-rotation';
import { replaceVaultBackup } from './private-vault-store';
import {
  generateCredentialBackupWords, loadCredentialBackupState, requireCredentialBackupChoice, runLegacyCredentialTask,
  saveCredentialBackupState,
} from './credential-backup-state';
import { LocalSigningBackend } from './signing-backend';
import { withPrivateVaultLock } from './private-vault-lock';

const relay = vi.hoisted(() => ({
  events: new Map<string, NostrEvent>(), writes: [] as NostrEvent[], unavailable: false, hideChunks: false,
  hiddenChunksOn: '', blockedNotice: null as { url: string; tag: string } | null,
}));

vi.mock('./private-vault', async original => {
  const actual = await original<typeof import('./private-vault')>();
  return { ...actual, relayVaultReader: (...[urls, backend, source]: Parameters<typeof actual.relayVaultReader>) =>
    actual.relayVaultReader(urls, backend, source ?? {
      checkpoints: async (author, tag) => {
        if (relay.unavailable) throw new Error('Relay unavailable');
        return [...relay.events.values()].filter(e => e.pubkey === author
          && (tag === undefined ? vaultCheckpointShapedTag(e) !== null : vaultCheckpointShapedTag(e) === tag));
      },
      chunk: async id => relay.hideChunks || (urls.length === 1 && urls[0] === relay.hiddenChunksOn)
        ? null : relay.events.get(id) ?? null,
    }),
  };
});

vi.mock('./sync-relays', async original => ({
  ...await original<typeof import('./sync-relays')>(),
  publishToRelays: async (event: NostrEvent, urls: string[]) => {
    relay.writes.push(event);
    if (relay.blockedNotice && urls.includes(relay.blockedNotice.url) && event.tags[0]?.[1] === relay.blockedNotice.tag) return false;
    relay.events.set(event.id, event);
    return true;
  },
}));

const OWNER = 'a'.repeat(64);
const WORDS = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
const KEY = 'local fixture unlock';
const FRESH_KEY = 'restored fixture unlock';
const NOW = 1_700_000_000;
const URL = 'wss://relay.example';
const isCurrent = () => true;

function syncArgs(key: string) {
  return {
    adapter: credentialsVaultAdapter({ encryptionKey: key, ownerPubkeys: async () => [OWNER], isCurrent }),
    ownerPubkey: OWNER, encryptionKey: key, relays: { read: [URL], write: [URL] },
    isCurrent, now: NOW + 1, resolve: vi.fn(async (rotation: number) => localVaultBackend(WORDS, 'credentials', rotation)),
  };
}

async function seedLegacy(): Promise<StoredCredential> {
  const vault = localVaultBackend(WORDS, 'credentials');
  const signer = new LocalSigningBackend('02'.repeat(32));
  try {
    const event = await signer.signEvent({ kind: ATTESTATION_KIND, pubkey: signer.activePublicKeyHex,
      created_at: NOW, content: '', tags: [['type', ATTESTATION_TYPES.CREDENTIAL], ['tier', '1'], ['d', `credential:${OWNER}`]] });
    const credential: StoredCredential = {
      id: event.id, documentId: 'source-doc', keypairType: 'persona', event: JSON.stringify(event),
      verifierPubkey: event.pubkey, verifiedAt: NOW, verifierStatus: 'confirmed', merkleLeaves: { name: 'Synthetic' },
    };
    const legacy = await prepareVaultSnapshot({
      plaintext: JSON.stringify({ v: 1, credentials: [credential] }), dataset: 'credentials', rotation: 0,
      sequence: 1, createdAt: NOW, vault, device: signer,
    });
    for (const e of [legacy.checkpoint, ...legacy.chunks]) relay.events.set(e.id, e);
    return credential;
  } finally { vault.destroy(); signer.destroy(); }
}

beforeEach(async () => {
  relay.events.clear();
  relay.writes.length = 0;
  relay.unavailable = relay.hideChunks = false;
  relay.hiddenChunksOn = '';
  relay.blockedNotice = null;
  await purgeAllUserData();
});

it('keeps a protected-only retry from reading or writing an older backup', async () => {
  await seedLegacy();
  const args = { ...syncArgs(KEY), protectedCredentialsOnly: true as const };
  expect((await loadCredentialBackupState(OWNER, KEY)).mode).toBe('legacy');
  expect(await syncPrivateVaultDataset(args)).toEqual({ state: 'waiting-legacy' });
  expect(args.resolve).not.toHaveBeenCalled();
  expect(await getAllCredentials(KEY)).toEqual([]);
  expect(relay.writes).toEqual([]);
});

it('blocks both older writers during a partial upload, verifies on retry and restores on a fresh installation', async () => {
  const credential = await seedLegacy();
  const words = generateCredentialBackupWords();
  const args = syncArgs(KEY);
  expect((await loadCredentialBackupState(OWNER, KEY)).mode).toBe('legacy');
  expect(await runLegacyCredentialTask(OWNER, KEY, isCurrent, async () => 'legacy enabled')).toBe('legacy enabled');

  // Fail the new copy only. Let the initial migration read the old chunks.
  const hideWhenNewWrite = vi.spyOn(relay.writes, 'push').mockImplementation((...items) => {
    relay.hideChunks = true;
    return Array.prototype.push.apply(relay.writes, items);
  });
  try {
    expect((await enrolProtectedCredentials(args, words, false)).state).toBe('pending');
  } finally { hideWhenNewWrite.mockRestore(); }
  expect((await loadCredentialBackupState(OWNER, KEY)).mode).toBe('enrolling');
  const row = await (await getDb()).get('privateVaultState', `credential-backup:${OWNER}`);
  expect(row?.encrypted).toBeDefined();
  expect(JSON.stringify(row)).not.toContain(words);
  expect(await getAllCredentials(KEY)).toEqual([credential]);
  const classicPublish = vi.fn(async () => true);
  expect(await runLegacyCredentialTask(OWNER, KEY, isCurrent, classicPublish)).toBeUndefined();
  expect(classicPublish).not.toHaveBeenCalled();
  const legacyResolutions = args.resolve.mock.calls.length;
  relay.hideChunks = false;
  expect((await syncPrivateVaultDataset({ ...args, protectedCredentialsOnly: true })).state).toBe('verified');
  expect((await loadCredentialBackupState(OWNER, KEY)).mode).toBe('protected');
  expect(args.resolve).toHaveBeenCalledTimes(legacyResolutions);
  expect(relay.writes.every(event => JSON.parse(event.content).v === 3)).toBe(true);

  await purgeAllUserData();
  await requireCredentialBackupChoice(OWNER);
  const fresh = syncArgs(FRESH_KEY);
  const before = relay.writes.length;
  expect((await syncPrivateVaultDataset(fresh)).state).toBe('waiting-legacy');
  await expect(enrolProtectedCredentials(fresh, generateCredentialBackupWords(), true)).rejects.toThrow('Could not verify');
  expect((await loadCredentialBackupState(OWNER, FRESH_KEY)).mode).toBe('choose');
  expect(await getAllCredentials(FRESH_KEY)).toEqual([]);
  expect(relay.writes).toHaveLength(before);
  expect((await enrolProtectedCredentials(fresh, words, true)).state).toBe('verified');
  expect(fresh.resolve).not.toHaveBeenCalled();
  expect(await getAllCredentials(FRESH_KEY)).toEqual([credential]);
  const writesAfterRestore = relay.writes.length;
  relay.events.clear();
  await saveCredential({ ...credential, verifiedAt: NOW + 2 }, FRESH_KEY);
  expect((await syncPrivateVaultDataset(fresh)).state).toBe('unusable');
  expect(relay.writes).toHaveLength(writesAfterRestore);
}, 45_000);

it('keeps the existing backup mode if the relay check fails before enrolment', async () => {
  const old = await seedLegacy();
  const args = syncArgs(KEY);
  const words = generateCredentialBackupWords();
  relay.unavailable = true;
  await expect(enrolProtectedCredentials(args, words, false)).rejects.toThrow('Could not start');
  expect((await loadCredentialBackupState(OWNER, KEY)).mode).toBe('legacy');
  expect(relay.writes).toEqual([]);
  relay.unavailable = false;
  expect((await syncPrivateVaultDataset(args)).state).toBe('verified');
  expect(await getAllCredentials(KEY)).toEqual([old]);
});

it('leaves the restore choice and every credential intact when a later backup head has invalid contents', async () => {
  const credential = await seedLegacy();
  const invalidWords = generateCredentialBackupWords();
  const validWords = generateCredentialBackupWords();
  const invalid = await protectedBackend(invalidWords, OWNER);
  const valid = await protectedBackend(validWords, OWNER);
  const firstDevice = new LocalSigningBackend('03'.repeat(32));
  const secondDevice = new LocalSigningBackend('04'.repeat(32));
  const plaintext = JSON.stringify({ v: 1, credentials: [credential] });
  try {
    const snapshots = await Promise.all([
      prepareVaultSnapshot({ plaintext, dataset: 'credentials', rotation: 0, sequence: 1,
        createdAt: NOW, vault: invalid, device: firstDevice }),
      prepareVaultSnapshot({ plaintext: JSON.stringify({ v: 2, credentials: [] }), dataset: 'credentials', rotation: 0, sequence: 2,
        createdAt: NOW + 1, vault: invalid, device: secondDevice }),
      prepareVaultSnapshot({ plaintext, dataset: 'credentials', rotation: 0, sequence: 1,
        createdAt: NOW, vault: valid, device: firstDevice }),
    ]);
    for (const snapshot of snapshots) {
      for (const event of [...snapshot.chunks, snapshot.checkpoint]) relay.events.set(event.id, event);
    }
    await requireCredentialBackupChoice(OWNER);
    const fresh = syncArgs(FRESH_KEY);
    const outcome = await enrolProtectedCredentials(fresh, invalidWords, true).catch((error: unknown) => error);
    expect((await loadCredentialBackupState(OWNER, FRESH_KEY)).mode).toBe('choose');
    expect(await getAllCredentials(FRESH_KEY)).toEqual([]);
    expect(outcome).toHaveProperty('message', expect.stringContaining('could not import'));
    expect(relay.writes).toEqual([]);

    expect((await enrolProtectedCredentials(fresh, validWords, true)).state).toBe('verified');
    expect(await getAllCredentials(FRESH_KEY)).toEqual([credential]);
  } finally { invalid.destroy(); valid.destroy(); firstDevice.destroy(); secondDevice.destroy(); }
}, 45_000);

it('preserves a concurrent credential update and allows the restore to be retried', async () => {
  const credential = await seedLegacy();
  const words = generateCredentialBackupWords();
  const vault = await protectedBackend(words, OWNER);
  const device = new LocalSigningBackend('03'.repeat(32));
  try {
    const snapshot = await prepareVaultSnapshot({ plaintext: JSON.stringify({ v: 1, credentials: [credential] }),
      dataset: 'credentials', rotation: 0, sequence: 1, createdAt: NOW, vault, device });
    for (const event of [...snapshot.chunks, snapshot.checkpoint]) relay.events.set(event.id, event);
    await requireCredentialBackupChoice(OWNER);
    const fresh = syncArgs(FRESH_KEY);
    const updated = { ...credential, revokedAt: NOW + 1 };
    const prepare = fresh.adapter.prepareCredentialRestore;
    vi.spyOn(fresh.adapter, 'prepareCredentialRestore').mockImplementationOnce(async plaintexts => {
      const plan = await prepare(plaintexts);
      await saveCredential(updated, FRESH_KEY);
      return plan;
    });

    await expect(enrolProtectedCredentials(fresh, words, true)).rejects.toThrow('Credentials changed during restore');
    expect((await loadCredentialBackupState(OWNER, FRESH_KEY)).mode).toBe('choose');
    expect(await getAllCredentials(FRESH_KEY)).toEqual([updated]);
    expect((await enrolProtectedCredentials(fresh, words, true)).state).toBe('verified');
    expect((await loadCredentialBackupState(OWNER, FRESH_KEY)).mode).toBe('protected');
    expect(await getAllCredentials(FRESH_KEY)).toEqual([updated]);
  } finally { vault.destroy(); device.destroy(); }
});

it('permits an explicit older-format restore path and preserves an existing protected choice', async () => {
  await requireCredentialBackupChoice(OWNER);
  expect((await loadCredentialBackupState(OWNER, KEY)).mode).toBe('choose');
  expect(await runLegacyCredentialTask(OWNER, FRESH_KEY, isCurrent, async () => true)).toBeUndefined();
  await withPrivateVaultLock(OWNER, 'credentials', () =>
    saveCredentialBackupState(OWNER, FRESH_KEY, { mode: 'legacy' }, ['choose'], isCurrent));
  expect(await runLegacyCredentialTask(OWNER, FRESH_KEY, isCurrent, async () => true)).toBe(true);
  await withPrivateVaultLock(OWNER, 'credentials', () =>
    saveCredentialBackupState(OWNER, FRESH_KEY, { mode: 'protected', words: generateCredentialBackupWords() }, ['legacy'], isCurrent));
  await requireCredentialBackupChoice(OWNER);
  expect((await loadCredentialBackupState(OWNER, FRESH_KEY)).mode).toBe('protected');
});

it('verifies a replacement on every selected relay before retirement and never replays a retired outbox', async () => {
  const credential = await seedLegacy();
  const oldWords = generateCredentialBackupWords();
  const nextWords = generateCredentialBackupWords();
  const old = await protectedBackend(oldWords, OWNER);
  const replacement = await protectedBackend(nextWords, OWNER);
  const device = new LocalSigningBackend('03'.repeat(32));
  try {
    const tag = vaultCheckpointTag(old.activePublicKeyHex, old.activePublicKeyHex);
    const noticeWrites = () => relay.writes.filter(event => event.pubkey === old.activePublicKeyHex && event.tags[0]?.[1] === tag);
    const second = 'wss://other.example';
    const args = { ...syncArgs(KEY), relays: { read: [URL, second], write: [URL, second] } };
    expect((await enrolProtectedCredentials(args, oldWords, false)).state).toBe('verified');
    await expect(changeProtectedCredentialBackupWords(args, oldWords)).rejects.toThrow('Use a new set');

    relay.hiddenChunksOn = second;
    expect((await changeProtectedCredentialBackupWords(args, nextWords)).state).toBe('pending');
    const state = await loadCredentialBackupState(OWNER, KEY);
    expect(state.mode).toBe('rotating');
    if (state.mode !== 'rotating') throw new Error('Missing staged copy');
    const row = await (await getDb()).get('privateVaultState', `credential-backup:${OWNER}`);
    expect(JSON.stringify(row)).not.toContain(nextWords);
    expect(noticeWrites()).toEqual([]);
    await expect(changeProtectedCredentialBackupWords(args, generateCredentialBackupWords())).rejects.toThrow('already in progress');

    // Changing settings during retry cannot silently drop a selected relay.
    expect((await syncPrivateVaultDataset(syncArgs(KEY))).state).toBe('pending');
    expect(noticeWrites()).toEqual([]);
    relay.hiddenChunksOn = '';
    relay.blockedNotice = { url: URL, tag };
    expect((await syncPrivateVaultDataset(args)).state).toBe('pending');
    expect(noticeWrites()).toEqual([state.retirement]);
    expect((await loadCredentialBackupState(OWNER, KEY)).mode).toBe('rotating');

    // The replacement can disappear after initial verification. The retry
    // repairs the saved candidate before sending its already-signed notice.
    relay.blockedNotice = null;
    relay.events.delete(state.target.chunks[0].id);
    const retryFrom = relay.writes.length;
    expect((await changeProtectedCredentialBackupWords(args)).state).toBe('verified');
    const writes = relay.writes.slice(retryFrom);
    expect(writes[0].id).toBe(state.target.chunks[0].id);
    expect(writes.find(event => event.pubkey === old.activePublicKeyHex)?.id).toBe(state.retirement.id);
    expect(await loadCredentialBackupState(OWNER, KEY)).toEqual({ mode: 'protected', words: nextWords,
      retiredAuthors: [old.activePublicKeyHex] });
    expect(await old.open(state.retirement.content, old.activePublicKeyHex)).toBe('signet:credential-backup:retired:v1');
    expect(await old.isRetirement(await old.signEvent({ ...state.retirement, created_at: NOW + 2 }))).toBe(false);

    await purgeAllUserData();
    await requireCredentialBackupChoice(OWNER);
    const fresh = syncArgs(FRESH_KEY);

    // Simulate a previously enrolled installation with a pending old write.
    await withPrivateVaultLock(OWNER, 'credentials', () => saveCredentialBackupState(OWNER, FRESH_KEY,
      { mode: 'protected', words: oldWords }, ['choose'], isCurrent));
    const queued = await prepareVaultSnapshot({ plaintext: JSON.stringify({ v: 1, credentials: [] }), dataset: 'credentials',
      rotation: 0, sequence: 1, createdAt: NOW, vault: old, device });
    await replaceVaultBackup(old.activePublicKeyHex, FRESH_KEY, undefined, queued);
    const before = relay.writes.length;
    expect((await syncPrivateVaultDataset(fresh)).state).toBe('unusable');
    expect((await loadCredentialBackupState(OWNER, FRESH_KEY)).mode).toBe('retired');
    expect(relay.writes).toHaveLength(before);
    relay.events.delete(state.retirement.id);
    expect((await syncPrivateVaultDataset(fresh)).state).toBe('unusable');
    expect(relay.writes).toHaveLength(before);
    await expect(enrolProtectedCredentials(fresh, oldWords, true)).rejects.toThrow('These backup words were retired');
    expect(relay.writes).toHaveLength(before);
    expect((await enrolProtectedCredentials(fresh, nextWords, true)).state).toBe('verified');
    expect(await getAllCredentials(FRESH_KEY)).toEqual([credential]);
    await expect(changeProtectedCredentialBackupWords(fresh, oldWords)).rejects.toThrow('These backup words were retired');
    expect(relay.writes.slice(before).some(event => event.pubkey === old.activePublicKeyHex)).toBe(false);
  } finally { old.destroy(); replacement.destroy(); device.destroy(); }
}, 45_000);

it('keeps a retirement that arrives before a restore commits even after the relay drops the notice', async () => {
  const oldWords = generateCredentialBackupWords();
  const old = await protectedBackend(oldWords, OWNER);
  const device = new LocalSigningBackend('03'.repeat(32));
  try {
    const snapshot = await prepareVaultSnapshot({ plaintext: JSON.stringify({ v: 1, credentials: [] }), dataset: 'credentials',
      rotation: 0, sequence: 1, createdAt: NOW, vault: old, device });
    for (const event of [...snapshot.chunks, snapshot.checkpoint]) relay.events.set(event.id, event);
    const notice = await old.prepareRetirement(NOW);
    await requireCredentialBackupChoice(OWNER);
    const fresh = syncArgs(FRESH_KEY);
    const prepare = fresh.adapter.prepareCredentialRestore;
    vi.spyOn(fresh.adapter, 'prepareCredentialRestore').mockImplementationOnce(async plaintexts => {
      const plan = await prepare(plaintexts);
      relay.events.set(notice.id, notice);
      return plan;
    });
    await expect(enrolProtectedCredentials(fresh, oldWords, true)).rejects.toThrow('These backup words were retired');
    expect(await loadCredentialBackupState(OWNER, FRESH_KEY)).toEqual({ mode: 'choose', retiredAuthors: [old.activePublicKeyHex] });
    relay.events.delete(notice.id);
    relay.unavailable = true;
    await expect(enrolProtectedCredentials(fresh, oldWords, true)).rejects.toThrow('These backup words were retired');
    expect(relay.writes).toEqual([]);
  } finally { old.destroy(); device.destroy(); }
});

it('stops a staged rotation when another device has retired the source and requires an explicit restore', async () => {
  const credential = await seedLegacy();
  const oldWords = generateCredentialBackupWords();
  const old = await protectedBackend(oldWords, OWNER);
  const otherWords = generateCredentialBackupWords();
  const other = await protectedBackend(otherWords, OWNER);
  const otherDevice = new LocalSigningBackend('04'.repeat(32));
  try {
    const args = syncArgs(KEY);
    expect((await enrolProtectedCredentials(args, oldWords, false)).state).toBe('verified');
    relay.blockedNotice = { url: URL, tag: vaultCheckpointTag(old.activePublicKeyHex, old.activePublicKeyHex) };
    expect((await changeProtectedCredentialBackupWords(args, generateCredentialBackupWords())).state).toBe('pending');

    // Another device verifies its own replacement and retires the same source.
    const snapshot = await prepareVaultSnapshot({ plaintext: JSON.stringify({ v: 1, credentials: [credential] }),
      dataset: 'credentials', rotation: 0, sequence: 1, createdAt: NOW + 1, vault: other, device: otherDevice });
    const notice = await old.prepareRetirement(NOW + 1);
    for (const event of [...snapshot.chunks, snapshot.checkpoint, notice]) relay.events.set(event.id, event);
    relay.blockedNotice = null;
    const before = relay.writes.length;
    expect((await syncPrivateVaultDataset(args)).state).toBe('unusable');
    expect(relay.writes).toHaveLength(before);
    expect(await loadCredentialBackupState(OWNER, KEY)).toEqual({ mode: 'retired', retiredAuthors: [old.activePublicKeyHex] });

    relay.events.delete(notice.id);
    await expect(enrolProtectedCredentials(args, oldWords, true)).rejects.toThrow('These backup words were retired');
    expect((await enrolProtectedCredentials(args, otherWords, true)).state).toBe('verified');
    expect(await getAllCredentials(KEY)).toEqual([credential]);
    expect(relay.writes.slice(before).some(event => event.pubkey === old.activePublicKeyHex)).toBe(false);
  } finally { old.destroy(); other.destroy(); otherDevice.destroy(); }
}, 45_000);
