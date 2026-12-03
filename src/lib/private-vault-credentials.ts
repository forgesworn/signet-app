import { parseCredential } from 'signet-protocol';
import type { StoredCredential } from '../types';
import type { PrivateVaultDatasetAdapter } from './private-vault-sync';
import { parsePayload, mergeCredentialLists } from './credentials-sync';
import * as db from './db';
import { contactsMutationQueue } from './contacts-v2-queue';

/** Ownership is explicit: never send another locally stored account's leaves. */
export function credentialsVaultAdapter(args: {
  encryptionKey: string; ownerPubkeys(): Promise<string[]>; isCurrent(): boolean;
}) {
  const current = () => { if (!args.isCurrent()) throw new Error('Vault session changed'); };
  const ownsCredential = async () => {
    const keys = new Set(await args.ownerPubkeys());
    const documentIds = new Set((await Promise.all([...keys].map(key => db.getDocumentsByOwner(key, args.encryptionKey))))
      .flat().map(doc => doc.id));
    return (c: StoredCredential) => {
      if (documentIds.has(c.documentId)) return true;
      try { return keys.has(parseCredential(JSON.parse(c.event))?.subjectPubkey ?? ''); }
      catch { return false; }
    };
  };
  const mergeSnapshots = async (local: StoredCredential[], plaintexts: readonly string[]) => {
    const incoming = plaintexts.flatMap(raw => {
      const value = JSON.parse(raw);
      const parsed = parsePayload(raw);
      if (value?.v !== 1 || !parsed || parsed.length !== value.credentials?.length) throw new Error('Invalid credentials vault');
      return parsed;
    });
    const owns = await ownsCredential();
    if (incoming.some(c => !owns(c))) throw new Error('Credential belongs to another identity or cannot be assigned');
    const foreignIds = new Set(local.filter(c => !owns(c)).map(c => c.id));
    if (incoming.some(c => foreignIds.has(c.id))) throw new Error('Credential ID belongs to another account');
    return mergeCredentialLists(local, incoming);
  };
  return {
    dataset: 'credentials',
    snapshot: () => contactsMutationQueue.run(async () => {
      current();
      const local = await db.getAllCredentials(args.encryptionKey);
      const credentials = local.filter(await ownsCredential()).sort((a, b) => a.id.localeCompare(b.id));
      const raw = JSON.stringify({ v: 1, credentials });
      const parsed = parsePayload(raw);
      if (!parsed || parsed.length !== credentials.length) throw new Error('A credential cannot be represented in the private backup');
      current();
      return raw;
    }),
    merge: (raw, _createdAt) => contactsMutationQueue.run(async () => {
      current();
      const local = await db.getAllCredentials(args.encryptionKey);
      const { toSave } = await mergeSnapshots(local, [raw]);
      for (const credential of toSave) { current(); await db.saveCredential(credential, args.encryptionKey); }
    }),
    prepareCredentialRestore: plaintexts => contactsMutationQueue.run(async () => {
      current();
      const { credentials, expectedRows } = await db.loadCredentialRestoreSource(args.encryptionKey);
      const { merged, toSave } = await mergeSnapshots(credentials, plaintexts);
      const changedIds = new Set(toSave.map(credential => credential.id));
      const rows = await Promise.all(merged.filter(credential => changedIds.has(credential.id))
        .map(credential => db.encryptCredentialRecord(credential, args.encryptionKey)));
      current();
      return { expectedRows, rows };
    }),
  } satisfies PrivateVaultDatasetAdapter;
}
