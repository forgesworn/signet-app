import { entropyToMnemonic, mnemonicToEntropy } from '@scure/bip39';
import { BIP39_WORDLIST } from 'signet-protocol';
import type { NostrEvent } from 'signet-protocol';
import { getDb } from './db';
import { decryptSecret } from './crypto-store';
import { withPrivateVaultLock } from './private-vault-lock';
import { updateEncryptedPrivateState, type CredentialRestoreWrites } from './private-vault-store';
import type { PreparedVaultSnapshot } from './private-vault';

export type CredentialBackupRotation = {
  mode: 'rotating'; words: string; replacementWords: string; relays: string[];
  target: PreparedVaultSnapshot; retirement: NostrEvent;
};
export type CredentialBackupState = (
  | { mode: 'choose' | 'legacy' | 'retired' }
  | { mode: 'enrolling' | 'protected'; words: string }
  | CredentialBackupRotation
) & { retiredAuthors?: string[] };

export const RETIRED_CREDENTIAL_WORDS = 'These backup words were retired. Enter your latest backup words.';

const recordId = (owner: string) => `credential-backup:${owner}`;
const CHOOSE_MARKER = 'choose-credential-backup-v1';

export function credentialBackupKey(words: string): Uint8Array {
  const canonical = words.trim().toLowerCase().split(/\s+/).join(' ');
  if (canonical.split(' ').length !== 24) throw new Error('Enter all 24 credential backup words.');
  try { return mnemonicToEntropy(canonical, BIP39_WORDLIST); }
  catch { throw new Error('Check the spelling and order of your credential backup words.'); }
}

export function generateCredentialBackupWords(): string {
  const secret = crypto.getRandomValues(new Uint8Array(32));
  try { return entropyToMnemonic(secret, BIP39_WORDLIST); }
  finally { secret.fill(0); }
}

function readState(value: unknown): CredentialBackupState {
  if (!value || typeof value !== 'object' || !('mode' in value)) throw new Error('Invalid credential backup state');
  const retiredAuthors = 'retiredAuthors' in value ? value.retiredAuthors : [];
  if (!Array.isArray(retiredAuthors) || retiredAuthors.some(author => typeof author !== 'string' || !/^[0-9a-f]{64}$/.test(author))) {
    throw new Error('Invalid retired credential backup addresses');
  }
  const history = retiredAuthors.length ? { retiredAuthors } : {};
  if (value.mode === 'choose' || value.mode === 'legacy' || value.mode === 'retired') return { ...history, mode: value.mode };
  if ((value.mode === 'enrolling' || value.mode === 'protected') && 'words' in value && typeof value.words === 'string') {
    return { ...history, mode: value.mode, words: value.words };
  }
  if (value.mode === 'rotating' && 'words' in value && typeof value.words === 'string'
    && 'replacementWords' in value && typeof value.replacementWords === 'string'
    && 'relays' in value && Array.isArray(value.relays) && value.relays.length > 0 && value.relays.length <= 8
    && value.relays.every(url => typeof url === 'string') && 'target' in value && 'retirement' in value) {
    return value as CredentialBackupRotation;
  }
  throw new Error('Invalid credential backup state');
}

async function decodeState(encrypted: string, key: string): Promise<CredentialBackupState> {
  return encrypted === CHOOSE_MARKER ? { mode: 'choose' } : readState(JSON.parse(await decryptSecret(encrypted, key)));
}

export async function loadCredentialBackupState(owner: string, key: string): Promise<CredentialBackupState> {
  const row = await (await getDb()).get('privateVaultState', recordId(owner));
  return row ? decodeState(row.encrypted, key) : { mode: 'legacy' };
}

/** The caller holds the credentials lock. Retrying the same transition is safe. */
export async function saveCredentialBackupState(
  owner: string, key: string, state: CredentialBackupState, allowed: CredentialBackupState['mode'][], isCurrent: () => boolean,
  credentialRestore?: CredentialRestoreWrites,
): Promise<void> {
  await updateEncryptedPrivateState<CredentialBackupState>(recordId(owner), key, old => {
    const previous = old ? readState(old) : { mode: 'legacy' as const };
    if (!allowed.includes(previous.mode)) throw new Error('Credential backup settings changed. Reopen Security & Backup.');
    // Keep locally proven retirements across restores and subsequent changes.
    const retiredAuthors = [...new Set([...(previous.retiredAuthors ?? []), ...(state.retiredAuthors ?? [])])];
    return retiredAuthors.length ? { ...state, retiredAuthors } : state;
  }, () => { if (!isCurrent()) throw new Error('Credential backup session ended'); },
  { decode: value => decodeState(value, key), credentialRestore });
}

/** Set a non-secret marker before a restored account can run either legacy
 * writer. An interrupted onboarding attempt can retry with a new unlock key.
 */
export function requireCredentialBackupChoice(owner: string): Promise<void> {
  return withPrivateVaultLock(owner, 'credentials', async () => {
    const tx = (await getDb()).transaction('privateVaultState', 'readwrite');
    const id = recordId(owner);
    if (!await tx.store.get(id)) await tx.store.add({ id, generation: 1, encrypted: CHOOSE_MARKER });
    await tx.done;
  });
}

/** Check the durable mode while holding the same lock as the cutover.
 * Outstanding requests either complete before the cutover or see its new mode.
 */
export function runLegacyCredentialTask<T>(
  owner: string, key: string, isCurrent: () => boolean, task: () => Promise<T>,
): Promise<T | undefined> {
  return withPrivateVaultLock(owner, 'credentials', async () => {
    if (!isCurrent() || (await loadCredentialBackupState(owner, key)).mode !== 'legacy' || !isCurrent()) return undefined;
    return task();
  });
}
