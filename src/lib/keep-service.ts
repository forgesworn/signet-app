/**
 * Claiming a Keep and managing who may play on it (K1d): the sending and
 * receiving side. Pure logic is in `keep-store.ts` and `keep-messages.ts`;
 * this file glues them to storage and relays.
 *
 * Everything the Keep must see is a gift wrap signed by `claimedBy`, so only
 * personas whose key this device holds (a `LocalSigningBackend`) can do it.
 * `deps.backendFor` returns null for any other persona and the caller shows
 * "Not available for this persona yet".
 */
import { bytesToHex } from '@noble/hashes/utils.js';
import type { NostrEvent, NostrFilter } from 'signet-protocol';
import { loadKeepLookupsRow, loadKeepsRow, saveKeepLookupsRow, saveKeepsRow } from './db';
import type { DecryptingSigningBackend } from './signing-backend';
import { publishWrappedToRelays } from './relay-publish';
import { fetchEventsWithReach, subscribeEvents } from './relay-service';
import { FETCH_EVENT_CAP } from './relay-limits';
import {
  claimRumor, inviteRumor, ownerAcceptRumor, ownersUpdateRumor, passesRequestRumor, revokeRumor, settingsRumor, unwrapKeepMessage, wrapForKeep,
  type InviteSpec, type KeepMessage,
} from './keep-messages';
import {
  KeepsUnreadableError, ackReadSince, advanceAckCursors, applyAck, applyKeepGames, applyPassReport, applySettingsAck, canComposeSettings, composeSettings,
  findKeep, markInviteSent, markPassRevokeSent, markPassesRequested, markRevokeSent, markSettingsSent, newPendingKeep, parseStoredKeeps,
  parseKeepLookups, passRevokesDue, passesRequestDue, repairKeep, resendDue, returnPassesOn, settingsDue, withInvite, withKeep, withLookupKey,
  type KeepScope, type StoredInvite, type StoredKeep,
} from './keep-store';
import {
  REVISION_LIMIT_TEXT, applyOwnersAck, canCompose, canUnlink, composeUpdate, isActiveOwner, isLinked, linkPersona, markOwnersSent, ownersDue, pickSigner, reconcileKeep,
  retryGames, setSection, unlinkPersona, type ReconcileContext,
} from './keep-owners';
import { closeRoomMessage, hostGrantMessage, validLimits, type HostLimits } from './keep-host-wire';
import {
  HOST_REV_LIMIT_TEXT, HOST_STUCK_TEXT, addHost, applyHostAnswer, applyHostReport, canChangeHost, changeHost, closeRoom, forgetHost, hostStuck, hostsDue, markHostsSent, retryHost, revokeHost,
  type StoredHost,
} from './keep-hosts';
import type { KeepPairLink } from './keep-link';
import { KeepDirectError, answersAs, claimDirect, directErrorText, directHttp, readDirectReports, readKeepInfo, requireMoveProof, sendDirect, type DirectHttp } from './keep-direct';
import { DEFAULT_KEEP_GAME, isKeepGame } from './keep-games';
import { isNativeApp } from './native';
import { KEEP_GUEST_PASS_S, KEEP_HOST_MAX_LIFETIME_S, KEEP_PERSONAL_INVITE_S, KEEP_SECTION_GAMES } from './keep-wire';

export interface KeepDeps {
  encryptionKey: string;
  /** The signing backend for a persona this device holds the key of; null otherwise. */
  backendFor: (persona: string) => DecryptingSigningBackend | null;
  /**
   * Every persona of the account this device can sign for, dependants left out (K1e). An
   * `all` Keep links these, new ones too. Absent: nothing is linked by itself.
   */
  eligiblePersonas?: () => string[];
  /**
   * Every persona of this account, whether or not this phone holds its key (one held by a remote signer counts). None
   * of them may be given room to host. Absent: only `eligiblePersonas` are known.
   */
  ownPersonas?: () => string[];
  /** The name the person gave a persona, for the label of its games invite. */
  personaName?: (persona: string) => string;
  /** Every key of every child this account looks after; none may host rooms. Null or absent: not known, so nobody new may. */
  childKeys?: () => string[] | null;
  /** How a Keep's room node is reached. Defaults to native HTTPS inside the app, and to nothing on the web. */
  http?: DirectHttp;
  /** Defaults to publishing to each relay and reporting which accepted. */
  publish?: (wrap: NostrEvent, relays: readonly string[]) => Promise<boolean[]>;
  now?: () => number;
  /** False once the unlock this work belongs to has ended (the automatic catch-up). Absent: always current. */
  isCurrent?: () => boolean;
}

/** The app locked part-way. What was still due stays due for the next unlock. */
export class KeepSessionEndedError extends Error {
  constructor() { super('Signet locked before the Keep was up to date'); }
}

function assertCurrent(deps: KeepDeps): void {
  if (deps.isCurrent?.() === false) throw new KeepSessionEndedError();
}

/**
 * The room node took the persona as its owner, but the Keep couldn't then be saved on this phone (the app locked, or
 * the saved Keeps couldn't be read or written). The owner has changed at the node, so "nothing was changed" would be
 * wrong. Pairing again with a fresh link from the same persona finishes it.
 */
export class PairedNotSavedError extends Error {
  constructor(readonly cause: unknown) { super('The Keep took this persona as its owner, but it was not saved here'); }
}

/**
 * A link names a new address for a saved Keep. Keep the existing address while it answers.
 * Otherwise ask the owner and require proof from the saved service key before claiming.
 */
export class KeepMoveError extends Error {
  constructor(readonly kind: 'old-answers' | 'ask', readonly from: string, readonly to: string, readonly serviceKey: string) { super('The link names a new address for this Keep'); }
}

export class PersonaNotAvailableError extends Error {
  constructor() { super('Not available for this persona yet'); }
}

/** The signed-in persona is not an active owner persona of this Keep. */
export class NotAnOwnerError extends Error {
  constructor() { super('This persona is not linked to the Keep'); }
}

/** A change of the owner list that cannot be made (full list, or no active owner would remain). */
export class OwnerChangeRefusedError extends Error {
  constructor(message: string) { super(message); }
}

/** The most replies one catch-up read asks a relay for, per persona. */
export const KEEP_REPLY_LIMIT = 200;

const nowOf = (deps: KeepDeps) => (deps.now ?? (() => Math.floor(Date.now() / 1000)))();

/**
 * How a Keep's room node is reached, or null when it can't be: Keep sharing is for the app only, because a node answers
 * a browser only from the origins it lists, which by default is none. So nothing is sent to a node from the web, even
 * for a Keep paired there by an older build.
 */
function directTransport(deps: KeepDeps): DirectHttp | null {
  return deps.http ?? (isNativeApp() ? directHttp : null);
}

// ---- storage ---------------------------------------------------------------

/**
 * The stored list: empty only when nothing is stored. A row that exists but
 * cannot be decrypted or parsed throws `KeepsUnreadableError`, so the next
 * write can never replace Keeps (and invite grants) this build cannot read.
 */
export async function loadStoredKeeps(encryptionKey: string): Promise<StoredKeep[]> {
  let raw: unknown;
  try { raw = await loadKeepsRow(encryptionKey); } catch { throw new KeepsUnreadableError(); }
  if (raw === null || raw === undefined) return [];
  const list = parseStoredKeeps(raw);
  if (!list) throw new KeepsUnreadableError();
  return list;
}

// Read-modify-write is serialised: an ack landing while an invite is being
// saved must not drop either one.
let queue: Promise<unknown> = Promise.resolve();

/** Apply `change` to the stored list and save it when it returned a different list. */
export function updateStoredKeeps(
  encryptionKey: string, change: (list: StoredKeep[]) => StoredKeep[],
): Promise<StoredKeep[]> {
  const run = queue.then(async () => {
    const current = await loadStoredKeeps(encryptionKey);
    const next = change(current);
    if (next !== current) await saveKeepsRow(next, encryptionKey);
    return next;
  });
  queue = run.catch(() => undefined);
  return run;
}

// ---- remembered lookups -----------------------------------------------------

/**
 * The keys a "Look for my Keep" lookup found a Keep under (encrypted at rest). Never throws: a row that
 * cannot be read is a convenience lost, not Keeps lost, so it reads as none.
 */
export async function loadKeepLookups(encryptionKey: string): Promise<string[]> {
  try { return parseKeepLookups(await loadKeepLookupsRow(encryptionKey)); } catch { return []; }
}

let lookupQueue: Promise<unknown> = Promise.resolve();

/** Remember that a lookup of `key` found a Keep. Resolves with the remembered keys. */
export function rememberKeepLookup(encryptionKey: string, key: string): Promise<string[]> {
  const run = lookupQueue.then(async () => {
    const current = await loadKeepLookups(encryptionKey);
    const next = withLookupKey(current, key);
    if (next !== current) await saveKeepLookupsRow({ keys: next }, encryptionKey);
    return next;
  });
  lookupQueue = run.catch(() => undefined);
  return run;
}

// ---- sending ---------------------------------------------------------------

async function send(
  deps: KeepDeps, keep: StoredKeep, signer: string,
  build: (backend: DecryptingSigningBackend, now: number) => ReturnType<typeof claimRumor>,
): Promise<boolean> {
  const backend = deps.backendFor(signer);
  if (!backend) throw new PersonaNotAvailableError();
  assertCurrent(deps);
  const wrap = await wrapForKeep(build(backend, nowOf(deps)), keep.keep, backend);
  assertCurrent(deps);
  const results = await (deps.publish ?? publishWrappedToRelays)(wrap, keep.relays);
  return results.some(Boolean);
}

/**
 * Pair with a Keep's room node, from the link the node itself prints. The node is asked for its key, then `persona`
 * claims it with the link's one-use `code`; the node records that persona as its owner and never changes it. Only
 * then is the record saved. Pairing again with the same persona is allowed (a new phone, or after Forget).
 * Throws `KeepDirectError` when the node can't be read or refuses the claim.
 */
export async function pairDirectKeep(deps: KeepDeps, origin: string, persona: string, code: string, opts: { move?: Pick<KeepMoveError, 'from' | 'to' | 'serviceKey'> } = {}): Promise<StoredKeep> {
  const backend = deps.backendFor(persona);
  if (!backend) throw new PersonaNotAvailableError();
  assertCurrent(deps);
  const http = directTransport(deps);
  if (!http) throw new KeepDirectError('app-only');
  const { serviceKey } = await readKeepInfo(http, origin);
  assertCurrent(deps);
  const known = findKeep(await loadStoredKeeps(deps.encryptionKey), serviceKey);
  // The node keeps one owner for good, so a second persona must never claim it by accident.
  if (known && (known.direct === undefined || known.claimedBy !== persona)) throw new KeepDirectError('other-persona');
  const { move } = opts;
  if (move && (move.serviceKey !== serviceKey || move.from !== known?.direct || move.to !== origin || move.from === origin)) {
    throw new KeepDirectError('move-changed');
  }
  // A new address is taken only when the owner chose it, and never while the Keep still answers at the old one.
  if (known?.direct !== undefined && known.direct !== origin) {
    const stillThere = await answersAs(http, known.direct, serviceKey);
    assertCurrent(deps);
    if (stillThere || !move) throw new KeepMoveError(stillThere ? 'old-answers' : 'ask', known.direct, origin, serviceKey);
    await requireMoveProof(http, origin, serviceKey);
    const current = findKeep(await loadStoredKeeps(deps.encryptionKey), serviceKey);
    if (current?.direct !== move.from || current.claimedBy !== persona) throw new KeepDirectError('move-changed');
  }
  assertCurrent(deps);
  try {
    await claimDirect(http, backend, origin, code, nowOf(deps));
  } catch (e) {
    if (!(e instanceof KeepDirectError) || e.code !== 'pairing-expired') throw e;
    // The code may be spent because an earlier claim from this phone got through and its answer was lost. The node
    // gives its report to its owner alone, so a report naming this node's key says this persona is the owner. If the
    // node ever lets anyone else read a report, this check must change.
    try { await readDirectReports(http, backend, origin, serviceKey, nowOf(deps)); } catch { throw e; }
  }
  // From here the node counts this persona as its owner, whatever happens on this phone.
  try {
    assertCurrent(deps);
    return await saveDirectKeep(deps, serviceKey, origin, persona, move?.from);
  } catch (e) {
    throw new PairedNotSavedError(e);
  }
}

async function saveDirectKeep(deps: KeepDeps, serviceKey: string, origin: string, persona: string, from?: string): Promise<StoredKeep> {
  let out: StoredKeep | undefined;
  await updateStoredKeeps(deps.encryptionKey, list => {
    const found = findKeep(list, serviceKey);
    if (from !== undefined && found?.direct !== from) throw new KeepDirectError('move-changed');
    if (found) {
      if (found.claimedBy !== persona || !found.direct) throw new KeepDirectError('other-persona');
      // The owner chose to follow the Keep to a new address (see `KeepMoveError`). A name that was only the old address
      // follows it. Without that choice the address stays.
      const { directError: _gone, ...kept } = found;
      if (found.direct !== origin && from === undefined) origin = found.direct;
      const moved = found.direct !== origin;
      out = { ...kept, direct: origin, ...(moved && found.direct !== undefined && found.name === found.direct.slice('https://'.length) ? { name: origin.slice('https://'.length) } : {}) };
      return found.directError === undefined && !moved ? list : withKeep(list, out);
    }
    const { code: _code, ...rest } = newPendingKeep({ keep: serviceKey, name: origin.slice('https://'.length), relays: [], claimedBy: persona, code: '0'.repeat(32), now: nowOf(deps) });
    out = { ...rest, status: 'paired', links: { [persona]: { sections: [], addedRev: 0, active: true } }, direct: origin };
    return withKeep(list, out);
  });
  return out!;
}

/**
 * Send what is due to a Keep's room node, apply each answer as it comes, then read how the grants stand. A request
 * the node could not act on leaves its message unanswered and is remembered as `directError`.
 */
async function settleDirect(
  deps: KeepDeps, keep: StoredKeep & { direct: string }, signer: string,
  messages: Array<(b: DecryptingSigningBackend, now: number) => ReturnType<typeof claimRumor>>, report: boolean,
): Promise<number> {
  const backend = deps.backendFor(signer);
  if (!backend) throw new PersonaNotAvailableError();
  const http = directTransport(deps);
  if (!http) return 0;
  const change = (work: (list: StoredKeep[], k: StoredKeep) => StoredKeep[]) => updateStoredKeeps(deps.encryptionKey, list => {
    const k = findKeep(list, keep.keep);
    return k && k.direct === keep.direct && k.claimedBy === keep.claimedBy ? work(list, k) : list;
  });
  let sent = 0;
  let error: string | undefined;
  let offline = false;
  // Each message, and the report, stands alone: one the node refuses or answers badly doesn't hold back the rest. Only
  // a node that can't be reached at all, or the app locking, stops the batch.
  const attempt = async (work: () => Promise<void>) => {
    if (offline) return;
    assertCurrent(deps);
    try {
      await work();
    } catch (e) {
      if (!(e instanceof KeepDirectError)) {
        if (e instanceof KeepSessionEndedError || e instanceof KeepsUnreadableError) throw e;
        return; // a message that can't be built stays unanswered, and says so on its row
      }
      error ??= e.code;
      if (e.code === 'unreachable') offline = true;
    }
  };
  const sendOne = async (message: ReturnType<typeof claimRumor>) => {
    const answer = await sendDirect(http, backend, keep.direct, keep.keep, message, nowOf(deps));
    sent++;
    await change(list => applyHostAnswer(list, answer, nowOf(deps)));
  };
  // What this pass numbered afresh goes at once, not at the next opening: a message the node answered `stale` (sent
  // again above the node's number), or a withdrawal the report shows is still in force. Withdrawals first. A few rounds
  // at most: each can be renumbered only once.
  const followUp = async () => {
    for (let round = 0; round < 3 && !offline; round++) {
      let due: StoredHost[] = [];
      await attempt(async () => {
        await change((list, k) => {
          const d = { hosts: hostsDue(k, nowOf(deps), true).hosts.filter(h => h.sentAt === 0).sort((x, y) => Number(y.revoked) - Number(x.revoked)), closes: [] };
          due = d.hosts;
          return due.length ? withKeep(list, markHostsSent(k, d, nowOf(deps))) : list;
        });
      });
      if (due.length === 0) return;
      for (const h of due) await attempt(() => sendOne(hostGrantMessage(backend, { ...h, keep: keep.keep }, nowOf(deps))));
    }
  };
  for (const build of messages) await attempt(() => sendOne(build(backend, nowOf(deps))));
  await followUp();
  if (report) {
    await attempt(async () => {
      const reports = await readDirectReports(http, backend, keep.direct, keep.keep, nowOf(deps));
      await change(list => reports.reduce((l, r) => applyHostReport(l, r, nowOf(deps)), list));
    });
    await followUp();
  }
  await change((list, k) => {
    if (k.directError === error) return list;
    const { directError: _old, ...rest } = k;
    return withKeep(list, error ? { ...rest, directError: error } : rest);
  });
  return sent;
}

export type ClaimResult =
  /** Already added with this very code (a repeat paste): nothing was changed or sent. */
  | { kind: 'exists'; keep: StoredKeep }
  /** Stored under a different owner persona: it is not re-paired from this one. */
  | { kind: 'other-owner'; keep: StoredKeep }
  /** `repaired`: the Keep was already stored and took a new code, keeping its invites. */
  | { kind: 'claimed'; keep: StoredKeep; sent: boolean; repaired?: boolean };

/**
 * Send the claim. The record is saved first (as `pending`), so a failure to
 * reach the relays leaves a Keep the owner can send again, not a lost code.
 *
 * A Keep that is already stored but now shows a different pairing code has been
 * restarted or reset (the code changes at each start). Adding it again then
 * pairs it again: the record and its invites stay, the code, relays and name
 * come from the new link, and it waits for the Keep as a new claim does.
 */
export async function claimKeep(deps: KeepDeps, link: KeepPairLink, claimedBy: string, scope: KeepScope = 'one'): Promise<ClaimResult> {
  if (!deps.backendFor(claimedBy)) throw new PersonaNotAvailableError();
  const out: { kind: 'exists' | 'other-owner' | 'new' | 'repair'; keep?: StoredKeep } = { kind: 'new' };
  await updateStoredKeeps(deps.encryptionKey, list => {
    const existing = findKeep(list, link.keep);
    if (existing) {
      out.keep = existing;
      if (existing.status === 'pending' && existing.code === link.code) { out.kind = 'exists'; return list; }
      if (existing.claimedBy !== claimedBy) { out.kind = 'other-owner'; return list; }
      out.kind = 'repair';
      const repaired = repairKeep(existing, { name: link.name, relays: link.relays, code: link.code, now: nowOf(deps), scope, games: link.games });
      // The list goes out again at a higher revision once the Keep has paired (see `repairKeep`).
      out.keep = (repaired.scope === 'all' || repaired.personas.length > 1) && canCompose(repaired) ? composeUpdate(repaired, claimedBy, nowOf(deps)) : repaired;
      return withKeep(list, out.keep);
    }
    out.keep = newPendingKeep({ keep: link.keep, name: link.name, relays: link.relays, claimedBy, code: link.code, now: nowOf(deps), scope, games: link.games });
    return withKeep(list, out.keep);
  });
  if (out.kind === 'exists' || out.kind === 'other-owner') return { kind: out.kind, keep: out.keep! };
  const keep = out.keep!;
  const sent = await send(deps, keep, claimedBy, (b, now) => claimRumor(b, keep.keep, link.code, now, keep.scope)).catch(() => false);
  return { kind: 'claimed', keep, sent, ...(out.kind === 'repair' ? { repaired: true } : {}) };
}

/** Send the claim again (a lost first claim or a lost `paired` ack). Pending Keeps only. */
export async function resendClaim(deps: KeepDeps, keep: StoredKeep): Promise<boolean> {
  if (keep.status !== 'pending' || !keep.code) return false;
  const code = keep.code;
  return send(deps, keep, keep.claimedBy, (b, now) => claimRumor(b, keep.keep, code, now, keep.scope));
}

function randomHex(bytes: number): string {
  return bytesToHex(crypto.getRandomValues(new Uint8Array(bytes)));
}

export interface InviteRequest {
  kind: 'personal' | 'guest';
  /** Personal invite: the contact's persona key and their name. */
  persona?: string;
  label?: string;
  /** The signed-in persona, which signs it (it must be an active owner persona). Absent: the claimer, or another active owner. */
  actor?: string;
}

/** The owner persona to sign with: the actor if it is an active owner we hold, else the claimer or another active one. */
function signerFor(deps: KeepDeps, keep: StoredKeep, actor?: string): string {
  const signer = pickSigner(keep, p => deps.backendFor(p) !== null, actor);
  if (!signer) throw new PersonaNotAvailableError();
  return signer;
}

function specOf(keep: StoredKeep, invite: StoredInvite): InviteSpec {
  return {
    keep: keep.keep, grant: invite.grant, secret: invite.secret, expiration: invite.expiration,
    ...(invite.kind === 'personal' ? { persona: invite.persona } : { guest: true }),
    label: invite.label,
  };
}

/**
 * The link the share sheet gets: identical to the Keep's own `<scheme>://keep/<K>/<secret>` for that game.
 * `game` must be an allowlisted scheme (see `keep-games.ts`); anything else throws, so no other link is ever built.
 * Without a game it is Stampede's, as before.
 */
export function keepShareLink(keep: string, secret: string, game: string = DEFAULT_KEEP_GAME): string {
  if (!isKeepGame(game)) throw new Error('Not a game this Keep can invite to');
  return `${game}://keep/${keep}/${secret}`;
}

/**
 * Make an invite (grant and secret from the CSPRNG), save it as waiting, and
 * send it. Personal invites last 30 days, guest passes 24 hours.
 */
export async function createInvite(
  deps: KeepDeps, keepId: string, req: InviteRequest,
  /** Called once the invite is saved and before it is sent, so a share sheet can open inside the user's tap. */
  onSaved?: (invite: StoredInvite) => void,
): Promise<{ keep: StoredKeep; invite: StoredInvite; sent: boolean }> {
  if (req.kind === 'personal' && !/^[0-9a-f]{64}$/.test(req.persona ?? '')) throw new Error('Invalid invite');
  // Check the owner persona can still sign before anything is saved or shared:
  // otherwise the friend would get a link the Keep never hears of.
  const target = findKeep(await loadStoredKeeps(deps.encryptionKey), keepId);
  if (!target) throw new Error('Unknown Keep');
  const signer = signerFor(deps, target, req.actor);
  const now = nowOf(deps);
  const invite: StoredInvite = {
    grant: randomHex(16), secret: randomHex(32), kind: req.kind,
    ...(req.kind === 'personal' ? { persona: req.persona } : {}),
    ...(req.kind === 'personal' && req.label ? { label: req.label } : {}),
    createdAt: now,
    expiration: now + (req.kind === 'guest' ? KEEP_GUEST_PASS_S : KEEP_PERSONAL_INVITE_S),
    status: 'waiting',
    sentAt: now,
  };
  let keep: StoredKeep | undefined;
  await updateStoredKeeps(deps.encryptionKey, list => {
    const found = findKeep(list, keepId);
    if (!found) return list;
    keep = withInvite(found, invite);
    return withKeep(list, keep);
  });
  if (!keep) throw new Error('Unknown Keep');
  onSaved?.(invite);
  const sent = await send(deps, keep, signer, (b, t) => inviteRumor(b, specOf(keep!, invite), t)).catch(e => {
    if (e instanceof PersonaNotAvailableError) throw e;
    return false;
  });
  return { keep, invite, sent };
}

/** Send a waiting invite again (same grant, same tags, so the Keep treats it as a repeat). */
export async function resendInvite(deps: KeepDeps, keep: StoredKeep, invite: StoredInvite, actor?: string): Promise<boolean> {
  const signer = signerFor(deps, keep, actor);
  const at = nowOf(deps);
  await updateStoredKeeps(deps.encryptionKey, list => {
    const found = findKeep(list, keep.keep);
    return found ? withKeep(list, markInviteSent(found, invite.grant, at)) : list;
  });
  return send(deps, keep, signer, (b, now) => inviteRumor(b, specOf(keep, invite), now));
}

/** Mark the revoke as sent (saved first), then send it. The ack makes it final. */
export async function revokeInvite(deps: KeepDeps, keepId: string, grant: string, actor?: string): Promise<boolean> {
  let keep: StoredKeep | undefined;
  await updateStoredKeeps(deps.encryptionKey, list => {
    const found = findKeep(list, keepId);
    if (!found) return list;
    keep = markRevokeSent(found, grant, nowOf(deps));
    return withKeep(list, keep);
  });
  if (!keep) return false;
  return send(deps, keep, signerFor(deps, keep, actor), (b, now) => revokeRumor(b, keepId, grant, now));
}

/**
 * Revoke a return pass (K1f): the same owner-signed revoke as for an invite, naming the pass's grant. It is
 * marked as sent first (saved), the Keep's `revoked` ack or report makes it final, and an unanswered one is
 * sent again by `resendOutstanding`. The Keep also stops giving that persona a new pass.
 */
export async function revokePass(deps: KeepDeps, keepId: string, grant: string, actor?: string): Promise<boolean> {
  let keep: StoredKeep | undefined;
  await updateStoredKeeps(deps.encryptionKey, list => {
    const found = findKeep(list, keepId);
    if (!found || !found.passes?.some(p => p.grant === grant)) return list;
    keep = markPassRevokeSent(found, grant, nowOf(deps));
    return withKeep(list, keep);
  });
  if (!keep) return false;
  return send(deps, keep, signerFor(deps, keep, actor), (b, now) => revokeRumor(b, keepId, grant, now));
}

/**
 * Switch return passes on or off for a Keep (K1f), as `actor`, which must be an active owner persona with its
 * key on this device. It goes out as the next settings revision. Resolves with the new list.
 */
export async function setReturnPasses(deps: KeepDeps, keepId: string, actor: string, on: boolean): Promise<StoredKeep[]> {
  if (!deps.backendFor(actor)) throw new PersonaNotAvailableError();
  await updateStoredKeeps(deps.encryptionKey, list => {
    const found = findKeep(list, keepId);
    if (!found || found.status !== 'paired') throw new OwnerChangeRefusedError('This Keep is not connected yet.');
    if (!isActiveOwner(found, actor)) throw new NotAnOwnerError();
    if (returnPassesOn(found) === on && (!found.settings || found.settings.confirmed)) return list; // already so
    if (!canComposeSettings(found)) throw new OwnerChangeRefusedError(REVISION_LIMIT_TEXT);
    return withKeep(list, composeSettings(found, on, nowOf(deps)));
  });
  return settle(deps);
}

/**
 * Send again what the Keep has not answered: an owners update and accepts (K1e), invites still
 * waiting and revokes not yet acked `revoked`, for paired Keeps, when the last send is over 10
 * minutes old (see `ownersDue`, `resendDue`). Things just made (`sentAt` 0) are due at once.
 * Each is stamped as sent before it goes out, inside the serialised write, so two callers (the
 * list and the Keep's page opening together) send it once. A send that fails is tried again after
 * the next 10 minutes, or by the owner with Send again. An accept is signed by its own persona;
 * the rest by an owner persona the Keep counts as active. Order: update, accepts, invites, revokes (K1f:
 * then the return-passes switch, pass revokes, and the passes request). `openKeep` names the Keep whose page
 * was just opened: it is asked for its passes even though the last report is recent.
 * Returns how many were sent.
 */
export async function resendOutstanding(deps: KeepDeps, opts: { openKeep?: string } = {}): Promise<number> {
  const at = nowOf(deps);
  const canSign = (p: string) => deps.backendFor(p) !== null;
  const direct: Array<{ keep: StoredKeep & { direct: string }; signer: string; messages: Array<(typeof batch)[number]['build']>; report: boolean }> = [];
  const batch: Array<{ keep: StoredKeep; signer: string; build: (b: DecryptingSigningBackend, now: number) => ReturnType<typeof claimRumor> }> = [];
  await updateStoredKeeps(deps.encryptionKey, list => {
    assertCurrent(deps); // before anything is stamped as sent
    let next = list as StoredKeep[];
    for (const k of list) {
      let updated = k;
      const owners = ownersDue(k, at);
      const stamped = { update: false, accepts: [] as string[] };
      const out: typeof batch = [];
      const update = k.update;
      if (owners.update && update && canSign(update.signer)) {
        stamped.update = true;
        out.push({ keep: k, signer: update.signer, build: (b, now) => ownersUpdateRumor(b, k.keep, update.rev, update.personas, now) });
      }
      for (const p of owners.accepts) {
        const rev = k.links[p].accept!.rev;
        if (!canSign(p)) continue;
        stamped.accepts.push(p);
        out.push({ keep: k, signer: p, build: (b, now) => ownerAcceptRumor(b, k.keep, rev, now) });
      }
      updated = markOwnersSent(updated, stamped, at);
      const signer = pickSigner(k, canSign);
      if (k.direct !== undefined) {
        // Only the Keep sharing messages go to a room node, and each is answered in its reply. Not from the web.
        if (!signer || !directTransport(deps)) continue;
        // Opening the Keep's page tries again at once whatever got no answer.
        const due = hostsDue(k, at, k.keep === opts.openKeep);
        // Withdrawals first: they are the ones that cannot wait.
        const messages = [
          ...[...due.hosts].sort((x, y) => Number(y.revoked) - Number(x.revoked)).map(h => (s: DecryptingSigningBackend, now: number) => hostGrantMessage(s, { ...h, keep: k.keep }, now)),
          ...due.closes.map(c => (s: DecryptingSigningBackend, now: number) => closeRoomMessage(s, k.keep, c.grant, c.close.room, now)),
        ];
        // Opening the page always asks, even with nobody held here: a grant made from another phone, or before a
        // reinstall or Forget, is still in force at the Keep and must be seen to be stopped.
        const report = messages.length > 0 || k.keep === opts.openKeep;
        if (messages.length === 0 && !report) continue;
        const stampedKeep = markHostsSent(k, due, at);
        direct.push({ keep: { ...stampedKeep, direct: k.direct }, signer, messages, report });
        next = withKeep(next, stampedKeep);
        continue;
      }
      if (signer) {
        for (const { invite, revoke } of resendDue(k, at)) {
          updated = revoke ? markRevokeSent(updated, invite.grant, at) : markInviteSent(updated, invite.grant, at);
          out.push({ keep: k, signer, build: (b, now) => (revoke ? revokeRumor(b, k.keep, invite.grant, now) : inviteRumor(b, specOf(k, invite), now)) });
        }
        const settings = k.settings;
        if (settings && settingsDue(k, at)) {
          updated = markSettingsSent(updated, at);
          out.push({ keep: k, signer, build: (b, now) => settingsRumor(b, k.keep, settings.setrev, settings.returnPasses, now) });
        }
        for (const pass of passRevokesDue(k, at)) {
          updated = markPassRevokeSent(updated, pass.grant, at);
          out.push({ keep: k, signer, build: (b, now) => revokeRumor(b, k.keep, pass.grant, now) });
        }
        if (passesRequestDue(k, at, k.keep === opts.openKeep)) {
          updated = markPassesRequested(updated, at);
          out.push({ keep: k, signer, build: (b, now) => passesRequestRumor(b, k.keep, now) });
        }
      }
      if (out.length === 0) continue;
      batch.push(...out.map(o => ({ ...o, keep: updated })));
      next = withKeep(next, updated);
    }
    return next;
  });
  let sent = 0;
  for (const d of direct) {
    try { sent += await settleDirect(deps, d.keep, d.signer, d.messages, d.report); } catch { /* tried again at the next opening */ }
  }
  for (const { keep, signer, build } of batch) {
    try {
      await send(deps, keep, signer, build);
      sent++;
    } catch { /* tried again at the next opening */ }
  }
  return sent;
}

// ---- owner personas (K1e) --------------------------------------------------

function reconcileContext(deps: KeepDeps): ReconcileContext {
  return {
    now: nowOf(deps),
    eligible: deps.eligiblePersonas?.() ?? [],
    canSign: p => deps.backendFor(p) !== null,
    nameOf: deps.personaName ?? (p => `Persona ${p.slice(0, 8)}`),
    randomHex,
  };
}

/** Bring every paired Keep in line with what the owner wants (see `reconcileKeep`) and save it. Sends nothing. */
export function reconcileKeeps(deps: KeepDeps): Promise<StoredKeep[]> {
  return updateStoredKeeps(deps.encryptionKey, list => {
    assertCurrent(deps);
    const ctx = reconcileContext(deps);
    let changed = false;
    const next = list.map(k => { const r = k.direct !== undefined ? k : reconcileKeep(k, ctx); if (r !== k) changed = true; return r; });
    return changed ? next : list;
  });
}

/** Reconcile, then send whatever is due. Resolves with the new list. */
export async function settle(deps: KeepDeps, opts: { openKeep?: string } = {}): Promise<StoredKeep[]> {
  await reconcileKeeps(deps);
  await resendOutstanding(deps, opts);
  return loadStoredKeeps(deps.encryptionKey);
}

export type OwnerChange =
  | { kind: 'link'; persona: string }
  | { kind: 'unlink'; persona: string }
  | { kind: 'games'; persona: string; on: boolean }
  /** Make the update again after the Keep gave it up. */
  | { kind: 'retry' };

/**
 * Change the owner list as `actor`, the signed-in persona, which must be an active owner persona
 * of the Keep with its key on this device. The new list goes out as the next revision; a persona
 * being added also needs its own key (it signs its accept, in the same tap). Games off, or
 * unlinking, revokes that persona's games invite; Games on makes one. Resolves with the new list.
 */
export async function changeOwners(deps: KeepDeps, keepId: string, actor: string, change: OwnerChange): Promise<StoredKeep[]> {
  if (!deps.backendFor(actor)) throw new PersonaNotAvailableError();
  if (change.kind === 'link' && !deps.backendFor(change.persona)) throw new PersonaNotAvailableError();
  await updateStoredKeeps(deps.encryptionKey, list => {
    const found = findKeep(list, keepId);
    if (!found || found.status !== 'paired') throw new OwnerChangeRefusedError('This Keep is not connected yet.');
    if (!isActiveOwner(found, actor)) throw new NotAnOwnerError();
    let changed: StoredKeep | null = found;
    if (change.kind === 'link') changed = linkPersona(found, change.persona);
    else if (change.kind === 'unlink') changed = canUnlink(found, change.persona) ? unlinkPersona(found, change.persona) : null;
    else if (change.kind === 'games') changed = setSection(found, change.persona, KEEP_SECTION_GAMES, change.on);
    else if (!found.update?.failed) changed = null;
    if (!changed) {
      if (change.kind === 'link') throw new OwnerChangeRefusedError('That persona is already linked, or the list is full.');
      if (change.kind === 'unlink') throw new OwnerChangeRefusedError('At least one persona the Keep has confirmed must stay linked.');
      return list; // nothing to change
    }
    if (!canCompose(changed)) throw new OwnerChangeRefusedError(REVISION_LIMIT_TEXT);
    const composed = composeUpdate(changed, actor, nowOf(deps));
    return withKeep(list, reconcileKeep(composed, reconcileContext(deps)));
  });
  return settle(deps);
}

// ---- hosts -------------------------------------------------------------------

/** A child can never host. Says so in words for the screen. */
export const CHILD_CANNOT_HOST = 'A child can’t host rooms.';

export type HostChange =
  | { kind: 'add'; host: string; label: string; limits: HostLimits; expiration: number }
  | { kind: 'change'; grant: string; limits: HostLimits; expiration: number }
  | { kind: 'revoke' | 'retry' | 'forget'; grant: string }
  | { kind: 'close-room'; grant: string; room: string }
  /** Ask the Keep again how things stand; changes nothing. */
  | { kind: 'refresh' };

/**
 * Change who may host rooms on a Keep as `actor`, which must be the persona that paired with its room node, with
 * its key on this device. Saved first, then sent; what the Keep does not answer is sent again when its page opens.
 * Resolves with the new list.
 */
export async function changeHosts(deps: KeepDeps, keepId: string, actor: string, change: HostChange): Promise<StoredKeep[]> {
  if (!deps.backendFor(actor)) throw new PersonaNotAvailableError();
  const now = nowOf(deps);
  const refuse = (text: string): never => { throw new OwnerChangeRefusedError(text); };
  const key = change.kind === 'add' ? change.host : undefined;
  if (key !== undefined && !/^[0-9a-f]{64}$/.test(key)) refuse('That is not a valid key.');
  if (change.kind === 'add') {
    const children = deps.childKeys?.() ?? null;
    if (children === null) return refuse('Your family list isn’t ready yet. Try again in a moment.');
    if (children.some(k => k.toLowerCase() === change.host)) refuse(CHILD_CANNOT_HOST);
  }
  if ((change.kind === 'add' || change.kind === 'change')
    && (!validLimits(change.limits) || change.expiration <= now || change.expiration > now + KEEP_HOST_MAX_LIFETIME_S)) refuse('Those limits can’t be used.');
  await updateStoredKeeps(deps.encryptionKey, list => {
    const found = findKeep(list, keepId);
    if (!found || found.status !== 'paired' || found.direct === undefined) return refuse('This Keep is not paired with its room node.');
    if (!directTransport(deps)) return refuse(`${directErrorText('app-only')} Nothing was changed.`);
    if (!isActiveOwner(found, actor)) throw new NotAnOwnerError();
    if (key !== undefined && (isLinked(found, key) || deps.eligiblePersonas?.().includes(key) || deps.ownPersonas?.().includes(key))) {
      refuse('That is one of your own personas.');
    }
    let next: StoredKeep | null;
    switch (change.kind) {
      case 'add':
        next = addHost(found, { grant: randomHex(16), host: change.host, label: change.label, limits: change.limits, expiration: change.expiration, now });
        if (!next) refuse('They can already host here, or the list is full.');
        break;
      case 'change':
        next = changeHost(found, change.grant, { limits: change.limits, expiration: change.expiration, now });
        if (!next) refuse(found.hosts?.some(h => h.grant === change.grant && !canChangeHost(h)) ? HOST_REV_LIMIT_TEXT : 'That permission is already over.');
        break;
      case 'revoke':
        next = revokeHost(found, change.grant, now);
        if (!next && found.hosts?.some(h => h.grant === change.grant && !h.revoked)) refuse(HOST_REV_LIMIT_TEXT);
        break;
      case 'close-room':
        next = closeRoom(found, change.grant, change.room, now);
        if (!next) refuse('That room is already closed.');
        break;
      case 'retry':
        if (found.hosts?.some(h => h.grant === change.grant && hostStuck(h))) refuse(`${HOST_STUCK_TEXT} Nothing was sent.`);
        if (found.hosts?.some(h => h.grant === change.grant && !canChangeHost(h))) refuse(HOST_REV_LIMIT_TEXT);
        next = retryHost(found, change.grant, now);
        break;
      case 'forget': next = forgetHost(found, change.grant, now); break;
      case 'refresh': next = null; break;
    }
    return next ? withKeep(list, next) : list;
  });
  return settle(deps, change.kind === 'refresh' ? { openKeep: keepId } : {});
}

/** Try again a games invite the Keep refused: a new grant for the persona, sent at once. */
export async function retryGamesInvite(deps: KeepDeps, keepId: string, actor: string, persona: string): Promise<StoredKeep[]> {
  if (!deps.backendFor(actor)) throw new PersonaNotAvailableError();
  await updateStoredKeeps(deps.encryptionKey, list => {
    const found = findKeep(list, keepId);
    if (!found || found.status !== 'paired') throw new OwnerChangeRefusedError('This Keep is not connected yet.');
    if (!isActiveOwner(found, actor)) throw new NotAnOwnerError();
    const next = retryGames(found, persona, reconcileContext(deps));
    return next ? withKeep(list, next) : list;
  });
  return settle(deps);
}

/** What opening the Keeps does: read the acks, bring the owner list and games invites in line, send what is due. Resolves with the new list. */
export async function catchUp(deps: KeepDeps, opts: { openKeep?: string } = {}): Promise<StoredKeep[]> {
  await refreshAcks(deps);
  return settle(deps, opts);
}

/** The page of a Keep was opened (K1f): `catchUp`, and ask that Keep for its return passes. */
export function openKeep(deps: KeepDeps, keepId: string): Promise<StoredKeep[]> {
  return catchUp(deps, { openKeep: keepId });
}

/** Forget a Keep on this device only (used for a claim that never completed). */
export async function forgetKeep(deps: KeepDeps, keepId: string): Promise<StoredKeep[]> {
  return updateStoredKeeps(deps.encryptionKey, list => (findKeep(list, keepId) ? list.filter(k => k.keep !== keepId) : list));
}

// ---- receiving -------------------------------------------------------------

/**
 * Open gift wraps and apply what is inside: acks, and (K1f) pass reports. Wraps that are not valid ones from our
 * Keeps are ignored. A valid report moves the persona's cursor just as an ack does.
 */
export async function applyAckEvents(deps: KeepDeps, events: readonly NostrEvent[]): Promise<StoredKeep[]> {
  const stored = await loadStoredKeeps(deps.encryptionKey);
  const read: Array<{ message: KeepMessage; persona: string; wrapAt: number }> = [];
  for (const wrap of events) {
    const persona = wrap.tags?.find(t => t[0] === 'p')?.[1];
    if (!persona) continue;
    const keeps = new Set(stored.filter(k => ackPersonas(k).includes(persona)).map(k => k.keep));
    const backend = keeps.size > 0 ? deps.backendFor(persona) : null;
    if (!backend) continue;
    const message = await unwrapKeepMessage(wrap, backend, keeps);
    if (message && Number.isSafeInteger(wrap.created_at)) read.push({ message, persona, wrapAt: wrap.created_at });
  }
  if (read.length === 0) return stored;
  const now = nowOf(deps);
  return updateStoredKeeps(deps.encryptionKey, list => advanceAckCursors(
    read.reduce((l, { message }) => {
      if (message.kind === 'report') return applyPassReport(l, message.report, now);
      const { ack } = message;
      // The games an ack names are kept whatever else the ack is for.
      const withGames = applyKeepGames(l, ack, now);
      if (ack.settings) return applySettingsAck(withGames, ack, now);
      return ack.owners ? applyOwnersAck(withGames, ack, now) : applyAck(withGames, ack, now);
    }, list),
    read.map(r => ({ keep: r.message.kind === 'report' ? r.message.report.keep : r.message.ack.keep, persona: r.persona, wrapAt: r.wrapAt })), now,
  ));
}

/** The personas whose key an ack for this Keep may be addressed to: the claimer, every linked persona, the signer of an update. */
export function ackPersonas(keep: StoredKeep): string[] {
  return [...new Set([keep.claimedBy, ...keep.personas, ...(keep.update ? [keep.update.signer] : [])])];
}

/**
 * What to read for each owner persona: its acks on every relay of every one of its Keeps' pairing
 * links, from before the oldest of the persona's own cursors for those Keeps.
 */
function ackScopes(keeps: readonly StoredKeep[], now: number): Array<{ persona: string; relays: string[]; since: number }> {
  const byPersona = new Map<string, StoredKeep[]>();
  // A Keep paired with its room node has no relays to read.
  for (const k of keeps.filter(x => x.relays.length > 0)) for (const p of ackPersonas(k)) byPersona.set(p, [...(byPersona.get(p) ?? []), k]);
  return [...byPersona].map(([persona, group]) => ({
    persona, relays: [...new Set(group.flatMap(k => k.relays))], since: ackReadSince(group, persona, now),
  }));
}

/** One catch-up read of the acks addressed to each owner persona. Resolves with the updated list. */
export async function refreshAcks(deps: KeepDeps): Promise<StoredKeep[]> {
  const keeps = await loadStoredKeeps(deps.encryptionKey);
  for (const { persona, relays, since } of ackScopes(keeps, nowOf(deps))) {
    const filter = { kinds: [1059], '#p': [persona], since, limit: KEEP_REPLY_LIMIT } as unknown as NostrFilter;
    assertCurrent(deps);
    const res = await fetchEventsWithReach([filter], { relays }).catch(() => null);
    assertCurrent(deps);
    if (res && res.events.length > 0) await applyAckEvents(deps, res.events);
  }
  return loadStoredKeeps(deps.encryptionKey);
}

/**
 * Keep listening for acks while a Keep screen is open. `onChange` gets the new
 * list after any ack changed it. Returns the stop function.
 */
export function watchAcks(deps: KeepDeps, keeps: readonly StoredKeep[], onChange: (list: StoredKeep[]) => void): () => void {
  const seen = new Set<string>();
  const stops = ackScopes(keeps, nowOf(deps)).map(({ persona, relays, since }) => {
    // `limit` bounds the stored backlog a relay sends; the counter bounds the whole subscription, backlog and live.
    const filter = { kinds: [1059], '#p': [persona], since, limit: KEEP_REPLY_LIMIT } as unknown as NostrFilter;
    let count = 0;
    return subscribeEvents([filter], relays, event => {
      if (seen.has(event.id)) return;
      // Past the cap nothing more is read or decrypted for this persona.
      if (count >= FETCH_EVENT_CAP) return;
      count += 1;
      seen.add(event.id);
      // An ack can make something due (an update after `paired`, an accept after `updated`): send it now.
      void applyAckEvents(deps, [event]).then(() => settle(deps)).then(onChange, () => undefined);
    });
  });
  return () => stops.forEach(stop => stop());
}

/** Whether any Keep is saved on this device (a local read only; false when the row is unreadable). */
export async function hasSavedKeeps(encryptionKey: string): Promise<boolean> {
  try { return (await loadStoredKeeps(encryptionKey)).length > 0; } catch { return false; }
}
