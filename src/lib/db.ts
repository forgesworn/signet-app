import { ensureContactsDeviceId } from './contacts-v2-ids';
import { clearQrCardPrefs } from './qr-card-prefs';
import { clearKeepNicknames } from './keep-nicknames';
import { clearGameChoices } from './keep-games';
// IndexedDB storage for MySignet family app

import { openDB, unwrap, type IDBPDatabase } from 'idb';
import { DEFAULT_THEME } from '../types';
import type { SignetIdentity, Contact, ChildSettings, AppPreferences, IdentityDocument, StoredCredential, OriginPolicy, ConnectedClient, RememberedGrant, PairedChildRecord, DependantStatusRecord, TrustedAppEndpoint, TrustedAppPairing, ContactOperation, ContactRecord } from '../types';
import { TRUSTED_APP_PAIRING_CAP, COMPANION_GRANT_CAP } from '../types';
import type { CompanionGrant } from '../types';
import { CONTACT_GRANT_V2_CAP, MAX_APP_LABELS_PER_GRANT } from '../types';
import type { AppGrantV2, ChildRule, KnownPlace, KnownPlaceInput } from '../types';
import { knownPlaceFromAuthorizedSite, mergeKnownPlace, normaliseKnownPlaceInput, type LegacyAuthorizedSite } from './known-places';
import { sanitizeDisplayName } from './text-sanitize';
import { generateSecretKey, getPublicKey } from 'nostr-tools/pure';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { encryptSecret, encryptSecretAhead, decryptSecret, isEncrypted, encryptSecretsBatch, encryptSecretsBatchAhead, encryptsAhead, decryptSecretsBatch, forgetDerivedKeys } from './crypto-store';
import { forgetContactInviteVaultCache } from './contact-invite-vault-cache';
import { contactOpRowDigest, readContactOpsSnapshot, writeContactOpsSnapshot } from './contact-ops-snapshot';
import { forgetSyncCacheKeys } from './sync-decrypt-cache';
import { isValidRelayUrl } from './relay-url';
import { pairingUsesRelay, withPairingRelay } from './pairing-relays';
import { getStorageState, setStorageState } from './storage-state';
import { parseAppPermission, type ChildRulesPayload } from './child-rules-wire';
import { liftDependantPublicProfileConfig } from './lift-public-profile-config';
import { liftChildSettings } from './lift-child-settings';
import { mergeChildContactSettings, portableChildContactSettings } from './child-contact-settings';
import { isHeartwoodOperatorCredential, type HeartwoodOperatorCredential } from './heartwood-operator';
import { validateOperation, validateRecord } from './contacts-v2-reducer';
import { createSerialQueue } from './contacts-v2-queue';
import { portableSettingsValues } from './portable-settings';
import { privateVaultQueue } from './private-vault-queue';
import { forgetContactPictureKeys, contactPictureGeneration, ContactPicturesLockedError, sealContactPicture, openContactPicture, type ContactPicture } from './contact-picture-crypto';
import { parseGuardianActingEntry, pruneGuardianActing, type GuardianActingEntry } from './guardian-acting';

export { encryptSecret, decryptSecret } from './crypto-store';
import { NIP55_GRANTS_KEY } from './nip55';

const DB_NAME = 'my-signet';
const DB_VERSION = 29;

let dbPromise: Promise<IDBPDatabase> | null = null;

/** Internal DB accessor — used by pro modules that need direct store access. */
export function getDb(): Promise<IDBPDatabase> {
  return getDB();
}

function getDB(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    const opening: Promise<IDBPDatabase> = openDB(DB_NAME, DB_VERSION, {
      blocked() { setStorageState('blocked'); },
      // Another tab needs a newer layout. Holding on would leave it waiting for
      // ever, so let go and ask for a reload here.
      blocking() {
        void opening.then(db => db.close());
        setStorageState('outdated');
      },
      terminated() { if (dbPromise === opening) dbPromise = null; },
      upgrade(db, oldVersion, _newVersion, transaction) {
        // Version 1 stores
        if (oldVersion < 1) {
          if (!db.objectStoreNames.contains('identity')) {
            db.createObjectStore('identity', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('family')) {
            const family = db.createObjectStore('family', { keyPath: 'pubkey' });
            family.createIndex('ownerPubkey', 'ownerPubkey');
          }
          if (!db.objectStoreNames.contains('child-settings')) {
            db.createObjectStore('child-settings', { keyPath: 'childPubkey' });
          }
          if (!db.objectStoreNames.contains('preferences')) {
            db.createObjectStore('preferences', { keyPath: 'id' });
          }
        }
        // Version 2 stores
        if (oldVersion < 2) {
          if (!db.objectStoreNames.contains('documents')) {
            const documents = db.createObjectStore('documents', { keyPath: 'id' });
            documents.createIndex('ownerPubkey', 'ownerPubkey');
          }
          if (!db.objectStoreNames.contains('credentials')) {
            const credentials = db.createObjectStore('credentials', { keyPath: 'id' });
            credentials.createIndex('documentId', 'documentId');
          }
        }
        // Version 3 stores
        if (oldVersion < 3) {
          if (!db.objectStoreNames.contains('authorizedSites')) {
            const sites = db.createObjectStore('authorizedSites', { keyPath: 'id' });
            sites.createIndex('origin', 'origin');
          }
        }
        // Version 4: rename 'family' → 'contacts' + add groupId index.
        // idb's transaction.objectStore() returns an IDBPObjectStore whose
        // openCursor() resolves a Promise — not a native IDBRequest with
        // onsuccess — so the previous cursor-callback style set a no-op
        // on a Promise and every family record was silently dropped when
        // deleteObjectStore ran. Unwrap to the raw IDBTransaction and use
        // the IDBRequest callback style, chaining deleteObjectStore into
        // the cursor's terminating (null) branch so it fires only after
        // every record is copied.
        if (oldVersion < 4) {
          if (!db.objectStoreNames.contains('contacts')) {
            const contacts = db.createObjectStore('contacts', { keyPath: 'pubkey' });
            contacts.createIndex('ownerPubkey', 'ownerPubkey');
            contacts.createIndex('groupId', 'groupId');
          }

          if (db.objectStoreNames.contains('family')) {
            const rawTx = unwrap(transaction) as unknown as IDBTransaction;
            const oldStore = rawTx.objectStore('family');
            const newStore = rawTx.objectStore('contacts');
            const req = oldStore.openCursor();
            req.onsuccess = function () {
              const cursor = req.result;
              if (cursor) {
                newStore.put(cursor.value);
                cursor.continue();
              } else {
                db.deleteObjectStore('family');
              }
            };
          }
        }
        // Version 5: originPolicies store (per-origin identity selection memory)
        if (oldVersion < 5) {
          if (!db.objectStoreNames.contains('originPolicies')) {
            db.createObjectStore('originPolicies', { keyPath: 'origin' });
          }
        }
        // Version 6: connectedClients — NIP-46 bunker server client records
        // NIP-46 bunker server client records, Phase 2.
        if (oldVersion < 6) {
          if (!db.objectStoreNames.contains('connectedClients')) {
            db.createObjectStore('connectedClients', { keyPath: 'clientPubkey' });
          }
        }
        // Version 7: grants — per-(dependantId, scope, origin) remembered decisions
        // for dependant signing policy.
        if (oldVersion < 7) {
          if (!db.objectStoreNames.contains('grants')) {
            const grants = db.createObjectStore('grants', { keyPath: ['dependantId', 'scope', 'origin'] });
            grants.createIndex('dependantId', 'dependantId');
          }
        }
        // Version 8: pairedChild — single-row store for child-device pairing
        // state against the guardian's phone-as-family-bunker
        // against the guardian's phone-as-family-bunker.
        if (oldVersion < 8) {
          if (!db.objectStoreNames.contains('pairedChild')) {
            db.createObjectStore('pairedChild', { keyPath: 'id' });
          }
        }
        // Version 9: pairedChildStatus — single-row cache of the guardian-
        // published autonomyStage for this child-own-device. Populated
        // from the dependant-status-sync rail.
        if (oldVersion < 9) {
          if (!db.objectStoreNames.contains('pairedChildStatus')) {
            db.createObjectStore('pairedChildStatus', { keyPath: 'id' });
          }
        }
        // Version 10: re-key the pairedChild store so a single device can
        // hold multiple pairings (shared family iPad). Pre-v10 the store held at most one row with id
        // 'paired-child-current'; post-v10 the id is the dependant's
        // signing pubkey. Migrate any existing row in place.
        if (oldVersion < 10) {
          if (db.objectStoreNames.contains('pairedChild')) {
            const rawTx = unwrap(transaction) as unknown as IDBTransaction;
            const store = rawTx.objectStore('pairedChild');
            const req = store.openCursor();
            req.onsuccess = function () {
              const cursor = req.result;
              if (!cursor) return;
              const rec = cursor.value as { id?: unknown; dependantPubkey?: unknown };
              if (rec && rec.id === 'paired-child-current' && typeof rec.dependantPubkey === 'string' && /^[0-9a-f]{64}$/i.test(rec.dependantPubkey)) {
                cursor.delete();
                store.put({ ...rec, id: rec.dependantPubkey.toLowerCase() });
              }
              cursor.continue();
            };
          }
        }
        // Version 11: professionalRegistry + professionalSignetJson caches
        // for Pro-surface resolver results and signet.json fetches (24h TTL).
        // See the internal Pro-surface architecture design doc, §5.3 and §6.7.
        if (oldVersion < 11) {
          if (!db.objectStoreNames.contains('professionalRegistry')) {
            db.createObjectStore('professionalRegistry', { keyPath: 'canonicalKey' });
          }
          if (!db.objectStoreNames.contains('professionalSignetJson')) {
            db.createObjectStore('professionalSignetJson', { keyPath: 'canonicalDomain' });
          }
        }
        // Version 12: proDirectorySeen — keyed-by-lead-pubkey cache used by
        // the passive directory-discovery hook in the Pro-surface verify path.
        if (oldVersion < 12) {
          if (!db.objectStoreNames.contains('proDirectorySeen')) {
            db.createObjectStore('proDirectorySeen', { keyPath: 'leadPubkey' });
          }
        }
        // Version 13: pro-persona keypair stored encrypted in identity store.
        // No new object stores — professionalPersona row uses the existing
        // identity store with key 'professionalPersona'. StoredCredential rows
        // gain optional pendingIssuedAt and confirmationAt fields (IndexedDB
        // is schemaless; no DDL needed).
        if (oldVersion < 13) {
          // No DDL actions — field additions handled at read/write layer.
        }
        // Version 14: trusted-app pairing slot per dependant
        // The new `appBunkerEndpoint` field
        // rides on existing DependantIdentity records (stored in the
        // `identity` store with the `dependant:` key prefix). IndexedDB
        // is schemaless, so the field just appears on freshly-saved
        // records — no new object stores or DDL needed.
        if (oldVersion < 14) {
          // No DDL actions — appBunkerEndpoint added at read/write layer.
        }
        // Version 15: pairedChildPersonaRevision — single-row cache of the
        // last-applied persona-inventory revision on a paired-child device.
        // Mirrors pairedChildStatus (v9). No DDL action needed on guardian devices.
        if (oldVersion < 15) {
          if (!db.objectStoreNames.contains('pairedChildPersonaRevision')) {
            db.createObjectStore('pairedChildPersonaRevision', { keyPath: 'id' });
          }
        }
        // Version 16: publicProfileSignAuth — pre-authorisation records for
        // kid-initiated kind-0 / kind-5 sign requests via NIP-46. When the
        // guardian enables a dep persona's public profile, the bunker server
        // skips manual approval prompts for sign_event requests scoped to
        // (depId, personaPubkey, kidClientPubkey, kind). See per-persona
        // public-profile design §5.4.1. Composite-key store.
        if (oldVersion < 16) {
          if (!db.objectStoreNames.contains('publicProfileSignAuth')) {
            db.createObjectStore('publicProfileSignAuth', {
              keyPath: ['depId', 'personaPubkey', 'kidClientPubkey', 'kind'],
            });
          }
        }
        // Version 17: ken store — one-way recognised public keys (kindred).
        // No secret material (public keys + provenance), so stored in the
        // clear, scoped per persona via the ownerPubkey index — same shape
        // as `contacts`. See 2026-06-03 kindred integration design.
        if (oldVersion < 17) {
          if (!db.objectStoreNames.contains('ken')) {
            const ken = db.createObjectStore('ken', { keyPath: 'pubkey' });
            ken.createIndex('ownerPubkey', 'ownerPubkey');
          }
        }
        // Version 18: contactAvatars — per-contact avatar share keys. shareKey
        // is encrypted at rest (decryption secret); pubkey + addedAt clear.
        if (oldVersion < 18) {
          if (!db.objectStoreNames.contains('contactAvatars')) {
            db.createObjectStore('contactAvatars', { keyPath: 'pubkey' });
          }
        }
        // Version 19: gracePeriodState / graceKey — the retired no-lock tier's
        // per-identity marker row and its singleton non-extractable AES-GCM key
        // handle + wrapped blob. Read-only now (spec §9); both stores stay so
        // the DB version is unchanged.
        if (oldVersion < 19) {
          if (!db.objectStoreNames.contains('gracePeriodState')) {
            db.createObjectStore('gracePeriodState', { keyPath: 'id' }); // id = identity id
          }
          if (!db.objectStoreNames.contains('graceKey')) {
            db.createObjectStore('graceKey', { keyPath: 'id' }); // singleton: id = 'current'
          }
        }
        // Version 20: companionGrants store — one scoped data grant per
        // companion app (keyed by the app's device pubkey). No secret material
        // (the rail privkey is re-derived on demand). Named `companionGrants`
        // rather than `grants` — that name is already taken by the v7
        // per-(dependantId, scope, origin) RememberedGrant sign-policy store,
        // which has an incompatible compound keyPath. See companion data
        // rail design.
        if (oldVersion < 20) {
          if (!db.objectStoreNames.contains('companionGrants')) {
            db.createObjectStore('companionGrants', { keyPath: 'appPubkey' });
          }
        }
        // Version 21: syncCache — per-rail decrypted cross-device sync payload cache
        // (family-bunker §11.1.10). Encrypted at rest with a key derived
        // from the unlock key; keyed by `${dTag}:${authorPubkey}`.
        if (oldVersion < 21) {
          if (!db.objectStoreNames.contains('syncCache')) {
            db.createObjectStore('syncCache', { keyPath: 'id' });
          }
        }
        // Version 22: syncSeen — per-rail "last relay record this device
        // saw" marker, keyed by d-tag. Its own store rather than a field on
        // AppPreferences: every rail writes it on every successful fetch,
        // and a read-modify-write of the whole preferences record per rail
        // is both a lost-update race between rails and a needless
        // decrypt/re-encrypt of unrelated settings.
        if (oldVersion < 22) {
          if (!db.objectStoreNames.contains('syncSeen')) {
            db.createObjectStore('syncSeen', { keyPath: 'dTag' });
          }
        }
        // Version 23: contacts v2 — the append-only operation log, the
        // materialised records it folds into, and one marker row per legacy
        // row already imported. Bodies are encrypted at rest with the unlock
        // key (same routing-clear + `encryptedData` shape as `documents` /
        // `credentials`); only the keys and the ordering fields stay in clear,
        // because the reducer has to sort and address rows without unlocking.
        // The legacy `contacts` / `ken` stores are deliberately untouched —
        // v2 lives beside them until the UI switches over.
        if (oldVersion < 23) {
          if (!db.objectStoreNames.contains('contactRecordsV2')) {
            const records = db.createObjectStore('contactRecordsV2', { keyPath: ['directoryId', 'contactId'] });
            records.createIndex('directoryId', 'directoryId');
          }
          if (!db.objectStoreNames.contains('contactOpsV2')) {
            const ops = db.createObjectStore('contactOpsV2', { keyPath: 'operationId' });
            ops.createIndex('directoryId', 'directoryId');
            ops.createIndex('directoryContact', ['directoryId', 'contactId']);
          }
          if (!db.objectStoreNames.contains('contactImportSources')) {
            db.createObjectStore('contactImportSources', { keyPath: 'sourceKey' });
          }
        }
        // Version 24: contactGrantsV2 — one row per contacts-v2 app grant.
        // Unlike v20's companionGrants this row holds SECRET material (the
        // fresh random rail private key), so the body is encrypted and only the
        // routing fields stay clear. Indexed by directory and by app pubkey so
        // the projection publisher and the proposal inbox can each enumerate
        // what they need without decrypting every row first.
        if (oldVersion < 24) {
          if (!db.objectStoreNames.contains('contactGrantsV2')) {
            const grantsV2 = db.createObjectStore('contactGrantsV2', { keyPath: 'grantId' });
            grantsV2.createIndex('by-directory', 'directoryId');
            grantsV2.createIndex('by-app', 'appPubkey');
          }
        }
        if (oldVersion < 25 && !db.objectStoreNames.contains('privateVaultState')) {
          db.createObjectStore('privateVaultState', { keyPath: 'id' });
        }
        // Version 26: childRules — guardian rules for a dependant's own phone
        // (child-direct Heartwood pairing). Body encrypted; id / dependantId /
        // updatedAt stay clear so the by-dependant index works locked.
        if (oldVersion < 26 && !db.objectStoreNames.contains('childRules')) {
          const rules = db.createObjectStore('childRules', { keyPath: 'id' });
          rules.createIndex('by-dependant', 'dependantId');
        }
        // Version 27: contactPictures — device-local contact picture thumbnails
        // (downloaded kind-0 pictures and the user's own). Body encrypted;
        // only id / updatedAt stay clear. Never on any sync rail.
        if (oldVersion < 27 && !db.objectStoreNames.contains('contactPictures')) {
          db.createObjectStore('contactPictures', { keyPath: 'id' });
        }
        // Version 28: knownPlaces — where each identity is known (signed-in
        // sites, paired NIP-46 apps, NIP-55 callers). Rows in clear, like
        // authorizedSites (routing metadata). Existing authorizedSites rows are
        // copied in inside this upgrade transaction (ids are deterministic, so
        // a re-run overwrites). The v29 block below deletes the legacy store
        // once this read has been served.
        let legacySitesRead: IDBRequest | null = null;
        if (oldVersion < 28 && !db.objectStoreNames.contains('knownPlaces')) {
          const places = db.createObjectStore('knownPlaces', { keyPath: 'id' });
          places.createIndex('by-pubkey', 'pubkey');
          places.createIndex('by-place', 'placeKey');
          if (db.objectStoreNames.contains('authorizedSites')) {
            const rawTx = unwrap(transaction) as unknown as IDBTransaction;
            const sitesReq = rawTx.objectStore('authorizedSites').getAll();
            legacySitesRead = sitesReq;
            // A failed read or a bad legacy row must never abort the upgrade.
            sitesReq.onerror = function (e) {
              e.preventDefault();
            };
            sitesReq.onsuccess = function () {
              const target = rawTx.objectStore('knownPlaces');
              for (const site of sitesReq.result as LegacyAuthorizedSite[]) {
                try {
                  const place = knownPlaceFromAuthorizedSite(site);
                  if (place) target.put(place);
                } catch {
                  // skip the bad row
                }
              }
            };
          }
        }
        // Version 29: authorizedSites is retired — knownPlaces holds every
        // sign-in. It goes AFTER the v28 copy: a v27 -> v29 jump must migrate
        // first, so when that copy's read is still pending the delete waits
        // for it (handlers run in registration order, inside the same
        // versionchange transaction).
        if (oldVersion < 29 && db.objectStoreNames.contains('authorizedSites')) {
          const dropLegacySites = () => {
            if (db.objectStoreNames.contains('authorizedSites')) db.deleteObjectStore('authorizedSites');
          };
          if (legacySitesRead) {
            // Success only: if the legacy read fails, the rows stay where they
            // are rather than being deleted uncopied. The upgrade still never
            // aborts (the read's error is swallowed above); the orphaned store
            // is dropped on the next upgrade that finds it readable.
            (legacySitesRead as IDBRequest).addEventListener('success', dropLegacySites);
          } else {
            dropLegacySites();
          }
        }
      },
    });
    dbPromise = opening;
    opening.then(
      () => { if (getStorageState() === 'blocked') setStorageState('ok'); },
      // Forget a failed open, or every later try gets the same rejection.
      () => { if (dbPromise === opening) dbPromise = null; },
    );
  }
  return dbPromise;
}

// --- Identity ---

export async function getIdentity(pubkey: string): Promise<SignetIdentity | undefined> {
  const db = await getDB();
  return db.get('identity', pubkey);
}

/**
 * All real user `SignetIdentity` rows from the `identity` store.
 *
 * The store also holds non-identity rows that share the same store (and,
 * for dependants, an overlapping shape): the `bunkerSecret` and
 * `professionalPersona` marker rows, and `dependant:`-prefixed
 * `DependantIdentity` rows. `DependantIdentity` carries its own
 * `naturalPerson`/`persona` slots too, so a shape-only check (`'naturalPerson'
 * in r`) is not enough to exclude it — callers must filter by id prefix.
 * Filtering centrally here means every caller gets the same guarantee
 * (2026-07-02 audit finding — a caller's shape-only filter was letting
 * dependant rows leak into the user's own identity list).
 */
export async function getAllIdentities(): Promise<SignetIdentity[]> {
  const db = await getDB();
  const all = await db.getAll('identity');
  return all.filter((r): r is SignetIdentity =>
    typeof r.id === 'string' &&
    r.id !== BUNKER_SECRET_KEY &&
    r.id !== PRO_PERSONA_KEY &&
    r.id !== HEARTWOOD_OPERATOR_KEY &&
    r.id !== EXTRA_HEARTWOOD_OPERATORS_KEY &&
    r.id !== HEARTWOOD_HANDOFFS_KEY &&
    r.id !== HEARTWOOD_SIGNIN_LINKS_KEY &&
    r.id !== UPLOADER_SECRET_KEY &&
    r.id !== HEARTWOOD_VAULT_PUBKEYS_KEY &&
    r.id !== KEEPS_KEY &&
    r.id !== KEEP_LOOKUPS_KEY &&
    !r.id.startsWith(CHILD_RULES_CACHE_PREFIX) &&
    !r.id.startsWith(CHILD_DIRECT_ROW_PREFIX) &&
    !r.id.startsWith(DEPENDANT_PREFIX),
  );
}

/**
 * Encrypt private keys and mnemonic with a passphrase-derived AES-256-GCM key before storing.
 * The stored record has encrypted: true so callers know to decrypt on load.
 */
export async function saveIdentityEncrypted(identity: SignetIdentity, passphrase: string, guard?: {
  /** A recovery save must never replace a row changed while decryption/encryption was pending. */
  expectedStored: SignetIdentity;
  assertAuthorised: () => void;
}): Promise<void> {
  if (!passphrase || passphrase.length < 8) {
    throw new Error('Passphrase must be at least 8 characters');
  }
  // Only encrypt non-empty fields (nsec imports may have empty keypair/mnemonic)
  const encryptedNpPrivateKey = identity.naturalPerson.privateKey
    ? await encryptSecret(identity.naturalPerson.privateKey, passphrase)
    : '';
  const encryptedPersonaPrivateKey = identity.persona.privateKey
    ? await encryptSecret(identity.persona.privateKey, passphrase)
    : '';
  const encryptedMnemonic = identity.mnemonic
    ? await encryptSecret(identity.mnemonic, passphrase)
    : '';
  // Per-persona avatar keys — encrypted at rest, same pattern as privateKey.
  // Hash + URL stay clear (routing fields, parallel to the existing
  // top-level photoHash/blossomUrl exception documented in the db module).
  const encryptedNpAvatarKey = identity.naturalPerson.avatarKey
    ? await encryptSecret(identity.naturalPerson.avatarKey, passphrase)
    : undefined;
  const encryptedPersonaAvatarKey = identity.persona.avatarKey
    ? await encryptSecret(identity.persona.avatarKey, passphrase)
    : undefined;
  // Contact-share avatar keys — same at-rest treatment as avatarKey
  // (decryption secret); hash/url stay clear (routing fields).
  const encryptedNpContactAvatarKey = identity.naturalPerson.contactAvatarKey
    ? await encryptSecret(identity.naturalPerson.contactAvatarKey, passphrase)
    : undefined;
  const encryptedPersonaContactAvatarKey = identity.persona.contactAvatarKey
    ? await encryptSecret(identity.persona.contactAvatarKey, passphrase)
    : undefined;
  // Guardian-set backdrop keys (a paired child's phone keeps the guardian's
  // here) — same at-rest treatment as avatarKey; hash/url stay clear.
  const encryptedNpBackdropKey = identity.naturalPerson.backdropKey
    ? await encryptSecret(identity.naturalPerson.backdropKey, passphrase)
    : undefined;
  const encryptedPersonaBackdropKey = identity.persona.backdropKey
    ? await encryptSecret(identity.persona.backdropKey, passphrase)
    : undefined;
  const encryptedExtras = identity.extraPersonas
    ? await Promise.all(identity.extraPersonas.map(async (ep) => ({
        ...ep,
        privateKey: ep.privateKey ? await encryptSecret(ep.privateKey, passphrase) : '',
        avatarKey: ep.avatarKey ? await encryptSecret(ep.avatarKey, passphrase) : undefined,
        contactAvatarKey: ep.contactAvatarKey ? await encryptSecret(ep.contactAvatarKey, passphrase) : undefined,
        backdropKey: ep.backdropKey ? await encryptSecret(ep.backdropKey, passphrase) : undefined,
      })))
    : undefined;
  // Professional persona — the canonical Pro key currently lives in its own
  // encrypted row (saveProPersonaEncrypted), but the type allows a privateKey
  // here and several callbacks spread `professionalPersona` back through
  // saveIdentityEncrypted. Encrypt it like every other slot so a future path
  // that populates it can never write a cleartext key to IDB (security audit
  // 2026-06-15). Absent on legacy identities → stays undefined.
  const encryptedProfessional = identity.professionalPersona
    ? {
        ...identity.professionalPersona,
        privateKey: identity.professionalPersona.privateKey
          ? await encryptSecret(identity.professionalPersona.privateKey, passphrase)
          : '',
      }
    : undefined;

  const encryptedIdentity: SignetIdentity = {
    ...identity,
    naturalPerson: {
      ...identity.naturalPerson,
      privateKey: encryptedNpPrivateKey,
      avatarKey: encryptedNpAvatarKey,
      contactAvatarKey: encryptedNpContactAvatarKey,
      backdropKey: encryptedNpBackdropKey,
    },
    persona: {
      ...identity.persona,
      privateKey: encryptedPersonaPrivateKey,
      avatarKey: encryptedPersonaAvatarKey,
      contactAvatarKey: encryptedPersonaContactAvatarKey,
      backdropKey: encryptedPersonaBackdropKey,
    },
    extraPersonas: encryptedExtras,
    professionalPersona: encryptedProfessional,
    mnemonic: encryptedMnemonic,
    encrypted: true,
  };

  const db = await getDB();
  if (!guard) { await db.put('identity', encryptedIdentity); return; }
  const tx = db.transaction('identity', 'readwrite');
  try {
    const current = await tx.store.get(identity.id);
    if (JSON.stringify(current) !== JSON.stringify(guard.expectedStored)) throw new Error('Identity changed during recovery. Check the selection again.');
    guard.assertAuthorised();
    await tx.store.put(encryptedIdentity);
    await tx.done;
  } catch (error) {
    try { tx.abort(); } catch { /* already aborted or completed */ }
    await tx.done.catch(() => {});
    throw error;
  }
}

/**
 * Load an identity and decrypt private keys and mnemonic if they were stored encrypted.
 * Returns undefined if no identity exists for the given pubkey.
 * Throws if decryption fails (wrong passphrase).
 */
export async function loadIdentityDecrypted(pubkey: string, passphrase: string): Promise<SignetIdentity | undefined> {
  const db = await getDB();
  const stored: SignetIdentity | undefined = await db.get('identity', pubkey);
  if (!stored) return undefined;

  if (!stored.encrypted) {
    throw new Error('Identity record is not encrypted — possible data integrity issue');
  }

  // Decrypt, peeling off multiple encryption layers if the data was corrupted
  // by double-encryption (e.g. saving an already-encrypted identity).
  const HEX_KEY_RE = /^[0-9a-f]{64}$/;
  const MNEMONIC_RE = /^[a-z]+(?: [a-z]+){11,23}$/;
  async function decryptFully(value: string, isMnemonic = false): Promise<string> {
    if (!value) return '';
    let result = await decryptSecret(value, passphrase);
    // Keep decrypting while the result looks like another encrypted layer
    // (not yet a valid hex key or mnemonic words)
    let safety = 10;
    while (safety-- > 0) {
      const done = isMnemonic ? MNEMONIC_RE.test(result) : HEX_KEY_RE.test(result);
      if (done || !isEncrypted(result)) break;
      try {
        result = await decryptSecret(result, passphrase);
      } catch {
        break; // Not actually encrypted — isEncrypted was a false positive
      }
    }
    return result;
  }

  const npPrivateKey = stored.naturalPerson.privateKey
    ? await decryptFully(stored.naturalPerson.privateKey)
    : '';
  const personaPrivateKey = stored.persona.privateKey
    ? await decryptFully(stored.persona.privateKey)
    : '';
  const mnemonic = stored.mnemonic
    ? await decryptFully(stored.mnemonic, true)
    : '';
  // Per-persona avatar keys — 64-char hex like privateKey, so decryptFully's
  // HEX_KEY_RE termination works without changes. Undefined when no avatar
  // is set; decrypted to the original hex when present.
  const npAvatarKey = stored.naturalPerson.avatarKey
    ? await decryptFully(stored.naturalPerson.avatarKey)
    : undefined;
  const personaAvatarKey = stored.persona.avatarKey
    ? await decryptFully(stored.persona.avatarKey)
    : undefined;
  // Contact-share avatar keys — 64-char hex like avatarKey, so decryptFully's
  // HEX_KEY_RE termination works unchanged.
  const npContactAvatarKey = stored.naturalPerson.contactAvatarKey
    ? await decryptFully(stored.naturalPerson.contactAvatarKey)
    : undefined;
  const personaContactAvatarKey = stored.persona.contactAvatarKey
    ? await decryptFully(stored.persona.contactAvatarKey)
    : undefined;
  // Guardian-set backdrop keys — 64-char hex like avatarKey.
  const npBackdropKey = stored.naturalPerson.backdropKey
    ? await decryptFully(stored.naturalPerson.backdropKey)
    : undefined;
  const personaBackdropKey = stored.persona.backdropKey
    ? await decryptFully(stored.persona.backdropKey)
    : undefined;
  const decryptedExtras = stored.extraPersonas
    ? await Promise.all(stored.extraPersonas.map(async (ep: ExtraPersona) => ({
        ...ep,
        privateKey: ep.privateKey ? await decryptFully(ep.privateKey) : '',
        avatarKey: ep.avatarKey ? await decryptFully(ep.avatarKey) : undefined,
        contactAvatarKey: ep.contactAvatarKey ? await decryptFully(ep.contactAvatarKey) : undefined,
        backdropKey: ep.backdropKey ? await decryptFully(ep.backdropKey) : undefined,
      })))
    : undefined;
  // Professional persona — symmetric with the encrypt path above. Decrypt the
  // private key when present so a round-tripped identity carries usable key
  // material, not ciphertext (security audit 2026-06-15).
  const decryptedProfessional = stored.professionalPersona
    ? {
        ...stored.professionalPersona,
        privateKey: stored.professionalPersona.privateKey
          ? await decryptFully(stored.professionalPersona.privateKey)
          : '',
      }
    : undefined;

  return {
    ...stored,
    naturalPerson: {
      ...stored.naturalPerson,
      privateKey: npPrivateKey,
      avatarKey: npAvatarKey,
      contactAvatarKey: npContactAvatarKey,
      backdropKey: npBackdropKey,
    },
    persona: {
      ...stored.persona,
      privateKey: personaPrivateKey,
      avatarKey: personaAvatarKey,
      contactAvatarKey: personaContactAvatarKey,
      backdropKey: personaBackdropKey,
    },
    extraPersonas: decryptedExtras,
    professionalPersona: decryptedProfessional,
    mnemonic,
    encrypted: false,
  };
}

export async function deleteIdentityRecord(pubkey: string): Promise<void> {
  const db = await getDB();
  await db.delete('identity', pubkey);
}

/**
 * Remove any identity records that were stored without encryption.
 * Protects against orphaned plaintext records from interrupted setup flows.
 */
export async function cleanupUnencryptedIdentities(): Promise<number> {
  const db = await getDB();
  const all = await db.getAll('identity');
  let removed = 0;
  for (const identity of all) {
    if (identity.id === BUNKER_SECRET_KEY) continue;
    if (identity.id === PRO_PERSONA_KEY) continue;
    if (identity.id === HEARTWOOD_OPERATOR_KEY) continue;
    if (identity.id === EXTRA_HEARTWOOD_OPERATORS_KEY) continue;
    if (identity.id === HEARTWOOD_HANDOFFS_KEY) continue;
    if (identity.id === HEARTWOOD_SIGNIN_LINKS_KEY) continue;
    if (identity.id === UPLOADER_SECRET_KEY) continue;
    if (identity.id === HEARTWOOD_VAULT_PUBKEYS_KEY) continue;
    if (identity.id === KEEPS_KEY) continue;
    if (identity.id === KEEP_LOOKUPS_KEY) continue;
    if (typeof identity.id === 'string' && identity.id.startsWith(DEPENDANT_PREFIX)) continue;
    if (typeof identity.id === 'string' && identity.id.startsWith(CHILD_RULES_CACHE_PREFIX)) continue;
    if (typeof identity.id === 'string' && identity.id.startsWith(CHILD_DIRECT_ROW_PREFIX)) continue;
    if (!identity.encrypted) {
      await db.delete('identity', identity.id);
      removed++;
    }
  }
  return removed;
}

// --- Contacts ---

export async function getContacts(ownerPubkey: string, encryptionKey?: string): Promise<Contact[]> {
  const db = await getDB();
  const members = await db.getAllFromIndex('contacts', 'ownerPubkey', ownerPubkey);
  if (!encryptionKey) return members;
  return Promise.all(members.map(async (m) => {
    if (!m.sharedSecret) return m;
    try {
      return { ...m, sharedSecret: await decryptSecret(m.sharedSecret, encryptionKey) };
    } catch {
      return m; // fallback for pre-encryption records
    }
  }));
}

export async function getContact(pubkey: string, encryptionKey?: string): Promise<Contact | undefined> {
  const db = await getDB();
  const m = await db.get('contacts', pubkey);
  if (!m || !encryptionKey || !m.sharedSecret) return m;
  try {
    return { ...m, sharedSecret: await decryptSecret(m.sharedSecret, encryptionKey) };
  } catch {
    return m; // fallback for pre-encryption records
  }
}

/**
 * M2 (2026-07-02 audit): `encryptionKey` is required whenever `contact.sharedSecret`
 * is set — an ECDH shared secret must never be persisted unencrypted.
 * Contacts with no `sharedSecret` (public-only rolodex entries) have
 * nothing sensitive to protect and may still be saved without a key
 * (e.g. `useBadgeRefresh`'s cache-passthrough re-save).
 */
export async function saveContact(contact: Contact, encryptionKey?: string): Promise<void> {
  if (!encryptionKey && contact.sharedSecret) {
    throw new Error('Encryption key required to save a contact with a shared secret');
  }
  const toStore = encryptionKey && contact.sharedSecret
    ? { ...contact, sharedSecret: await encryptSecret(contact.sharedSecret, encryptionKey) }
    : contact;
  const db = await getDB();
  const tx = db.transaction(['contacts', 'privateVaultState'], 'readwrite');
  if (!await tx.objectStore('privateVaultState').get(`independence:slot:${contact.ownerPubkey}`)) {
    await tx.objectStore('contacts').put(toStore);
  }
  await tx.done;
}

export async function deleteContact(pubkey: string): Promise<void> {
  const db = await getDB();
  await db.delete('contacts', pubkey);
}

// --- Ken (one-way recognised public keys, kindred) ---
// Stored in the clear: a KenEntry carries no secret material (public key +
// provenance + optional local annotations). Scoped per persona via ownerPubkey.

export async function getKens(ownerPubkey: string): Promise<KenEntry[]> {
  const db = await getDB();
  return db.getAllFromIndex('ken', 'ownerPubkey', ownerPubkey);
}

export async function getKen(pubkey: string): Promise<KenEntry | undefined> {
  const db = await getDB();
  return db.get('ken', pubkey);
}

export async function saveKen(ken: KenEntry): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['ken', 'privateVaultState'], 'readwrite');
  if (!await tx.objectStore('privateVaultState').get(`independence:slot:${ken.ownerPubkey}`)) {
    await tx.objectStore('ken').put(ken);
  }
  await tx.done;
}

export async function deleteKen(pubkey: string): Promise<void> {
  const db = await getDB();
  await db.delete('ken', pubkey);
}

// --- Contacts v2 (db v23) ---
// Routing fields stay in clear because the reducer must sort and address rows
// without unlocking; everything else — names, notes, shared secrets, phone
// numbers, block reasons — rides in `encryptedData`, the same split
// `documents` and `credentials` use.

interface EncryptedRow {
  encrypted?: boolean;
  encryptedData?: string;
  [key: string]: unknown;
}

export async function saveContactOperationV2(op: ContactOperation, encryptionKey: string): Promise<void> {
  if (!encryptionKey) throw new Error('Encryption key required to save a contact operation');
  // R-10: an operation the reducer would drop is not "saved" in any useful
  // sense — `listContactOperationsV2` filters it out again on the way back,
  // so the row is invisible work and, in a test, a silently empty directory
  // that every assertion then passes against.
  if (!validateOperation(op)) throw new Error('contacts: refusing to save an invalid operation');
  const { operationId, directoryId, contactId, logicalClock, createdAt, ...sensitive } = op;
  const encryptedData = await encryptSecret(JSON.stringify(sensitive), encryptionKey);
  const db = await getDB();
  const tx = db.transaction(['contactOpsV2', 'privateVaultState'], 'readwrite');
  if (await tx.objectStore('privateVaultState').get(`independence:closed:${directoryId}`)) {
    tx.abort(); await tx.done.catch(() => {});
    throw new Error('This contact directory was transferred and is read-only.');
  }
  await tx.objectStore('contactOpsV2').put({ operationId, directoryId, contactId, logicalClock, createdAt, encrypted: true, encryptedData });
  await tx.done;
}

/**
 * Save many operations under ONE PBKDF2 derivation instead of N (I2 perf
 * fix) — `saveContactOperationV2` above still derives fresh per call, for
 * the many one-at-a-time UI mutation call sites; this is for the sync rail,
 * which can be merging dozens of remote operations from a single fetch.
 * Rows land in the SAME per-row format (`encryptSecretsBatch` shares only
 * the salt, not the IV), so a batch-written row is byte-for-byte as
 * individually decryptable as a singly-written one, and reading a store that
 * mixes both back works unchanged.
 */
export async function saveContactOperationsV2(ops: ContactOperation[], encryptionKey: string): Promise<void> {
  if (ops.length === 0) return;
  if (!encryptionKey) throw new Error('Encryption key required to save a contact operation');
  // All or nothing: the batch is built from one logical change, and half of it
  // is worse than none of it.
  if (!ops.every((op) => validateOperation(op))) {
    throw new Error('contacts: refusing to save an invalid operation');
  }
  const sensitivePayloads = ops.map((op) => {
    const { operationId, directoryId, contactId, logicalClock, createdAt, ...sensitive } = op;
    return JSON.stringify(sensitive);
  });
  const encryptedDataList = await (encryptsAhead(encryptionKey) ? encryptSecretsBatchAhead : encryptSecretsBatch)(sensitivePayloads, encryptionKey);
  const db = await getDB();
  const tx = db.transaction(['contactOpsV2', 'privateVaultState'], 'readwrite');
  for (const directoryId of new Set(ops.map(op => op.directoryId))) {
    if (await tx.objectStore('privateVaultState').get(`independence:closed:${directoryId}`)) {
      tx.abort(); await tx.done.catch(() => {});
      throw new Error('This contact directory was transferred and is read-only.');
    }
  }
  for (let i = 0; i < ops.length; i += 1) {
    const { operationId, directoryId, contactId, logicalClock, createdAt } = ops[i];
    await tx.objectStore('contactOpsV2').put({ operationId, directoryId, contactId, logicalClock, createdAt, encrypted: true, encryptedData: encryptedDataList[i] });
  }
  await tx.done;
}

const contactOpsSnapshotStore = { get: getSyncCacheEntry, put: putSyncCacheEntry };

/**
 * Each row's plaintext, exactly as `decryptSecretsBatch` returns it, with the
 * rows a persisted snapshot already holds taken from it (contact-ops-snapshot.ts)
 * and only the rest decrypted, in one batch call. The snapshot is used only
 * while the app is unlocked with this key (`encryptsAhead`: switched on at
 * unlock, off at lock and purge), so a read running after lock neither uses
 * nor refills it. Any snapshot failure is a miss: the full decrypt, as before.
 */
async function decryptOperationPlaintexts(rows: EncryptedRow[], encryptionKey: string): Promise<(string | null)[]> {
  const live = () => encryptsAhead(encryptionKey);
  if (!live() || rows.length === 0) return decryptSecretsBatch(rows.map((row) => String(row.encryptedData)), encryptionKey);
  // A row whose clear fields will not serialise skips the snapshot: the full decrypt, as before.
  let digests: string[];
  try { digests = rows.map(contactOpRowDigest); } catch { return decryptSecretsBatch(rows.map((row) => String(row.encryptedData)), encryptionKey); }
  const directories = [...new Set(rows.map((row) => String(row.directoryId)))];
  const snapshots = new Map(await Promise.all(directories.map(async (directoryId) =>
    [directoryId, await readContactOpsSnapshot(directoryId, encryptionKey, contactOpsSnapshotStore, live)] as const)));
  const plaintexts: (string | null)[] = rows.map((row, i) => snapshots.get(String(row.directoryId))?.get(digests[i]) ?? null);
  const misses = plaintexts.flatMap((plaintext, i) => (plaintext === null ? [i] : []));
  const decrypted = await decryptSecretsBatch(misses.map((i) => String(rows[i].encryptedData)), encryptionKey);
  misses.forEach((i, j) => { plaintexts[i] = decrypted[j]; });
  // Refresh a directory's snapshot when it gained a row or holds one no longer
  // stored. Not awaited: the write queues behind other Web Crypto work, and
  // the caller has its answer already.
  for (const directoryId of directories) {
    const entries = new Map<string, string>();
    rows.forEach((row, i) => { const plaintext = plaintexts[i]; if (String(row.directoryId) === directoryId && plaintext !== null) entries.set(digests[i], plaintext); });
    const held = snapshots.get(directoryId)!;
    if (entries.size === held.size && [...entries.keys()].every((digest) => held.has(digest))) continue;
    void writeContactOpsSnapshot(directoryId, encryptionKey, entries, contactOpsSnapshotStore, live);
  }
  return plaintexts;
}

/**
 * Decrypt, validate and reassemble a batch of operation rows, sharing one
 * derived key per distinct salt across the whole batch (I2 perf fix) rather
 * than one derivation per row. A row that fails to decrypt, parse or
 * validate is DROPPED — never thrown out of a load.
 */
async function decryptOperationRows(rows: EncryptedRow[], encryptionKey: string): Promise<ContactOperation[]> {
  const plaintexts = await decryptOperationPlaintexts(rows, encryptionKey);
  const out: ContactOperation[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    const plaintext = plaintexts[i];
    if (plaintext === null) continue;
    try {
      const plain = JSON.parse(plaintext) as Record<string, unknown>;
      const row = rows[i];
      // Body FIRST, clear routing fields LAST: the routing fields are what the
      // index and the reducer address this row by, so a tampered `encryptedData`
      // carrying its own `operationId`/`directoryId`/`logicalClock` must not be
      // able to overwrite them and have the row answer for a different one.
      const candidate = {
        ...plain,
        operationId: row.operationId,
        directoryId: row.directoryId,
        contactId: row.contactId,
        logicalClock: row.logicalClock,
        createdAt: row.createdAt,
      };
      if (validateOperation(candidate)) out.push(candidate);
    } catch {
      // Unreadable row: skip it, same as a failed decrypt.
    }
  }
  return out;
}

export async function listContactOperationsV2(directoryId: string, encryptionKey: string): Promise<ContactOperation[]> {
  const db = await getDB();
  const rows = await db.getAllFromIndex('contactOpsV2', 'directoryId', directoryId) as EncryptedRow[];
  return decryptOperationRows(rows, encryptionKey);
}

/**
 * The last decrypt of each directory's operation log, reused only while the
 * stored rows (ids and ciphertexts) are byte-for-byte the ones it came from.
 * Decrypting costs a PBKDF2 derivation per distinct salt, and singly-written
 * operations each have their own, so a policy check that re-read the log paid
 * seconds every time. Any added, removed or rewritten row is a miss. Held for
 * one unlock: cleared on lock and on purge, bound to a digest of the key.
 */
let contactOperationsCache = new Map<string, { keyId: string; fingerprint: string; ops: ContactOperation[] }>();
/** Bumped by every forget, so a decrypt still running at lock cannot refill it. */
let contactOperationsCacheGeneration = 0;
/** A decrypt of the same rows already running (the handshake's warm-up), which a
 * concurrent read joins instead of walking the log a second time. */
let contactOperationsInFlight = new Map<string, { keyId: string; fingerprint: string; generation: number; ops: Promise<ContactOperation[]> }>();
export function forgetContactOperationsCache() { contactOperationsCache = new Map(); contactOperationsInFlight = new Map(); contactOperationsCacheGeneration++; }
export async function listContactOperationsV2Cached(directoryId: string, encryptionKey: string): Promise<ContactOperation[]> {
  const generation = contactOperationsCacheGeneration;
  const db = await getDB();
  const rows = await db.getAllFromIndex('contactOpsV2', 'directoryId', directoryId) as EncryptedRow[];
  const text = new TextEncoder();
  // Every field the decrypt takes from the row, in clear or not.
  const fingerprint = bytesToHex(sha256(text.encode(rows.map(row => JSON.stringify([row.operationId, row.directoryId, row.contactId,
    row.logicalClock, row.createdAt, row.encryptedData])).sort().join('\n'))));
  const keyId = bytesToHex(sha256(text.encode(`signet:contact-ops-cache:${encryptionKey}`)));
  const hit = contactOperationsCache.get(directoryId);
  if (hit && hit.keyId === keyId && hit.fingerprint === fingerprint) return structuredClone(hit.ops);
  const running = contactOperationsInFlight.get(directoryId);
  if (running && running.keyId === keyId && running.fingerprint === fingerprint && running.generation === generation) {
    return structuredClone(await running.ops);
  }
  const entry = { keyId, fingerprint, generation, ops: decryptOperationRows(rows, encryptionKey) };
  contactOperationsInFlight.set(directoryId, entry);
  try {
    // Every caller, the first included, gets its own copy of the shared result.
    const ops = await entry.ops;
    if (generation === contactOperationsCacheGeneration) contactOperationsCache.set(directoryId, { keyId, fingerprint, ops: structuredClone(ops) });
    return structuredClone(ops);
  } finally {
    if (contactOperationsInFlight.get(directoryId) === entry) contactOperationsInFlight.delete(directoryId);
  }
}

export async function listAllContactOperationsV2(encryptionKey: string): Promise<ContactOperation[]> {
  const db = await getDB();
  const rows = await db.getAll('contactOpsV2') as EncryptedRow[];
  return decryptOperationRows(rows, encryptionKey);
}

export async function saveContactRecordV2(record: ContactRecord, encryptionKey: string): Promise<void> {
  if (!encryptionKey) throw new Error('Encryption key required to save a contact record');
  const { directoryId, contactId, createdAt, updatedAt, ...sensitive } = record;
  const encryptedData = await encryptSecret(JSON.stringify(sensitive), encryptionKey);
  const db = await getDB();
  const tx = db.transaction(['contactRecordsV2', 'privateVaultState'], 'readwrite');
  if (!await tx.objectStore('privateVaultState').get(`independence:closed:${directoryId}`)) {
    await tx.objectStore('contactRecordsV2').put({ directoryId, contactId, createdAt, updatedAt, encrypted: true, encryptedData });
  }
  await tx.done;
}

export async function listContactRecordsV2(directoryId: string, encryptionKey: string): Promise<ContactRecord[]> {
  const db = await getDB();
  const rows = await db.getAllFromIndex('contactRecordsV2', 'directoryId', directoryId) as EncryptedRow[];
  return decryptContactRecordRows(rows, encryptionKey);
}

async function decryptContactRecordRows(rows: EncryptedRow[], encryptionKey: string): Promise<ContactRecord[]> {
  // I2 perf: batched so a store where several rows share a salt (any rows
  // written via a batch save elsewhere) costs one derivation per distinct
  // salt to read, not one per row.
  const plaintexts = await decryptSecretsBatch(rows.map((row) => String(row.encryptedData)), encryptionKey);
  const out: ContactRecord[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    const plaintext = plaintexts[i];
    if (plaintext === null) continue;
    try {
      const sensitive = JSON.parse(plaintext) as Record<string, unknown>;
      const row = rows[i];
      // Body first, clear routing fields last — see decryptOperationRows.
      const candidate = {
        ...sensitive,
        directoryId: String(row.directoryId),
        contactId: String(row.contactId),
        createdAt: Number(row.createdAt),
        updatedAt: Number(row.updatedAt),
      };
      if (validateRecord(candidate)) out.push(candidate);
    } catch {
      // Unreadable row: skip it. The operation log is the source of truth and
      // a re-reduce rebuilds this view.
    }
  }
  return out;
}

export async function deleteContactRecordV2(directoryId: string, contactId: string): Promise<void> {
  const db = await getDB();
  await db.delete('contactRecordsV2', [directoryId, contactId]);
}

/** `sourceKey` values (`contact:<pubkey>` / `ken:<pubkey>`) already lifted into v2. */
export async function listContactImportSources(): Promise<string[]> {
  const db = await getDB();
  const rows = await db.getAll('contactImportSources') as { sourceKey?: unknown }[];
  // Filter on the RAW value, not on the string 'undefined' — a legitimate key
  // is a string, and comparing after String() both keeps junk (numbers, null)
  // and would drop a real key that happened to spell 'undefined'.
  return rows.filter(r => typeof r.sourceKey === 'string' && r.sourceKey.length > 0).map(r => r.sourceKey as string);
}

export async function markContactImportSources(sourceKeys: string[], importedAt: number): Promise<void> {
  if (sourceKeys.length === 0) return;
  const db = await getDB();
  const tx = db.transaction('contactImportSources', 'readwrite');
  for (const sourceKey of sourceKeys) {
    await tx.store.put({ sourceKey, importedAt });
  }
  await tx.done;
}

/** Every legacy contact row, across every owner slot — the import's input, not a UI read path. */
export async function getAllContacts(encryptionKey?: string): Promise<Contact[]> {
  const db = await getDB();
  const rows = await db.getAll('contacts') as Contact[];
  if (!encryptionKey) return rows;
  return Promise.all(rows.map(async (row) => {
    if (!row.sharedSecret) return row;
    try {
      return { ...row, sharedSecret: await decryptSecret(row.sharedSecret, encryptionKey) };
    } catch {
      // Undecryptable: drop the field rather than hand the CIPHERTEXT back as
      // if it were the secret — an import would then store it as direct
      // evidence and it would read as a verified shared secret forever.
      const { sharedSecret: _unreadable, ...withoutSecret } = row;
      return withoutSecret as Contact;
    }
  }));
}

/** Every legacy ken row, across every owner slot. Kens hold no secret material. */
export async function getAllKens(): Promise<KenEntry[]> {
  const db = await getDB();
  return db.getAll('ken') as Promise<KenEntry[]>;
}

// --- Companion grants (companion data rail, db v20) ---
// One row per companion app, keyed by the app's device pubkey. No secret
// material — the rail privkey is re-derived on demand. Named
// `saveCompanionGrant` / `companionGrants` (not `saveGrant` / `grants`) to
// avoid colliding with the pre-existing per-(dependantId, scope, origin)
// RememberedGrant sign-policy store below.

export async function getCompanionGrant(appPubkey: string): Promise<CompanionGrant | undefined> {
  const db = await getDB();
  return db.get('companionGrants', appPubkey);
}

export async function listCompanionGrants(): Promise<CompanionGrant[]> {
  const db = await getDB();
  return db.getAll('companionGrants');
}

/** Rejects a NEW grant (unseen appPubkey) once COMPANION_GRANT_CAP is reached; updating an existing grant is always allowed. */
export async function saveCompanionGrant(grant: CompanionGrant): Promise<void> {
  const db = await getDB();
  const existing = await db.get('companionGrants', grant.appPubkey);
  if (!existing) {
    const count = await db.count('companionGrants');
    if (count >= COMPANION_GRANT_CAP) {
      throw new Error('companion grant cap reached');
    }
  }
  await db.put('companionGrants', grant);
}

export async function deleteCompanionGrant(appPubkey: string): Promise<void> {
  const db = await getDB();
  await db.delete('companionGrants', appPubkey);
}

// --- Contacts v2 app grants (db v24) ---
// Routing-clear: grantId, directoryId, appPubkey, createdAt. Everything else —
// including railPrivateKey — lives inside `encryptedData`.

type StoredContactGrantV2 = {
  grantId: string; directoryId: string; appPubkey: string; createdAt: number;
  encrypted: true; encryptedData: string;
};

/**
 * R-22: ONE serial queue for every write to `contactGrantsV2`.
 *
 * Three hooks read-modify-write the same row — `useContactProposals`
 * (`seenOperationIds`/`appLabels`), `useContactProjections`
 * (`lastProjectionHash`/`lastProjectionAt`/`lastPublishState`) and
 * `useContactGrantsRail` (the merge, and `revokedAt`) — plus App's own
 * revoke/forget. `saveContactGrantV2` is a whole-row overwrite with no
 * compare-and-swap, so any two of them in flight lose an update: a rail
 * private key or a replay window, silently. Every grant write in this module
 * therefore runs through this single chain, so a read→mutate→write sequence
 * cannot be interleaved with another writer's.
 *
 * MODULE scope, not per-caller: the hazard is two DIFFERENT callers racing,
 * which a per-caller queue cannot see. It is deliberately one queue for the
 * whole store rather than one per `grantId` — grant writes are rare (a
 * proposal batch, a projection publish, a merge) and a single chain is the
 * only shape that also serialises `saveContactGrantV2`'s cap check against a
 * concurrent insert.
 *
 * NOT re-entrant (see `contacts-v2-queue.ts`): nothing run inside a queued
 * task may call back into another queued grant function, or the chain
 * deadlocks. `listContactGrantsV2` and `getContactGrantV2` are reads and are
 * deliberately NOT queued, which is what lets the cap check below run inside
 * a queued task.
 *
 * COST MODEL, stated plainly because serialising anything that does PBKDF2 is
 * a real decision, not a free one:
 *
 * - One `updateContactGrantV2` = TWO 600k-iteration PBKDF2 derivations (the
 *   decrypt of the current row, then the encrypt of the next), so roughly
 *   tenths of a second on a phone. Serialised, N concurrent updates cost N
 *   times that end to end rather than overlapping.
 * - One `saveContactGrantV2` for a NEW grant additionally decrypts EVERY grant
 *   row, because the R-13 cap counts ACTIVE grants and `revokedAt` lives
 *   inside the ciphertext. At the cap that is up to `CONTACT_GRANT_V2_CAP`
 *   extra derivations — bounded, and once per approval.
 * - Updating an existing grant skips that scan entirely (the `existing` check
 *   is on the cleartext key path), so the common write is the two-derivation
 *   case.
 *
 * Accepted because grant writes are RARE and never on an interactive path: a
 * proposal batch arriving, a projection publish settling, a rail merge after a
 * fetch, an approval or a revocation. None of them is a keystroke, none of
 * them blocks a render, and the alternative — unserialised whole-row
 * overwrites — loses rail private keys, which is not a performance problem but
 * a data-loss one. If this ever does become hot, the fix is a per-`grantId`
 * queue plus a separate cap-check lock, not dropping the serialisation.
 */
const grantWriteQueue = createSerialQueue();

/**
 * The `saveContactGrantV2` cap refusal, as a TYPED error rather than a message
 * to regex (fix round 1, minor 3). `useContactGrantsRail` counts this outcome
 * into its `skippedRemote` total, and matching on prose meant a future
 * reword would silently drop the count to zero instead of failing a test.
 */
export const GRANT_CAP_REACHED = 'GRANT_CAP_REACHED';

export class ContactGrantCapError extends Error {
  readonly code = GRANT_CAP_REACHED;
  constructor() {
    super('contact grant cap reached');
    this.name = 'ContactGrantCapError';
  }
}

/** True for the cap refusal above, however it crossed a module boundary. */
export function isGrantCapError(err: unknown): boolean {
  return typeof err === 'object' && err !== null
    && (err as { code?: unknown }).code === GRANT_CAP_REACHED;
}

/** Encrypt and put one grant row. Callers must already hold the queue. */
async function writeContactGrantRow(grant: AppGrantV2, encryptionKey: string): Promise<void> {
  const db = await getDB();
  const { grantId, directoryId, appPubkey, createdAt, ...sensitive } = grant;
  const encryptedData = await encryptSecret(JSON.stringify(sensitive), encryptionKey);
  const row: StoredContactGrantV2 = { grantId, directoryId, appPubkey, createdAt, encrypted: true, encryptedData };
  const tx = db.transaction(['contactGrantsV2', 'privateVaultState'], 'readwrite');
  if (!await tx.objectStore('privateVaultState').get(`independence:closed:${directoryId}`)) {
    await tx.objectStore('contactGrantsV2').put(row);
  }
  await tx.done;
}

export async function saveContactGrantV2(grant: AppGrantV2, encryptionKey: string): Promise<void> {
  if (!encryptionKey) throw new Error('Encryption key required to save a contact grant');
  return grantWriteQueue.run(async () => {
    const db = await getDB();
    const existing = await db.get('contactGrantsV2', grant.grantId);
    if (!existing) {
      // R-13: ACTIVE grants only. Counting rows would let ten revocations
      // permanently exhaust the cap, so the count decrypts to check `revokedAt`
      // — only on the new-grant path, which happens once per approval.
      const active = (await listContactGrantsV2(encryptionKey)).filter((g) => !g.revokedAt);
      if (active.length >= CONTACT_GRANT_V2_CAP) throw new ContactGrantCapError();
    }
    await writeContactGrantRow(grant, encryptionKey);
  });
}

/**
 * R-22: read-modify-write ONE grant row atomically with respect to every
 * other grant write in this module.
 *
 * `mutate` is handed the freshly decrypted row and returns the row to write,
 * or `null` to write nothing. Each caller mutates only ITS OWN fields and
 * spreads the rest from `current`, so two callers touching different fields
 * of the same row both survive.
 *
 * `mutate` MUST be synchronous and side-effect-free with respect to this
 * module: the queue is not re-entrant, so a `mutate` that awaited anything —
 * or called back into `saveContactGrantV2` / `updateContactGrantV2` /
 * `deleteContactGrantV2` — would deadlock the chain for the rest of the
 * session. An async `mutate` is rejected outright rather than silently
 * writing a `Promise` object into the store.
 *
 * Returns the row as written, the unchanged current row when `mutate`
 * returned `null`, or `null` when there is no such row (no write, never a
 * throw). A throwing `mutate` propagates to the caller; the queue keeps
 * draining.
 *
 * The KEY IS PINNED (fix round 1, minor 2): whatever `mutate` returns is
 * written under the `grantId` that was read, never under one the mutate
 * supplied. `grantId` is this store's `keyPath`, so a mutate that changed it —
 * by spreading a stale record over `current`, or simply by getting the field
 * wrong — would not rename the row, it would FORK it: a second row appears
 * under the new id while the original stays untouched at the old one, leaving
 * two grants claiming the same app with two different rail keys and no way to
 * tell which the app is actually reading. Pinning turns that class of bug into
 * a silently-ignored field rather than a duplicated grant.
 */
export async function updateContactGrantV2(
  grantId: string,
  encryptionKey: string,
  mutate: (current: AppGrantV2) => AppGrantV2 | null,
): Promise<AppGrantV2 | null> {
  if (!encryptionKey) throw new Error('Encryption key required to update a contact grant');
  return grantWriteQueue.run(async () => {
    const db = await getDB();
    const current = await decryptContactGrantV2(await db.get('contactGrantsV2', grantId), encryptionKey);
    if (!current) return null;
    const next = mutate(current);
    if (next === null || next === undefined) return current;
    if (typeof (next as { then?: unknown }).then === 'function') {
      throw new Error('updateContactGrantV2 mutate must be synchronous — the grant write queue is not re-entrant');
    }
    const pinned: AppGrantV2 = { ...next, grantId: current.grantId };
    await writeContactGrantRow(pinned, encryptionKey);
    return pinned;
  });
}

/**
 * Lift/validate a decrypted grant's `appLabels` (R-17 fix round 1, M1).
 *
 * `AppGrantV2.appLabels` moved from `Record<string, string>` to
 * `Record<string, { label, updatedAt }>` under R-17. A row written before
 * that change (or a corrupt/hostile one) may still carry a bare string, or
 * an object missing/mistyping either field — such an entry is DROPPED, never
 * resurrected as `{ label: undefined, updatedAt: undefined }`, which would
 * let a stale-clock comparison downstream treat `undefined >= number` as
 * `false` and accept an app rename it should have rejected as a replay.
 *
 * The 16-entry cap (`MAX_APP_LABELS_PER_GRANT`) is enforced here too, not
 * just on the write path — a row written by an older or hostile build could
 * otherwise carry more than the cap and read back as if the write-side cap
 * had never applied. Entries beyond the cap are dropped in iteration order;
 * which entries survive is deliberately unspecified beyond "at most the
 * cap" — a row this malformed already lost its ordering guarantees.
 */
function liftAppLabels(raw: unknown): AppGrantV2['appLabels'] {
  if (typeof raw !== 'object' || raw === null) return {};
  const out: AppGrantV2['appLabels'] = {};
  for (const [scopedId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (Object.keys(out).length >= MAX_APP_LABELS_PER_GRANT) break;
    if (typeof value !== 'object' || value === null) continue; // pre-R17 bare string, or worse
    const label = (value as { label?: unknown }).label;
    const updatedAt = (value as { updatedAt?: unknown }).updatedAt;
    if (typeof label !== 'string') continue;
    if (typeof updatedAt !== 'number' || !Number.isInteger(updatedAt) || updatedAt < 0) continue;
    out[scopedId] = { label, updatedAt };
  }
  return out;
}

async function decryptContactGrantV2(row: unknown, encryptionKey: string): Promise<AppGrantV2 | undefined> {
  const r = row as StoredContactGrantV2 | undefined;
  if (!r || r.encrypted !== true) return undefined;
  try {
    const sensitive = JSON.parse(await decryptSecret(r.encryptedData, encryptionKey)) as Partial<AppGrantV2>;
    if (!Array.isArray(sensitive.capabilities) || typeof sensitive.railPrivateKey !== 'string') return undefined;
    return {
      grantId: r.grantId, directoryId: r.directoryId, appPubkey: r.appPubkey, createdAt: r.createdAt,
      updatedAt: typeof sensitive.updatedAt === 'number' ? sensitive.updatedAt : r.createdAt,
      ...(typeof sensitive.ownerIdentityPubkey === 'string' && /^[0-9a-f]{64}$/.test(sensitive.ownerIdentityPubkey)
        ? { ownerIdentityPubkey: sensitive.ownerIdentityPubkey } : {}),
      appName: typeof sensitive.appName === 'string' ? sensitive.appName : '',
      capabilities: sensitive.capabilities,
      railPubkey: typeof sensitive.railPubkey === 'string' ? sensitive.railPubkey : '',
      railPrivateKey: sensitive.railPrivateKey,
      relay: typeof sensitive.relay === 'string' ? sensitive.relay : '',
      maxStalenessSeconds: typeof sensitive.maxStalenessSeconds === 'number' ? sensitive.maxStalenessSeconds : 21600,
      revokedAt: sensitive.revokedAt,
      ...(typeof sensitive.autoAcceptInvites === 'boolean' ? { autoAcceptInvites: sensitive.autoAcceptInvites } : {}),
      lastProjectionHash: sensitive.lastProjectionHash,
      lastProjectionAt: sensitive.lastProjectionAt,
      lastPublishState: sensitive.lastPublishState,
      appLabels: liftAppLabels(sensitive.appLabels),
      seenOperationIds: Array.isArray(sensitive.seenOperationIds) ? sensitive.seenOperationIds : [],
    };
  } catch {
    // Wrong key or corrupt row: a missing grant, never a thrown load.
    return undefined;
  }
}

export async function getContactGrantV2(grantId: string, encryptionKey: string): Promise<AppGrantV2 | undefined> {
  const db = await getDB();
  return decryptContactGrantV2(await db.get('contactGrantsV2', grantId), encryptionKey);
}

export async function listContactGrantsV2(encryptionKey: string): Promise<AppGrantV2[]> {
  const db = await getDB();
  const rows = await db.getAll('contactGrantsV2');
  const decrypted = await Promise.all(rows.map((r) => decryptContactGrantV2(r, encryptionKey)));
  return decrypted.filter((g): g is AppGrantV2 => g !== undefined);
}

export async function listContactGrantsV2ForDirectory(directoryId: string, encryptionKey: string): Promise<AppGrantV2[]> {
  const db = await getDB();
  const rows = await db.getAllFromIndex('contactGrantsV2', 'by-directory', directoryId);
  const decrypted = await Promise.all(rows.map((r) => decryptContactGrantV2(r, encryptionKey)));
  return decrypted.filter((g): g is AppGrantV2 => g !== undefined);
}

/** R-22: forgetting a grant rides the same chain as every other grant write,
 *  so a delete can never land between another writer's read and its write. */
export async function deleteContactGrantV2(grantId: string): Promise<void> {
  return grantWriteQueue.run(async () => {
    const db = await getDB();
    await db.delete('contactGrantsV2', grantId);
  });
}

// --- Child rules (db v26) ---
// Routing-clear: id, dependantId, updatedAt. Everything else is encrypted.

type StoredChildRule = {
  id: string; dependantId: string; updatedAt: number;
  encrypted: true; encryptedData: string;
};

// A52: every row is PBKDF2-600k sealed, so decrypted rules are memoised per
// encryption key. An entry is valid only for the exact ciphertext it was read
// from (a write re-seals with a fresh salt, so any other writer invalidates it
// by construction); writes through this module update it directly.
let childRuleMemo: { key: string; byId: Map<string, { data: string; rule: ChildRule }> } | null = null;
function childRuleMemoFor(encryptionKey: string): Map<string, { data: string; rule: ChildRule }> {
  if (!childRuleMemo || childRuleMemo.key !== encryptionKey) childRuleMemo = { key: encryptionKey, byId: new Map() };
  return childRuleMemo.byId;
}
/** Drop the decrypted child-rule memo (on lock, and on purge). */
export function forgetChildRuleCache(): void {
  childRuleMemo = null;
}

export async function saveChildRule(rule: ChildRule, encryptionKey: string): Promise<void> {
  const db = await getDB();
  const { id, dependantId, updatedAt, ...sensitive } = rule;
  const dep = dependantId.toLowerCase();
  const encryptedData = await encryptSecret(JSON.stringify(sensitive), encryptionKey);
  const row: StoredChildRule = { id, dependantId: dep, updatedAt, encrypted: true, encryptedData };
  await db.put('childRules', row);
  const memo = childRuleMemoFor(encryptionKey);
  const decoded = decodeChildRule(row, sensitive);
  if (decoded) memo.set(id, { data: encryptedData, rule: decoded });
  else memo.delete(id);
}

function decodeChildRule(r: StoredChildRule, b: Partial<ChildRule>): ChildRule | undefined {
  if (typeof b.persona !== 'string' || typeof b.scope !== 'string' || typeof b.target !== 'string') return undefined;
  if (b.decision !== 'allow' && b.decision !== 'deny') return undefined;
  // Without its install binding a standing online-play rule allows nothing.
  const appPermission = b.appPermission === undefined ? null : parseAppPermission(b as Record<string, unknown>);
  return {
    id: r.id, dependantId: r.dependantId, updatedAt: r.updatedAt,
    ...(appPermission ? { appPermission } : {}),
    persona: b.persona, scope: b.scope, target: b.target as ChildRule['target'], decision: b.decision,
    createdAt: typeof b.createdAt === 'number' ? b.createdAt : r.updatedAt,
    ...(b.schedule ? { schedule: b.schedule } : {}),
    ...(typeof b.label === 'string' ? { label: b.label } : {}),
    ...(typeof b.expiresAt === 'number' ? { expiresAt: b.expiresAt } : {}),
    ...(typeof b.tombstonedAt === 'number' ? { tombstonedAt: b.tombstonedAt } : {}),
    ...(typeof b.lastUsedAt === 'number' ? { lastUsedAt: b.lastUsedAt } : {}),
  };
}

async function decryptChildRule(row: unknown, encryptionKey: string): Promise<ChildRule | undefined> {
  const r = row as StoredChildRule | undefined;
  if (!r || r.encrypted !== true || typeof r.encryptedData !== 'string') return undefined;
  const memo = childRuleMemoFor(encryptionKey);
  const hit = memo.get(r.id);
  if (hit && hit.data === r.encryptedData) return { ...hit.rule };
  try {
    const rule = decodeChildRule(r, JSON.parse(await decryptSecret(r.encryptedData, encryptionKey)) as Partial<ChildRule>);
    if (rule) memo.set(r.id, { data: r.encryptedData, rule });
    return rule ? { ...rule } : undefined;
  } catch {
    // Wrong key or corrupt row: a missing rule, never a thrown load.
    return undefined;
  }
}

/** Includes tombstoned rows (they propagate over sync). */
export async function listChildRules(dependantId: string, encryptionKey: string): Promise<ChildRule[]> {
  const db = await getDB();
  const rows = await db.getAllFromIndex('childRules', 'by-dependant', dependantId.toLowerCase());
  const rules = await Promise.all(rows.map(r => decryptChildRule(r, encryptionKey)));
  return rules.filter((r): r is ChildRule => r !== undefined);
}

export async function listAllChildRules(encryptionKey: string): Promise<ChildRule[]> {
  const db = await getDB();
  const rows = await db.getAll('childRules');
  const rules = await Promise.all(rows.map(r => decryptChildRule(r, encryptionKey)));
  return rules.filter((r): r is ChildRule => r !== undefined);
}

/** Soft-delete: keeps the row so the tombstone reaches other devices. */
export async function tombstoneChildRule(id: string, encryptionKey: string, nowMs: number): Promise<void> {
  const db = await getDB();
  const rule = await decryptChildRule(await db.get('childRules', id), encryptionKey);
  if (!rule) return;
  await saveChildRule({ ...rule, tombstonedAt: nowMs, updatedAt: nowMs }, encryptionKey);
}

// --- Sync decrypt cache (v21, family-bunker §11.1.10) ---
// One row per cross-device sync rail, keyed `${dTag}:${authorPubkey}`, holding the
// plaintext of the last relay event we decrypted — AES-256-GCM ciphertext
// only, never plaintext. `eventId` is the cache validity check: a relay
// event whose id still matches costs no `nip44_decrypt` round-trip to the
// signing device. Encrypt/decrypt lives in `sync-decrypt-cache.ts`.

export interface SyncCacheEntry {
  /** `${dTag}:${authorPubkey.toLowerCase()}` */
  id: string;
  /** Relay event id the cached plaintext came from. */
  eventId: string;
  /** That event's `created_at` (seconds) — diagnostics/eviction only. */
  createdAt: number;
  /** AES-GCM IV, base64. */
  iv: string;
  /** AES-GCM ciphertext (with tag), base64. */
  ciphertext: string;
  /** When this row was written (ms). */
  updatedAt: number;
}

export async function getSyncCacheEntry(id: string): Promise<SyncCacheEntry | undefined> {
  const db = await getDB();
  return db.get('syncCache', id);
}

export async function putSyncCacheEntry(entry: SyncCacheEntry): Promise<void> {
  const db = await getDB();
  await db.put('syncCache', entry);
}

/** Keep the `keep` most recently written rows whose id starts with `prefix`. */
export async function pruneSyncCacheEntries(prefix: string, keep: number): Promise<void> {
  const db = await getDB();
  const range = IDBKeyRange.bound(prefix, `${prefix}\uffff`);
  if (await db.count('syncCache', range) <= keep) return;
  const rows = (await db.getAll('syncCache', range)).sort((a, b) => a.updatedAt - b.updatedAt);
  const tx = db.transaction('syncCache', 'readwrite');
  await Promise.all([...rows.slice(0, rows.length - keep).map(row => tx.store.delete(row.id)), tx.done]);
}

export async function clearSyncCache(): Promise<void> {
  const db = await getDB();
  await db.clear('syncCache');
}

// --- Sync seen markers (v22) ---
// One row per cross-device sync rail, keyed by d-tag, recording the last relay
// record this device saw for that rail. Lets a rail tell "there's genuinely
// nothing on the relay yet" apart from "there used to be a record here and
// the relay can no longer produce it" — see `sync-seen.ts`.
//
// NOT encrypted at rest. An event id plus its timestamp is routing metadata
// of exactly the kind already stored in clear elsewhere in this DB (see the
// "At-rest routing-field metadata" note): it names a public
// relay event whose CONTENT is NIP-44 ciphertext either way, and reveals
// nothing beyond "this device synced rail X at time T" — which the presence
// of the rail's own encrypted cache row already implies. Encrypting it
// would also make the marker unreadable in exactly the situation it exists
// to describe (a rail fetching before the identity is decrypted).

export interface SyncSeenRecord {
  /** Storage key: sync-seen.ts encodes [authorPubkey, dTag] here.
   * Legacy rows contain a bare d-tag and remain available for safe migration. */
  dTag: string;
  /** Relay event id last seen for this rail. */
  eventId: string;
  /** That event's `created_at` (seconds). */
  createdAt: number;
  /**
   * Contacts v2 only: the checkpoint sequence that event carried. Lets
   * `nextCheckpointSeq` refuse to regress when a relay serves an older
   * checkpoint or one this device cannot read (R2). Additive and optional —
   * every existing row simply has no `seq`, so no DB version bump.
   */
  seq?: number;
}

export async function getSyncSeen(dTag: string): Promise<SyncSeenRecord | undefined> {
  const db = await getDB();
  return db.get('syncSeen', dTag);
}

export async function putSyncSeen(row: SyncSeenRecord): Promise<void> {
  const db = await getDB();
  await db.put('syncSeen', row);
}

// --- Contact avatars (recipient-side share keys) ---
// One row per contact pubkey holding the AES-256-GCM key that decrypts that
// contact's shared avatar blob. The shareKey is a decryption secret, so it's
// encrypted at rest with the unlock key (same pattern as private keys);
// pubkey + addedAt stay clear (routing fields). See 2026-06-04
// contact-card-name-avatar design §B2.

export interface ContactAvatarRecord {
  pubkey: string;
  shareKey: string;
  addedAt: number;
  /**
   * Where the sharer's contact card said the blob lives (design 2026-10-07 §1).
   * Used only when the sharer's kind-30078 pointer cannot be found on our
   * relays. Sealed with the key at rest, since it names the contact's server.
   */
  fallback?: { server: string; hash: string };
}

/** Save a recipient-side contact-share key. shareKey (and any fallback) encrypted at rest. */
export async function saveContactAvatar(rec: ContactAvatarRecord, encryptionKey: string): Promise<void> {
  const encrypt = encryptsAhead(encryptionKey) ? encryptSecretAhead : encryptSecret;
  const encrypted = await encrypt(rec.shareKey, encryptionKey);
  const { fallback, ...rest } = rec;
  const sealedFallback = fallback ? await encrypt(JSON.stringify({ server: fallback.server, hash: fallback.hash }), encryptionKey) : undefined;
  const db = await getDB();
  await db.put('contactAvatars', { ...rest, shareKey: encrypted, ...(sealedFallback ? { fallback: sealedFallback } : {}) });
}

/** Load + decrypt a contact-share key. Null if absent or wrong key. */
export async function getContactAvatar(pubkey: string, encryptionKey: string): Promise<ContactAvatarRecord | null> {
  const db = await getDB();
  const rec = await db.get('contactAvatars', pubkey);
  if (!rec) return null;
  try {
    const shareKey = await decryptSecret(rec.shareKey, encryptionKey);
    // A fallback that will not open or parse is dropped; the key still works.
    let fallback: ContactAvatarRecord['fallback'];
    const sealed = (rec as { fallback?: unknown }).fallback;
    if (typeof sealed === 'string') {
      try {
        const parsed = JSON.parse(await decryptSecret(sealed, encryptionKey)) as { server?: unknown; hash?: unknown };
        if (typeof parsed.server === 'string' && typeof parsed.hash === 'string') fallback = { server: parsed.server, hash: parsed.hash };
      } catch { /* keep the key without the fallback */ }
    }
    return { pubkey: rec.pubkey, addedAt: rec.addedAt, shareKey, ...(fallback ? { fallback } : {}) };
  } catch {
    return null;
  }
}

export async function deleteContactAvatar(pubkey: string): Promise<void> {
  const db = await getDB();
  await db.delete('contactAvatars', pubkey);
}

// --- Child Settings ---

export async function getChildSettings(childPubkey: string): Promise<ChildSettings | undefined> {
  const db = await getDB();
  return liftChildSettings(await db.get('child-settings', childPubkey) as ChildSettings | undefined);
}

export async function saveChildSettings(settings: ChildSettings): Promise<void> {
  const db = await getDB();
  await db.put('child-settings', settings);
}

export async function updateChildContactSettings(childPubkey: string, guardianPubkey: string,
  patch: Partial<Pick<ChildSettings, 'contactPolicy' | 'defaultChildCeiling'>>, legacyGuardianPubkeys: readonly string[] = []): Promise<ChildSettings> {
  const db = await getDB();
  const tx = db.transaction('child-settings', 'readwrite');
  const previous = liftChildSettings(await tx.store.get(childPubkey));
  if (previous && previous.guardianPubkey !== guardianPubkey && !legacyGuardianPubkeys.includes(previous.guardianPubkey)) throw new Error('Child contact settings belong to another guardian');
  const next: ChildSettings = { contactPolicy: 'kin-only', defaultChildCeiling: 'ken', ...previous,
    childPubkey, guardianPubkey, ...patch, contactPolicyConflicted: false,
    updatedAt: Math.max(Date.now(), (previous?.updatedAt ?? 0) + 1) };
  if (!portableChildContactSettings(next)) throw new Error('Invalid child contact settings');
  await tx.store.put(next); await tx.done;
  return next;
}

export async function restoreChildContactSettings(incoming: ChildSettings, legacyGuardianPubkeys: readonly string[] = []): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('child-settings', 'readwrite');
  let previous = liftChildSettings(await tx.store.get(incoming.childPubkey));
  if (previous && legacyGuardianPubkeys.includes(previous.guardianPubkey)) previous = { ...previous, guardianPubkey: incoming.guardianPubkey };
  const next = mergeChildContactSettings(previous, incoming);
  await tx.store.put(next); await tx.done;
}

/** Explicit guardian consent under the approved-contacts policy. */
export async function approveChildContact(childPubkey: string, guardianPubkey: string, peer: string): Promise<ChildSettings> {
  if (![childPubkey, guardianPubkey, peer].every(value => /^[0-9a-f]{64}$/.test(value))) throw new Error('Invalid contact approval');
  const db = await getDB();
  const tx = db.transaction('child-settings', 'readwrite');
  const settings = liftChildSettings(await tx.store.get(childPubkey));
  if (!settings || settings.guardianPubkey !== guardianPubkey || settings.contactPolicy !== 'approved' || settings.contactPolicyConflicted) {
    await tx.done;
    throw new Error('The contact approval policy changed');
  }
  const approvedContacts = [...new Set([...(settings.approvedContacts ?? []), peer])];
  if (approvedContacts.length > 500) { await tx.done; throw new Error('The approved contacts list is full'); }
  const next = { ...settings, approvedContacts, updatedAt: Math.max(Date.now(), (settings.updatedAt ?? 0) + 1) };
  await tx.store.put(next); await tx.done;
  return next;
}

// --- Preferences ---

/**
 * `bunkerUri` (when present) carries a reusable `bunker://...&secret=...`
 * NIP-46 reauth secret and is stored ENCRYPTED at rest (M1, 2026-07-02
 * audit) — see `savePreferences`. Pass `encryptionKey` to get back a
 * usable plaintext URI; without it, `bunkerUri` is returned as whatever
 * opaque value is on disk (ciphertext, or a legacy pre-migration
 * cleartext value) so callers that merely spread this object through an
 * unrelated `savePreferences` call round-trip it unchanged rather than
 * losing or misusing it. See `migrateCleartextBunkerUri`.
 */
/** Reserve the installation's contacts actor ID without overwriting other
 * preferences captured before onboarding or another settings write completed. */
export async function getOrCreateContactsDeviceId(): Promise<string> {
  const db = await getDB();
  const tx = db.transaction('preferences', 'readwrite');
  const previous = await tx.store.get('current');
  const contactsDeviceId = ensureContactsDeviceId(previous?.contactsDeviceId);
  if (contactsDeviceId !== previous?.contactsDeviceId) {
    await tx.store.put({ id: 'current', theme: DEFAULT_THEME, ...previous, contactsDeviceId });
  }
  await tx.done;
  return contactsDeviceId;
}

export async function getPreferences(encryptionKey?: string): Promise<AppPreferences> {
  const db = await getDB();
  const prefs = await db.get('preferences', 'current');
  const out: AppPreferences = prefs || { id: 'current', theme: DEFAULT_THEME };
  if (encryptionKey && typeof out.bunkerUri === 'string' && !out.bunkerUri.startsWith('bunker://')) {
    try {
      out.bunkerUri = await decryptSecret(out.bunkerUri, encryptionKey);
    } catch {
      out.bunkerUri = undefined; // wrong key / corrupted ciphertext — don't hand back garbage
    }
  }
  return out;
}

/**
 * Persists preferences. `bunkerUri`, when a plaintext `bunker://...` URI,
 * is ENCRYPTED before it touches disk (M1) — this repo's own convention
 * ("Bunker client secret ... Never in AppPreferences") requires
 * it, and the codebase already encrypts the sibling NIP-46 client secret
 * the same way (`saveBunkerSecret`) and `PairedChildRecord.bunkerUri`.
 *
 * `encryptionKey` is optional because most callers spread the in-memory
 * `preferences` object through for an unrelated field change (theme,
 * relay, etc.) without knowing or caring about bunkerUri. When no key is
 * supplied and the incoming value is plaintext, we refuse to write it —
 * the existing on-disk value (ciphertext, or absent) is preserved instead
 * of being clobbered with an unencrypted secret. Explicit clears
 * (`bunkerUri: undefined`) always work regardless of key.
 */
export async function savePreferences(prefs: AppPreferences, encryptionKey?: string, portableTimestamp?: number): Promise<void> {
  const db = await getDB();
  let toStore = prefs;
  const plaintextBunker = typeof prefs.bunkerUri === 'string' && prefs.bunkerUri.startsWith('bunker://');
  if (plaintextBunker && encryptionKey) {
    toStore = { ...prefs, bunkerUri: await encryptSecret(prefs.bunkerUri!, encryptionKey) };
  }
  // Crypto is complete before opening the transaction. Read-and-write together
  // keeps the per-install contacts actor ID stable across racing settings saves.
  const tx = db.transaction('preferences', 'readwrite');
  const previous = await tx.store.get(prefs.id ?? 'current');
  if (plaintextBunker && !encryptionKey) toStore = { ...toStore, bunkerUri: previous?.bunkerUri };
  if (previous?.contactsDeviceId && /^[0-9a-f]{32}$/.test(previous.contactsDeviceId)) {
    toStore = { ...toStore, contactsDeviceId: previous.contactsDeviceId };
  }
  const changed = JSON.stringify(portableSettingsValues(previous ?? { id: 'current', theme: DEFAULT_THEME }))
    !== JSON.stringify(portableSettingsValues(prefs));
  const stamp = portableTimestamp ?? (changed ? Math.max(Date.now(), (previous?.portableSettingsUpdatedAt ?? 0) + 1) : previous?.portableSettingsUpdatedAt);
  if (stamp !== undefined) toStore = { ...toStore, portableSettingsUpdatedAt: stamp };
  await tx.store.put(toStore);
  await tx.done;
}

/**
 * Signer-link recovery, read half: the stored preferences with `bunkerUri`
 * decrypted (as `getPreferences` does) PLUS the raw stored `bunkerUri`
 * exactly as it sits on disk, both from ONE read of the record, so the raw
 * value is the very one `prefs.bunkerUri` was decrypted from.
 */
export async function getPreferencesWithRawBunkerUri(
  encryptionKey: string,
): Promise<{ prefs: AppPreferences; rawBunkerUri: string | undefined }> {
  const db = await getDB();
  const raw = await db.get('preferences', 'current');
  const prefs: AppPreferences = raw ? { ...raw } : { id: 'current', theme: DEFAULT_THEME };
  const rawBunkerUri = typeof raw?.bunkerUri === 'string' ? raw.bunkerUri : undefined;
  if (rawBunkerUri !== undefined && !rawBunkerUri.startsWith('bunker://')) {
    try {
      prefs.bunkerUri = await decryptSecret(rawBunkerUri, encryptionKey);
    } catch {
      prefs.bunkerUri = undefined;
    }
  }
  return { prefs, rawBunkerUri };
}

/**
 * Signer-link recovery, write half: ONE compare-and-swap of the stored
 * `bunkerUri`. In a single readwrite transaction it re-reads the RAW record
 * and replaces `bunkerUri` only if it is still exactly `expectedCiphertext`
 * AND `signingMode` is still `'bunker'` (so a re-pair, a migration or a
 * Disconnect that landed meanwhile wins). Every other field is carried over
 * byte-for-byte from the raw record: no decrypt, no
 * `portableSettingsUpdatedAt` stamp, no revert of a concurrent settings write.
 * `newCiphertext` must already be encrypted (PBKDF2 can't run inside an IDB
 * transaction); a plaintext `bunker://` value is refused. True when written.
 */
export async function swapBunkerUriIfUnchanged(expectedCiphertext: string, newCiphertext: string): Promise<boolean> {
  if (typeof expectedCiphertext !== 'string' || typeof newCiphertext !== 'string') return false;
  if (newCiphertext.startsWith('bunker://')) return false;
  const db = await getDB();
  const tx = db.transaction('preferences', 'readwrite');
  const raw = await tx.store.get('current');
  if (!raw || raw.bunkerUri !== expectedCiphertext || raw.signingMode !== 'bunker') {
    await tx.done;
    return false;
  }
  await tx.store.put({ ...raw, bunkerUri: newCiphertext });
  await tx.done;
  return true;
}

/**
 * One-shot migration (M1): move a legacy cleartext `AppPreferences.bunkerUri`
 * (written before this fix shipped) into encrypted storage. No-op if the
 * field is absent or already encrypted (doesn't start with `bunker://`).
 * Idempotent — safe to call on every unlock.
 */
export async function migrateCleartextBunkerUri(encryptionKey: string): Promise<void> {
  const db = await getDB();
  const raw = await db.get('preferences', 'current');
  if (!raw || typeof raw.bunkerUri !== 'string' || !raw.bunkerUri.startsWith('bunker://')) return;
  const encrypted = await encryptSecret(raw.bunkerUri, encryptionKey);
  await db.put('preferences', { ...raw, bunkerUri: encrypted });
}

// --- Child-mode session ---
// A persistent marker that the device is currently "handed to" a dependant.
// Entry is soft; exit is PIN-gated in the app. The record survives reload and
// process-kill so the child can't escape the boundary by closing the app.

interface ChildModeSessionRecord {
  id: 'child-mode-session';
  activeDependantId: string;
  enteredAt: number;
}

export async function saveChildModeSession(activeDependantId: string): Promise<void> {
  const db = await getDB();
  const record: ChildModeSessionRecord = {
    id: 'child-mode-session',
    activeDependantId,
    enteredAt: Date.now(),
  };
  await db.put('preferences', record);
}

export async function loadChildModeSession(): Promise<{ activeDependantId: string; enteredAt: number } | null> {
  const db = await getDB();
  const raw = await db.get('preferences', 'child-mode-session') as ChildModeSessionRecord | undefined;
  if (!raw) return null;
  if (typeof raw.activeDependantId !== 'string' || !/^[0-9a-f]{64}$/i.test(raw.activeDependantId)) return null;
  if (typeof raw.enteredAt !== 'number' || raw.enteredAt <= 0) return null;
  return { activeDependantId: raw.activeDependantId, enteredAt: raw.enteredAt };
}

export async function clearChildModeSession(): Promise<void> {
  const db = await getDB();
  await db.delete('preferences', 'child-mode-session');
}

// --- Identity Documents ---

export async function getDocument(id: string, encryptionKey?: string): Promise<IdentityDocument | undefined> {
  const db = await getDB();
  const record = await db.get('documents', id);
  if (!record) return undefined;
  return decryptDocumentRecord(record, encryptionKey);
}

export async function getDocumentsByOwner(ownerPubkey: string, encryptionKey?: string): Promise<IdentityDocument[]> {
  const db = await getDB();
  const records = await db.getAllFromIndex('documents', 'ownerPubkey', ownerPubkey);
  return Promise.all(records.map(r => decryptDocumentRecord(r, encryptionKey)));
}

/**
 * M2 (2026-07-02 audit): `encryptionKey` is required — the document body
 * (name, DOB, document number, etc.) is PII and must never be persisted
 * unencrypted. Matches `saveIdentityEncrypted`'s throw-when-unkeyed
 * contract; unlike that function, this one previously silently fell back
 * to a plaintext `db.put` when called without a key.
 */
export async function saveDocument(document: IdentityDocument, encryptionKey?: string): Promise<void> {
  if (!encryptionKey) {
    throw new Error('Encryption key required to save a document');
  }
  const db = await getDB();
  const { id, ownerPubkey, createdAt, updatedAt, ...sensitive } = document;
  const encryptedData = await encryptSecret(JSON.stringify(sensitive), encryptionKey);
  await db.put('documents', { id, ownerPubkey, createdAt, updatedAt, encrypted: true, encryptedData });
}

async function decryptDocumentRecord(record: IdentityDocument, encryptionKey?: string): Promise<IdentityDocument> {
  const r = record as unknown as Record<string, unknown>;
  if (!r.encrypted) return record;
  if (!encryptionKey) return record;
  const decrypted = await decryptSecret(r.encryptedData as string, encryptionKey);
  const sensitive = JSON.parse(decrypted) as Partial<IdentityDocument>;
  return {
    id: record.id,
    ownerPubkey: record.ownerPubkey,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    ...sensitive,
  } as IdentityDocument;
}

export async function deleteDocument(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('documents', id);
}

// --- Stored Credentials ---

export async function getCredential(id: string, encryptionKey?: string): Promise<StoredCredential | undefined> {
  const db = await getDB();
  const record = await db.get('credentials', id);
  if (!record) return undefined;
  return decryptCredentialRecord(record, encryptionKey);
}

export async function getCredentialsByDocument(documentId: string, encryptionKey?: string): Promise<StoredCredential[]> {
  const db = await getDB();
  const records = await db.getAllFromIndex('credentials', 'documentId', documentId);
  return Promise.all(records.map(r => decryptCredentialRecord(r, encryptionKey)));
}

export async function getAllCredentials(encryptionKey?: string): Promise<StoredCredential[]> {
  const db = await getDB();
  const records = await db.getAll('credentials');
  return Promise.all(records.map(r => decryptCredentialRecord(r, encryptionKey)));
}

export async function loadCredentialRestoreSource(encryptionKey: string) {
  const records: StoredCredential[] = await (await getDB()).getAll('credentials');
  return { expectedRows: JSON.stringify(records),
    credentials: await Promise.all(records.map(record => decryptCredentialRecord(record, encryptionKey))) };
}

/**
 * M2 (2026-07-02 audit): `encryptionKey` is required — the credential
 * body carries the credential payload and `merkleLeaves`, which must
 * never be persisted unencrypted. See `saveDocument` for the same fix
 * applied to the sibling store.
 */
export async function saveCredential(credential: StoredCredential, encryptionKey?: string): Promise<void> {
  const record = await encryptCredentialRecord(credential, encryptionKey);
  const db = await getDB();
  await db.put('credentials', record);
}

export async function encryptCredentialRecord(credential: StoredCredential, encryptionKey?: string) {
  if (!encryptionKey) {
    throw new Error('Encryption key required to save a credential');
  }
  const { id, documentId, keypairType, verifierPubkey, verifiedAt, verifierStatus, ...sensitive } = credential;
  const encryptedData = await encryptSecret(JSON.stringify(sensitive), encryptionKey);
  return { id, documentId, keypairType, verifierPubkey, verifiedAt, verifierStatus, encrypted: true, encryptedData };
}

async function decryptCredentialRecord(record: StoredCredential, encryptionKey?: string): Promise<StoredCredential> {
  const r = record as unknown as Record<string, unknown>;
  if (!r.encrypted) return record;
  if (!encryptionKey) return record;
  const decrypted = await decryptSecret(r.encryptedData as string, encryptionKey);
  const sensitive = JSON.parse(decrypted) as Partial<StoredCredential>;
  return {
    id: record.id,
    documentId: record.documentId,
    keypairType: record.keypairType,
    verifierPubkey: record.verifierPubkey,
    verifiedAt: record.verifiedAt,
    verifierStatus: record.verifierStatus,
    ...sensitive,
  } as StoredCredential;
}

export async function deleteCredential(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('credentials', id);
}

/**
 * Persist an updated StoredCredential row. Uses the same encryption path as
 * saveCredential — callers must pass the active encryption key when one is set.
 * Primary use-case: state transitions (e.g. pending → expired-pending).
 */
export async function updateCredential(credential: StoredCredential, encryptionKey?: string): Promise<void> {
  return saveCredential(credential, encryptionKey);
}

// --- Card backdrops ---
// Per-identity card backdrop images — device-local, like a phone wallpaper.
// Stored as `backdrop:<pubkey>` rows beside `current` in the preferences
// store (readers fetch by id, never getAll), so no schema version bump is
// needed and `clear('preferences')` wipes them with the rest.

export async function getCardBackdrop(pubkey: string): Promise<Blob | null> {
  const db = await getDB();
  const row = await db.get('preferences', `backdrop:${pubkey}`) as { blob?: unknown } | undefined;
  return row && row.blob instanceof Blob ? row.blob : null;
}

export async function setCardBackdrop(pubkey: string, blob: Blob): Promise<void> {
  const db = await getDB();
  await db.put('preferences', { id: `backdrop:${pubkey}`, blob });
}

export async function deleteCardBackdrop(pubkey: string): Promise<void> {
  const db = await getDB();
  await db.delete('preferences', `backdrop:${pubkey}`);
}

// --- Guardian-sent card backdrops (child's phone) ---
// The picture a guardian set for a paired child's persona, fetched from Blossom
// and decrypted here. A SEPARATE row from the child's own `backdrop:<pubkey>`
// pick, so the child's own always wins and removing it lets the guardian's
// reappear. `hash` is the blob hash the picture came from, so an unlock whose
// inventory names the same hash does not fetch again. Same store and lifetime
// as the own rows (`clear('preferences')` wipes both).

export async function getGuardianBackdrop(pubkey: string): Promise<{ blob: Blob; hash: string } | null> {
  const db = await getDB();
  const row = await db.get('preferences', `backdrop-guardian:${pubkey}`) as { blob?: unknown; hash?: unknown } | undefined;
  return row && row.blob instanceof Blob && typeof row.hash === 'string' ? { blob: row.blob, hash: row.hash } : null;
}

export async function setGuardianBackdrop(pubkey: string, blob: Blob, hash: string): Promise<void> {
  const db = await getDB();
  await db.put('preferences', { id: `backdrop-guardian:${pubkey}`, blob, hash });
}

export async function deleteGuardianBackdrop(pubkey: string): Promise<void> {
  const db = await getDB();
  await db.delete('preferences', `backdrop-guardian:${pubkey}`);
}

/**
 * The pubkeys that have a backdrop row of each kind. A key-range scan (never
 * `getAll`), used to sweep rows whose persona has left the inventory, including
 * ones a crashed earlier run left behind.
 */
export async function listBackdropRowPubkeys(): Promise<{ own: string[]; guardian: string[] }> {
  const db = await getDB();
  const keys = async (prefix: string): Promise<string[]> =>
    (await db.getAllKeys('preferences', IDBKeyRange.bound(prefix, `${prefix}\uffff`)))
      .filter((k): k is string => typeof k === 'string' && k.startsWith(prefix))
      .map(k => k.slice(prefix.length));
  return { own: await keys('backdrop:'), guardian: await keys('backdrop-guardian:') };
}

// --- Orphaned Blossom blobs ---
//
// A blob this install uploaded that nothing stored points at, which could not
// be deleted when it was orphaned (the app locked mid-upload: deleting needs
// the unlock key, which seals the uploader secret). One plaintext row per blob,
// `blob-orphan:<hash>`, beside the backdrop rows in `preferences`: writable
// with no key, wiped by `clear('preferences')` in `purgeAllUserData`. Holds
// only the hash, server and uploader domain, never a key. The sweep and the
// validation live in `blob-deletion.ts`.

const BLOB_ORPHAN_PREFIX = 'blob-orphan:';

/** Put one orphan row, keyed by its hash. `entry` is validated by the caller. */
export async function putBlobOrphanRow(entry: { domain: string; hash: string; url: string; addedAt: number; attempts: number }): Promise<void> {
  const db = await getDB();
  await db.put('preferences', { id: BLOB_ORPHAN_PREFIX + entry.hash, ...entry });
}

/** Every orphan row as stored (unvalidated), by key-range scan. */
export async function listBlobOrphanRows(): Promise<unknown[]> {
  const db = await getDB();
  return db.getAll('preferences', IDBKeyRange.bound(BLOB_ORPHAN_PREFIX, `${BLOB_ORPHAN_PREFIX}\uffff`));
}

/** Delete one orphan row by its stored id (`blob-orphan:<hash>`); other ids are ignored. */
export async function deleteBlobOrphanRow(id: string): Promise<void> {
  if (!id.startsWith(BLOB_ORPHAN_PREFIX)) return;
  const db = await getDB();
  await db.delete('preferences', id);
}

// --- Origin Policies (per-origin identity-selection memory) ---

/** Normalise an origin to the form used as the keyPath — no path, no trailing slash. */
export function normaliseOrigin(origin: string): string | null {
  try {
    return new URL(origin).origin;
  } catch {
    return null;
  }
}

export async function getOriginPolicy(origin: string): Promise<OriginPolicy | undefined> {
  const key = normaliseOrigin(origin);
  if (!key) return undefined;
  const db = await getDB();
  return db.get('originPolicies', key);
}

export async function getAllOriginPolicies(): Promise<OriginPolicy[]> {
  const db = await getDB();
  return db.getAll('originPolicies');
}

export async function saveOriginPolicy(policy: OriginPolicy): Promise<void> {
  const key = normaliseOrigin(policy.origin);
  if (!key) return;
  const db = await getDB();
  await db.put('originPolicies', { ...policy, origin: key });
}

export async function deleteOriginPolicy(origin: string): Promise<void> {
  const key = normaliseOrigin(origin);
  if (!key) return;
  const db = await getDB();
  await db.delete('originPolicies', key);
}

// --- Dependant Identities ---

import type { DependantIdentity, ExtraPersona } from '../types';
import { dependantScalarsDiffer } from './dependant-edit-time';
import type { KenEntry } from '@forgesworn/kenspeckle';

const DEPENDANT_PREFIX = 'dependant:';

// --- Serialised dependant writes ---
//
// A dependant row is written whole (`writeDependantRecord`), so two writers that
// each read the record, await something, then put their copy lose one another's
// fields. Every write of a `dependant:` row therefore runs on ONE module-level
// queue, and a writer that changes part of a record goes through
// `mutateDependant`, which reads the record fresh INSIDE the queue.
//
// The queue is not re-entrant: a task that waits on another write of the same
// queue waits on itself. A nested call made from a mutator's synchronous body
// is refused (see `insideDependantMutator`); one made after an `await` inside a
// mutator cannot be detected and would hang. So a mutator never calls
// `mutateDependant`, `saveDependant`, `deleteDependant`, `clearChildDevice` or
// any app-bunker pairing helper: it computes the next record from the one it is
// given, and anything slow (an upload, a device derive) happens before.
// Outer queues (`personaMutations`, `contactsMutationQueue`, per-slot serials)
// may hold this one; this one never holds them.

const dependantWriteQueue = createSerialQueue();
let insideDependantMutator = false;

const DEPENDANT_WRITE_NOT_REENTRANT = 'Dependant writes are not re-entrant: a mutator must not write a dependant';

function runDependantWrite<T>(task: () => Promise<T>): Promise<T> {
  if (insideDependantMutator) return Promise.reject(new Error(DEPENDANT_WRITE_NOT_REENTRANT));
  return dependantWriteQueue.run(task);
}

/** One stored dependant, decrypted, or null when there is none (or it was handed over). Throws when it cannot be decrypted. */
async function readDependantForWrite(dependantId: string, encryptionKey: string): Promise<DependantIdentity | null> {
  const db = await getDB();
  const record = await db.get('identity', DEPENDANT_PREFIX + dependantId);
  if (!record) return null;
  if (await db.get('privateVaultState', `independence:closed:dependant:${dependantId}`)) return null;
  // Same rule as `getDependants`: a row not marked encrypted is not a dependant.
  if (record.encrypted !== true) return null;
  return liftDependantPublicProfileConfig(await decryptDependantRow(record, dependantId, encryptionKey));
}

/**
 * Change one dependant record safely. Inside the dependant write queue: read
 * the record fresh (decrypted), call `fn` with it, and save what `fn` returns.
 * Resolves with the saved record, or null when `fn` returned null (no write).
 *
 * `fn(null)` means the record is not there. It may only create one when the
 * caller passes `{ create: true }` (the sync merges, which create dependants
 * another device added); otherwise returning a record for null throws.
 * A record that exists but cannot be decrypted throws before `fn` runs, so
 * a create can never overwrite it.
 *
 * `fn` must not write a dependant itself (see the queue note above). Checks
 * that must hold at write time (the unlock key still live, a sync run still
 * current) belong inside `fn`, which runs after the queue wait.
 */
export function mutateDependant(
  guardianPubkey: string,
  dependantId: string,
  encryptionKey: string,
  fn: (current: DependantIdentity | null) => DependantIdentity | null | Promise<DependantIdentity | null>,
  opts?: { create?: boolean },
): Promise<DependantIdentity | null> {
  return runDependantWrite(async () => {
    if (!encryptionKey || encryptionKey.length < 8) throw new Error('Encryption key required');
    const current = await readDependantForWrite(dependantId, encryptionKey);
    if (current && current.guardianPubkey !== guardianPubkey) throw new Error('Dependant not found');
    let pending: DependantIdentity | null | Promise<DependantIdentity | null>;
    insideDependantMutator = true;
    try { pending = fn(current); } finally { insideDependantMutator = false; }
    const next = await pending;
    if (!next) return null;
    if (!current && !opts?.create) throw new Error('Dependant not found');
    if (next.id !== dependantId) throw new Error('A dependant mutation cannot change its id');
    await writeDependantRecord(next, encryptionKey);
    return next;
  });
}

/**
 * Write a whole dependant record, queued. For a record built from scratch (a
 * new dependant) or in tests; a change to an existing record goes through
 * `mutateDependant`, which reads it fresh first.
 */
export function saveDependant(dependant: DependantIdentity, encryptionKey: string): Promise<void> {
  return runDependantWrite(() => writeDependantRecord(dependant, encryptionKey));
}

/** The unqueued whole-record put. Only ever called from inside `runDependantWrite`. */
async function writeDependantRecord(dependant: DependantIdentity, encryptionKey: string): Promise<void> {
  if (!encryptionKey || encryptionKey.length < 8) {
    throw new Error('Encryption key required');
  }
  const encNpPriv = dependant.naturalPerson.privateKey
    ? await encryptSecret(dependant.naturalPerson.privateKey, encryptionKey)
    : '';
  const encPersonaPriv = dependant.persona.privateKey
    ? await encryptSecret(dependant.persona.privateKey, encryptionKey)
    : '';
  // Per-persona avatar keys — same at-rest treatment as privateKey. Hash +
  // URL stay clear (routing fields, parallel to the per-identity
  // exception on SignetIdentity).
  const encNpAvatarKey = dependant.naturalPerson.avatarKey
    ? await encryptSecret(dependant.naturalPerson.avatarKey, encryptionKey)
    : undefined;
  const encPersonaAvatarKey = dependant.persona.avatarKey
    ? await encryptSecret(dependant.persona.avatarKey, encryptionKey)
    : undefined;
  // Contact-share avatar keys — same at-rest treatment as avatarKey.
  const encNpContactAvatarKey = dependant.naturalPerson.contactAvatarKey
    ? await encryptSecret(dependant.naturalPerson.contactAvatarKey, encryptionKey)
    : undefined;
  const encPersonaContactAvatarKey = dependant.persona.contactAvatarKey
    ? await encryptSecret(dependant.persona.contactAvatarKey, encryptionKey)
    : undefined;
  // Backdrop keys — same at-rest treatment as avatarKey.
  const encNpBackdropKey = dependant.naturalPerson.backdropKey
    ? await encryptSecret(dependant.naturalPerson.backdropKey, encryptionKey)
    : undefined;
  const encPersonaBackdropKey = dependant.persona.backdropKey
    ? await encryptSecret(dependant.persona.backdropKey, encryptionKey)
    : undefined;
  const encExtras = dependant.extraPersonas
    ? await Promise.all(dependant.extraPersonas.map(async (ep) => ({
        ...ep,
        privateKey: ep.privateKey ? await encryptSecret(ep.privateKey, encryptionKey) : '',
        avatarKey: ep.avatarKey ? await encryptSecret(ep.avatarKey, encryptionKey) : undefined,
        contactAvatarKey: ep.contactAvatarKey ? await encryptSecret(ep.contactAvatarKey, encryptionKey) : undefined,
        backdropKey: ep.backdropKey ? await encryptSecret(ep.backdropKey, encryptionKey) : undefined,
      })))
    : undefined;
  const encEndpoint = dependant.bunkerEndpoint
    ? {
        ...dependant.bunkerEndpoint,
        privateKey: dependant.bunkerEndpoint.privateKey
          ? await encryptSecret(dependant.bunkerEndpoint.privateKey, encryptionKey)
          : '',
        // Encrypted at rest for the same reason as appBunkerEndpoint's
        // pairingSecret below — it's a live one-time pairing challenge, not
        // routing metadata (2026-07-02 audit: this was the only field left
        // in the clear despite the two endpoint shapes being structurally
        // identical). authorizedClientPubkey stays clear (public pubkey).
        pairingSecret: dependant.bunkerEndpoint.pairingSecret
          ? await encryptSecret(dependant.bunkerEndpoint.pairingSecret, encryptionKey)
          : undefined,
      }
    : undefined;
  // App-bunker endpoint — symmetric encryption for the transport
  // private key + the in-flight pairing secret. The pairings array is
  // public-pubkey + label/origin/timestamps only, so it stays in the clear.
  const encAppEndpoint = dependant.appBunkerEndpoint
    ? {
        ...dependant.appBunkerEndpoint,
        privateKey: dependant.appBunkerEndpoint.privateKey
          ? await encryptSecret(dependant.appBunkerEndpoint.privateKey, encryptionKey)
          : '',
        pairingSecret: dependant.appBunkerEndpoint.pairingSecret
          ? await encryptSecret(dependant.appBunkerEndpoint.pairingSecret, encryptionKey)
          : undefined,
      }
    : undefined;
  const db = await getDB();
  // A25: `childDevice` is set only by the pairing flow and cleared only by
  // `clearChildDevice`. A generic save (mutators, sync merges) whose object
  // lacks it keeps the stored one.
  const existing = await db.get('identity', DEPENDANT_PREFIX + dependant.id) as DependantIdentity | undefined;
  let childDevice = dependant.childDevice;
  if (childDevice === undefined && existing?.childDevice) childDevice = existing.childDevice;
  // #199: stamp the edit time when a synced scalar field changes. A caller
  // carrying a newer time (a sync merge with the remote edit time) keeps it;
  // one carrying none or an older one (a stale in-memory copy) is stamped,
  // so a second quick edit cannot drop the first's time. A first save has
  // no edit to date.
  const callerAt = dependant.updatedAt;
  const updatedAt = existing && dependantScalarsDiffer(existing, dependant)
    && (callerAt === undefined || (existing.updatedAt !== undefined && callerAt <= existing.updatedAt))
    ? Math.max(Date.now(), (existing.updatedAt ?? 0) + 1) : callerAt;
  const stored = {
    ...dependant,
    ...(updatedAt !== undefined ? { updatedAt } : {}),
    ...(childDevice ? { childDevice } : {}),
    id: DEPENDANT_PREFIX + dependant.id,
    naturalPerson: { ...dependant.naturalPerson, privateKey: encNpPriv, avatarKey: encNpAvatarKey, contactAvatarKey: encNpContactAvatarKey, backdropKey: encNpBackdropKey },
    persona: { ...dependant.persona, privateKey: encPersonaPriv, avatarKey: encPersonaAvatarKey, contactAvatarKey: encPersonaContactAvatarKey, backdropKey: encPersonaBackdropKey },
    extraPersonas: encExtras,
    bunkerEndpoint: encEndpoint,
    appBunkerEndpoint: encAppEndpoint,
    encrypted: true,
  };
  const tx = db.transaction(['identity', 'privateVaultState'], 'readwrite');
  // A stale legacy or private-vault snapshot cannot resurrect an identity
  // whose handover has committed, even when its decrypt started earlier.
  if (!await tx.objectStore('privateVaultState').get(`independence:closed:dependant:${dependant.id}`)) {
    await tx.objectStore('identity').put(stored);
  }
  await tx.done;
}

/**
 * A25: the one path that removes a dependant's `childDevice` (unpair). Also
 * drops `bunkerEndpoint.authorizedClientPubkey` when it names that phone.
 * Touches only clear routing fields, so no key is needed.
 */
export function clearChildDevice(dependantId: string): Promise<void> {
  return runDependantWrite(async () => {
    const db = await getDB();
    const key = DEPENDANT_PREFIX + dependantId;
    const row = await db.get('identity', key) as (Record<string, unknown> & { childDevice?: { clientPubkey?: string }; bunkerEndpoint?: { authorizedClientPubkey?: string } }) | undefined;
    if (!row || !row.childDevice) return;
    const { childDevice, ...rest } = row;
    const ep = rest.bunkerEndpoint;
    const next = ep && ep.authorizedClientPubkey && ep.authorizedClientPubkey === childDevice.clientPubkey
      ? { ...rest, bunkerEndpoint: { ...ep, authorizedClientPubkey: undefined } }
      : rest;
    await db.put('identity', next);
  });
}

/**
 * Decrypt one stored dependant row (the multi-layer `decryptFully` path).
 * Throws when any field fails to decrypt; callers decide whether to skip.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function decryptDependantRow(record: any, realId: string, encryptionKey: string): Promise<DependantIdentity> {
  const HEX_KEY_RE = /^[0-9a-f]{64}$/;
  async function decryptFully(value: string): Promise<string> {
    if (!value) return '';
    let result = await decryptSecret(value, encryptionKey!);
    let safety = 10;
    while (safety-- > 0) {
      if (HEX_KEY_RE.test(result) || !isEncrypted(result)) break;
      try {
        result = await decryptSecret(result, encryptionKey!);
      } catch {
        break;
      }
    }
    return result;
  }
  const npPriv = record.naturalPerson?.privateKey
    ? await decryptFully(record.naturalPerson.privateKey)
    : '';
  const personaPriv = record.persona?.privateKey
    ? await decryptFully(record.persona.privateKey)
    : '';
  // Per-persona avatar keys — same shape as privateKey (64-char hex),
  // so decryptFully's HEX_KEY_RE termination terminates cleanly.
  const npAvatarKey = record.naturalPerson?.avatarKey
    ? await decryptFully(record.naturalPerson.avatarKey)
    : undefined;
  const personaAvatarKey = record.persona?.avatarKey
    ? await decryptFully(record.persona.avatarKey)
    : undefined;
  // Contact-share avatar keys — same shape as avatarKey (64-char hex).
  const npContactAvatarKey = record.naturalPerson?.contactAvatarKey
    ? await decryptFully(record.naturalPerson.contactAvatarKey)
    : undefined;
  const personaContactAvatarKey = record.persona?.contactAvatarKey
    ? await decryptFully(record.persona.contactAvatarKey)
    : undefined;
  // Backdrop keys — same shape as avatarKey (64-char hex).
  const npBackdropKey = record.naturalPerson?.backdropKey
    ? await decryptFully(record.naturalPerson.backdropKey)
    : undefined;
  const personaBackdropKey = record.persona?.backdropKey
    ? await decryptFully(record.persona.backdropKey)
    : undefined;
  const decExtras = record.extraPersonas
    ? await Promise.all((record.extraPersonas as ExtraPersona[]).map(async (ep: ExtraPersona) => ({
        ...ep,
        privateKey: ep.privateKey ? await decryptFully(ep.privateKey) : '',
        avatarKey: ep.avatarKey ? await decryptFully(ep.avatarKey) : undefined,
        contactAvatarKey: ep.contactAvatarKey ? await decryptFully(ep.contactAvatarKey) : undefined,
        backdropKey: ep.backdropKey ? await decryptFully(ep.backdropKey) : undefined,
      })))
    : undefined;
  const decEndpoint = record.bunkerEndpoint
    ? {
        publicKey: record.bunkerEndpoint.publicKey,
        privateKey: record.bunkerEndpoint.privateKey
          ? await decryptFully(record.bunkerEndpoint.privateKey)
          : '',
        createdAt: record.bunkerEndpoint.createdAt,
        // Pair-flow state fields. The decoder
        // previously only carried `publicKey`/`privateKey`/`createdAt`
        // through, which silently dropped both fields on every read —
        // meaning a successful `bindDependantBunkerClient` would write
        // `authorizedClientPubkey` to IDB but the next reload would
        // return the endpoint with `authorizedClientPubkey: undefined`.
        // That, in turn, made the publisher gate
        // (`endpoint.authorizedClientPubkey`) always fail, masking
        // every paired-child handshake.
        //
        // `pairingSecret` is ciphertext at rest (2026-07-02 audit —
        // encrypted on write above, symmetric with appBunkerEndpoint's
        // pairingSecret). Decrypt only if present; tolerate failure as
        // "no pair window open" rather than throwing the whole
        // dependant out. `authorizedClientPubkey` stays clear (public
        // pubkey, no secret).
        pairingSecret: record.bunkerEndpoint.pairingSecret
          ? await decryptFully(record.bunkerEndpoint.pairingSecret).catch(() => undefined)
          : undefined,
        authorizedClientPubkey: record.bunkerEndpoint.authorizedClientPubkey,
      }
    : undefined;
  // App-bunker endpoint. PrivateKey + pairingSecret are
  // ciphertext at rest; pairings are clear (no secrets). Decrypt the
  // pairing secret only if present — empty/undefined means no
  // pair window is open.
  let decAppEndpoint: TrustedAppEndpoint | undefined;
  if (record.appBunkerEndpoint) {
    const ae = record.appBunkerEndpoint as TrustedAppEndpoint;
    let decSecret: string | undefined = undefined;
    if (ae.pairingSecret) {
      try { decSecret = await decryptFully(ae.pairingSecret); }
      catch { /* tolerate — treat as no pair window */ }
    }
    decAppEndpoint = {
      publicKey: ae.publicKey,
      privateKey: ae.privateKey ? await decryptFully(ae.privateKey) : '',
      createdAt: ae.createdAt,
      pairingSecret: decSecret,
      pairings: Array.isArray(ae.pairings) ? ae.pairings : [],
    };
  }
  return {
    ...record,
    id: realId,
    naturalPerson: { ...record.naturalPerson, privateKey: npPriv, avatarKey: npAvatarKey, contactAvatarKey: npContactAvatarKey, backdropKey: npBackdropKey },
    persona: { ...record.persona, privateKey: personaPriv, avatarKey: personaAvatarKey, contactAvatarKey: personaContactAvatarKey, backdropKey: personaBackdropKey },
    extraPersonas: decExtras,
    bunkerEndpoint: decEndpoint,
    appBunkerEndpoint: decAppEndpoint,
    primaryKeypair: record.primaryKeypair || 'natural-person',
    encrypted: false,
  } as DependantIdentity;
}

export async function getDependants(guardianPubkey: string, encryptionKey?: string): Promise<DependantIdentity[]> {
  const db = await getDB();
  const all = await db.getAll('identity');
  const dependants: DependantIdentity[] = [];
  for (const record of all) {
    if (typeof record.id !== 'string' || !record.id.startsWith(DEPENDANT_PREFIX)) continue;
    if (record.guardianPubkey !== guardianPubkey) continue;
    const realId = record.id.slice(DEPENDANT_PREFIX.length);
    if (await db.get('privateVaultState', `independence:closed:dependant:${realId}`)) continue;
    if (encryptionKey && record.encrypted) {
      try {
        dependants.push(await decryptDependantRow(record, realId, encryptionKey));
      } catch {
        // Decryption failed — SKIP this dependant entirely. Returning the
        // record with ciphertext in the privateKey fields would let
        // callers mistake ciphertext for a hex private key (the
        // `LocalSigningBackend` constructor would throw on the hex check,
        // but sync paths that don't construct a backend would silently
        // re-publish ciphertext). Callers still receive correctly-
        // decrypted dependants and the skip is invisible except that the
        // dependant temporarily doesn't show until the key is valid.
      }
    } else {
      // No encryption key available AND the record is NOT marked encrypted.
      // Encrypted dependant records are the only valid format on disk; a
      // dep row without `encrypted: true` is either malformed or a legacy
      // plaintext artefact. Skipping rather than returning leaks-clear
      // privateKey/mnemonic to the caller.
      if (record.encrypted !== true) {
        continue;
      }
      dependants.push({ ...record, id: realId, primaryKeypair: record.primaryKeypair || 'natural-person' } as DependantIdentity);
    }
  }
  // Apply the legacy publicProfile.{name,displayName,about,...} lift to
  // every dep on read so every caller sees the same post-lift shape.
  // Pre-pass-4, only useDependants.loadDependants ran the lift; the
  // sync path (useDependantsSync → fromSyncWire → mergeDependantWithLocal)
  // called db.getDependants directly and was therefore using legacy-shape
  // local records, then re-publishing them as legacy on the wire. Lift here
  // makes the invariant uniform across readers. Idempotent — already-lifted
  // records short-circuit via needsLiftDep.
  return dependants.map(liftDependantPublicProfileConfig);
}

/**
 * A dependant's name and child-phone link, from the clear-text fields of its
 * record: readable before unlock. The child-mode restore waits for the key, so
 * a sign-in that cold-starts the app in child mode reads these to refuse a
 * child who signs in on their own phone before any PIN is asked for.
 */
export async function loadDependantSignInFacts(dependantId: string): Promise<{ id: string; displayName: string; childDevice?: { mode: 'heartwood-direct' } } | null> {
  const db = await getDB();
  const raw = await db.get('identity', DEPENDANT_PREFIX + dependantId) as { displayName?: unknown; childDevice?: { mode?: unknown } } | undefined;
  if (!raw) return null;
  // Same exclusion as `getDependants`: an independent child is no dependant.
  if (await db.get('privateVaultState', `independence:closed:dependant:${dependantId}`)) return null;
  return {
    id: dependantId,
    displayName: typeof raw.displayName === 'string' ? raw.displayName : '',
    ...(raw.childDevice?.mode === 'heartwood-direct' ? { childDevice: { mode: 'heartwood-direct' as const } } : {}),
  };
}

/**
 * Delete one dependant row, queued. With the unlock key, resolves with the
 * record as it stood at the moment of deletion (read inside the same queued
 * step, so a write that landed just before it is in it), or null when it could
 * not be read or was not there. A caller that must act on what the row held
 * (delete the blobs it pointed at) uses that instead of an earlier read.
 */
export function deleteDependant(pubkey: string, encryptionKey?: string): Promise<DependantIdentity | null> {
  return runDependantWrite(async () => {
    let removed: DependantIdentity | null = null;
    if (encryptionKey) {
      try { removed = await readDependantForWrite(pubkey, encryptionKey); } catch { removed = null; }
    }
    const db = await getDB();
    await db.delete('identity', DEPENDANT_PREFIX + pubkey);
    return removed;
  });
}

// --- App-bunker endpoint (per-dependant trusted-app pairings) ---
//
// `appBunkerEndpoint` is a per-dependant NIP-46 transport keypair holding up
// to TRUSTED_APP_PAIRING_CAP TrustedAppPairing records. Distinct from
// `bunkerEndpoint` (which is reserved for the child's own paired device).
// The keypair is fresh randomness — NOT derived from the mnemonic — so it
// lives only on this device and does NOT propagate via cross-device
// dependant sync. Cross-device sync of appBunkerEndpoint is OUT OF SCOPE
// a guardian's secondary device starts with no app pairings.
//
// All helpers below load/save through the existing dependant CRUD path so
// the privateKey + pairingSecret stay encrypted-at-rest. The `pairings`
// array is clear (only public pubkey, label, origin, timestamps).

/**
 * Load the dependant record (decrypted) for the helpers below. Throws if
 * the dependant is missing or decryption fails.
 */
async function loadDependantOrThrow(dependantId: string, encryptionKey: string): Promise<DependantIdentity> {
  if (!encryptionKey) throw new Error('Encryption key required');
  const dep = await readDependantForWrite(dependantId, encryptionKey);
  if (!dep) throw new Error('Dependant not found');
  if (!dep.guardianPubkey) throw new Error('Dependant record missing guardianPubkey');
  return dep;
}

/**
 * Ensure a `TrustedAppEndpoint` exists for the dependant. Generates a fresh
 * keypair if absent. Returns the (decrypted) endpoint. The keypair is fresh
 * randomness, not derived from the mnemonic — so it lives only on this
 * device. Cross-device sync of appBunkerEndpoint is OUT OF SCOPE for this
 * issue.
 */
export function ensureAppBunkerEndpoint(
  dependantId: string,
  encryptionKey: string,
): Promise<TrustedAppEndpoint> {
  return runDependantWrite(async () => {
    const dep = await loadDependantOrThrow(dependantId, encryptionKey);
    if (dep.appBunkerEndpoint?.privateKey && dep.appBunkerEndpoint?.publicKey) {
      return dep.appBunkerEndpoint;
    }
    const sk = generateSecretKey();
    const privHex = bytesToHex(sk);
    const pubHex = getPublicKey(sk);
    sk.fill(0);
    const endpoint: TrustedAppEndpoint = {
      publicKey: pubHex,
      privateKey: privHex,
      createdAt: Math.floor(Date.now() / 1000),
      pairings: [],
    };
    const updated: DependantIdentity = { ...dep, appBunkerEndpoint: endpoint };
    await writeDependantRecord(updated, encryptionKey);
    return endpoint;
  });
}

/** Mint and persist a fresh pairing secret. Used by PairDependantApp. */
export function setAppBunkerPairingSecret(
  dependantId: string,
  secret: string,
  encryptionKey: string,
): Promise<void> {
  return runDependantWrite(async () => {
    const dep = await loadDependantOrThrow(dependantId, encryptionKey);
    if (!dep.appBunkerEndpoint) throw new Error('Dependant has no app-bunker endpoint');
    if (dep.appBunkerEndpoint.pairingSecret === secret) return;
    const updated: DependantIdentity = {
      ...dep,
      appBunkerEndpoint: { ...dep.appBunkerEndpoint, pairingSecret: secret },
    };
    await writeDependantRecord(updated, encryptionKey);
  });
}

/** Clear the in-flight secret (after a successful connect). */
export function clearAppBunkerPairingSecret(
  dependantId: string,
  encryptionKey: string,
): Promise<void> {
  return runDependantWrite(async () => {
    const dep = await loadDependantOrThrow(dependantId, encryptionKey);
    if (!dep.appBunkerEndpoint) return;
    if (!dep.appBunkerEndpoint.pairingSecret) return;
    const updated: DependantIdentity = {
      ...dep,
      appBunkerEndpoint: { ...dep.appBunkerEndpoint, pairingSecret: undefined },
    };
    await writeDependantRecord(updated, encryptionKey);
  });
}

const appBunkerPairingListeners = new Set<() => void>();

/**
 * Hear of each change to a dependant's app pairings (one paired, bound again
 * or removed), once it is written. In memory only. The bunker listener signs in
 * to a relay as an app endpoint only while one of its pairings names that
 * relay, and uses this to drop the sign-in when the last such pairing goes.
 */
export function subscribeAppBunkerPairings(listener: () => void): () => void {
  appBunkerPairingListeners.add(listener);
  return () => { appBunkerPairingListeners.delete(listener); };
}

function notifyAppBunkerPairingsChanged(): void {
  for (const listener of appBunkerPairingListeners) listener();
}

/**
 * Compute the next pairings array for a successful app-route bind.
 * Throws `Error('pairing slot limit reached')` if the new pairing would
 * push the array past `TRUSTED_APP_PAIRING_CAP`. Idempotent on
 * `clientPubkey` — bumps `lastSeenAt` on a duplicate rather than
 * appending. Pure helper so tests can exercise without IDB.
 */
function nextPairingsForBind(
  current: TrustedAppPairing[],
  pairing: TrustedAppPairing,
): TrustedAppPairing[] {
  const lcClient = pairing.clientPubkey.toLowerCase();
  const existing = current.find(p => p.clientPubkey.toLowerCase() === lcClient);
  if (existing) {
    // A repeat bind adds the relay it arrived on to the ones already recorded.
    const relayUrls = (pairing.relayUrls ?? []).reduce<string[] | undefined>(
      (acc, url) => withPairingRelay(acc, url), existing.relayUrls);
    return current.map(p =>
      p.clientPubkey.toLowerCase() === lcClient
        ? {
            ...p,
            lastSeenAt: pairing.lastSeenAt ?? p.lastSeenAt ?? Math.floor(Date.now() / 1000),
            ...(relayUrls?.length ? { relayUrls } : {}),
          }
        : p,
    );
  }
  if (current.length >= TRUSTED_APP_PAIRING_CAP) {
    throw new Error('pairing slot limit reached');
  }
  return [...current, { ...pairing, clientPubkey: lcClient }];
}

/**
 * Append a new pairing. Throws `Error('pairing slot limit reached')` if
 * appending would exceed `TRUSTED_APP_PAIRING_CAP`. Idempotent on
 * `clientPubkey` — if a pairing with that pubkey already exists, updates
 * its `lastSeenAt` rather than appending a duplicate.
 *
 * **Prefer `addAppBunkerPairingAndClearSecret` for the connect-flow
 * path.** Splitting the bind-write from the secret-clear leaves a brief
 * window where the just-used secret is still valid in IDB and a second
 * concurrent connect from a different clientPubkey can pass the secret
 * check and consume an extra slot. This standalone variant remains for
 * tests + the rare path that doesn't own a paired secret.
 */
export function addAppBunkerPairing(
  dependantId: string,
  pairing: TrustedAppPairing,
  encryptionKey: string,
): Promise<void> {
  return runDependantWrite(async () => {
    const dep = await loadDependantOrThrow(dependantId, encryptionKey);
    if (!dep.appBunkerEndpoint) throw new Error('Dependant has no app-bunker endpoint');
    const nextPairings = nextPairingsForBind(dep.appBunkerEndpoint.pairings, pairing);
    const updated: DependantIdentity = {
      ...dep,
      appBunkerEndpoint: { ...dep.appBunkerEndpoint, pairings: nextPairings },
    };
    await writeDependantRecord(updated, encryptionKey);
  }).then(notifyAppBunkerPairingsChanged);
}

/**
 * Atomic version: appends the pairing AND clears the in-flight pairing
 * secret in a single `saveDependant` write. Used by the NIP-46 connect
 * handler (`onAppPairingComplete`) so a second `connect` from a
 * different clientPubkey arriving between the bind-write and the
 * secret-clear-write can NOT pass the secret check and consume a
 * second slot — the `bindingInFlightRef` guard in `useBunkerServer`
 * only covers the duration of this call, not the gap between two
 * separate writes.
 *
 * Throws `Error('pairing slot limit reached')` on cap; the dispatcher
 * surfaces this back to the consumer as the NIP-46 error.
 */
export function addAppBunkerPairingAndClearSecret(
  dependantId: string,
  pairing: TrustedAppPairing,
  encryptionKey: string,
): Promise<void> {
  return runDependantWrite(async () => {
    const dep = await loadDependantOrThrow(dependantId, encryptionKey);
    if (!dep.appBunkerEndpoint) throw new Error('Dependant has no app-bunker endpoint');
    const nextPairings = nextPairingsForBind(dep.appBunkerEndpoint.pairings, pairing);
    const updated: DependantIdentity = {
      ...dep,
      appBunkerEndpoint: {
        ...dep.appBunkerEndpoint,
        pairings: nextPairings,
        pairingSecret: undefined,
      },
    };
    await writeDependantRecord(updated, encryptionKey);
  }).then(notifyAppBunkerPairingsChanged);
}

/** Remove a pairing by clientPubkey. No-op if not present. */
export function removeAppBunkerPairing(
  dependantId: string,
  clientPubkey: string,
  encryptionKey: string,
): Promise<void> {
  return runDependantWrite(async () => {
    const dep = await loadDependantOrThrow(dependantId, encryptionKey);
    if (!dep.appBunkerEndpoint) return false;
    const lcClient = clientPubkey.toLowerCase();
    const next = dep.appBunkerEndpoint.pairings.filter(p => p.clientPubkey.toLowerCase() !== lcClient);
    if (next.length === dep.appBunkerEndpoint.pairings.length) return false;
    const updated: DependantIdentity = {
      ...dep,
      appBunkerEndpoint: { ...dep.appBunkerEndpoint, pairings: next },
    };
    await writeDependantRecord(updated, encryptionKey);
    return true;
  }).then(removed => { if (removed) notifyAppBunkerPairingsChanged(); });
}

/** Read-only view of pairings for a dependant. */
export async function listAppBunkerPairings(
  dependantId: string,
  encryptionKey: string,
): Promise<TrustedAppPairing[]> {
  const dep = await loadDependantOrThrow(dependantId, encryptionKey);
  return dep.appBunkerEndpoint?.pairings ? [...dep.appBunkerEndpoint.pairings] : [];
}

/**
 * Record that a paired app's `connect` arrived on `relayUrl` (see
 * pairing-relays.ts). No-op when the pairing is missing or already names it.
 */
export function addAppBunkerPairingRelay(
  dependantId: string,
  clientPubkey: string,
  relayUrl: string,
  encryptionKey: string,
): Promise<void> {
  return runDependantWrite(async () => {
    const dep = await loadDependantOrThrow(dependantId, encryptionKey);
    if (!dep.appBunkerEndpoint) return;
    const lcClient = clientPubkey.toLowerCase();
    const existing = dep.appBunkerEndpoint.pairings.find(p => p.clientPubkey.toLowerCase() === lcClient);
    if (!existing || pairingUsesRelay(existing.relayUrls, relayUrl)) return;
    const relayUrls = withPairingRelay(existing.relayUrls, relayUrl);
    if (!relayUrls.length) return;
    const next = dep.appBunkerEndpoint.pairings.map(p =>
      p.clientPubkey.toLowerCase() === lcClient ? { ...p, relayUrls } : p,
    );
    const updated: DependantIdentity = {
      ...dep,
      appBunkerEndpoint: { ...dep.appBunkerEndpoint, pairings: next },
    };
    await writeDependantRecord(updated, encryptionKey);
  });
}

/** Bump lastSeenAt for an existing pairing. No-op if missing. */
export function touchAppBunkerPairing(
  dependantId: string,
  clientPubkey: string,
  encryptionKey: string,
): Promise<void> {
  return runDependantWrite(async () => {
    const dep = await loadDependantOrThrow(dependantId, encryptionKey);
    if (!dep.appBunkerEndpoint) return;
    const lcClient = clientPubkey.toLowerCase();
    const existing = dep.appBunkerEndpoint.pairings.find(p => p.clientPubkey.toLowerCase() === lcClient);
    if (!existing) return;
    const now = Math.floor(Date.now() / 1000);
    const next = dep.appBunkerEndpoint.pairings.map(p =>
      p.clientPubkey.toLowerCase() === lcClient ? { ...p, lastSeenAt: now } : p,
    );
    const updated: DependantIdentity = {
      ...dep,
      appBunkerEndpoint: { ...dep.appBunkerEndpoint, pairings: next },
    };
    await writeDependantRecord(updated, encryptionKey);
  });
}

// --- Bunker Client Secret (encrypted) ---

const BUNKER_SECRET_KEY = 'bunkerSecret';

export async function saveBunkerSecret(clientSecret: string, encryptionKey: string): Promise<void> {
  const encrypted = await encryptSecret(clientSecret, encryptionKey);
  const db = await getDB();
  await db.put('identity', { id: BUNKER_SECRET_KEY, secret: encrypted });
}

export async function loadBunkerSecret(encryptionKey: string): Promise<string | null> {
  const db = await getDB();
  const record = await db.get('identity', BUNKER_SECRET_KEY);
  if (!record || !record.secret) return null;
  try {
    return await decryptSecret(record.secret, encryptionKey);
  } catch {
    return null;
  }
}

export async function deleteBunkerSecret(): Promise<void> {
  const db = await getDB();
  await db.delete('identity', BUNKER_SECRET_KEY);
}

/**
 * Every raw row of the `identity` store (the identity, every `dependant:` row
 * and the marker rows), as stored: NOT decrypted. Used to ask "does anything
 * still reference this Blossom blob?" (`blob-deletion.ts`): the hash and URL
 * fields are routing fields kept in clear, so this costs no decryption and
 * cannot be fooled by a stale React copy.
 */
export async function listIdentityStoreRows(): Promise<unknown[]> {
  const db = await getDB();
  return db.getAll('identity');
}

// --- Install uploader secret (encrypted) ---
// One `identity`-store row keyed 'installUploaderSecret': 32 random bytes,
// hex, encrypted with the unlock key — same pattern as `bunkerSecret`. It is
// the HMAC key behind the Blossom uploader keys (`blossom-uploader.ts`): only
// this install can rebuild a blob's uploader key, so only it can sign that
// blob's DELETE. Never synced, never on a wire; `purgeAllUserData` clears it
// with the rest of the `identity` store.

const UPLOADER_SECRET_KEY = 'installUploaderSecret';

async function openUploaderSecret(encrypted: string, encryptionKey: string): Promise<Uint8Array> {
  const hex = await decryptSecret(encrypted, encryptionKey);
  if (!/^[0-9a-f]{64}$/.test(hex)) throw new Error('Uploader secret is unreadable');
  return hexToBytes(hex);
}

/**
 * The install's uploader secret, created on first use. The caller zero-fills
 * the returned bytes. A stored row that cannot be read throws rather than
 * being replaced: a new secret would orphan every earlier upload's delete key.
 * The create is a get-then-put in ONE transaction, so two racing first uses
 * (two tabs, two uploads) end up sharing the row that landed first.
 */
export async function getOrCreateUploaderSecret(encryptionKey: string): Promise<Uint8Array> {
  const db = await getDB();
  const existing = await db.get('identity', UPLOADER_SECRET_KEY);
  if (existing?.secret) return openUploaderSecret(existing.secret, encryptionKey);

  const fresh = crypto.getRandomValues(new Uint8Array(32));
  try {
    const encrypted = await encryptSecret(bytesToHex(fresh), encryptionKey);
    const tx = db.transaction('identity', 'readwrite');
    const raced = await tx.store.get(UPLOADER_SECRET_KEY);
    if (!raced?.secret) await tx.store.put({ id: UPLOADER_SECRET_KEY, secret: encrypted });
    await tx.done;
    if (!raced?.secret) return fresh.slice();
    return await openUploaderSecret(raced.secret, encryptionKey);
  } finally {
    fresh.fill(0);
  }
}

// --- Heartwood operator credential (encrypted) ---
// One `identity`-store row keyed 'heartwoodOperator', the whole credential
// JSON encrypted with the unlock key — same pattern as `bunkerSecret`.
// The operator key authorises kind-24134 device management (policy push,
// verdicts); see `heartwood-operator.ts` (family-bunker §11.1.4/9, C3 §5).

const HEARTWOOD_OPERATOR_KEY = 'heartwoodOperator';

export async function saveHeartwoodOperator(
  cred: HeartwoodOperatorCredential,
  encryptionKey: string,
): Promise<void> {
  const encrypted = await encryptSecret(JSON.stringify(cred), encryptionKey);
  const db = await getDB();
  await db.put('identity', { id: HEARTWOOD_OPERATOR_KEY, secret: encrypted });
}

/** Returns null when nothing is stored, the key is wrong, or the decrypted
 *  payload isn't a well-formed credential. */
export async function loadHeartwoodOperator(
  encryptionKey: string,
): Promise<HeartwoodOperatorCredential | null> {
  const db = await getDB();
  const record = await db.get('identity', HEARTWOOD_OPERATOR_KEY);
  if (!record || !record.secret) return null;
  try {
    const parsed: unknown = JSON.parse(await decryptSecret(record.secret, encryptionKey));
    return isHeartwoodOperatorCredential(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function deleteHeartwoodOperator(): Promise<void> {
  const db = await getDB();
  await db.delete('identity', HEARTWOOD_OPERATOR_KEY);
}

// Operator keys for OTHER Heartwoods (a second device holding some of the
// owner's personas). One encrypted row holding the list; the primary device's
// key stays in its own row above, which the family policy push keys off.
const EXTRA_HEARTWOOD_OPERATORS_KEY = 'heartwoodOperatorsExtra';

export async function saveExtraHeartwoodOperators(
  creds: HeartwoodOperatorCredential[],
  encryptionKey: string,
): Promise<void> {
  const db = await getDB();
  if (creds.length === 0) { await db.delete('identity', EXTRA_HEARTWOOD_OPERATORS_KEY); return; }
  const encrypted = await encryptSecret(JSON.stringify(creds), encryptionKey);
  await db.put('identity', { id: EXTRA_HEARTWOOD_OPERATORS_KEY, secret: encrypted });
}

let extraOperatorWrites: Promise<unknown> = Promise.resolve();

/**
 * Load → change → save the other-Heartwood operator keys, one writer at a
 * time, against what is stored rather than an in-memory copy (which is empty
 * until the unlock load lands, so an import straight after unlock would
 * otherwise save over the keys already there). Resolves to the saved list.
 */
export function updateExtraHeartwoodOperators(
  encryptionKey: string,
  change: (creds: HeartwoodOperatorCredential[]) => HeartwoodOperatorCredential[],
): Promise<HeartwoodOperatorCredential[]> {
  const run = extraOperatorWrites.then(async () => {
    const next = change(await loadExtraHeartwoodOperators(encryptionKey));
    await saveExtraHeartwoodOperators(next, encryptionKey);
    return next;
  });
  extraOperatorWrites = run.catch(() => undefined);
  return run;
}

/** The stored other-Heartwood keys, read in turn with the writes above, so the unlock load never lands over a newer import. */
export function readExtraHeartwoodOperators(encryptionKey: string): Promise<HeartwoodOperatorCredential[]> {
  const run = extraOperatorWrites.then(() => loadExtraHeartwoodOperators(encryptionKey));
  extraOperatorWrites = run.catch(() => undefined);
  return run;
}

// Apps handed to a Heartwood (`lib/heartwood-handoff.ts`): the device answers
// them directly, so the phone's own NIP-46 server must stay silent for them,
// and Disconnect revokes the slot on the device. Encrypted like the rest.
const HEARTWOOD_HANDOFFS_KEY = 'heartwoodHandoffs';

export interface HeartwoodHandoffRecord {
  clientPubkey: string;
  appName: string;
  persona: string;
  deviceHex: string;
  targetHex: string;
  /**
   * Unknown when the phone locked before the device answered the mint (the
   * fingerprint is then empty too): the revoke finds the slot by the app's key.
   */
  slotIndex?: number;
  secretFingerprint: string;
  relay: string;
  createdAt: number;
}

function isHandoffRecord(v: unknown): v is HeartwoodHandoffRecord {
  if (!v || typeof v !== 'object') return false;
  const r = v as Record<string, unknown>;
  return typeof r.clientPubkey === 'string' && typeof r.persona === 'string' && typeof r.deviceHex === 'string'
    && typeof r.targetHex === 'string' && (r.slotIndex === undefined || typeof r.slotIndex === 'number')
    && typeof r.secretFingerprint === 'string'
    && typeof r.relay === 'string' && typeof r.createdAt === 'number' && typeof r.appName === 'string';
}

export async function saveHeartwoodHandoffs(records: HeartwoodHandoffRecord[], encryptionKey: string): Promise<void> {
  const db = await getDB();
  if (records.length === 0) { await db.delete('identity', HEARTWOOD_HANDOFFS_KEY); return; }
  const encrypted = await encryptSecret(JSON.stringify(records), encryptionKey);
  await db.put('identity', { id: HEARTWOOD_HANDOFFS_KEY, secret: encrypted });
}

let handoffWrites: Promise<unknown> = Promise.resolve();

/**
 * Load → change → save the hand-off records, one writer at a time, against
 * what is stored rather than an in-memory copy (which is empty while locked or
 * still loading). Resolves to the saved list.
 */
export function updateHeartwoodHandoffs(
  encryptionKey: string,
  change: (records: HeartwoodHandoffRecord[]) => HeartwoodHandoffRecord[],
): Promise<HeartwoodHandoffRecord[]> {
  const run = handoffWrites.then(async () => {
    const next = change(await loadHeartwoodHandoffs(encryptionKey));
    await saveHeartwoodHandoffs(next, encryptionKey);
    return next;
  });
  handoffWrites = run.catch(() => undefined);
  return run;
}

/**
 * The stored hand-off records, read in turn with the writes above, so a read
 * never lands after (and over) a newer write. For decisions that must not use
 * the in-memory copy, which is empty until the unlock load lands.
 */
export function readHeartwoodHandoffs(encryptionKey: string): Promise<HeartwoodHandoffRecord[]> {
  const run = handoffWrites.then(() => loadHeartwoodHandoffs(encryptionKey));
  handoffWrites = run.catch(() => undefined);
  return run;
}

/** Whether any hand-off record is stored at all. Needs no key, so a phone with none never asks for one. */
export async function hasHeartwoodHandoffsRow(): Promise<boolean> {
  const db = await getDB();
  return !!(await db.get('identity', HEARTWOOD_HANDOFFS_KEY));
}

export async function loadHeartwoodHandoffs(encryptionKey: string): Promise<HeartwoodHandoffRecord[]> {
  const db = await getDB();
  const record = await db.get('identity', HEARTWOOD_HANDOFFS_KEY);
  if (!record || !record.secret) return [];
  try {
    const parsed: unknown = JSON.parse(await decryptSecret(record.secret, encryptionKey));
    return Array.isArray(parsed) ? parsed.filter(isHandoffRecord) : [];
  } catch {
    return [];
  }
}

// Sign-in links (`lib/heartwood-signin-link.ts`): a Heartwood slot minted for
// one site's "Sign in with Signet", so the site signs on the device directly.
// Kept only so the slot can be revoked (a later sign-in from the same site, or
// Disconnect) and the place shown as held by the Heartwood. The slot's secret
// is never stored, only its fingerprint. Not a `HeartwoodHandoffRecord`: there
// is no client key, and a record without one would leak into the hand-off
// lookups. Encrypted like the rest.
const HEARTWOOD_SIGNIN_LINKS_KEY = 'heartwoodSignInLinks';

export interface HeartwoodSignInLinkRecord {
  origin: string;
  appName: string;
  /** The identity the slot serves (hex64, lowercase). */
  persona: string;
  deviceHex: string;
  /** The master the operator requests for this slot are addressed to. */
  targetHex: string;
  /** Unique on the device (random suffix): the slot is found again by it. */
  label: string;
  /** Unknown until the device has answered the mint. */
  slotIndex?: number;
  /** Empty until the device has answered the mint. */
  secretFingerprint: string;
  createdAt: number;
}

function isSignInLinkRecord(v: unknown): v is HeartwoodSignInLinkRecord {
  if (!v || typeof v !== 'object') return false;
  const r = v as Record<string, unknown>;
  return typeof r.origin === 'string' && typeof r.appName === 'string' && typeof r.persona === 'string'
    && typeof r.deviceHex === 'string' && typeof r.targetHex === 'string' && typeof r.label === 'string' && r.label.length > 0
    && (r.slotIndex === undefined || (typeof r.slotIndex === 'number' && Number.isInteger(r.slotIndex) && r.slotIndex >= 0))
    && typeof r.secretFingerprint === 'string' && typeof r.createdAt === 'number';
}

export async function saveHeartwoodSignInLinks(records: HeartwoodSignInLinkRecord[], encryptionKey: string): Promise<void> {
  const db = await getDB();
  if (records.length === 0) { await db.delete('identity', HEARTWOOD_SIGNIN_LINKS_KEY); return; }
  const encrypted = await encryptSecret(JSON.stringify(records), encryptionKey);
  await db.put('identity', { id: HEARTWOOD_SIGNIN_LINKS_KEY, secret: encrypted });
}

let signInLinkWrites: Promise<unknown> = Promise.resolve();

/**
 * Load → change → save the sign-in link records, one writer at a time,
 * against what is stored (never an in-memory copy). Resolves to the saved list.
 * A device call is never made inside `change`: the writes queue behind one another.
 */
export function updateHeartwoodSignInLinks(
  encryptionKey: string,
  change: (records: HeartwoodSignInLinkRecord[]) => HeartwoodSignInLinkRecord[],
): Promise<HeartwoodSignInLinkRecord[]> {
  const run = signInLinkWrites.then(async () => {
    const next = change(await loadHeartwoodSignInLinks(encryptionKey));
    await saveHeartwoodSignInLinks(next, encryptionKey);
    return next;
  });
  signInLinkWrites = run.catch(() => undefined);
  return run;
}

/** The stored records, read in turn with the writes above, so a read never lands over a newer write. */
export function readHeartwoodSignInLinks(encryptionKey: string): Promise<HeartwoodSignInLinkRecord[]> {
  const run = signInLinkWrites.then(() => loadHeartwoodSignInLinks(encryptionKey));
  signInLinkWrites = run.catch(() => undefined);
  return run;
}

/** Whether any sign-in link record is stored at all. Needs no key, so a phone with none never asks for one. */
export async function hasHeartwoodSignInLinksRow(): Promise<boolean> {
  const db = await getDB();
  return !!(await db.get('identity', HEARTWOOD_SIGNIN_LINKS_KEY));
}

export async function loadHeartwoodSignInLinks(encryptionKey: string): Promise<HeartwoodSignInLinkRecord[]> {
  const db = await getDB();
  const record = await db.get('identity', HEARTWOOD_SIGNIN_LINKS_KEY);
  if (!record || !record.secret) return [];
  try {
    const parsed: unknown = JSON.parse(await decryptSecret(record.secret, encryptionKey));
    return Array.isArray(parsed) ? parsed.filter(isSignInLinkRecord) : [];
  } catch {
    return [];
  }
}

export async function loadExtraHeartwoodOperators(encryptionKey: string): Promise<HeartwoodOperatorCredential[]> {
  const db = await getDB();
  const record = await db.get('identity', EXTRA_HEARTWOOD_OPERATORS_KEY);
  if (!record || !record.secret) return [];
  try {
    const parsed: unknown = JSON.parse(await decryptSecret(record.secret, encryptionKey));
    return Array.isArray(parsed) ? parsed.filter(isHeartwoodOperatorCredential) : [];
  } catch {
    return [];
  }
}

// --- Claimed Keeps (encrypted) ---
// One `identity`-store row keyed 'keeps': the whole account-level list of Keeps
// this account has claimed (K1d), JSON encrypted with the unlock key, same
// pattern as `heartwoodOperator`. It holds invite secrets, so it is encrypted.
// No IndexedDB version change. Shape and rules live in `keep-store.ts`.

const KEEPS_KEY = 'keeps';

export async function saveKeepsRow(value: unknown, encryptionKey: string): Promise<void> {
  const encrypted = await encryptSecret(JSON.stringify(value), encryptionKey);
  const db = await getDB();
  await db.put('identity', { id: KEEPS_KEY, secret: encrypted });
}

/**
 * The stored value, or null when nothing is stored. A row that is there but
 * cannot be read (wrong key, not JSON) throws, so a caller never mistakes it for
 * an empty list and saves over it.
 */
export async function loadKeepsRow(encryptionKey: string): Promise<unknown> {
  const db = await getDB();
  const record = await db.get('identity', KEEPS_KEY);
  if (!record || !record.secret) return null;
  return JSON.parse(await decryptSecret(record.secret, encryptionKey));
}

// One `identity`-store row keyed 'keepLookups': the keys a "Look for my Keep" lookup found a Keep under, so
// the next open re-asks for just that key. Encrypted like the Keeps row (it links a persona to a Keep), never
// in AppPreferences. Cleared by `purgeAllUserData` with the rest of the `identity` store.

const KEEP_LOOKUPS_KEY = 'keepLookups';

export async function saveKeepLookupsRow(value: unknown, encryptionKey: string): Promise<void> {
  const encrypted = await encryptSecret(JSON.stringify(value), encryptionKey);
  const db = await getDB();
  await db.put('identity', { id: KEEP_LOOKUPS_KEY, secret: encrypted });
}

/** The stored value, or null when nothing is stored. Throws when the row cannot be read. */
export async function loadKeepLookupsRow(encryptionKey: string): Promise<unknown> {
  const db = await getDB();
  const record = await db.get('identity', KEEP_LOOKUPS_KEY);
  if (!record || !record.secret) return null;
  return JSON.parse(await decryptSecret(record.secret, encryptionKey));
}

// --- Heartwood vault pubkeys (encrypted) ---
// One `identity`-store row keyed 'heartwoodVaultPubkeys': the vault pubkeys a
// paired Heartwood resolved for `get_public_key` + a `signet:vault:*` context,
// keyed `${purpose}:${index}` and pinned to the master pubkey they were
// resolved under. Public data, but encrypted like `bunkerSecret` anyway — the
// set of vault keys links this install to its backups on a relay. Cached so an
// unlock does not re-send a context `get_public_key`, which the device answers
// with an `NPUB AS` card it never remembers. See `vault-pubkey-cache.ts`.

const HEARTWOOD_VAULT_PUBKEYS_KEY = 'heartwoodVaultPubkeys';

export interface HeartwoodVaultPubkeys {
  masterPubkey: string;
  entries: Record<string, string>;
}

function isHeartwoodVaultPubkeys(value: unknown): value is HeartwoodVaultPubkeys {
  if (!value || typeof value !== 'object') return false;
  const v = value as { masterPubkey?: unknown; entries?: unknown };
  if (typeof v.masterPubkey !== 'string' || !/^[0-9a-f]{64}$/.test(v.masterPubkey)) return false;
  if (!v.entries || typeof v.entries !== 'object' || Array.isArray(v.entries)) return false;
  return Object.values(v.entries as Record<string, unknown>).every(pk => typeof pk === 'string' && /^[0-9a-f]{64}$/.test(pk));
}

export async function saveHeartwoodVaultPubkeys(record: HeartwoodVaultPubkeys, encryptionKey: string): Promise<void> {
  const encrypted = await encryptSecret(JSON.stringify(record), encryptionKey);
  const db = await getDB();
  await db.put('identity', { id: HEARTWOOD_VAULT_PUBKEYS_KEY, secret: encrypted });
}

/** Returns null when nothing is stored, the key is wrong, or the payload is malformed. */
export async function loadHeartwoodVaultPubkeys(encryptionKey: string): Promise<HeartwoodVaultPubkeys | null> {
  const db = await getDB();
  const record = await db.get('identity', HEARTWOOD_VAULT_PUBKEYS_KEY);
  if (!record || !record.secret) return null;
  try {
    const parsed: unknown = JSON.parse(await decryptSecret(record.secret, encryptionKey));
    return isHeartwoodVaultPubkeys(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function deleteHeartwoodVaultPubkeys(): Promise<void> {
  const db = await getDB();
  await db.delete('identity', HEARTWOOD_VAULT_PUBKEYS_KEY);
}

// --- Professional Persona Private Key (encrypted) ---
// Stored with key 'professionalPersona' in the identity store.
// Same AES-256-GCM pattern as the mnemonic and bunkerSecret.
// Spec: 2026-04-25-pro-surface-architecture-design.md §4.5.9

const PRO_PERSONA_KEY = 'professionalPersona';

/**
 * Save the Professional Persona private key encrypted to the identity store.
 * Uses the same AES-256-GCM/PBKDF2 pattern as the mnemonic.
 * Key: 'professionalPersona'
 */
export async function saveProPersonaEncrypted(
  privKey: string,
  passphrase: string,
): Promise<void> {
  const ciphertext = await encryptSecret(privKey, passphrase);
  const db = await getDB();
  await db.put('identity', { id: PRO_PERSONA_KEY, value: ciphertext, encrypted: true });
}

/**
 * Load and decrypt the Professional Persona private key.
 * Returns null if not yet stored (first-time Pro entry pending).
 */
export async function loadProPersonaDecrypted(
  passphrase: string,
): Promise<string | null> {
  const db = await getDB();
  const row = await db.get('identity', PRO_PERSONA_KEY) as
    { value: string; encrypted: boolean } | undefined;
  if (!row) return null;
  if (row.encrypted !== true) return null;
  try {
    return await decryptSecret(row.value, passphrase);
  } catch {
    return null;
  }
}

/**
 * Delete the stored Professional Persona private key.
 * Called when the identity is fully deleted or re-derived.
 */
export async function deleteProPersonaRecord(): Promise<void> {
  const db = await getDB();
  await db.delete('identity', PRO_PERSONA_KEY);
}

/**
 * Purge ALL user data from all IndexedDB object stores.
 * Called during identity deletion to ensure no orphaned PII remains.
 */
export async function purgeAllUserData(): Promise<void> {
  forgetDerivedKeys();
  forgetSyncCacheKeys();
  clearQrCardPrefs();
  clearKeepNicknames();
  clearGameChoices();
  const db = await getDB();
  // On the rules-cache queue, so a child-rules save still encrypting when the
  // purge started lands before the clear rather than after it.
  await childRulesCacheQueue.run(() => db.clear('identity'));
  await db.clear('contacts');
  await db.clear('child-settings');
  await db.clear('preferences');
  await db.clear('documents');
  await db.clear('credentials');
  if (db.objectStoreNames.contains('originPolicies')) {
    await db.clear('originPolicies');
  }
  if (db.objectStoreNames.contains('connectedClients')) {
    await db.clear('connectedClients');
    notifyConnectedClientsChanged();
  }
  if (db.objectStoreNames.contains('grants')) {
    await db.clear('grants');
  }
  if (db.objectStoreNames.contains('pairedChild')) {
    await db.clear('pairedChild');
  }
  if (db.objectStoreNames.contains('pairedChildStatus')) {
    await db.clear('pairedChildStatus');
  }
  if (db.objectStoreNames.contains('pairedChildPersonaRevision')) {
    await db.clear('pairedChildPersonaRevision');
  }
  if (db.objectStoreNames.contains('publicProfileSignAuth')) {
    await db.clear('publicProfileSignAuth');
  }
  if (db.objectStoreNames.contains('professionalRegistry')) {
    await db.clear('professionalRegistry');
  }
  if (db.objectStoreNames.contains('professionalSignetJson')) {
    await db.clear('professionalSignetJson');
  }
  if (db.objectStoreNames.contains('proDirectorySeen')) {
    await db.clear('proDirectorySeen');
  }
  if (db.objectStoreNames.contains('ken')) {
    await db.clear('ken');
  }
  if (db.objectStoreNames.contains('contactAvatars')) await db.clear('contactAvatars');
  if (db.objectStoreNames.contains('gracePeriodState')) await db.clear('gracePeriodState');
  if (db.objectStoreNames.contains('graceKey')) await db.clear('graceKey');
  if (db.objectStoreNames.contains('companionGrants')) await db.clear('companionGrants');
  if (db.objectStoreNames.contains('syncCache')) await db.clear('syncCache');
  if (db.objectStoreNames.contains('syncSeen')) await db.clear('syncSeen');
  if (db.objectStoreNames.contains('privateVaultState')) {
    await privateVaultQueue.run(() => db.clear('privateVaultState'));
  }
  if (db.objectStoreNames.contains('contactRecordsV2')) await db.clear('contactRecordsV2');
  if (db.objectStoreNames.contains('contactOpsV2')) await db.clear('contactOpsV2');
  forgetContactOperationsCache();
  forgetContactInviteVaultCache();
  if (db.objectStoreNames.contains('contactImportSources')) await db.clear('contactImportSources');
  // R-22 (fix round 1, minor 1): the grant wipe rides the SAME queue as every
  // other grant write. Outside it, a write already queued when the purge
  // started — a proposal batch's `updateContactGrantV2`, a projection's
  // publish-state write, a rail merge's `saveContactGrantV2` — could land
  // AFTER the clear and re-put a row carrying a rail PRIVATE KEY into a
  // database the owner just asked to be emptied. Queuing it means the wipe is
  // ordered against those writes: anything queued before it is flushed first
  // and then cleared, and anything queued after it starts from an empty store
  // (`updateContactGrantV2` finds no row and writes nothing; only an explicit
  // `saveContactGrantV2` could create one, which is a fresh approval, not
  // residue). The `getDB()` handle above is reused deliberately — reopening
  // inside the task would race the purge's own connection.
  if (db.objectStoreNames.contains('contactGrantsV2')) {
    await grantWriteQueue.run(() => db.clear('contactGrantsV2'));
  }
  if (db.objectStoreNames.contains('childRules')) {
    forgetChildRuleCache();
    await db.clear('childRules');
  }
  forgetContactPictureKeys();
  if (db.objectStoreNames.contains('contactPictures')) await db.clear('contactPictures');
  if (db.objectStoreNames.contains('knownPlaces')) {
    await db.clear('knownPlaces');
    notifyKnownPlacesChanged();
  }
  // NIP-55 caller grants live in localStorage (not IDB), so the store clears
  // above never reached them. Callers must re-ask after a purge.
  try { localStorage.removeItem(NIP55_GRANTS_KEY); } catch { /* storage unavailable */ }
  notifyStorageGrantsPurged();
}

// --- Known places (v28) ---

const knownPlaceListeners = new Set<() => void>();

/** Notify mounted views after a known-places write commits. */
export function subscribeKnownPlaces(listener: () => void): () => void {
  knownPlaceListeners.add(listener);
  return () => { knownPlaceListeners.delete(listener); };
}

function notifyKnownPlacesChanged(): void {
  for (const listener of knownPlaceListeners) listener();
}

const purgeListeners = new Set<() => void>();

/** Fires after `purgeAllUserData` has emptied localStorage-held grants. */
export function subscribePurge(listener: () => void): () => void {
  purgeListeners.add(listener);
  return () => { purgeListeners.delete(listener); };
}

function notifyStorageGrantsPurged(): void {
  for (const listener of purgeListeners) listener();
}

export async function listKnownPlaces(): Promise<KnownPlace[]> {
  const db = await getDB();
  return db.getAll('knownPlaces');
}

export async function listKnownPlacesForPubkey(pubkey: string): Promise<KnownPlace[]> {
  const db = await getDB();
  return db.getAllFromIndex('knownPlaces', 'by-pubkey', pubkey.toLowerCase());
}

/**
 * Record one observation of a place in a single readwrite transaction: read
 * by id, merge (keeps firstAt / alias / pinned), `uses + 1`, `lastAt = now`.
 */
export async function upsertKnownPlace(input: KnownPlaceInput): Promise<KnownPlace | null> {
  const clean = normaliseKnownPlaceInput(input);
  if (!clean) return null;
  const db = await getDB();
  const tx = db.transaction('knownPlaces', 'readwrite');
  const id = `${clean.placeKey}:${clean.pubkey}`;
  const existing: KnownPlace | undefined = await tx.store.get(id);
  const next = mergeKnownPlace(existing, clean, Math.floor(Date.now() / 1000));
  await tx.store.put(next);
  await tx.done;
  notifyKnownPlacesChanged();
  return next;
}

async function patchKnownPlace(id: string, patch: (row: KnownPlace) => KnownPlace): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('knownPlaces', 'readwrite');
  const existing: KnownPlace | undefined = await tx.store.get(id);
  if (existing) await tx.store.put(patch(existing));
  await tx.done;
  notifyKnownPlacesChanged();
}

export async function setKnownPlaceAlias(id: string, alias: string): Promise<void> {
  const trimmed = sanitizeDisplayName(typeof alias === 'string' ? alias : '', 64);
  await patchKnownPlace(id, (row) => {
    const { alias: _drop, ...rest } = row;
    return trimmed ? { ...rest, alias: trimmed } : rest;
  });
}

export async function setKnownPlacePinned(id: string, pinned: boolean): Promise<void> {
  await patchKnownPlace(id, (row) => {
    const { pinned: _drop, ...rest } = row;
    return pinned ? { ...rest, pinned: true } : rest;
  });
}

export async function deleteKnownPlace(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('knownPlaces', id);
  notifyKnownPlacesChanged();
}

/** Delete every row for one place (all identities that know it). */
export async function deleteKnownPlacesForPlace(placeKey: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('knownPlaces', 'readwrite');
  const keys = await tx.store.index('by-place').getAllKeys(placeKey);
  for (const key of keys) await tx.store.delete(key);
  await tx.done;
  notifyKnownPlacesChanged();
}

// --- Contact pictures (v27) ---
// Device-local thumbnails: `kind0:<pubkey>` (downloaded from a contact's
// kind-0 picture, only after the user's explicit consent) and
// `own:<directoryId>:<contactId>` (a picture the user chose). Never synced.

/** `gen`: the key generation the caller's run started under (`contactPictureGeneration`); stale ⇒ rejects, nothing written. */
export async function saveContactPicture(picture: ContactPicture, encryptionKey: string, gen?: number): Promise<void> {
  const row = await sealContactPicture(picture, encryptionKey, gen);
  const db = await getDB();
  // A lock can land while the key derives (600k PBKDF2) or the body encrypts;
  // re-check right before the write, which is the only step that persists.
  if (gen !== undefined && gen !== contactPictureGeneration()) throw new ContactPicturesLockedError();
  const tx = db.transaction(['contactPictures', 'privateVaultState'], 'readwrite');
  const directory = picture.id.startsWith('own:') ? picture.id.slice(4, picture.id.lastIndexOf(':')) : null;
  if (directory && await tx.objectStore('privateVaultState').get(`independence:closed:${directory}`)) {
    tx.abort(); await tx.done.catch(() => {});
    throw new Error('This contact directory was transferred and is read-only.');
  }
  await tx.objectStore('contactPictures').put(row);
  await tx.done;
}

export async function getContactPicture(id: string, encryptionKey: string, gen?: number): Promise<ContactPicture | null> {
  const db = await getDB();
  return openContactPicture(await db.get('contactPictures', id), encryptionKey, gen);
}

/** Every readable picture. Unreadable rows are skipped, never thrown. */
export async function listContactPictures(encryptionKey: string, gen?: number): Promise<ContactPicture[]> {
  const db = await getDB();
  const rows = await db.getAll('contactPictures');
  const out = await Promise.all(rows.map(r => openContactPicture(r, encryptionKey, gen)));
  return out.filter((p): p is ContactPicture => p !== null);
}

export async function deleteContactPicture(id: string, gen?: number): Promise<void> {
  const db = await getDB();
  if (gen !== undefined && gen !== contactPictureGeneration()) throw new ContactPicturesLockedError();
  await db.delete('contactPictures', id);
}

// --- Paired-child dependant-status cache ---

/**
 * Write the cached dependant status. Called by the child-side subscriber
 * hook after a successful NIP-44 decrypt of a guardian-published status
 * event. M10 (2026-07-02 audit): keyed by `record.dependantPubkey` — a
 * shared family device can hold multiple pairings, so a fixed row key
 * would let one child's status clobber another's.
 */
export async function savePairedChildStatus(record: Omit<DependantStatusRecord, 'id'>): Promise<void> {
  if (!HEX64.test(record.dependantPubkey)) {
    throw new Error('Invalid dependantPubkey');
  }
  const db = await getDB();
  const dependantPubkey = record.dependantPubkey.toLowerCase();
  await db.put('pairedChildStatus', { ...record, dependantPubkey, id: dependantPubkey });
}

/**
 * Read the cached status for a specific dependant. Returns null when no
 * event has ever been synced for that child (brand-new pair). Callers
 * treat a null as "dormant" per the OQ1-139 conservative-default
 * consensus.
 */
export async function loadPairedChildStatus(dependantPubkey: string): Promise<DependantStatusRecord | null> {
  if (!HEX64.test(dependantPubkey)) return null;
  const db = await getDB();
  const raw = await db.get('pairedChildStatus', dependantPubkey.toLowerCase()) as DependantStatusRecord | undefined;
  return raw ?? null;
}

/**
 * Drop the cached status for one dependant — called on unpair/remove.
 * (Full-logout purge already clears the whole `pairedChildStatus` store
 * directly — see `purgeAllUserData`.)
 */
export async function clearPairedChildStatus(dependantPubkey: string): Promise<void> {
  if (!HEX64.test(dependantPubkey)) return;
  const db = await getDB();
  await db.delete('pairedChildStatus', dependantPubkey.toLowerCase());
}

// --- Paired-child persona-inventory revision cache ---

const PAIRED_CHILD_PERSONA_REV_ID = 'paired-child-persona-rev';

/** Persist the latest applied revision (unix seconds). */
export async function savePairedChildPersonaRevision(revision: number): Promise<void> {
  const db = await getDB();
  await db.put('pairedChildPersonaRevision', { id: PAIRED_CHILD_PERSONA_REV_ID, revision });
}

/** Returns 0 when never synced. */
export async function loadPairedChildPersonaRevision(): Promise<number> {
  const db = await getDB();
  const raw = await db.get('pairedChildPersonaRevision', PAIRED_CHILD_PERSONA_REV_ID) as { revision: number } | undefined;
  return raw?.revision ?? 0;
}

/** Drop the cache — called on logout / delete / unpair. */
export async function clearPairedChildPersonaRevision(): Promise<void> {
  const db = await getDB();
  await db.delete('pairedChildPersonaRevision', PAIRED_CHILD_PERSONA_REV_ID);
}

// --- Paired-child record (child-device side of phone-as-family-bunker) ---
//
// Single-row store. See `PairedChildRecord` in types.ts and
// Private fields (`bunkerUri`,
// `clientKeypair.privateKey`) are encrypted at rest with the device PIN-
// derived key so a dumped IDB can't leak the pairing credentials.

const HEX64 = /^[0-9a-f]{64}$/i;

/**
 * Shape of the public meta returned by `listPairedChildMetas` — the
 * same fields `peekPairedChildMeta` used to return, now multi-row. No
 * encrypted fields ever cross this boundary, so callers can read it
 * before the user has unlocked the device (the picker relies
 * on this — it needs the display names to render before decryption).
 */
export interface PairedChildMeta {
  dependantPubkey: string;
  dependantName: string;
  pairedAt: number;
}

export async function savePairedChild(record: Omit<PairedChildRecord, 'id' | 'encrypted'>, encryptionKey: string): Promise<void> {
  if (!encryptionKey || encryptionKey.length < 8) {
    throw new Error('Encryption key required');
  }
  if (typeof record.bunkerUri !== 'string' || !record.bunkerUri.startsWith('bunker://')) {
    throw new Error('Invalid bunkerUri');
  }
  if (!HEX64.test(record.clientKeypair.publicKey) || !HEX64.test(record.clientKeypair.privateKey)) {
    throw new Error('Invalid client keypair');
  }
  if (!HEX64.test(record.dependantPubkey)) {
    throw new Error('Invalid dependantPubkey');
  }
  if (typeof record.dependantName !== 'string' || record.dependantName.length === 0) {
    throw new Error('Invalid dependantName');
  }
  if (record.guardianPubkey !== undefined && !HEX64.test(record.guardianPubkey)) {
    throw new Error('Invalid guardianPubkey');
  }
  const direct = directPairingFields(record);
  const encryptedUri = await encryptSecret(record.bunkerUri, encryptionKey);
  const encryptedPriv = await encryptSecret(record.clientKeypair.privateKey, encryptionKey);
  const dependantPubkey = record.dependantPubkey.toLowerCase();
  const stored: PairedChildRecord = {
    // After multi-pairing support, the keyPath IS the dependant pubkey — one row per child.
    id: dependantPubkey,
    bunkerUri: encryptedUri,
    clientKeypair: {
      publicKey: record.clientKeypair.publicKey.toLowerCase(),
      privateKey: encryptedPriv,
    },
    dependantPubkey,
    dependantName: record.dependantName,
    pairedAt: record.pairedAt,
    hasPaired: record.hasPaired ?? false,
    encrypted: true,
    ...(record.guardianPubkey ? { guardianPubkey: record.guardianPubkey.toLowerCase() } : {}),
    ...direct,
  };
  const db = await getDB();
  await db.put('pairedChild', stored);
}

const STRICT_HEX64 = /^[0-9a-f]{64}$/;
const APPROVAL_STATES: readonly string[] = ['approved', 'waiting', 'failed', 'deferred'];

/**
 * Validate the child-direct fields (all routing metadata, stored in clear).
 * A legacy record (no `mode`, or `'phone'`) carries none of them.
 */
function directPairingFields(record: Omit<PairedChildRecord, 'id' | 'encrypted'>): Partial<PairedChildRecord> {
  if (record.mode === undefined || record.mode === 'phone') return record.mode ? { mode: 'phone' } : {};
  if (record.mode !== 'heartwood-direct') throw new Error('Invalid pairing mode');
  const { railPubkey, personaPubkey, hwRelays, railRelay } = record;
  if (!railPubkey || !STRICT_HEX64.test(railPubkey) || !personaPubkey || !STRICT_HEX64.test(personaPubkey)) {
    throw new Error('Invalid direct pairing keys');
  }
  if (!Array.isArray(hwRelays) || hwRelays.length === 0 || hwRelays.length > 8 || !hwRelays.every(r => isValidRelayUrl(r))
    || !railRelay || !isValidRelayUrl(railRelay)) {
    throw new Error('Invalid direct pairing relays');
  }
  const personas = (record.personas ?? []).filter(p => STRICT_HEX64.test(p.pubkey)).slice(0, 32)
    .map(p => ({ pubkey: p.pubkey, name: p.name.slice(0, 100), role: p.role }));
  return {
    mode: 'heartwood-direct', railPubkey, personaPubkey, hwRelays: [...hwRelays], railRelay, personas,
    ...(record.identityApprovals ? { identityApprovals: cleanApprovals(record.identityApprovals) } : {}),
    ...(record.identityPressedAt ? { identityPressedAt: cleanPressedAt(record.identityPressedAt) } : {}),
  };
}

function cleanApprovals(a: Record<string, string>): Record<string, 'approved' | 'waiting' | 'failed' | 'deferred'> {
  const out: Record<string, 'approved' | 'waiting' | 'failed' | 'deferred'> = {};
  for (const [k, v] of Object.entries(a)) {
    if (STRICT_HEX64.test(k) && APPROVAL_STATES.includes(v)) out[k] = v as 'approved' | 'waiting' | 'failed' | 'deferred';
  }
  return out;
}

function cleanPressedAt(a: Record<string, unknown>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(a)) {
    if (STRICT_HEX64.test(k) && typeof v === 'number' && Number.isFinite(v) && v > 0) out[k] = v;
  }
  return out;
}

/**
 * Persist the identity-approval ceremony state and, when given, when each
 * persona was last pressed (clear routing metadata, like the states).
 */
export async function setPairedChildIdentityApprovals(
  dependantPubkey: string,
  approvals: Record<string, 'approved' | 'waiting' | 'failed' | 'deferred'>,
  pressedAt?: Record<string, number>,
): Promise<void> {
  if (!HEX64.test(dependantPubkey)) return;
  const db = await getDB();
  const tx = db.transaction('pairedChild', 'readwrite');
  const raw = await tx.store.get(dependantPubkey.toLowerCase()) as PairedChildRecord | undefined;
  if (raw?.mode === 'heartwood-direct') {
    await tx.store.put({
      ...raw, identityApprovals: cleanApprovals(approvals),
      ...(pressedAt ? { identityPressedAt: cleanPressedAt(pressedAt) } : {}),
    });
  }
  await tx.done;
}

// --- Child-direct rules cache (spec §5.2) ---
//
// The last guardian → child rules payload, so the child enforces offline.
// Encrypted identity-store row, one per paired dependant. Absent ⇒ null ⇒
// the gate fails closed (asks for everything).

const CHILD_RULES_CACHE_PREFIX = 'childRulesCache:';
/** Guardian-local child-direct rows (approved-once kinds, verdict history, pending revokes). Not identities. */
const CHILD_DIRECT_ROW_PREFIX = 'childDirect:';

/**
 * Saves and clears of the rules cache, one at a time in call order. The child's
 * phone saves every newer payload it receives without awaiting, and each save
 * spends a variable time in PBKDF2 before its put: unordered, an older payload
 * could land after a newer one, or after the clear on unpairing, and be what
 * the phone enforces offline after its next unlock. Not re-entrant: no task
 * here may call another queued function.
 */
const childRulesCacheQueue = createSerialQueue();

export async function saveChildRulesCache(dependantPubkey: string, payload: ChildRulesPayload, encryptionKey: string): Promise<void> {
  if (!HEX64.test(dependantPubkey)) throw new Error('Invalid dependantPubkey');
  return childRulesCacheQueue.run(async () => {
    const secret = await encryptSecret(JSON.stringify(payload), encryptionKey);
    const db = await getDB();
    await db.put('identity', { id: CHILD_RULES_CACHE_PREFIX + dependantPubkey.toLowerCase(), secret });
  });
}

/** Null when absent, undecryptable, or not a payload for this dependant. */
export async function loadChildRulesCache(dependantPubkey: string, encryptionKey: string): Promise<ChildRulesPayload | null> {
  if (!HEX64.test(dependantPubkey)) return null;
  const db = await getDB();
  const row = await db.get('identity', CHILD_RULES_CACHE_PREFIX + dependantPubkey.toLowerCase());
  if (!row || typeof row.secret !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(await decryptSecret(row.secret, encryptionKey));
    if (!parsed || typeof parsed !== 'object') return null;
    const p = parsed as ChildRulesPayload;
    if (p.v !== 1 || p.dependantId !== dependantPubkey.toLowerCase() || !Array.isArray(p.rules)
      || !Array.isArray(p.ceilingKinds) || !Array.isArray(p.disconnectedApps) || !Number.isSafeInteger(p.updatedAt)) return null;
    // The ready check's reading: a malformed one is dropped (the child falls back to its own answers).
    if (p.approved !== undefined && !(Array.isArray(p.approved) && p.approved.length <= 32 && p.approved.every(x => typeof x === 'string' && /^[0-9a-f]{64}$/.test(x)))) {
      const { approved: _drop, approvedAt: _at, ...rest } = p; void _drop; void _at;
      return rest;
    }
    // Its time, as the wire checks it (`isApprovedAt`): only with a reading, ms, never after `updatedAt`.
    if (p.approvedAt !== undefined && (p.approved === undefined || typeof p.approvedAt !== 'number' || !Number.isSafeInteger(p.approvedAt)
      || p.approvedAt < 1_600_000_000_000 || p.approvedAt > p.updatedAt)) {
      const { approvedAt: _drop, ...rest } = p; void _drop;
      return rest;
    }
    return p;
  } catch {
    return null;
  }
}

export async function clearChildRulesCache(dependantPubkey: string): Promise<void> {
  if (!HEX64.test(dependantPubkey)) return;
  return childRulesCacheQueue.run(async () => {
    const db = await getDB();
    await db.delete('identity', CHILD_RULES_CACHE_PREFIX + dependantPubkey.toLowerCase());
  });
}

export async function loadPairedChild(dependantPubkey: string, encryptionKey: string): Promise<PairedChildRecord | null> {
  if (!HEX64.test(dependantPubkey)) return null;
  const db = await getDB();
  const raw = await db.get('pairedChild', dependantPubkey.toLowerCase()) as PairedChildRecord | undefined;
  if (!raw) return null;
  if (!raw.encrypted) {
    // Defence: we only ever write encrypted records. An unencrypted one in the
    // store is either corruption or a manual devtools write — refuse to load.
    throw new Error('Paired-child record is not encrypted — refusing to load');
  }
  try {
    const bunkerUri = await decryptSecret(raw.bunkerUri, encryptionKey);
    const privateKey = await decryptSecret(raw.clientKeypair.privateKey, encryptionKey);
    return {
      ...raw,
      bunkerUri,
      clientKeypair: { ...raw.clientKeypair, privateKey },
      encrypted: false,
    };
  } catch {
    return null; // wrong passphrase or corrupted ciphertext
  }
}

/**
 * Public metas for every pairing stored on this device. Callers render
 * the picker list from this — no encrypted fields, no PIN required.
 * Sorted by `pairedAt` descending so the most-recently-paired child
 * shows first.
 */
export async function listPairedChildMetas(): Promise<PairedChildMeta[]> {
  const db = await getDB();
  const all = await db.getAll('pairedChild') as PairedChildRecord[];
  const metas = all
    .filter(r => typeof r.dependantPubkey === 'string' && HEX64.test(r.dependantPubkey))
    .map(r => ({
      dependantPubkey: r.dependantPubkey,
      dependantName: r.dependantName,
      pairedAt: r.pairedAt,
    }));
  return metas.sort((a, b) => b.pairedAt - a.pairedAt);
}

export async function clearPairedChild(dependantPubkey: string): Promise<void> {
  if (!HEX64.test(dependantPubkey)) return;
  const db = await getDB();
  await db.delete('pairedChild', dependantPubkey.toLowerCase());
}

/** Drop every pairing on the device. Used on logout / delete. */
export async function clearAllPairedChildren(): Promise<void> {
  const db = await getDB();
  await db.clear('pairedChild');
}

/** Mark a successfully connected pairing without rewriting its encrypted fields
 * or discarding independently cached state. Never mark a replacement pairing. */
export async function markPairedChildConnected(dependantPubkey: string, encryptionKey: string): Promise<void> {
  if (!HEX64.test(dependantPubkey)) return;
  const db = await getDB(), id = dependantPubkey.toLowerCase();
  const raw = await db.get('pairedChild', id) as PairedChildRecord | undefined;
  if (!raw?.encrypted || raw.hasPaired) return;
  try {
    await decryptSecret(raw.bunkerUri, encryptionKey);
    await decryptSecret(raw.clientKeypair.privateKey, encryptionKey);
  } catch { return; }
  const tx = db.transaction('pairedChild', 'readwrite');
  const fresh = await tx.store.get(id) as PairedChildRecord | undefined;
  if (fresh?.encrypted && fresh.bunkerUri === raw.bunkerUri && fresh.clientKeypair.privateKey === raw.clientKeypair.privateKey
    && fresh.clientKeypair.publicKey === raw.clientKeypair.publicKey && fresh.guardianPubkey === raw.guardianPubkey) {
    await tx.store.put({ ...fresh, hasPaired: true });
  }
  await tx.done;
}

/**
 * Re-pair an existing PairedChildRecord against a fresh guardian endpoint.
 *
 * Used when the guardian's per-dep bunker endpoint has been revoked +
 * regenerated (typical reason: guardian replaced their phone — the random
 * endpoint keypair doesn't round-trip through mnemonic restore). The kid's
 * existing identity / PIN / audit cache / persona-revision cache MUST be
 * preserved; only the transport-level pairing fields change.
 *
 * Updates in place:
 *  - `bunkerUri` — new endpoint pubkey + secret
 *  - `clientKeypair` — caller may rotate (recommended; the new endpoint
 *    expects a fresh `connect` and rotating reduces correlation surface)
 *  - `hasPaired` — reset to `false` so the next session uses `connect`
 *    (not `reconnect`) and binds the new client pubkey server-side
 *  - `pairedAt` — refreshed to the re-pair timestamp
 *
 * Preserves: `id`, `dependantPubkey`, `dependantName`, encryption flag.
 *
 * The caller is responsible for verifying the new bunker URI's
 * `dependantPubkey` matches the existing record before invoking this —
 * see the gating policy (identity match
 * required; otherwise refuse with a clear "this code is for a different
 * identity" error).
 */
export async function repairPairedChild(
  dependantPubkey: string,
  newBunkerUri: string,
  newClientKeypair: { publicKey: string; privateKey: string },
  encryptionKey: string,
  /**
   * Guardian pubkey from the freshly-scanned re-pair QR (`parsed.guardianPubkey`).
   * Falls back to the existing record's value when the fresh QR predates
   * the `guardian=` param — pairing already trusted that guardian's
   * pubkey once, so preserving it on repair is not a downgrade.
   */
  newGuardianPubkey?: string,
): Promise<void> {
  const existing = await loadPairedChild(dependantPubkey, encryptionKey);
  if (!existing) throw new Error('No existing pairing to repair');
  await savePairedChild({
    bunkerUri: newBunkerUri,
    clientKeypair: newClientKeypair,
    dependantPubkey: existing.dependantPubkey,
    dependantName: existing.dependantName,
    pairedAt: Math.floor(Date.now() / 1000),
    hasPaired: false,
    guardianPubkey: newGuardianPubkey ?? existing.guardianPubkey,
  }, encryptionKey);
}

// --- Remembered grants (per-dependant, per-scope, per-origin sign-policy memory) ---
//
// Stored on the guardian phone only. See 2026-04-22 dependant-accounts spec
// §"Remembered grants". Keyed by compound key
// [dependantId, scope, origin].

function normaliseGrantKey(g: RememberedGrant): RememberedGrant {
  return { ...g, dependantId: g.dependantId.toLowerCase(), scope: g.scope.toLowerCase(), origin: g.origin.toLowerCase() };
}

export async function lookupGrant(dependantId: string, scope: string, origin: string): Promise<RememberedGrant | undefined> {
  const db = await getDB();
  const grant = await db.get('grants', [dependantId.toLowerCase(), scope.toLowerCase(), origin.toLowerCase()]) as RememberedGrant | undefined;
  if (!grant) return undefined;
  // Honour tombstones first — a revoked grant is invisible to callers
  // regardless of expiry or decision. Tombstones are soft-
  // deletes that survive in IDB so the revocation can propagate to the
  // guardian's other devices under last-write-wins sync.
  if (typeof grant.tombstonedAt === 'number' && grant.tombstonedAt > 0) return undefined;
  // Honour `expiresAt` — expired grants are invisible to callers. The record
  // itself stays in IDB until something explicitly removes it (future sweep
  // job when grant expiry cleanup lands).
  if (typeof grant.expiresAt === 'number' && grant.expiresAt > 0) {
    const nowSeconds = Math.floor(Date.now() / 1000);
    if (nowSeconds >= grant.expiresAt) return undefined;
  }
  return grant;
}

export async function saveGrant(grant: RememberedGrant): Promise<void> {
  if (!/^[0-9a-f]{64}$/i.test(grant.dependantId)) {
    throw new Error('Invalid dependantId — expected 64-char hex');
  }
  if (!grant.scope || typeof grant.scope !== 'string') {
    throw new Error('Invalid scope');
  }
  if (!grant.origin || typeof grant.origin !== 'string') {
    throw new Error('Invalid origin');
  }
  if (grant.decision !== 'allow' && grant.decision !== 'deny') {
    throw new Error('Invalid decision');
  }
  const db = await getDB();
  await db.put('grants', normaliseGrantKey(grant));
}

/**
 * Revoke a grant by marking it with a tombstone (soft-delete). The
 * record stays in IDB so the revocation can propagate to the guardian's
 * other devices via grants-sync — hard-deleting would mean the remote
 * device re-creates the grant on next merge. Tombstones are opaque to
 * `lookupGrant` and the default `listGrantsForDependant` view, but are
 * returned by `listAllGrantsIncludingTombstones` for the sync publisher.
 */
export async function revokeGrant(dependantId: string, scope: string, origin: string): Promise<void> {
  const db = await getDB();
  const key = [dependantId.toLowerCase(), scope.toLowerCase(), origin.toLowerCase()];
  const existing = await db.get('grants', key) as RememberedGrant | undefined;
  const now = Math.floor(Date.now() / 1000);
  if (!existing) {
    // Seed a tombstone record even when nothing local existed — the
    // other device might have an allow for this key that we need to
    // supersede on next sync.
    await db.put('grants', {
      dependantId: dependantId.toLowerCase(),
      scope: scope.toLowerCase(),
      origin: origin.toLowerCase(),
      decision: 'deny',
      decidedAt: now,
      tombstonedAt: now,
    } satisfies RememberedGrant);
    return;
  }
  await db.put('grants', { ...existing, tombstonedAt: now });
}

export async function listGrantsForDependant(dependantId: string): Promise<RememberedGrant[]> {
  const db = await getDB();
  const idx = db.transaction('grants').store.index('dependantId');
  const all = await idx.getAll(dependantId.toLowerCase()) as RememberedGrant[];
  return all.filter(g => !g.tombstonedAt || g.tombstonedAt <= 0);
}

/**
 * Returns only live (non-tombstoned) grants. The default list for UI
 * surfaces and pre-sync local reads.
 */
export async function listAllGrants(): Promise<RememberedGrant[]> {
  const db = await getDB();
  const all = await db.getAll('grants') as RememberedGrant[];
  return all.filter(g => !g.tombstonedAt || g.tombstonedAt <= 0);
}

/**
 * Returns every grant record including tombstones. Used by the grants
 * sync publisher so tombstones ride along to the remote device.
 * Do NOT use this for UI — callers would see revoked grants.
 */
export async function listAllGrantsIncludingTombstones(): Promise<RememberedGrant[]> {
  const db = await getDB();
  return db.getAll('grants') as Promise<RememberedGrant[]>;
}

export async function deleteGrantsForDependant(dependantId: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('grants', 'readwrite');
  const idx = tx.store.index('dependantId');
  const keys = await idx.getAllKeys(dependantId.toLowerCase());
  for (const k of keys) {
    await tx.store.delete(k as IDBValidKey);
  }
  await tx.done;
}

// --- Connected NIP-46 clients (bunker server) ---

const connectedClientListeners = new Set<() => void>();

/** Notify the mounted Connections view after a grant transaction commits. */
export function subscribeConnectedClients(listener: () => void): () => void {
  connectedClientListeners.add(listener);
  return () => { connectedClientListeners.delete(listener); };
}

function notifyConnectedClientsChanged(): void {
  for (const listener of connectedClientListeners) listener();
}

export async function getConnectedClient(clientPubkey: string): Promise<ConnectedClient | undefined> {
  const db = await getDB();
  return db.get('connectedClients', clientPubkey);
}

export async function listConnectedClients(): Promise<ConnectedClient[]> {
  const db = await getDB();
  return db.getAll('connectedClients');
}

export async function saveConnectedClient(client: ConnectedClient): Promise<void> {
  if (!/^[0-9a-f]{64}$/i.test(client.clientPubkey)) {
    throw new Error('Invalid clientPubkey — expected 64-char hex');
  }
  const db = await getDB();
  if (!db.objectStoreNames.contains('connectedClients')) {
    throw new Error('connectedClients store missing — IDB version may be outdated. Try refresh.');
  }
  await db.put('connectedClients', client);
  notifyConnectedClientsChanged();
}

/**
 * Record that a connected client's requests arrive on `relayUrl` (see
 * pairing-relays.ts), touching nothing else. No-op when the client is gone or
 * already names that relay.
 */
export async function addConnectedClientRelay(clientPubkey: string, relayUrl: string): Promise<void> {
  const db = await getDB();
  if (!db.objectStoreNames.contains('connectedClients')) return;
  const tx = db.transaction('connectedClients', 'readwrite');
  const existing: ConnectedClient | undefined = await tx.store.get(clientPubkey);
  let changed = false;
  if (existing && !pairingUsesRelay(existing.relayUrls, relayUrl)) {
    const relayUrls = withPairingRelay(existing.relayUrls, relayUrl);
    if (relayUrls.length) {
      await tx.store.put({ ...existing, relayUrls });
      changed = true;
    }
  }
  await tx.done;
  if (changed) notifyConnectedClientsChanged();
}

/**
 * Change the "ask each time" choice on a connected client without touching
 * anything else (`allowAlways` in particular, which also means "connected" for
 * the crypto gate). `askToSign: false` removes the field. No-op when the
 * client is gone.
 */
export async function updateConnectedClient(
  clientPubkey: string,
  patch: { askToSign: boolean },
): Promise<void> {
  const db = await getDB();
  if (!db.objectStoreNames.contains('connectedClients')) return;
  const tx = db.transaction('connectedClients', 'readwrite');
  const existing: ConnectedClient | undefined = await tx.store.get(clientPubkey);
  if (existing) {
    const { askToSign: _drop, ...rest } = existing;
    await tx.store.put(patch.askToSign ? { ...rest, askToSign: true } : rest);
  }
  await tx.done;
  if (existing) notifyConnectedClientsChanged();
}

export async function deleteConnectedClient(clientPubkey: string): Promise<void> {
  const db = await getDB();
  await db.delete('connectedClients', clientPubkey);
  notifyConnectedClientsChanged();
}

// ── Professional registry cache ─────────────────────────────────────────────

export interface ProfessionalRegistryCacheRow {
  /** `${registryId}:${identifier}` e.g. "GIAS:100000" */
  canonicalKey: string;
  record: import('./professional/types').RegulatedEntityRecord;
  fetchedAt: string;
}

export async function getProfessionalRegistryRecord(
  canonicalKey: string
): Promise<ProfessionalRegistryCacheRow | undefined> {
  return (await getDB()).get('professionalRegistry', canonicalKey);
}

export async function putProfessionalRegistryRecord(
  row: ProfessionalRegistryCacheRow
): Promise<void> {
  await (await getDB()).put('professionalRegistry', row);
}

// ── Professional signet.json cache ──────────────────────────────────────────

export interface ProfessionalSignetJsonCacheRow {
  /** Bare hostname e.g. "springfield-school.example" */
  canonicalDomain: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: Record<string, any>;
  fetchedAt: string;
}

export async function getSignetJsonCache(
  canonicalDomain: string
): Promise<ProfessionalSignetJsonCacheRow | undefined> {
  return (await getDB()).get('professionalSignetJson', canonicalDomain);
}

export async function putSignetJsonCache(
  row: ProfessionalSignetJsonCacheRow
): Promise<void> {
  await (await getDB()).put('professionalSignetJson', row);
}

// ── Verify-chain cache helpers (plan-alias wrappers) ──────────────────────────
// These thin wrappers bridge the verify-chain module's expected API to the
// canonical getProfessionalRegistryRecord / getSignetJsonCache functions above.

export interface ProRegistryCacheEntry {
  record: import('./professional/types').RegulatedEntityRecord;
  cachedAt: number;
}

/**
 * `professionKind` is required — the canonical store is keyed by
 * `${professionKind}:${identifier}`, and two DIFFERENT registries can
 * assign colliding identifiers of the same shape (e.g. a 6-digit GIAS URN
 * and a 6-digit SRA firm number). Looking up by identifier suffix alone
 * (pre-M5 behaviour) could return the WRONG profession's cached record —
 * see 2026-07-02 audit finding M5.
 */
export async function getProRegistryRecord(
  identifier: string,
  professionKind: string,
): Promise<ProRegistryCacheEntry | null> {
  const db = await getDB();
  const canonicalKey = `${professionKind}:${identifier}`;
  const match = await db.get('professionalRegistry', canonicalKey);
  if (!match) return null;
  return {
    record: match.record,
    cachedAt: new Date(match.fetchedAt).getTime(),
  };
}

export async function setProRegistryRecord(
  identifier: string,
  record: import('./professional/types').RegulatedEntityRecord
): Promise<void> {
  const canonicalKey = `${record.professionKind}:${identifier}`;
  await putProfessionalRegistryRecord({
    canonicalKey,
    record,
    fetchedAt: record.fetchedAt,
  });
}

export interface ProSignetJsonCacheEntry {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  json: Record<string, any>;
  cachedAt: number;
}

export async function getProSignetJson(
  domain: string
): Promise<ProSignetJsonCacheEntry | null> {
  const row = await getSignetJsonCache(domain);
  if (!row) return null;
  return {
    json: row.data,
    cachedAt: new Date(row.fetchedAt).getTime(),
  };
}

export async function setProSignetJson(
  domain: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  json: Record<string, any>
): Promise<void> {
  await putSignetJsonCache({
    canonicalDomain: domain,
    data: json,
    fetchedAt: new Date().toISOString(),
  });
}

/** See `getProRegistryRecord` for why `professionKind` is required (M5). */
export async function invalidateProRegistryRecord(identifier: string, professionKind: string): Promise<void> {
  const db = await getDB();
  await db.delete('professionalRegistry', `${professionKind}:${identifier}`);
}

export async function invalidateProSignetJson(domain: string): Promise<void> {
  await (await getDB()).delete('professionalSignetJson', domain);
}

/**
 * Persist the lead's directory-listing preference against the registry cache record.
 * A no-op if the record does not yet exist.
 */
export async function saveProDirectoryPreference(
  identifier: { kind: string; value: string },
  listed: boolean,
): Promise<void> {
  const db = await getDB();
  const key = `${identifier.kind}:${identifier.value}`;
  const existing = await db.get('professionalRegistry', key) as Record<string, unknown> | undefined;
  if (!existing) return;
  await db.put('professionalRegistry', { ...existing, directoryListed: listed });
}

// ─── Public profile sign-auth (kind-0 / kind-5 pre-authorisation) ──────────
//
// Per the per-persona public-profile design §5.4.1: when the guardian enables
// a dep persona's publicProfile, the bunker server should auto-sign the
// kid's subsequent kind-0 / kind-5 publish requests without prompting (the
// guardian already explicitly authorised the publish-on-behalf relationship
// at toggle time). Pre-auth records carry a TTL; expired records fall back
// to manual approval.

export interface PublicProfileSignAuthRecord {
  depId: string;
  personaPubkey: string;
  kidClientPubkey: string;
  kind: number;
  expiresAt: number;
  createdAt: number;
}

const PUBLIC_PROFILE_SIGN_AUTH_DEFAULT_TTL_S = 24 * 60 * 60;

/** Upsert a pre-auth record — refreshes TTL on each call. */
export async function savePublicProfileSignAuth(
  depId: string,
  personaPubkey: string,
  kidClientPubkey: string,
  kind: number,
  ttlSeconds: number = PUBLIC_PROFILE_SIGN_AUTH_DEFAULT_TTL_S,
): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  const rec: PublicProfileSignAuthRecord = {
    depId,
    personaPubkey: personaPubkey.toLowerCase(),
    kidClientPubkey: kidClientPubkey.toLowerCase(),
    kind,
    expiresAt: now + ttlSeconds,
    createdAt: now,
  };
  const db = await getDB();
  await db.put('publicProfileSignAuth', rec);
}

export async function getPublicProfileSignAuth(
  depId: string,
  personaPubkey: string,
  kidClientPubkey: string,
  kind: number,
): Promise<PublicProfileSignAuthRecord | undefined> {
  const db = await getDB();
  return db.get('publicProfileSignAuth', [
    depId,
    personaPubkey.toLowerCase(),
    kidClientPubkey.toLowerCase(),
    kind,
  ]) as Promise<PublicProfileSignAuthRecord | undefined>;
}

/** Returns true when a non-expired pre-auth exists for the tuple. */
export async function isPublicProfileSignAuthorised(
  depId: string,
  personaPubkey: string,
  kidClientPubkey: string,
  kind: number,
): Promise<boolean> {
  const rec = await getPublicProfileSignAuth(depId, personaPubkey, kidClientPubkey, kind);
  if (!rec) return false;
  const now = Math.floor(Date.now() / 1000);
  return rec.expiresAt > now;
}

export async function deletePublicProfileSignAuth(
  depId: string,
  personaPubkey: string,
  kidClientPubkey: string,
  kind: number,
): Promise<void> {
  const db = await getDB();
  await db.delete('publicProfileSignAuth', [
    depId,
    personaPubkey.toLowerCase(),
    kidClientPubkey.toLowerCase(),
    kind,
  ]);
}

/** Sweep expired pre-auth records. Called on `useBunkerServer` mount. */
export async function sweepExpiredPublicProfileSignAuth(): Promise<number> {
  const db = await getDB();
  const all = await db.getAll('publicProfileSignAuth') as PublicProfileSignAuthRecord[];
  const now = Math.floor(Date.now() / 1000);
  let removed = 0;
  for (const rec of all) {
    if (rec.expiresAt <= now) {
      await db.delete('publicProfileSignAuth', [rec.depId, rec.personaPubkey, rec.kidClientPubkey, rec.kind]);
      removed++;
    }
  }
  return removed;
}

/** Read-all for the GuardianSettings "Manage public-profile sign permissions" UI. */
export async function listPublicProfileSignAuthForDep(depId: string): Promise<PublicProfileSignAuthRecord[]> {
  const db = await getDB();
  const all = await db.getAll('publicProfileSignAuth') as PublicProfileSignAuthRecord[];
  return all.filter(r => r.depId === depId);
}

/**
 * Sweep all pre-auth records for a given `(depId, kidClientPubkey)` —
 * used when the dep's bunker endpoint is regenerated. Without this, an
 * attacker holding the *old* `kidClientPubkey` could continue to auto-
 * sign kind-0 / kind-5 events for the remaining TTL of any in-flight
 * records (up to 24 hours).
 *
 * Match is case-insensitive on `kidClientPubkey` to mirror the lowercase
 * normalisation in `savePublicProfileSignAuth`.
 */
export async function deletePublicProfileSignAuthByClient(
  depId: string,
  oldKidClientPubkey: string,
): Promise<number> {
  const db = await getDB();
  const target = oldKidClientPubkey.toLowerCase();
  const all = await db.getAll('publicProfileSignAuth') as PublicProfileSignAuthRecord[];
  let removed = 0;
  for (const rec of all) {
    if (rec.depId === depId && rec.kidClientPubkey === target) {
      await db.delete('publicProfileSignAuth', [rec.depId, rec.personaPubkey, rec.kidClientPubkey, rec.kind]);
      removed++;
    }
  }
  return removed;
}

/**
 * Sweep all pre-auth records for a given `(depId, personaPubkey)` — used
 * when an extra persona is removed from the dep. Without this, stale
 * pre-auth records for the deleted persona could persist for up to 24h
 * (TTL fallback); the persona itself is gone so the records are also
 * unreachable to legitimate flow but should be cleaned for hygiene and
 * to keep the §5.4.1 pre-auth UI accurate.
 *
 * Match is case-insensitive on `personaPubkey` to mirror the lowercase
 * normalisation in `savePublicProfileSignAuth`.
 */
export async function deletePublicProfileSignAuthByPersona(
  depId: string,
  personaPubkey: string,
): Promise<number> {
  const db = await getDB();
  const target = personaPubkey.toLowerCase();
  const all = await db.getAll('publicProfileSignAuth') as PublicProfileSignAuthRecord[];
  let removed = 0;
  for (const rec of all) {
    if (rec.depId === depId && rec.personaPubkey === target) {
      await db.delete('publicProfileSignAuth', [rec.depId, rec.personaPubkey, rec.kidClientPubkey, rec.kind]);
      removed++;
    }
  }
  return removed;
}

/**
 * LEGACY (spec §9, one release only). Read path for the retired no-lock handle,
 * kept so an identity created under it can be migrated onto a PIN/biometric.
 * There is no writer any more — `setupGrace` is gone. Delete this, the two
 * `endGrace*` helpers and the `'grace'` literal in `getAuthMethod` after the
 * migration release.
 */
// --- Grace Period State (v19) ---

/** Presence-only flag: a row exists iff this identity predates the lock requirement. */
export interface GraceState {
  id: string;       // identity id this marker row belongs to
}

export async function getGraceState(id: string): Promise<GraceState | undefined> {
  const db = await getDB();
  return db.get('gracePeriodState', id) as Promise<GraceState | undefined>;
}

export async function clearGraceState(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('gracePeriodState', id);
}

/**
 * LEGACY (spec §9, one release only). Read path for the retired no-lock handle,
 * kept so an identity created under it can be migrated onto a PIN/biometric.
 * There is no writer any more — `setupGrace` is gone. Delete this, the two
 * `endGrace*` helpers and the `'grace'` literal in `getAuthMethod` after the
 * migration release.
 */
// --- Grace Key (v19) ---

export interface GraceKeyRecord {
  id: 'current';
  handle: CryptoKey;   // non-extractable AES-GCM key
  wrapped: string;     // base64(iv || ciphertext) of the encryption key
}

export async function getGraceKey(): Promise<GraceKeyRecord | undefined> {
  const db = await getDB();
  return db.get('graceKey', 'current') as Promise<GraceKeyRecord | undefined>;
}

export async function clearGraceKey(): Promise<void> {
  const db = await getDB();
  await db.delete('graceKey', 'current');
}

// --- Child-direct guardian-local rows (spec §7; A24) ---
//
// Encrypted identity-store rows holding JSON. Each loader type-guards what it
// decrypts and returns an empty value for anything absent, undecryptable or
// malformed.

async function saveEncryptedJsonRow(id: string, value: unknown, encryptionKey: string): Promise<void> {
  const secret = await encryptSecret(JSON.stringify(value), encryptionKey);
  const db = await getDB();
  await db.put('identity', { id, secret });
}

async function loadEncryptedJsonRow(id: string, encryptionKey: string): Promise<unknown> {
  const db = await getDB();
  const row = await db.get('identity', id);
  if (!row || typeof row.secret !== 'string') return undefined;
  try { return JSON.parse(await decryptSecret(row.secret, encryptionKey)); } catch { return undefined; }
}

const CHILD_APPROVED_ONCE_ROW = CHILD_DIRECT_ROW_PREFIX + 'approvedOnce';
const CHILD_ASK_HISTORY_ROW = CHILD_DIRECT_ROW_PREFIX + 'askHistory';
const CHILD_PENDING_REVOKES_ROW = CHILD_DIRECT_ROW_PREFIX + 'pendingRevokes';

export type ApprovedOnceKinds = Record<string, { kind: number; until: number }[]>;

/** Approved-once kinds per dependant id (`until` unix seconds). */
export async function saveChildApprovedOnce(map: ApprovedOnceKinds, encryptionKey: string): Promise<void> {
  await saveEncryptedJsonRow(CHILD_APPROVED_ONCE_ROW, map, encryptionKey);
}

export async function loadChildApprovedOnce(encryptionKey: string): Promise<ApprovedOnceKinds> {
  const raw = await loadEncryptedJsonRow(CHILD_APPROVED_ONCE_ROW, encryptionKey);
  const out: ApprovedOnceKinds = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [dep, list] of Object.entries(raw as Record<string, unknown>)) {
    if (!HEX64.test(dep) || !Array.isArray(list)) continue;
    const ok = list.filter((a): a is { kind: number; until: number } => !!a && typeof a === 'object'
      && Number.isInteger((a as { kind: unknown }).kind) && (a as { kind: number }).kind >= 0 && (a as { kind: number }).kind <= 65535
      && Number.isSafeInteger((a as { until: unknown }).until)).map(a => ({ kind: a.kind, until: a.until }));
    if (ok.length > 0) out[dep] = ok;
  }
  return out;
}

/** Guardian-local verdict history (newest first, capped by the caller). Opaque JSON records. */
export async function saveChildAskHistory(entries: unknown[], encryptionKey: string): Promise<void> {
  await saveEncryptedJsonRow(CHILD_ASK_HISTORY_ROW, entries, encryptionKey);
}

export async function loadChildAskHistory(encryptionKey: string): Promise<unknown[]> {
  const raw = await loadEncryptedJsonRow(CHILD_ASK_HISTORY_ROW, encryptionKey);
  return Array.isArray(raw) ? raw : [];
}

/** A24: a child-direct slot revoke that could not be completed at removal time. */
export interface PendingChildRevoke { label: string; slotIndex: number; secretFingerprint: string; dependantId: string }

function isPendingChildRevoke(x: unknown): x is PendingChildRevoke {
  if (!x || typeof x !== 'object') return false;
  const o = x as Record<string, unknown>;
  return typeof o.label === 'string' && o.label.length <= 128 && Number.isSafeInteger(o.slotIndex) && (o.slotIndex as number) >= 0
    && typeof o.secretFingerprint === 'string' && /^[0-9a-f]{1,128}$/i.test(o.secretFingerprint)
    && typeof o.dependantId === 'string' && o.dependantId.length <= 128;
}

export async function listPendingChildRevokes(encryptionKey: string): Promise<PendingChildRevoke[]> {
  const raw = await loadEncryptedJsonRow(CHILD_PENDING_REVOKES_ROW, encryptionKey);
  return Array.isArray(raw) ? raw.filter(isPendingChildRevoke) : [];
}

/** A38: every read-modify-write of the pending-revoke row runs on one chain, so concurrent writers never lose a record. */
const pendingRevokeWrites = createSerialQueue();

export function addPendingChildRevoke(rec: PendingChildRevoke, encryptionKey: string): Promise<void> {
  return pendingRevokeWrites.run(async () => {
    const list = await listPendingChildRevokes(encryptionKey);
    if (list.some(r => r.slotIndex === rec.slotIndex && r.secretFingerprint.toLowerCase() === rec.secretFingerprint.toLowerCase())) return;
    await saveEncryptedJsonRow(CHILD_PENDING_REVOKES_ROW, [...list, rec], encryptionKey);
  });
}

export function removePendingChildRevoke(rec: Pick<PendingChildRevoke, 'slotIndex' | 'secretFingerprint'>, encryptionKey: string): Promise<void> {
  return pendingRevokeWrites.run(async () => {
    const list = await listPendingChildRevokes(encryptionKey);
    const next = list.filter(r => !(r.slotIndex === rec.slotIndex && r.secretFingerprint.toLowerCase() === rec.secretFingerprint.toLowerCase()));
    if (next.length !== list.length) await saveEncryptedJsonRow(CHILD_PENDING_REVOKES_ROW, next, encryptionKey);
  });
}

const GUARDIAN_ACTING_ROW = CHILD_DIRECT_ROW_PREFIX + 'guardianActing';

/** A48: signings this guardian phone made as a direct-paired child's persona (7 days, ≤1000). */
export async function loadGuardianActing(encryptionKey: string): Promise<GuardianActingEntry[]> {
  const raw = await loadEncryptedJsonRow(GUARDIAN_ACTING_ROW, encryptionKey);
  if (!Array.isArray(raw)) return [];
  return pruneGuardianActing(raw.map(parseGuardianActingEntry).filter((e): e is GuardianActingEntry => e !== null), Math.floor(Date.now() / 1000));
}

const guardianActingWrites = createSerialQueue();

/** Append one record (serialised read-modify-write; pruned on every write). */
export function appendGuardianActing(entry: GuardianActingEntry, encryptionKey: string): Promise<void> {
  return guardianActingWrites.run(async () => {
    const list = await loadGuardianActing(encryptionKey);
    const next = pruneGuardianActing([entry, ...list], Math.floor(Date.now() / 1000));
    await saveEncryptedJsonRow(GUARDIAN_ACTING_ROW, next, encryptionKey);
  });
}

const CHILD_READY_ROW = CHILD_DIRECT_ROW_PREFIX + 'readyCheck';

/**
 * Guardian's phone: the child-direct ready check's last result per direct
 * dependant (`useGuardianReadyChecks`). Encrypted, device-local, never on any
 * wire, and outside the dependant record so no dependant save or sync merge
 * can overwrite it. A record whose `pairing` no longer matches the
 * dependant's pairing (re-pair, unpair) is ignored and pruned on the next
 * write.
 */
export interface ChildReadyRecord {
  /** `dep.id:clientPubkey:slotIndex:secretFingerprint`, lowercase. */
  pairing: string;
  /** This phone's own row (its natural person) at the last check. Written as owed BEFORE a probe is sent. */
  guardian: 'owed' | 'confirmed' | 'unknown' | 'no-route' | 'full';
  /** The child's recorded identities at the last good reading; absent when the device did not report them. */
  approved?: string[];
  /** Unix ms. */
  at: number;
}
export type ChildReadyRecords = Record<string, ChildReadyRecord>;

const READY_OUTCOMES: readonly string[] = ['owed', 'confirmed', 'unknown', 'no-route', 'full'];

function parseChildReadyRecord(x: unknown): ChildReadyRecord | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  if (typeof o.pairing !== 'string' || o.pairing.length > 400 || typeof o.guardian !== 'string' || !READY_OUTCOMES.includes(o.guardian)
    || !Number.isSafeInteger(o.at)) return null;
  const out: ChildReadyRecord = { pairing: o.pairing, guardian: o.guardian as ChildReadyRecord['guardian'], at: o.at as number };
  if (o.approved !== undefined) {
    if (!Array.isArray(o.approved) || o.approved.length > 32 || !o.approved.every(a => typeof a === 'string' && /^[0-9a-f]{64}$/.test(a))) return null;
    out.approved = [...o.approved as string[]];
  }
  return out;
}

export async function loadChildReadyRecords(encryptionKey: string): Promise<ChildReadyRecords> {
  const raw = await loadEncryptedJsonRow(CHILD_READY_ROW, encryptionKey);
  const out: ChildReadyRecords = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [dep, rec] of Object.entries(raw as Record<string, unknown>)) {
    if (!HEX64.test(dep)) continue;
    const r = parseChildReadyRecord(rec);
    if (r) out[dep.toLowerCase()] = r;
  }
  return out;
}

const childReadyWrites = createSerialQueue();

/** Serialised read-modify-write of the whole row; `update` returns the new map (null: no change). */
export function updateChildReadyRecords(update: (current: ChildReadyRecords) => ChildReadyRecords | null, encryptionKey: string): Promise<void> {
  return childReadyWrites.run(async () => {
    const next = update(await loadChildReadyRecords(encryptionKey));
    if (next) await saveEncryptedJsonRow(CHILD_READY_ROW, next, encryptionKey);
  });
}

const CHILD_TRANSPORT_KEYS_ROW = CHILD_DIRECT_ROW_PREFIX + 'transportKeys';

/** Child phone: the local NIP-46 transport keypair per persona (encrypted identity-store row). */
export type ChildTransportKeys = Record<string, { publicKey: string; privateKey: string }>;

export async function saveChildTransportKeys(map: ChildTransportKeys, encryptionKey: string): Promise<void> {
  await saveEncryptedJsonRow(CHILD_TRANSPORT_KEYS_ROW, map, encryptionKey);
}

/** A45: the transport-keys row exists but will not decrypt/parse. */
export class ChildTransportKeysUnreadableError extends Error {
  constructor() {
    super('Your app connections could not be read on this phone. Lock and unlock to try again.');
    this.name = 'ChildTransportKeysUnreadableError';
  }
}

/**
 * Malformed entries are dropped; nothing stored ⇒ `{}`. A45: a stored row
 * that will not decrypt or parse THROWS `ChildTransportKeysUnreadableError`
 * — the caller must never mint over keys apps have already paired with.
 */
export async function loadChildTransportKeys(encryptionKey: string): Promise<ChildTransportKeys> {
  const db = await getDB();
  const row = await db.get('identity', CHILD_TRANSPORT_KEYS_ROW);
  const out: ChildTransportKeys = {};
  if (!row) return out;
  let raw: unknown;
  try {
    if (typeof row.secret !== 'string') throw new Error('no secret');
    raw = JSON.parse(await decryptSecret(row.secret, encryptionKey));
  } catch {
    throw new ChildTransportKeysUnreadableError();
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [persona, v] of Object.entries(raw as Record<string, unknown>)) {
    const o = v as { publicKey?: unknown; privateKey?: unknown } | null;
    if (!HEX64.test(persona) || !o || typeof o.publicKey !== 'string' || typeof o.privateKey !== 'string') continue;
    if (!HEX64.test(o.publicKey) || !HEX64.test(o.privateKey)) continue;
    out[persona] = { publicKey: o.publicKey, privateKey: o.privateKey };
  }
  return out;
}
