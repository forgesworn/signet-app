/**
 * Heartwood operator channel client — the kind-24134 management envelope
 * (family-bunker C3, the internal C3-compiler-output-rule doc,
 * §4). Mirrors Sapwood's `relay-transport.ts`, which is the ground truth for
 * the wire shape; the firmware side is heartwood-esp32 `firmware/src/relay.rs`
 * (`handle_mgmt_event` → `dispatch_mgmt`) and `common/src/mgmt.rs`.
 *
 * Envelope (verbatim):
 * - Request: kind 24134, `tags: [['p', deviceHex]]`, content = NIP-44 v2 of
 *   `{ id, method, params, mutation_challenge? }` under
 *   `ck = getConversationKey(operatorSk, deviceHex)`, signed by the operator
 *   key. `mutation_challenge` is TOP-LEVEL (not in params) and present only
 *   on mutations. `id` = 32 hex chars from 16 random bytes, fresh on EVERY
 *   publish — the device suppresses a repeated inner id, so reuse can never
 *   recover a lost reply.
 * - Reply: kind 24134, `tags: [['p', operatorPub]]`, authored by the DEVICE
 *   master pubkey, content NIP-44 under the same ck; plaintext
 *   `{ id, result } | { id, error }`. `created_at` may be the request's or
 *   the send time — the subscription only filters `since = now - 60`.
 * - Silent drops (no reply ever): non-operator author, decrypt failure,
 *   non-JSON, empty/replayed id. Hence every request has a timeout.
 *
 * Read-only methods go straight out. Everything else is a mutation: fetch a
 * one-time `get_management_challenge`, then send with `mutation_challenge`.
 * Mutations are serialised through a promise queue so a challenge-fetch →
 * mutate pair can never interleave with another. A stale challenge is
 * surfaced as an Error and NEVER retried here — another manager may have
 * revoked/recreated the slot in between; the caller decides.
 */
import type { NostrEvent, NostrFilter } from 'signet-protocol';
import { finalizeEvent, getPublicKey } from 'nostr-tools/pure';
import { v2 as nip44 } from 'nostr-tools/nip44';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { publishEvent, subscribeEvents } from './relay-service';
import { labelFits, LABEL_TOO_LONG_MESSAGE } from './heartwood-label';
import type { ClientApproval, DeviceClientSlot, DeviceNetworkConfig, DeviceStatus, SlotPolicyUpdate } from './heartwood-mgmt-types';

export type { DeviceClientSlot, DeviceNetworkConfig, DeviceStatus, SlotPolicyUpdate } from './heartwood-mgmt-types';
export {
  CAP_CLIENT_POLICY_FLAGS,
  CAP_RESOLVE_APPROVAL,
  CAP_PAIRING_IDENTITY,
  CAP_MUTATION_CHALLENGE,
  TOFU_SAFE_METHODS,
} from './heartwood-mgmt-types';

/** Identity-addressed `nostrconnect_v2` rides the same capability as
 *  persona-addressed pairing. */
export const CAP_NOSTRCONNECT_V2 = 'pairing_identity_v1';

/** Management envelope kind (distinct from NIP-46's 24133). */
export const MGMT_KIND = 24134;

/** Default round-trip budget: operator network → relay → signer link. */
export const DEFAULT_MGMT_TIMEOUT_MS = 35_000;

/** Reply subscription looks this far back — replies may be stamped with the
 *  request's `created_at`, so a small window is needed; never tighter. */
const REPLY_SINCE_SLACK_S = 60;

/** Bound on ciphertext we'll hand to NIP-44 decrypt (a full `get_status`
 *  with the audit ring is a few KB; the firmware itself degrades anything
 *  that won't fit its heap). */
const MAX_REPLY_CONTENT_CHARS = 128 * 1024;

/** Verdict window bounds — mirror `heartwood_common::escalate`. */
export const VERDICT_WINDOW_DEFAULT_S = 600;
export const VERDICT_WINDOW_MAX_S = 3600;

const HEX64 = /^[0-9a-f]{64}$/;

/** Reviewed read-only management methods (no challenge). Unknown future
 *  methods fail CLOSED as mutations until reviewed on both sides. */
const READ_ONLY_MANAGEMENT_METHODS: ReadonlySet<string> = new Set([
  'get_management_challenge',
  'get_network_config',
  'list_clients',
  'list_identities',
  'get_status',
]);

export function requiresMutationChallenge(method: string): boolean {
  return !READ_ONLY_MANAGEMENT_METHODS.has(method);
}

/** Another manager mutated the device between our challenge fetch and our
 *  mutation. Nothing was applied; refresh state and (caller's choice) retry. */
export function isStaleChallengeError(message: string): boolean {
  return /stale_management_challenge/i.test(message);
}

/** Errors a caller may reasonably retry after refreshing state / a short
 *  pause. Deliberately excludes `stale_client_slot` (the slot credential
 *  changed — needs a fresh `list_clients`, not a blind retry). */
export function isRetryableMgmtError(message: string): boolean {
  return isStaleChallengeError(message)
    || /device low on memory/i.test(message)
    || /signer is busy with another approval/i.test(message);
}

/** Transport seam — the real one rides relay-service; tests inject a fake
 *  that stands in for relays AND the device. */
export interface MgmtTransport {
  publish(event: NostrEvent, relays: string[]): Promise<{ ok: boolean; message: string }>;
  /** Returns an unsubscribe. */
  subscribe(filters: NostrFilter[], relays: string[], onEvent: (ev: NostrEvent) => void): () => void;
}

/** relay-service-backed transport: `publishEvent` to the credential's
 *  relays + the live `subscribeEvents` helper for the reply channel. */
export function defaultMgmtTransport(): MgmtTransport {
  return {
    publish: (event, relays) => publishEvent(event, { relays }),
    subscribe: (filters, relays, onEvent) => subscribeEvents(filters, relays, onEvent),
  };
}

/** Unpredictable 128-bit inner request id. */
export function newMgmtRequestId(): string {
  return bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
}

/** Build the plaintext inner request exactly as the firmware parses it. */
export function mgmtRequestPayload(
  id: string,
  method: string,
  params: Record<string, unknown>,
  mutationChallenge?: string,
): Record<string, unknown> {
  return {
    id,
    method,
    params,
    ...(mutationChallenge ? { mutation_challenge: mutationChallenge } : {}),
  };
}

export interface MgmtCredential {
  /** Operator secret key, 64 hex. */
  skHex: string;
  /** Device master pubkey, 64 hex — the reply author and request `p` tag. */
  deviceHex: string;
  relays: string[];
}

interface Pending {
  method: string;
  resolve: (value: Record<string, unknown>) => void;
  reject: (reason: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * An error the device itself sent back, as opposed to a timeout or a relay
 * that would not take the request. The message is the device's own text,
 * unchanged, so callers that match on it keep working.
 */
export class HeartwoodDeviceError extends Error {
  readonly method: string;
  constructor(message: string, method: string) {
    super(message);
    this.name = 'HeartwoodDeviceError';
    this.method = method;
  }
}

export class HeartwoodMgmtClient {
  readonly operatorPub: string;
  readonly deviceHex: string;
  readonly relays: string[];
  private readonly transport: MgmtTransport;
  private sk: Uint8Array;
  private ck: Uint8Array;
  /** Conversation keys for other identities on the same device (operator
   *  requests addressed to a non-primary master, as Sapwood's `targetHex`). */
  private readonly targetCks = new Map<string, Uint8Array>();
  private unsubscribe: (() => void) | null = null;
  private readonly pending = new Map<string, Pending>();
  private mutationQueue: Promise<void> = Promise.resolve();
  private closed = false;

  constructor(cred: MgmtCredential, transport: MgmtTransport = defaultMgmtTransport()) {
    const deviceHex = (cred.deviceHex ?? '').toLowerCase();
    if (!HEX64.test(deviceHex)) throw new Error('device pubkey must be 64 hex chars');
    if (typeof cred.skHex !== 'string' || !HEX64.test(cred.skHex.toLowerCase())) {
      throw new Error('operator secret must be 64 hex chars');
    }
    if (!Array.isArray(cred.relays) || cred.relays.length === 0) {
      throw new Error('at least one relay is required');
    }
    this.deviceHex = deviceHex;
    this.relays = [...cred.relays];
    this.sk = hexToBytes(cred.skHex.toLowerCase());
    this.operatorPub = getPublicKey(this.sk);
    this.ck = nip44.utils.getConversationKey(this.sk, this.deviceHex);
    this.transport = transport;
  }

  /** True once `start()` has run and `stop()` has not. */
  get isOpen(): boolean {
    return this.unsubscribe !== null && !this.closed;
  }

  /** Open the reply subscription. Idempotent. */
  start(): void {
    if (this.closed) throw new Error('transport closed');
    if (this.unsubscribe) return;
    const since = Math.floor(Date.now() / 1000) - REPLY_SINCE_SLACK_S;
    this.unsubscribe = this.transport.subscribe(
      [{ kinds: [MGMT_KIND], '#p': [this.operatorPub], since }],
      this.relays,
      (ev) => this.routeEvent(ev),
    );
  }

  /** Close the subscription, reject every in-flight request, and zeroize the
   *  operator key material. The client is unusable afterwards.
   *
   *  A request in flight (its publish has started, so the device may have
   *  acted on it) is rejected with `transport closed (<method>)`. One still
   *  queued, or made after this, gets the bare `transport closed`: nothing of
   *  it was sent. */
  stop(): void {
    if (this.closed) return;
    this.closed = true;
    for (const id of [...this.pending.keys()]) {
      const p = this.removePending(id);
      p?.reject(new Error(`transport closed (${p.method})`));
    }
    try { this.unsubscribe?.(); } catch { /* already gone */ }
    this.unsubscribe = null;
    this.sk.fill(0);
    this.ck.fill(0);
    this.targetCks.forEach(ck => ck.fill(0));
    this.targetCks.clear();
  }

  /** Send a management request and await the device's decrypted reply.
   *  Handles the read-only vs mutation distinction itself: a mutation is
   *  queued, fetches a fresh one-time challenge, then sends with it. */
  request<T = Record<string, unknown>>(
    method: string,
    params: Record<string, unknown> = {},
    opts?: { timeoutMs?: number; targetHex?: string },
  ): Promise<T> {
    const timeoutMs = opts?.timeoutMs ?? DEFAULT_MGMT_TIMEOUT_MS;
    const target = opts?.targetHex?.toLowerCase();
    if (target !== undefined && !HEX64.test(target)) return Promise.reject(new Error('management target must be 64 hex chars'));
    if (!requiresMutationChallenge(method)) {
      return this.requestRaw(method, params, timeoutMs, undefined, target) as Promise<T>;
    }
    const run = () => this.sendReplaySafe(method, params, timeoutMs, target);
    const result = this.mutationQueue.then(run, run);
    this.mutationQueue = result.then(() => undefined, () => undefined);
    return result as Promise<T>;
  }

  private async sendReplaySafe(
    method: string,
    params: Record<string, unknown>,
    timeoutMs: number,
    target?: string,
  ): Promise<Record<string, unknown>> {
    let discovered: Record<string, unknown>;
    try {
      discovered = await this.requestRaw('get_management_challenge', {}, timeoutMs, undefined, target);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (/unknown method.*get_management_challenge/i.test(message)) {
        throw new Error('signer firmware is too old for replay-safe remote changes; update it before pushing policy');
      }
      throw e;
    }
    const challenge = typeof discovered.challenge === 'string' ? discovered.challenge.toLowerCase() : '';
    if (discovered.version !== 1 || !HEX64.test(challenge)) {
      throw new Error('signer did not return a valid management challenge; nothing was changed');
    }
    // The mutation itself is sent exactly once. A stale-challenge error
    // propagates verbatim (see isStaleChallengeError) — never auto-retried.
    return this.requestRaw(method, params, timeoutMs, challenge, target);
  }

  /** Conversation key for `target` (the device master when absent). */
  private ckFor(target?: string): Uint8Array {
    if (!target || target === this.deviceHex) return this.ck;
    let ck = this.targetCks.get(target);
    if (!ck) {
      ck = nip44.utils.getConversationKey(this.sk, target);
      this.targetCks.set(target, ck);
    }
    return ck;
  }

  private requestRaw(
    method: string,
    params: Record<string, unknown>,
    timeoutMs: number,
    mutationChallenge?: string,
    target?: string,
  ): Promise<Record<string, unknown>> {
    if (this.closed) return Promise.reject(new Error('transport closed'));
    if (!this.unsubscribe) return Promise.reject(new Error('not started'));
    // Fresh inner id per publish — never reused, even across attempts.
    const id = newMgmtRequestId();
    return new Promise<Record<string, unknown>>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (!this.removePending(id)) return;
        reject(new Error(`timeout waiting for device (${method})`));
      }, timeoutMs);
      this.pending.set(id, { method, resolve, reject, timer });

      let event: NostrEvent;
      try {
        const plaintext = JSON.stringify(mgmtRequestPayload(id, method, params, mutationChallenge));
        event = finalizeEvent(
          {
            kind: MGMT_KIND,
            created_at: Math.floor(Date.now() / 1000),
            tags: [['p', target ?? this.deviceHex]],
            content: nip44.encrypt(plaintext, this.ckFor(target)),
          },
          this.sk,
        ) as unknown as NostrEvent;
      } catch (e) {
        this.removePending(id);
        reject(e instanceof Error ? e : new Error(String(e)));
        return;
      }

      const fail = (message: string) => {
        // The reply may already have landed (fake transports answer inline);
        // a late publish verdict must not clobber a settled request.
        if (!this.removePending(id)) return;
        reject(new Error(message));
      };
      let published: Promise<{ ok: boolean; message: string }>;
      try {
        published = this.transport.publish(event, this.relays);
      } catch (e) {
        fail(e instanceof Error ? e.message : 'failed to publish to any relay');
        return;
      }
      published.then(
        (r) => { if (!r || !r.ok) fail('failed to publish to any relay'); },
        (e) => fail(e instanceof Error ? e.message : 'failed to publish to any relay'),
      );
    });
  }

  private removePending(id: string): Pending | undefined {
    const p = this.pending.get(id);
    if (!p) return undefined;
    clearTimeout(p.timer);
    this.pending.delete(id);
    return p;
  }

  private routeEvent(ev: NostrEvent): void {
    if (this.closed) return;
    if (!ev || typeof ev !== 'object') return;
    // Only the device master authors replies on this channel. Anything else
    // p-tagged to the operator is noise (or an impersonation attempt whose
    // ciphertext would fail under our ck anyway) — drop before decrypting.
    // Or another identity on the same device this client has addressed.
    const ck = ev.pubkey === this.deviceHex ? this.ck : this.targetCks.get(ev.pubkey);
    if (!ck) return;
    if (ev.kind !== MGMT_KIND) return;
    if (typeof ev.content !== 'string' || ev.content.length === 0 || ev.content.length > MAX_REPLY_CONTENT_CHARS) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(nip44.decrypt(ev.content, ck));
    } catch {
      return;
    }
    if (!isRecord(parsed) || typeof parsed.id !== 'string') return;
    const p = this.removePending(parsed.id);
    if (!p) return; // unknown / already-settled id — ignore
    if (typeof parsed.error === 'string') {
      p.reject(new HeartwoodDeviceError(parsed.error, p.method));
      return;
    }
    if ('error' in parsed && parsed.error !== undefined && parsed.error !== null) {
      p.reject(new HeartwoodDeviceError(`device error (${p.method})`, p.method));
      return;
    }
    p.resolve(isRecord(parsed.result) ? parsed.result : {});
  }
}

// ─── Typed helpers ───────────────────────────────────────────────────────────

/** `get_status` → DeviceStatus. A `truncated: true` minimal status carries
 *  no capabilities array; that reads as UNKNOWN (`null`), not unsupported. */
export async function getStatus(c: HeartwoodMgmtClient, opts?: { timeoutMs?: number }): Promise<DeviceStatus> {
  const r = await c.request('get_status', {}, opts);
  const truncated = r.truncated === true;
  const masterNpubHex = typeof r.master_npub_hex === 'string' ? r.master_npub_hex.toLowerCase() : '';
  let capabilities: string[] | null;
  if (truncated) {
    capabilities = null;
  } else if (Array.isArray(r.capabilities)) {
    capabilities = r.capabilities.filter((x): x is string => typeof x === 'string');
  } else {
    // Older firmware never advertised capabilities — genuinely unsupported.
    capabilities = [];
  }
  const status: DeviceStatus = { capabilities, masterNpubHex, truncated };
  if (typeof r.version === 'string') status.version = r.version;
  if (typeof r.slots === 'number' && Number.isFinite(r.slots)) status.slots = r.slots;
  // The per-identity pairing cap; absent on firmware that predates it (16 then, see `maxConnectSlots`).
  if (typeof r.max_client_slots === 'number' && Number.isInteger(r.max_client_slots) && r.max_client_slots > 0 && r.max_client_slots <= 255) {
    status.maxClientSlots = r.max_client_slots;
  }
  if (Array.isArray(r.relays_live)) {
    const live = r.relays_live.filter((x): x is string => typeof x === 'string');
    if (live.length > 0) status.relaysLive = live;
  }
  return status;
}

/** `get_network_config` → the configured relay list and whether a trial is live.
 *  Device operator only: a delegated operator gets an error reply (thrown). */
export async function getNetworkConfig(c: HeartwoodMgmtClient, opts?: { timeoutMs?: number }): Promise<DeviceNetworkConfig> {
  const r = await c.request('get_network_config', {}, opts);
  const active = isRecord(r.active) ? r.active : null;
  const relays = active && Array.isArray(active.relays)
    ? active.relays.filter((x): x is string => typeof x === 'string')
    : [];
  return { relays, trial: r.trial !== undefined && r.trial !== null };
}

/** `null` = unknown (truncated status); otherwise a definite yes/no. */
export function hasCapability(s: DeviceStatus, cap: string): boolean | null {
  if (s.capabilities === null) return null;
  return s.capabilities.includes(cap);
}

/**
 * Whether the device can `revoke_client`. The firmware advertises no capability
 * for it (the method predates the capability list), so the only definite "no"
 * is a device that answered `get_status` with no capabilities at all (older
 * firmware that never advertised any). No/truncated status ⇒ `null`
 * (unverified); treated as available, like `resolve_approval_v1`.
 */
export function canRevokeClient(status: DeviceStatus | null): boolean | null {
  if (!status || status.capabilities === null) return null;
  return status.capabilities.length > 0;
}

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every(x => typeof x === 'string');
}
function isKindArray(v: unknown): v is number[] {
  return Array.isArray(v) && v.every(x => typeof x === 'number' && Number.isInteger(x) && x >= 0);
}
/** Family flags default false when absent (older firmware) but a PRESENT
 *  non-boolean marks the row malformed. */
function optBool(v: unknown): boolean | undefined {
  if (v === undefined) return false;
  return typeof v === 'boolean' ? v : undefined;
}

const STRICT_HEX16 = /^[0-9a-f]{16}$/;

/**
 * `client_approvals` → per-client approvals, or undefined when the device did
 * not report them (absent, `null`) or the field is not exactly the firmware's
 * shape. All or nothing: one bad entry rejects the whole field rather than
 * reading a partial list as "these are all the approvals".
 */
export function parseClientApprovals(v: unknown): ClientApproval[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: ClientApproval[] = [];
  for (const row of v) {
    if (!isRecord(row)) return undefined;
    const client = row.client_pubkey;
    const ids = row.approved_identities;
    const tags = row.legacy_identity_tags;
    if (typeof client !== 'string' || !HEX64.test(client)) return undefined;
    if (!isStringArray(ids) || !ids.every(x => HEX64.test(x))) return undefined;
    if (!isStringArray(tags) || !tags.every(x => STRICT_HEX16.test(x))) return undefined;
    out.push({ clientPubkey: client, approvedIdentities: [...ids], legacyIdentityTags: [...tags] });
  }
  return out;
}

/** Parse one `client_summary` row; undefined ⇒ malformed (dropped). */
export function parseDeviceClientSlot(row: unknown): DeviceClientSlot | undefined {
  if (!isRecord(row)) return undefined;
  const slotIndex = row.slot_index;
  if (typeof slotIndex !== 'number' || !Number.isInteger(slotIndex) || slotIndex < 0) return undefined;
  if (typeof row.secret_fingerprint !== 'string' || row.secret_fingerprint.length === 0) return undefined;
  if (typeof row.auto_approve !== 'boolean') return undefined;
  if (typeof row.signing_approved !== 'boolean') return undefined;
  if (typeof row.strict_permissions !== 'boolean') return undefined;
  if (!(row.current_pubkey === null || row.current_pubkey === undefined || typeof row.current_pubkey === 'string')) return undefined;
  if (!isStringArray(row.authorized_pubkeys)) return undefined;
  if (!isKindArray(row.allowed_kinds)) return undefined;
  if (!isStringArray(row.allowed_methods)) return undefined;
  const escalate = optBool(row.escalate);
  const petitionOnDeny = optBool(row.petition_on_deny);
  const auditChildWrap = optBool(row.audit_child_wrap);
  if (escalate === undefined || petitionOnDeny === undefined || auditChildWrap === undefined) return undefined;
  let boundIdentity: string | null;
  if (row.bound_identity === null || row.bound_identity === undefined) boundIdentity = null;
  else if (typeof row.bound_identity === 'string' && HEX64.test(row.bound_identity.toLowerCase())) boundIdentity = row.bound_identity.toLowerCase();
  else return undefined;
  // Never drops the row: pairing checks and the policy push read it.
  const clientApprovals = parseClientApprovals(row.client_approvals);
  return {
    slotIndex,
    label: typeof row.label === 'string' ? row.label : '',
    secretFingerprint: row.secret_fingerprint,
    autoApprove: row.auto_approve,
    signingApproved: row.signing_approved,
    strictPermissions: row.strict_permissions,
    currentPubkey: typeof row.current_pubkey === 'string' ? row.current_pubkey : null,
    authorizedPubkeys: [...row.authorized_pubkeys],
    allowedKinds: [...row.allowed_kinds],
    allowedMethods: [...row.allowed_methods],
    escalate,
    petitionOnDeny,
    auditChildWrap,
    boundIdentity,
    ...(clientApprovals ? { clientApprovals } : {}),
  };
}

/** Most requests one `list_clients` walk may make. The firmware has at most
 *  32 slots and a page holds at least one, so a longer walk is a device that
 *  is not making progress. */
export const LIST_CLIENTS_MAX_REQUESTS = 32;

/** `list_clients` → `{ clients: [...] }`, snake_case → camelCase, malformed
 *  rows dropped. `targetHex` lists another master's slots on the device.
 *  `strict`: a reply that can't be fully read (no list, or a row that doesn't
 *  parse) throws instead, for callers that must not read a gap as "absent".
 *
 *  Paged: the device answers `{ clients, next }` for `{ from }`, filling a page
 *  up to its reply limit, and this follows `next` until it is null, so a long
 *  table never has to fit one reply. Older firmware ignores `from` and answers
 *  the whole table with no `next` key: that reply is complete. A walk is not a
 *  snapshot (a slot added below the cursor is missed), so callers that act on
 *  the list hold the operator lock across it, as they always have. Any error
 *  part way, strict or not, throws: a partial list is never returned as whole. */
export async function listClients(
  c: HeartwoodMgmtClient,
  opts?: { targetHex?: string; strict?: boolean },
): Promise<DeviceClientSlot[]> {
  const out: DeviceClientSlot[] = [];
  let from = 0;
  for (let requests = 1; requests <= LIST_CLIENTS_MAX_REQUESTS; requests++) {
    const r = opts?.targetHex
      ? await c.request('list_clients', { from }, { targetHex: opts.targetHex })
      : await c.request('list_clients', { from });
    if (!Array.isArray(r.clients)) {
      // The first page of a non-strict read keeps its old meaning (nothing listed);
      // a later page, or a reply that still names a next page, is a broken walk.
      if (opts?.strict || requests > 1 || (r.next !== undefined && r.next !== null)) {
        throw new Error('list_clients reply had no client list');
      }
      return [];
    }
    for (const row of r.clients) {
      const slot = parseDeviceClientSlot(row);
      if (slot) out.push(slot);
      else if (opts?.strict) throw new Error('list_clients reply had a row this phone could not read');
    }
    // No `next` key: older firmware (or an unpaged reply), the whole table.
    if (r.next === undefined || r.next === null) return out;
    if (typeof r.next !== 'number' || !Number.isInteger(r.next) || r.next <= from) {
      throw new Error('list_clients reply did not move on to a later slot');
    }
    from = r.next;
  }
  throw new Error('list_clients did not finish within its page limit');
}

export interface DeviceIdentity {
  kind: 'master' | 'persona';
  /** The master slot it belongs to (its own slot for a master). */
  slot: number;
  pubkeyHex: string;
  label: string;
}

/** Operator `list_identities`: every master and persona on the device (the
 *  device-wide operator sees them all), malformed rows dropped. */
export async function listDeviceIdentities(c: HeartwoodMgmtClient): Promise<DeviceIdentity[]> {
  const r = await c.request('list_identities');
  if (!Array.isArray(r.identities)) return [];
  const out: DeviceIdentity[] = [];
  for (const row of r.identities) {
    if (!isRecord(row)) continue;
    const kind = row.kind;
    const pk = typeof row.npub_hex === 'string' ? row.npub_hex.toLowerCase() : '';
    if ((kind !== 'master' && kind !== 'persona') || !HEX64.test(pk)) continue;
    if (typeof row.slot !== 'number' || !Number.isInteger(row.slot) || row.slot < 0) continue;
    out.push({ kind, slot: row.slot, pubkeyHex: pk, label: typeof row.label === 'string' ? row.label : '' });
  }
  return out;
}

function policyWireFields(p: SlotPolicyUpdate): Record<string, unknown> {
  return {
    allowed_methods: [...p.allowedMethods],
    allowed_kinds: [...p.allowedKinds],
    auto_approve: p.autoApprove,
    escalate: p.escalate,
    petition_on_deny: p.petitionOnDeny,
    audit_child_wrap: p.auditChildWrap,
    ...(p.boundIdentity !== undefined ? { bound_identity: p.boundIdentity.toLowerCase() } : {}),
  };
}

/** `update_client` with EVERY policy field explicit (absent = keep on the
 *  device, which is exactly the drift the compiler exists to prevent). The
 *  slot's `secretFingerprint` is echoed as `expected_secret_fingerprint` so
 *  a slot re-minted under the same index (`stale_client_slot`) is refused. */
export async function updateClientPolicy(
  c: HeartwoodMgmtClient,
  slot: { slotIndex: number; secretFingerprint: string },
  p: SlotPolicyUpdate,
): Promise<void> {
  if (!Number.isInteger(slot.slotIndex) || slot.slotIndex < 0) throw new Error('slotIndex must be a non-negative integer');
  if (typeof slot.secretFingerprint !== 'string' || slot.secretFingerprint.length === 0) throw new Error('secretFingerprint is required');
  const r = await c.request('update_client', {
    slot_index: slot.slotIndex,
    expected_secret_fingerprint: slot.secretFingerprint,
    ...policyWireFields(p),
  });
  if (r.updated !== true) throw new Error('update_client did not confirm the update');
  if (r.slot_index !== slot.slotIndex) throw new Error('update_client confirmed a different slot');
}

/** `update_client` carrying only `escalate` (Approve from my phone on one of
 *  the owner's own app pairings). Every other field is left out, so the
 *  device keeps it; never use this on a family pairing, whose whole policy
 *  the compiler owns. Firmware before 0.18.0-beta.23 ignores `escalate` on a
 *  legacy pairing over the relay, so callers must read the slot back. */
export async function updateClientEscalate(
  c: HeartwoodMgmtClient,
  slot: { slotIndex: number; secretFingerprint: string },
  escalate: boolean,
): Promise<void> {
  if (!Number.isInteger(slot.slotIndex) || slot.slotIndex < 0) throw new Error('slotIndex must be a non-negative integer');
  if (typeof slot.secretFingerprint !== 'string' || slot.secretFingerprint.length === 0) throw new Error('secretFingerprint is required');
  const r = await c.request('update_client', {
    slot_index: slot.slotIndex,
    expected_secret_fingerprint: slot.secretFingerprint,
    escalate,
  });
  if (r.updated !== true) throw new Error('update_client did not confirm the update');
  if (r.slot_index !== slot.slotIndex) throw new Error('update_client confirmed a different slot');
}

export type VerdictAction = 'approve-once' | 'approve-remember' | 'deny';

export interface VerdictResult {
  park: 'live' | 'expired';
  applied: 'completed' | 'window' | 'policy' | 'none';
}

const VERDICT_ACTIONS: ReadonlySet<string> = new Set(['approve-once', 'approve-remember', 'deny']);
const VERDICT_PARK: ReadonlySet<string> = new Set(['live', 'expired']);
const VERDICT_APPLIED: ReadonlySet<string> = new Set(['completed', 'window', 'policy', 'none']);

/** Client-side mirror of `escalate::clamp_window`: unset/0 → default,
 *  otherwise capped at the max. */
export function clampVerdictWindow(seconds: number | undefined): number {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds <= 0) return VERDICT_WINDOW_DEFAULT_S;
  return Math.min(VERDICT_WINDOW_MAX_S, Math.floor(seconds));
}

/** C4 verdict — `resolve_approval` (flags under `params.policy.*` here,
 *  unlike `update_client`). Every case resolves cleanly on the device: an
 *  unknown/expired park is a no-op with an honest `applied`, never an error. */
export async function resolveApproval(
  c: HeartwoodMgmtClient,
  params: { park: string; action: VerdictAction; windowSeconds?: number; policy?: SlotPolicyUpdate },
): Promise<VerdictResult> {
  if (typeof params.park !== 'string' || params.park.length === 0) throw new Error('park id is required');
  if (!VERDICT_ACTIONS.has(params.action)) throw new Error('action must be approve-once, approve-remember or deny');
  if (params.action === 'approve-remember' && !params.policy) throw new Error('approve-remember requires a policy');
  const wire: Record<string, unknown> = {
    park: params.park,
    action: params.action,
    window: clampVerdictWindow(params.windowSeconds),
  };
  if (params.policy) wire.policy = policyWireFields(params.policy);
  const r = await c.request('resolve_approval', wire);
  const park = r.park;
  const applied = r.applied;
  if (typeof park !== 'string' || !VERDICT_PARK.has(park) || typeof applied !== 'string' || !VERDICT_APPLIED.has(applied)) {
    throw new Error('malformed resolve_approval reply');
  }
  return { park: park as VerdictResult['park'], applied: applied as VerdictResult['applied'] };
}


// ─── Child-device pairing and revocation ────────────────────────────────────

export interface NostrconnectMintRequest {
  /** hex64 */
  clientPubkey: string;
  /** From the child's nostrconnect URI. */
  secret: string;
  /** Unix seconds, from the pairing-rail payload. */
  createdAt: number;
  /** wss */
  relay: string;
  /** Persona hex64 the slot binds to. */
  identity: string;
  /** `signet:child-device:v2:<16 hex>` */
  label: string;
  /** `boundIdentity` must equal `identity`. */
  policy: SlotPolicyUpdate;
}

export interface NostrconnectMintResult {
  slotIndex: number;
  secretFingerprint: string;
  label: string;
  boundIdentity: string | null;
}

function sameSet<T>(a: readonly T[], b: readonly T[]): boolean {
  const x = [...new Set(a)];
  const y = new Set(b);
  return x.length === y.size && x.every(v => y.has(v));
}

function checkSlotRef(slot: { slotIndex: number; secretFingerprint: string }): void {
  if (!Number.isInteger(slot.slotIndex) || slot.slotIndex < 0) throw new Error('slotIndex must be a non-negative integer');
  if (typeof slot.secretFingerprint !== 'string' || slot.secretFingerprint.length === 0) throw new Error('secretFingerprint is required');
}

/** `nostrconnect_v2` — mint a client slot for the child's own key, bound to a
 *  persona, and have the device publish the connect ACK. The reply is
 *  verified against what was asked for (policy version, addressed identity,
 *  methods, kinds, auto-approve); anything else revokes the slot just minted
 *  and throws `heartwood-mint-mismatch` (`heartwood-mint-mismatch-unrevoked`, with `slotIndex` and `secretFingerprint` (empty when none came back), when the revoke fails or cannot be attempted). Sent once — a stale challenge
 *  propagates to the caller (see the transport notes above). */
export async function nostrconnectV2(
  c: HeartwoodMgmtClient,
  req: NostrconnectMintRequest,
  opts?: { targetHex?: string },
): Promise<NostrconnectMintResult> {
  const identity = (req.identity ?? '').toLowerCase();
  if (!HEX64.test((req.clientPubkey ?? '').toLowerCase())) throw new Error('clientPubkey must be 64 hex chars');
  if (!HEX64.test(identity)) throw new Error('identity must be 64 hex chars');
  if (typeof req.secret !== 'string' || req.secret.length === 0) throw new Error('secret is required');
  if (!Number.isInteger(req.createdAt) || req.createdAt <= 0) throw new Error('createdAt must be a unix timestamp');
  if (typeof req.relay !== 'string' || req.relay.length === 0) throw new Error('relay is required');
  if (typeof req.label !== 'string' || req.label.length === 0) throw new Error('label is required');
  if (!labelFits(req.label)) throw new Error(LABEL_TOO_LONG_MESSAGE);
  if ((req.policy.boundIdentity ?? '').toLowerCase() !== identity) {
    throw new Error('policy.boundIdentity must equal identity');
  }
  const r = await c.request('nostrconnect_v2', {
    client_pubkey: req.clientPubkey.toLowerCase(),
    secret: req.secret,
    created_at: req.createdAt,
    relay: req.relay,
    identity,
    label: req.label,
    policy: policyWireFields(req.policy),
  }, opts?.targetHex ? { targetHex: opts.targetHex } : undefined);
  const slotIndex = r.slot_index;
  const fingerprint = typeof r.secret_fingerprint === 'string' ? r.secret_fingerprint.toLowerCase() : '';
  const validSlot = typeof slotIndex === 'number' && Number.isInteger(slotIndex) && slotIndex >= 0 && slotIndex <= 255;
  const echoedIdentity = typeof r.identity === 'string' ? r.identity.toLowerCase() : '';
  const echoOk = r.policy_version === 2
    && echoedIdentity === identity
    && isStringArray(r.allowed_methods) && sameSet(r.allowed_methods, req.policy.allowedMethods)
    && isKindArray(r.allowed_kinds) && sameSet(r.allowed_kinds, req.policy.allowedKinds)
    && r.auto_approve === req.policy.autoApprove;
  if (!validSlot || fingerprint.length === 0 || !echoOk) {
    let revoked = false;
    if (validSlot && fingerprint.length > 0) {
      try { await revokeClient(c, { slotIndex, secretFingerprint: fingerprint }, opts); revoked = true; } catch { /* reported below */ }
    }
    if (validSlot && !revoked) {
      // The slot may exist on the device and we could not remove it: say so, with its index.
      throw Object.assign(new Error('heartwood-mint-mismatch-unrevoked'), { slotIndex, secretFingerprint: fingerprint });
    }
    throw new Error('heartwood-mint-mismatch');
  }
  return { slotIndex, secretFingerprint: fingerprint, label: req.label, boundIdentity: echoedIdentity };
}

/** What `create_client_v2` answered, read as loosely as the wire allows. The caller's
 *  echo check (`checkSignInLinkEcho`) decides whether it is the slot that was asked for;
 *  until then nothing here is trusted. `bunkerUri` holds the slot's secret: it is
 *  never logged, stored or shown. */
export interface CreateClientV2Reply {
  slotIndex: number | null;
  secretFingerprint: string;
  label: string;
  npubHex: string;
  bunkerUri: string;
  policyVersion: number | null;
  allowedMethods: string[] | null;
  allowedKinds: number[] | null;
  autoApprove: boolean | null;
}

export interface CreateClientV2Request {
  /** Fresh and unique on the device: the slot is found again by it. */
  label: string;
  /** The master or persona the slot is addressed to (hex64). */
  identity: string;
  /** `boundIdentity` must equal `identity`. */
  policy: SlotPolicyUpdate;
}

/** `create_client_v2` — mint a slot (and its secret) addressed to one identity, as
 *  Sapwood's "Connect an app" does. The device answers with a `bunker://` link
 *  for the app to connect with; the slot binds to whichever key first presents
 *  its secret. Sent once. The reply is returned UNVERIFIED (see above). */
export async function createClientV2(
  c: HeartwoodMgmtClient,
  req: CreateClientV2Request,
  opts?: { targetHex?: string },
): Promise<CreateClientV2Reply> {
  const identity = (req.identity ?? '').toLowerCase();
  if (!HEX64.test(identity)) throw new Error('identity must be 64 hex chars');
  if (typeof req.label !== 'string' || req.label.length === 0) throw new Error('label is required');
  if (!labelFits(req.label)) throw new Error(LABEL_TOO_LONG_MESSAGE);
  if ((req.policy.boundIdentity ?? '').toLowerCase() !== identity) {
    throw new Error('policy.boundIdentity must equal identity');
  }
  const r = await c.request('create_client_v2', {
    label: req.label,
    identity,
    policy: policyWireFields(req.policy),
  }, opts?.targetHex ? { targetHex: opts.targetHex } : undefined);
  const slotIndex = r.slot_index;
  return {
    slotIndex: typeof slotIndex === 'number' && Number.isInteger(slotIndex) && slotIndex >= 0 && slotIndex <= 255 ? slotIndex : null,
    secretFingerprint: typeof r.secret_fingerprint === 'string' ? r.secret_fingerprint.toLowerCase() : '',
    label: typeof r.label === 'string' ? r.label : '',
    npubHex: typeof r.npub_hex === 'string' ? r.npub_hex.toLowerCase() : '',
    bunkerUri: typeof r.bunker_uri === 'string' ? r.bunker_uri : '',
    policyVersion: typeof r.policy_version === 'number' ? r.policy_version : null,
    allowedMethods: isStringArray(r.allowed_methods) ? [...r.allowed_methods] : null,
    allowedKinds: isKindArray(r.allowed_kinds) ? [...r.allowed_kinds] : null,
    autoApprove: typeof r.auto_approve === 'boolean' ? r.auto_approve : null,
  };
}

/** `revoke_client` — hard-revoke a whole slot (the phone). */
export async function revokeClient(
  c: HeartwoodMgmtClient,
  slot: { slotIndex: number; secretFingerprint: string },
  opts?: { targetHex?: string },
): Promise<void> {
  checkSlotRef(slot);
  const r = await c.request('revoke_client', {
    slot_index: slot.slotIndex,
    expected_secret_fingerprint: slot.secretFingerprint,
  }, opts?.targetHex ? { targetHex: opts.targetHex } : undefined);
  if (r.revoked !== true) throw new Error('revoke_client did not confirm the revocation');
  if (r.slot_index !== slot.slotIndex) throw new Error('revoke_client confirmed a different slot');
}

/** `revoke_client_identity` — withdraw one persona's approval on a slot. */
export async function revokeClientIdentity(
  c: HeartwoodMgmtClient,
  slot: { slotIndex: number; secretFingerprint: string },
  identity: string,
): Promise<void> {
  checkSlotRef(slot);
  const id = (identity ?? '').toLowerCase();
  if (!HEX64.test(id)) throw new Error('identity must be 64 hex chars');
  const r = await c.request('revoke_client_identity', {
    slot_index: slot.slotIndex,
    expected_secret_fingerprint: slot.secretFingerprint,
    identity: id,
  });
  if (r.slot_index !== slot.slotIndex) throw new Error('revoke_client_identity confirmed a different slot');
}

/**
 * `clear_client_identities` — withdraw the recorded identity approvals on a
 * slot. On a one-hold phone this also drops the owner mark (the Heartwood's
 * rule: "Forget approvals" drops it), so the specific cards ask again.
 *
 * `clientPubkey` (this phone's NIP-46 client key) is required: the clear is
 * always per-client, so the firmware touches only that key's approvals and a
 * second device bound to the slot since the mark was last read keeps its own.
 * There is deliberately no whole-slot form here.
 */
export async function clearClientIdentities(
  c: HeartwoodMgmtClient,
  slot: { slotIndex: number; secretFingerprint: string },
  clientPubkey: string,
): Promise<void> {
  checkSlotRef(slot);
  const client = (clientPubkey ?? '').trim().toLowerCase();
  if (!HEX64.test(client)) throw new Error('client_pubkey must be 64 hex chars');
  const r = await c.request('clear_client_identities', {
    slot_index: slot.slotIndex,
    expected_secret_fingerprint: slot.secretFingerprint,
    client_pubkey: client,
  });
  if (r.slot_index !== slot.slotIndex) throw new Error('clear_client_identities confirmed a different slot');
}
