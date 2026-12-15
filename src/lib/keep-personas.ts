/**
 * Which persona does what for a Keep: who can sign (only a key this device
 * holds), what to call them, and which contacts they can invite.
 */
import type { DependantIdentity, EffectiveContact, SignetIdentity } from '../types';
import { contactBelongsToList } from './contacts-v2-membership';
import { contactIdentityLists } from './contacts-v2-identity-lists';
import { contactDisplayName, isHexPrefixLabel } from './contacts-v2-name';
import { shortNpub } from './nostr-follows';
import { isVisibleContact } from './contacts-v2-list';
import { LocalSigningBackend } from './signing-backend';
import type { KeepDeps } from './keep-service';

const HEX64 = /^[0-9a-f]{64}$/;

/**
 * A signing backend for the persona with this public key, only when this
 * device holds its private key (an unlocked identity). A persona whose key
 * lives on a bunker or a Heartwood has an empty `privateKey`, so it gets
 * null: Keeps are not available for it yet.
 */
export function localBackendFor(identity: SignetIdentity | null, pubkey: string): LocalSigningBackend | null {
  if (!identity || identity.encrypted || !HEX64.test(pubkey)) return null;
  const slots = [
    identity.naturalPerson, identity.persona, identity.professionalPersona,
    ...(identity.extraPersonas ?? []),
  ];
  const slot = slots.find(s => s && s.publicKey?.toLowerCase() === pubkey);
  if (!slot || !HEX64.test(slot.privateKey ?? '')) return null;
  try {
    const backend = new LocalSigningBackend(slot.privateKey);
    if (backend.activePublicKeyHex !== pubkey) { backend.destroy(); return null; }
    return backend;
  } catch {
    return null;
  }
}

/** Whether `localBackendFor` would succeed, without building a backend. */
export function holdsKeyFor(identity: SignetIdentity | null, pubkey: string): boolean {
  if (!identity || identity.encrypted || !HEX64.test(pubkey)) return false;
  const slots = [
    identity.naturalPerson, identity.persona, identity.professionalPersona,
    ...(identity.extraPersonas ?? []),
  ];
  return slots.some(s => s && s.publicKey?.toLowerCase() === pubkey && HEX64.test(s.privateKey ?? ''));
}

/** Persona public key -> the name the person gave it. */
export function personaNameMap(identity: SignetIdentity | null): Record<string, string> {
  return Object.fromEntries(contactIdentityLists(identity).map(l => [l.ownerIdentityPubkey, l.label]));
}

export interface AccountPersona { pubkey: string; name: string; canSign: boolean }

/**
 * Every persona of the account, in the order the contact lists use, and whether
 * this device can sign for it. The same universe as the contact lists: the
 * persona, the extra personas, the real-name persona when activated, the
 * professional one. A dependant's personas belong to the dependant's own record
 * and are never in it, so a Keep is never linked to a child's persona.
 */
export function accountPersonas(identity: SignetIdentity | null): AccountPersona[] {
  return contactIdentityLists(identity).map(l => ({
    pubkey: l.ownerIdentityPubkey, name: l.label, canSign: holdsKeyFor(identity, l.ownerIdentityPubkey),
  }));
}

/**
 * What the Keep service needs of this account: keys from the unlocked identity, the personas an All-my-personas Keep
 * links, and the keys of its children (null until they have been read), who may not host rooms.
 */
export function keepDepsFor(identity: SignetIdentity | null, encryptionKey: string, dependants: readonly DependantIdentity[] | null = null): KeepDeps {
  return {
    encryptionKey,
    backendFor: persona => localBackendFor(identity, persona),
    eligiblePersonas: () => accountPersonas(identity).filter(p => p.canSign).map(p => p.pubkey),
    // The real-identity key counts whether or not it has been activated: the lists above leave it out until then.
    ownPersonas: () => {
      const real = identity?.naturalPerson?.publicKey?.toLowerCase() ?? '';
      const listed = accountPersonas(identity).map(p => p.pubkey);
      return HEX64.test(real) && !listed.includes(real) ? [...listed, real] : listed;
    },
    personaName: persona => personaNameMap(identity)[persona] || `Persona ${persona.slice(0, 8)}`,
    childKeys: () => (dependants ? childrenOf(dependants).flatMap(c => c.keys) : null),
  };
}

export interface KeepChild { name: string; keys: string[] }

/** The children this account looks after, with every key they have. None of them may host rooms on a Keep. */
export function childrenOf(dependants: readonly DependantIdentity[]): KeepChild[] {
  return dependants.map(d => ({
    name: d.displayName || d.persona?.displayName || 'Your child',
    keys: [...new Set([d.id, d.naturalPerson?.publicKey, d.persona?.publicKey, ...(d.extraPersonas ?? []).map(p => p.publicKey)]
      .map(k => k?.toLowerCase() ?? '').filter(k => HEX64.test(k)))],
  }));
}

export interface InviteCandidate {
  contactId: string;
  name: string;
  tier: 'kin' | 'kith';
  /** The contact's persona key an invite is bound to: the first identity listed. */
  persona: string;
}

/**
 * The contacts `owner` can invite: on the owner persona's own list, visible,
 * not blocked, effective tier Kin or Kith (one-way Ken contacts are left out)
 * and with a key. A contact with several personas gives the first one listed.
 */
export function inviteCandidates(contacts: readonly EffectiveContact[], owner: string): InviteCandidate[] {
  const out: InviteCandidate[] = [];
  for (const c of contacts) {
    if (!isVisibleContact(c) || c.lifecycle !== 'active' || c.blocked) continue;
    if (c.effectiveTier !== 'kin' && c.effectiveTier !== 'kith') continue;
    if (!contactBelongsToList(c, owner)) continue;
    const persona = c.identities[0]?.pubkey?.toLowerCase();
    if (!persona || !HEX64.test(persona) || persona === owner) continue;
    out.push({ contactId: c.contactId, name: contactDisplayName(c), tier: c.effectiveTier, persona });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export interface HostCandidate extends InviteCandidate { child: boolean }

/**
 * Who `owner` can let host rooms: the same people they can invite. A contact is marked as a child when any of
 * their keys belongs to a child this account looks after, whichever key comes first on the contact.
 */
export function hostCandidates(contacts: readonly EffectiveContact[], owner: string, children: readonly KeepChild[]): HostCandidate[] {
  const childKeys = new Set(children.flatMap(c => c.keys));
  const keysOf = new Map(contacts.map(c => [c.contactId, (c.identities ?? []).map(i => i.pubkey?.toLowerCase())]));
  return inviteCandidates(contacts, owner).map(c => ({ ...c, child: !!keysOf.get(c.contactId)?.some(k => childKeys.has(k)) }));
}

/**
 * What to call the player behind a return pass (K1f), most known first: the name of the contact on `owner`'s
 * list that has this persona as one of its keys (any visible contact, blocked or not, since this only names them),
 * else the seat name the Keep reported, else the persona's short npub. A contact whose name is only a slice of
 * its key does not count as a name.
 */
export function passPlayerName(
  contacts: readonly EffectiveContact[] | null, owner: string, persona: string, seatName?: string,
): string {
  for (const c of contacts ?? []) {
    if (!isVisibleContact(c) || !contactBelongsToList(c, owner)) continue;
    const keys = (c.identities ?? []).map(i => i.pubkey?.toLowerCase());
    if (!keys.includes(persona)) continue;
    const name = (c.displayName ?? '').trim();
    if (name && !isHexPrefixLabel(name, keys.filter((k): k is string => !!k))) return contactDisplayName(c);
  }
  return seatName || shortNpub(persona);
}

export interface MyKeepUnlockInput {
  onMyKeep: boolean;
  loading: boolean;
  hasIdentity: boolean;
  pairedChild: boolean;
  authSetUp: boolean;
  /** The app holds the key, or is about to (a pending key). */
  unlocked: boolean;
  promptOpen: boolean;
  /** The prompt for this visit has already been shown (a cancel is left alone). */
  alreadyAsked: boolean;
}

/**
 * Whether opening My Keep should raise the PIN prompt. The saved Keeps are
 * encrypted and signing needs a persona's key, so a locked app asks, once per
 * visit, as other pages that need the key do.
 */
export function shouldPromptUnlockForMyKeep(i: MyKeepUnlockInput): boolean {
  if (!i.onMyKeep || i.unlocked || i.alreadyAsked || i.promptOpen) return false;
  return !i.loading && i.hasIdentity && !i.pairedChild && i.authSetUp;
}
