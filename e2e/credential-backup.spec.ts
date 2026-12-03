import { test, expect, type Page } from '@playwright/test';
import { ATTESTATION_KIND, ATTESTATION_TYPES } from 'signet-protocol';
import { readVaultHeads, vaultPurpose } from 'signet-protocol/experimental';
import { protectedBackend } from '../src/lib/credential-backup-rotation';
import { derivePubkeysFromMnemonic } from '../src/lib/signet';
import { localVaultBackend, prepareVaultSnapshot, relayVaultReader } from '../src/lib/private-vault';
import { LocalSigningBackend } from '../src/lib/signing-backend';
import { sealVaultPayload } from '../src/lib/vault-envelope';
import { SYNC_D_TAG } from '../src/lib/credentials-sync';
import type { StoredCredential } from '../src/types';
import { navigateViaHarness, restoreIdentityAndUnlock, unlockAfterReload, unlockWithPin } from './fixtures';
import { RoutedRelay } from './helpers/routed-relay';
import { TestBunker } from './helpers/test-bunker';

const MNEMONIC = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';

async function fixtureCredential(owner: string, device: LocalSigningBackend, now: number, name: string): Promise<StoredCredential> {
  const event = await device.signEvent({
    kind: ATTESTATION_KIND, pubkey: device.activePublicKeyHex, created_at: now, content: '',
    tags: [['type', ATTESTATION_TYPES.CREDENTIAL], ['tier', '1'], ['d', `credential:${owner}`]],
  });
  return { id: event.id, keypairType: 'natural-person', documentId: name,
    event: JSON.stringify(event), verifierPubkey: event.pubkey, verifiedAt: now, verifierStatus: 'confirmed',
    merkleLeaves: { name } };
}

async function hasCredential(page: Page, id: string): Promise<boolean> {
  return page.evaluate(credentialId => new Promise<boolean>((resolve, reject) => {
    const open = indexedDB.open('my-signet');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const query = db.transaction('credentials', 'readonly').objectStore('credentials').get(credentialId);
      query.onsuccess = () => { db.close(); resolve(!!query.result); };
      query.onerror = () => { db.close(); reject(query.error); };
    };
  }), id);
}

test('enrols and changes the credential backup words, then restores with the new words', async ({ browser, page }) => {
  test.setTimeout(180_000);
  const relay = new RoutedRelay(/^(?:wss:\/\/|ws:\/\/localhost:7777(?:\/|$))/);
  const owner = derivePubkeysFromMnemonic(MNEMONIC).naturalPerson;
  const legacy = localVaultBackend(MNEMONIC, 'credentials');
  const device = new LocalSigningBackend('02'.repeat(32));
  const now = Math.floor(Date.now() / 1000);
  let credentialId = '';
  try {
    const credential = await fixtureCredential(owner, device, now, 'Synthetic credential');
    credentialId = credential.id;
    const snapshot = await prepareVaultSnapshot({
      plaintext: JSON.stringify({ v: 1, credentials: [credential] }),
      dataset: 'credentials', rotation: 0, sequence: 1, createdAt: now, vault: legacy, device,
    });
    relay.storedEvents.push(snapshot.checkpoint, ...snapshot.chunks);
  } finally { legacy.destroy(); device.destroy(); }

  try {
    await relay.route(page);
    await restoreIdentityAndUnlock(page, { name: 'Original profile' });
    await navigateViaHarness(page, 'settings-security');
    const backup = page.getByRole('region', { name: 'Credential backup' });
    const older = backup.getByRole('button', { name: 'Use the older credential backup format' });
    await expect(older).toBeVisible();
    expect(await hasCredential(page, credentialId)).toBe(false);
    await older.click();
    await unlockWithPin(page);
    const start = backup.getByRole('button', { name: 'Set up protected backup' });
    await expect(start).toBeEnabled({ timeout: 30_000 });
    await start.click();
    await unlockWithPin(page);
    const words = backup.locator('[data-word-index] span:nth-child(2)');
    await expect(words).toHaveCount(24);
    const savedWords = (await words.allTextContents()).join(' ');
    await backup.getByRole('checkbox').check();
    await backup.getByLabel('Confirm the 24 words you saved').fill(savedWords);
    await backup.getByRole('button', { name: 'Verify protected backup' }).click();
    await unlockWithPin(page);
    await expect(backup.getByText('Protected credential backup verified.', { exact: true })).toBeVisible({ timeout: 45_000 });
    expect(await hasCredential(page, credentialId)).toBe(true);

    await backup.getByRole('button', { name: 'Change credential backup words' }).click();
    await unlockWithPin(page);
    await expect(words).toHaveCount(24);
    const replacementWords = (await words.allTextContents()).join(' ');
    expect(replacementWords).not.toBe(savedWords);
    await backup.getByRole('checkbox').check();
    await backup.getByLabel('Confirm the 24 words you saved').fill(replacementWords);
    await backup.getByRole('button', { name: 'Verify replacement backup' }).click();
    await unlockWithPin(page);
    await expect(backup.getByText('New backup words verified. Use them on your other devices.', { exact: true })).toBeVisible({ timeout: 45_000 });

    const other = await browser.newContext({ baseURL: new URL(page.url()).origin, viewport: { width: 390, height: 844 } });
    await page.context().close();
    try {
      const fresh = await other.newPage();
      await relay.route(fresh);
      await restoreIdentityAndUnlock(fresh, { name: 'Fresh profile' });
      await navigateViaHarness(fresh, 'settings-security');
      const restore = fresh.getByRole('region', { name: 'Credential backup' });
      await expect(restore.getByText(/saving credentials to relays is paused/i)).toBeVisible();
      expect(await hasCredential(fresh, credentialId)).toBe(false);
      await restore.getByRole('button', { name: 'Restore with credential backup words' }).click();
      await restore.getByRole('textbox', { name: 'Credential backup words' }).fill(savedWords);
      await restore.getByRole('button', { name: 'Restore credentials', exact: true }).click();
      await unlockWithPin(fresh);
      await expect(restore.getByText('These backup words were retired. Enter your latest backup words.', { exact: true })).toBeVisible({ timeout: 45_000 });
      expect(await hasCredential(fresh, credentialId)).toBe(false);
      await restore.getByRole('textbox', { name: 'Credential backup words' }).fill(replacementWords);
      await restore.getByRole('button', { name: 'Restore credentials', exact: true }).click();
      await unlockWithPin(fresh);
      await expect(restore.getByText('Credentials restored and verified.', { exact: true })).toBeVisible({ timeout: 45_000 });
      expect(await hasCredential(fresh, credentialId)).toBe(true);
    } finally { await other.close(); }
  } finally { relay.close(); }
});

test('moves both older Heartwood backups and automatically backs up credential edits with the signer offline', async ({ browser, page }) => {
  test.setTimeout(210_000);
  const relay = new RoutedRelay(/^(?:wss:\/\/|ws:\/\/localhost:7777(?:\/|$))/);
  const signer = new TestBunker(MNEMONIC);
  const owner = signer.naturalPersonPubkey;
  const now = Math.floor(Date.now() / 1000);
  const device = new LocalSigningBackend('02'.repeat(32));
  const naturalPerson = new LocalSigningBackend('2c'.repeat(32));
  const canonical = localVaultBackend(MNEMONIC, 'credentials');
  let credentialIds: string[];
  let offlineCredential: StoredCredential;
  try {
    expect(naturalPerson.activePublicKeyHex).toBe(owner);
    const first = await fixtureCredential(owner, device, now - 1, 'Dedicated vault credential');
    const second = await fixtureCredential(owner, device, now, 'Natural person backup credential');
    offlineCredential = await fixtureCredential(owner, device, now + 1, 'Credential saved with Heartwood offline');
    credentialIds = [first.id, second.id];
    const snapshot = await prepareVaultSnapshot({ plaintext: JSON.stringify({ v: 1, credentials: [first] }),
      dataset: 'credentials', rotation: 0, sequence: 1, createdAt: now, vault: canonical, device });
    const content = await sealVaultPayload(JSON.stringify({ v: 1, credentials: [second] }), naturalPerson);
    if (!content) throw new Error('Could not prepare the older backup fixture');
    const legacy = await naturalPerson.signEvent({ kind: 30078, pubkey: owner, created_at: now, tags: [['d', SYNC_D_TAG]], content });
    relay.storedEvents.push(snapshot.checkpoint, ...snapshot.chunks, legacy);
  } finally { device.destroy(); naturalPerson.destroy(); canonical.destroy(); }

  const pair = async (profile: Page) => {
    await relay.route(profile);
    await signer.route(profile, 'wss://relay.example.com/');
    await profile.goto('/');
    await profile.getByRole('button', { name: 'I already have a Signet' }).click();
    await profile.getByRole('button', { name: 'Connect a remote signer' }).click();
    await profile.getByPlaceholder('bunker://...').fill(signer.uri);
    await profile.getByRole('button', { name: 'Continue', exact: true }).click();
    await profile.getByPlaceholder('Name or handle', { exact: true }).fill('Heartwood owner');
    await profile.getByRole('button', { name: 'Connect', exact: true }).click();
    await profile.getByRole('button', { name: 'Set up now' }).click();
    await profile.getByRole('button', { name: /6-digit PIN/ }).click();
    for (const digit of '123456123456') await profile.getByRole('button', { name: digit, exact: true }).click();
    await profile.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(profile.getByText('Heartwood owner', { exact: true }).first()).toBeVisible();
    await navigateViaHarness(profile, 'settings-security');
    return profile.getByRole('region', { name: 'Credential backup' });
  };

  try {
    signer.denyCredentialVault = true;
    const backup = await pair(page);
    await backup.getByRole('button', { name: 'Use the older credential backup format' }).click();
    await unlockWithPin(page);
    const start = backup.getByRole('button', { name: 'Set up protected backup' });
    await expect(start).toBeEnabled({ timeout: 30_000 });
    await start.click();
    await unlockWithPin(page);
    const words = backup.locator('[data-word-index] span:nth-child(2)');
    await expect(words).toHaveCount(24);
    await backup.getByRole('checkbox').check();
    await backup.getByLabel('Confirm the 24 words you saved').fill((await words.allTextContents()).join(' '));
    const verify = backup.getByRole('button', { name: 'Verify protected backup' });
    await verify.click();
    await unlockWithPin(page);
    await expect(backup.getByText('The existing credential backup could not be checked. Try again when connected.', { exact: true })).toBeVisible();
    expect(relay.storedEvents.some(event => event.content.startsWith('{"v":3,'))).toBe(false);

    signer.denyCredentialVault = false;
    const beforeRetry = signer.requests.length;
    await verify.click();
    await unlockWithPin(page);
    await expect(backup.getByText('Protected credential backup verified.', { exact: true })).toBeVisible({ timeout: 45_000 });
    const migrationRequests = signer.requests.slice(beforeRetry);
    expect(migrationRequests).toContainEqual({ method: 'nip44_decrypt', recipient: owner, purpose: undefined });
    expect(migrationRequests).toContainEqual({ method: 'nip44_decrypt', recipient: signer.pubkey, purpose: 'signet:vault:credentials' });
    for (const id of credentialIds) expect(await hasCredential(page, id)).toBe(true);

    signer.setOnline(false);
    await backup.getByRole('button', { name: 'Change credential backup words' }).click();
    await unlockWithPin(page);
    await expect(words).toHaveCount(24);
    const replacement = (await words.allTextContents()).join(' ');
    await backup.getByRole('checkbox').check();
    await backup.getByLabel('Confirm the 24 words you saved').fill(replacement);
    await backup.getByRole('button', { name: 'Verify replacement backup' }).click();
    await unlockWithPin(page);
    await expect(backup.getByText('New backup words verified. Use them on your other devices.', { exact: true })).toBeVisible({ timeout: 45_000 });

    await page.reload();
    await unlockAfterReload(page);
    await page.waitForFunction(() => ['connecting', 'unavailable'].includes((window as any).__TEST__?.getSignerStatus()));
    await page.evaluate(credential => (window as any).__TEST__.addCredential(credential), offlineCredential);
    const protectedVault = await protectedBackend(replacement, owner);
    try {
      const reader = relayVaultReader([], protectedVault, {
        checkpoints: async author => [...new Map(relay.storedEvents.filter(event => event.pubkey === author)
          .map(event => [event.id, event])).values()],
        chunk: async id => relay.storedEvents.find(event => event.id === id) ?? null,
      });
      await expect.poll(async () => {
        const result = await readVaultHeads(reader, { author: protectedVault.activePublicKeyHex,
          purpose: vaultPurpose('credentials'), rotation: 0 });
        return result.state === 'ready' && result.snapshots.some(snapshot =>
          JSON.parse(snapshot.plaintext).credentials.some((credential: StoredCredential) => credential.id === offlineCredential.id));
      }, { timeout: 30_000 }).toBe(true);
    } finally { protectedVault.destroy(); }
    expect(await page.evaluate(() => (window as any).__TEST__.getSignerStatus())).not.toBe('connected');
    credentialIds.push(offlineCredential.id);

    const other = await browser.newContext({ baseURL: new URL(page.url()).origin, viewport: { width: 390, height: 844 } });
    await page.context().close();
    try {
      signer.setOnline(true);
      const fresh = await other.newPage();
      const restore = await pair(fresh);
      signer.setOnline(false);
      for (const id of credentialIds) expect(await hasCredential(fresh, id)).toBe(false);
      await restore.getByRole('button', { name: 'Restore with credential backup words' }).click();
      await restore.getByRole('textbox', { name: 'Credential backup words' }).fill(replacement);
      await restore.getByRole('button', { name: 'Restore credentials', exact: true }).click();
      await unlockWithPin(fresh);
      await expect(restore.getByText('Credentials restored and verified.', { exact: true })).toBeVisible({ timeout: 45_000 });
      for (const id of credentialIds) expect(await hasCredential(fresh, id)).toBe(true);
    } finally { await other.close(); }
  } finally { signer.setOnline(false); relay.close(); }
});
