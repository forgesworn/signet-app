import { readVaultHeads, vaultPurpose } from 'signet-protocol/experimental';
import { credentialBackupKey, RETIRED_CREDENTIAL_WORDS, saveCredentialBackupState, type CredentialBackupRotation } from './credential-backup-state';
import { isValidRelayUrl } from './relay-url';
import { prepareVaultSnapshot, relayVaultReader } from './private-vault';
import { flushVaultBackup } from './private-vault-publish';
import { loadVaultBackup, replaceVaultBackup, vaultDeviceKey } from './private-vault-store';
import type { PrivateVaultSyncOptions, PrivateVaultSyncResult } from './private-vault-sync';
import { ProtectedCredentialVault } from './protected-credential-vault';
import { LocalSigningBackend } from './signing-backend';
import { publishToRelays } from './sync-relays';

export async function protectedBackend(words: string, owner: string): Promise<ProtectedCredentialVault> {
  const key = credentialBackupKey(words);
  try { return await ProtectedCredentialVault.fromRecoveryKey(key, owner); }
  finally { key.fill(0); }
}

/** Called with the credentials lock held. Persist both signed events and the
 * selected relays before any writes, so a retry never needs new words. */
export async function stageCredentialBackupRotation(args: PrivateVaultSyncOptions,
  state: { words: string; retiredAuthors?: string[] }, replacementWords: string,
  readSource: (backend: ProtectedCredentialVault) => Promise<PrivateVaultSyncResult>,
): Promise<CredentialBackupRotation> {
  const { ownerPubkey: owner, encryptionKey: key, now, isCurrent } = args;
  const { words, retiredAuthors } = state;
  const relays = [...new Set(args.relays.write)];
  if (!relays.length || relays.length > 8 || !relays.every(isValidRelayUrl)) {
    throw new Error('Set one to eight valid write relays before changing the backup words.');
  }
  const source = await protectedBackend(words, owner);
  try {
    const replacement = await protectedBackend(replacementWords, owner);
    try {
      if (replacement.activePublicKeyHex === source.activePublicKeyHex) throw new Error('Use a new set of backup words.');
      if (retiredAuthors?.includes(replacement.activePublicKeyHex)) throw new Error(RETIRED_CREDENTIAL_WORDS);
      const existing = await readVaultHeads(relayVaultReader(relays, replacement), {
        author: replacement.activePublicKeyHex, purpose: vaultPurpose('credentials'), rotation: 0, now,
      });
      if (existing.state !== 'absent') throw new Error('Could not confirm an empty replacement backup on your relays.');
      if ((await readSource(source)).state !== 'verified' || !isCurrent()) {
        throw new Error('The current backup could not be verified. Check your relays and try again.');
      }
      const device = new LocalSigningBackend((await vaultDeviceKey(owner, key)).privateKey);
      try {
        const plaintext = await args.adapter.snapshot();
        const target = await prepareVaultSnapshot({ plaintext, dataset: 'credentials', rotation: 0,
          sequence: 1, createdAt: now, vault: replacement, device });
        const rotation: CredentialBackupRotation = { mode: 'rotating', words, replacementWords, relays, target,
          retirement: await source.prepareRetirement(now) };
        await saveCredentialBackupState(owner, key, rotation, ['protected'], isCurrent);
        return rotation;
      } finally { device.destroy(); }
    } finally { replacement.destroy(); }
  } finally { source.destroy(); }
}

/** Continue the recorded intent. The old address receives only a retirement
 * notice, and only after the exact replacement can be reopened on each relay. */
export async function resumeCredentialBackupRotation(args: PrivateVaultSyncOptions, rotation: CredentialBackupRotation): Promise<PrivateVaultSyncResult> {
  const { ownerPubkey: owner, encryptionKey, now, isCurrent } = args;
  const { words, replacementWords, relays, target, retirement } = rotation;
  const pending = (): PrivateVaultSyncResult => ({ state: isCurrent() ? 'pending' : 'cancelled', canonical: true });
  const source = await protectedBackend(words, owner);
  try {
    const replacement = await protectedBackend(replacementWords, owner);
    try {
      const author = replacement.activePublicKeyHex;
      if (author === source.activePublicKeyHex || target.checkpoint.pubkey !== author || !await source.isRetirement(retirement)) {
        return { state: 'unusable', canonical: true };
      }
      const competing = async () => (await source.readRetirements(relayVaultReader(relays, source)))
        .some(event => event.id !== retirement.id);
      const acceptOtherRetirement = async (): Promise<PrivateVaultSyncResult> => {
        await saveCredentialBackupState(owner, encryptionKey,
          { mode: 'retired', retiredAuthors: [source.activePublicKeyHex] }, ['rotating'], isCurrent);
        return { state: 'unusable', canonical: true };
      };
      if (await competing()) return await acceptOtherRetirement();
      if ((await replacement.readRetirements(relayVaultReader(relays, replacement))).length) return { state: 'unusable', canonical: true };
      const saved = await loadVaultBackup(author, encryptionKey);
      if ((saved.pending && saved.pending.checkpoint.id !== target.checkpoint.id)
        || (saved.confirmed && saved.confirmed.eventId !== target.checkpoint.id)) return { state: 'unusable', canonical: true };
      if (!isCurrent()) return pending();
      // Keep the signed candidate in the intent even after its outbox clears.
      // A later retry can verify or repair it before finishing retirement.
      if (!saved.pending) await replaceVaultBackup(author, encryptionKey, undefined, target);
      const verified = await flushVaultBackup({ backend: replacement, encryptionKey, relays, now, isCurrent, requireEveryRelay: true });
      if (verified.state !== 'verified' || !isCurrent()) return pending();
      if (await competing()) return await acceptOtherRetirement();
      for (const relay of relays) {
        if (!isCurrent()) return pending();
        const notices = () => source.readRetirements(relayVaultReader([relay], source));
        const present = await notices();
        if (present.some(event => event.id !== retirement.id)) return await acceptOtherRetirement();
        if (present.some(event => event.id === retirement.id)) continue;
        if (!isCurrent()) return pending();
        await publishToRelays(retirement, [relay], { isCurrent, beforeSend: async () => {} });
        if (!(await notices()).some(event => event.id === retirement.id)) return pending();
      }
      if (await competing()) return await acceptOtherRetirement();
      if (!isCurrent()) return pending();
      await saveCredentialBackupState(owner, encryptionKey, {
        mode: 'protected', words: replacementWords, retiredAuthors: [source.activePublicKeyHex],
      }, ['rotating'], isCurrent);
      return { state: 'verified', canonical: true, confirmedAt: now, confirmedRelays: verified.confirmedRelays,
        revision: target.manifest.revision, published: true };
    } finally { replacement.destroy(); }
  } catch { return pending(); }
  finally { source.destroy(); }
}
