import type { SignetIdentity } from '../types';
import type { VaultDataset } from 'signet-protocol/experimental';
import type { PrivateVaultJob } from '../hooks/usePrivateVaults';
import type { PrivateVaultDatasetAdapter } from './private-vault-sync';
import type { BunkerSigningBackend } from './signing-backend';
import { localVaultBackend } from './private-vault';
import { createVaultKeyCache, withVaultKeyCache } from './vault-key-cache';
import { profilesVaultAdapter } from './private-vault-profiles';
import { contactsVaultAdapter } from './private-vault-contacts';
import { credentialsVaultAdapter } from './private-vault-credentials';
import { settingsVaultAdapter } from './private-vault-settings';
import { directoryIdForDependant } from './contacts-v2-ids';
import { derivePubkeysFromMnemonic } from './signet';
import * as db from './db';

export function hasLocalVaultTree(identity: SignetIdentity | null): boolean {
  if (!identity?.mnemonic) return false;
  try { return derivePubkeysFromMnemonic(identity.mnemonic).naturalPerson === identity.naturalPerson.publicKey; }
  catch { return false; }
}

type VaultJobIdentity = { identity: SignetIdentity; encryptionKey: string; isCurrent(): boolean };
type LegacyVaultJobOptions = VaultJobIdentity & { deviceHeldKeys: boolean; bunker: BunkerSigningBackend | null };

const keys = (value: { naturalPerson: { publicKey: string }; persona: { publicKey: string }; extraPersonas?: { publicKey: string }[] }) =>
  [value.naturalPerson.publicKey, value.persona.publicKey, ...(value.extraPersonas ?? []).map(p => p.publicKey)];

function credentialsAdapter({ identity, encryptionKey, isCurrent }: VaultJobIdentity): PrivateVaultDatasetAdapter {
  const ownerPubkey = identity.naturalPerson.publicKey;
  return credentialsVaultAdapter({ encryptionKey, isCurrent, ownerPubkeys: async () => {
    const fresh = await db.loadIdentityDecrypted(identity.id, encryptionKey);
    if (!fresh || fresh.naturalPerson.publicKey !== ownerPubkey) throw new Error('Vault identity changed');
    const dependants = await db.getDependants(ownerPubkey, encryptionKey);
    return [...keys(fresh), ...(fresh.professionalPersona ? [fresh.professionalPersona.publicKey] : []), ...dependants.flatMap(keys)];
  } });
}

export function protectedCredentialVaultJob(args: VaultJobIdentity): PrivateVaultJob {
  return { adapter: credentialsAdapter(args), protectedCredentialsOnly: true,
    resolve: async () => { throw new Error('Protected credential sync cannot resolve older backup keys'); } };
}

async function legacyVaultJobContext(args: LegacyVaultJobOptions) {
  const { identity, encryptionKey, deviceHeldKeys, isCurrent } = args;
  if (!deviceHeldKeys && !hasLocalVaultTree(identity)) throw new Error('Recovery-derived vault keys are unavailable');
  const ownerPubkey = identity.naturalPerson.publicKey;
  const dependants = await db.getDependants(ownerPubkey, encryptionKey);
  const forbidden = [...keys(identity), ...(identity.professionalPersona ? [identity.professionalPersona.publicKey] : []), ...dependants.flatMap(keys)];
  // Device-held keys only: each NIP-44 leg is a device request (a card); local keys are free.
  const keyCache = deviceHeldKeys ? createVaultKeyCache(encryptionKey, isCurrent) : null;
  const resolve = (dataset: VaultDataset, rotation: number) => {
    if (!isCurrent()) return Promise.reject(new Error('Vault session changed'));
    if (deviceHeldKeys) {
      if (!args.bunker) return Promise.reject(new Error('Connect Heartwood to access private backups'));
      return args.bunker.vaultBackend(dataset, rotation, forbidden).then(backend => withVaultKeyCache(backend, keyCache!));
    }
    return Promise.resolve(localVaultBackend(identity.mnemonic, dataset, rotation));
  };
  return { ownerPubkey, dependants, resolve };
}

export async function legacyCredentialVaultJob(args: LegacyVaultJobOptions): Promise<PrivateVaultJob> {
  const { resolve } = await legacyVaultJobContext(args);
  return { adapter: credentialsAdapter(args), resolve: rotation => resolve('credentials', rotation) };
}

export async function privateVaultJobs(args: LegacyVaultJobOptions & {
  /** A merged independence closure removed this dependant from the device (see profilesVaultAdapter). */
  onDependantClosed?: (dependantId: string) => void;
}): Promise<PrivateVaultJob[]> {
  const { identity, encryptionKey, deviceHeldKeys, isCurrent } = args;
  const { ownerPubkey, dependants, resolve } = await legacyVaultJobContext(args);
  const adapters: PrivateVaultDatasetAdapter[] = [profilesVaultAdapter({ identityId: identity.id, ownerPubkey,
    encryptionKey, mnemonic: deviceHeldKeys ? null : identity.mnemonic, deviceHeldKeys, isCurrent,
    onDependantClosed: args.onDependantClosed }),
    contactsVaultAdapter('owner', encryptionKey, isCurrent), contactsVaultAdapter('bots', encryptionKey, isCurrent)];
  for (const dependant of dependants) {
    if (/^dependant-(0|[1-9][0-9]*)$/.test(dependant.derivationPath)) {
      adapters.push(contactsVaultAdapter(directoryIdForDependant(dependant), encryptionKey, isCurrent, dependant));
    }
  }
  adapters.push(credentialsAdapter(args),
    settingsVaultAdapter(encryptionKey, isCurrent, async () => [ownerPubkey,
      ...(await db.getDependants(ownerPubkey, encryptionKey)).map(d => d.id)], {
        guardianPubkey: ownerPubkey,
        legacyGuardianPubkeys: async () => {
          const fresh = await db.loadIdentityDecrypted(identity.id, encryptionKey);
          if (!fresh || fresh.naturalPerson.publicKey !== ownerPubkey) throw new Error('Vault identity changed');
          return [fresh.id, ...keys(fresh)];
        },
      }));
  return adapters.map(adapter => ({ adapter, resolve: rotation => resolve(adapter.dataset, rotation) }));
}
