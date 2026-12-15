/**
 * Talking to a Keep's room node over HTTPS: pairing with it through the link
 * the node itself prints, sending it the owner-signed Keep sharing messages
 * (see `keep-host-wire.ts`) and reading how the grants stand. Each owner request
 * carries a one-use proof signed by the owner's persona. Used only for a Keep
 * record that has `direct` set.
 *
 * Ordinary answers come over TLS. Moving an existing Keep also requires
 * a fresh signature from the saved service key for the new origin.
 */
import { CapacitorHttp } from '@capacitor/core';
import { sha256 } from '@noble/hashes/sha2.js';
import { schnorr } from '@noble/curves/secp256k1.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import type { NostrEvent, UnsignedEvent } from 'signet-protocol';
import {
  HOST_REFUSALS, HOST_REPORT_STATES, ROOM_ID, validLimits, type HostAnswer, type HostRefusal, type HostReport, type HostReportState, type HostRoomUse,
} from './keep-host-wire';
import { KEEP_HOST_MAX_ROOMS, KEEP_MAX_HOSTS } from './keep-wire';
import { isNativeApp } from './native';

export const DIRECT_INFO_PATH = '/node/v1/info';
export const DIRECT_EVENTS_PATH = '/node/v1/hosts/events';
export const DIRECT_REPORT_PATH = '/node/v1/hosts/report';
export const DIRECT_CLAIM_PATH = '/node/v1/claim';
/** How long the node's pairing link lasts, and how far this phone's clock may run behind the node's. */
const PAIR_LINK_SECONDS = 360;
const PAIR_CLOCK_SLACK = 60;
const TIMEOUT_MS = 15_000;
const HEX64 = /^[0-9a-f]{64}$/;
const HEX32 = /^[0-9a-f]{32}$/;
const PAIR_CODE = /^[A-Za-z0-9_-]{43}$/;

export interface DirectResponse { status: number; body: unknown }
export type DirectHttp = (req: { url: string; method: 'GET' | 'POST'; headers: Record<string, string>; body?: string }) => Promise<DirectResponse>;

/** The node could not act on the request at all (not a refusal of a message). `code` is its error word, or `unreachable`. */
export class KeepDirectError extends Error {
  constructor(readonly code: string, readonly status = 0) { super(code); }
}

/** `https://host` from a bare host name or an https address. No port, path or sign-in part. Null otherwise. */
export function parseKeepAddress(raw: string): string | null {
  const text = raw.trim().toLowerCase();
  if (!text || text.length > 253 + 8 || /\s/.test(text)) return null;
  let url: URL;
  try { url = new URL(text.includes('://') ? text : `https://${text}`); } catch { return null; }
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.search || url.hash) return null;
  if (url.pathname !== '/' && url.pathname !== '') return null;
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(url.hostname)) return null;
  return `https://${url.hostname}`;
}

export interface NodePairLink { origin: string; code: string; expiresAt: number }

/**
 * The link the node prints when `pair` is run on the Keep itself: `…#kithmoot-node=` and then base64url JSON
 * `{ v: 1, node, code, expiresAt }`. The whole link or just the part from `#` is taken. `expired` for one that has
 * run out; null for anything else.
 */
export function parseNodePairLink(raw: string, now: number): NodePairLink | 'expired' | null {
  // Copied off a terminal the link is often wrapped, so spaces and line breaks anywhere in it are dropped.
  const text = raw.length > 4096 ? '' : raw.replace(/\s+/g, '');
  const mark = '#kithmoot-node=';
  const at = text.indexOf(mark);
  if (at < 0 || text.length > 2560) return null;
  if (at > 0 && !/^https:\/\/[^#]+$/.test(text.slice(0, at))) return null;
  const value = text.slice(at + mark.length);
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  let body: unknown;
  try {
    const bytes = Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch { return null; }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  if (Object.keys(b).length !== 4 || b.v !== 1 || typeof b.node !== 'string' || typeof b.code !== 'string' || !PAIR_CODE.test(b.code) || !Number.isSafeInteger(b.expiresAt)) return null;
  const origin = parseKeepAddress(b.node);
  if (!origin || origin !== b.node) return null;
  const expiresAt = b.expiresAt as number;
  if (expiresAt <= now) return 'expired';
  if (expiresAt > now + PAIR_LINK_SECONDS + PAIR_CLOCK_SLACK) return null;
  return { origin, code: b.code, expiresAt };
}

const parseBody = (data: unknown): unknown => {
  if (typeof data !== 'string') return data;
  try { return JSON.parse(data); } catch { return null; }
};

/** Inside the app the request goes through native HTTP, so the node needs no browser allowance for it. */
export const directHttp: DirectHttp = async ({ url, method, headers, body }) => {
  if (isNativeApp()) {
    const res = await CapacitorHttp.request({ url, method, headers, disableRedirects: true, ...(body !== undefined ? { data: body } : {}), connectTimeout: TIMEOUT_MS, readTimeout: TIMEOUT_MS });
    return { status: res.status, body: parseBody(res.data) };
  }
  const res = await fetch(url, {
    method, headers, ...(body !== undefined ? { body } : {}), cache: 'no-store', credentials: 'omit', redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return { status: res.status, body: parseBody(await res.text()) };
};

async function call(http: DirectHttp, req: Parameters<DirectHttp>[0]): Promise<Record<string, unknown>> {
  let res: DirectResponse;
  try { res = await http(req); } catch { throw new KeepDirectError('unreachable'); }
  const body = res.body && typeof res.body === 'object' && !Array.isArray(res.body) ? res.body as Record<string, unknown> : null;
  if (res.status !== 200) throw new KeepDirectError(typeof body?.error === 'string' ? body.error.slice(0, 64) : 'unreachable', res.status);
  if (!body) throw new KeepDirectError('bad-answer', 200);
  return body;
}

/** The node's own key, read from the address. Throws `hosting-off` when it does not offer hosting. */
export async function readKeepInfo(http: DirectHttp, origin: string): Promise<{ serviceKey: string }> {
  const info = await call(http, { url: origin + DIRECT_INFO_PATH, method: 'GET', headers: { Accept: 'application/json' } });
  if (info.origin !== origin || typeof info.serviceKey !== 'string' || !HEX64.test(info.serviceKey)) throw new KeepDirectError('bad-answer', 200);
  if (info.hosts !== true) throw new KeepDirectError('hosting-off', 200);
  return { serviceKey: info.serviceKey };
}

/**
 * True when the address answers as the node with this key, whether or not it offers hosting. Anything else, including
 * no answer, is false.
 */
export async function answersAs(http: DirectHttp, origin: string, serviceKey: string): Promise<boolean> {
  try {
    const info = await call(http, { url: origin + DIRECT_INFO_PATH, method: 'GET', headers: { Accept: 'application/json' } });
    return info.origin === origin && info.serviceKey === serviceKey;
  } catch { return false; }
}

/** Before moving a saved Keep, ask the new address for proof, without sending a persona or code. */
export async function requireMoveProof(http: DirectHttp, origin: string, serviceKey: string): Promise<void> {
  const nonce = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
  try {
    const reply = await call(http, {
      url: origin + '/node/v1/move-proof', method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify({ nonce }),
    });
    const message = JSON.stringify(['kithmoot-node-move-v1', origin, nonce]);
    if (reply.v === 1 && typeof reply.sig === 'string' && /^[0-9a-f]{128}$/.test(reply.sig)
      && schnorr.verify(hexToBytes(reply.sig), sha256(new TextEncoder().encode(message)), hexToBytes(serviceKey))) return;
  } catch { /* A missing endpoint or unreadable proof leaves the old address in place. */ }
  throw new KeepDirectError('move-proof');
}

type Signer = { activePublicKeyHex: string; signEvent: (e: UnsignedEvent) => Promise<NostrEvent> };

/** Exactly the seven fields, whatever else the signer returned. */
const bare = (e: NostrEvent) => ({ id: e.id, pubkey: e.pubkey, created_at: e.created_at, kind: e.kind, tags: e.tags, content: e.content, sig: e.sig });

function base64(bytes: Uint8Array): string {
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text);
}

/** A signed POST: the proof names the address, the method and the exact body, and can be used once. */
async function post(http: DirectHttp, signer: Signer, origin: string, path: string, body: string, now: number): Promise<Record<string, unknown>> {
  const url = origin + path;
  const nonce = base64(crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const proof = await signer.signEvent({
    kind: 27235, pubkey: signer.activePublicKeyHex, created_at: now, content: '',
    tags: [['u', url], ['method', 'POST'], ['payload', bytesToHex(sha256(new TextEncoder().encode(body)))], ['nonce', nonce]],
  });
  return call(http, {
    url, method: 'POST', body,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Nostr ${base64(new TextEncoder().encode(JSON.stringify(bare(proof))))}` },
  });
}

/**
 * Use the node's one-use pairing code: the node records the signer as its owner, for good. Throws
 * `node-already-paired` when it has a different owner and `pairing-expired` when the code is spent or too old.
 */
export async function claimDirect(http: DirectHttp, signer: Signer, origin: string, code: string, now: number): Promise<void> {
  const a = await post(http, signer, origin, DIRECT_CLAIM_PATH, JSON.stringify({ code }), now);
  if (a.paired !== true) throw new KeepDirectError('bad-answer', 200);
}

/** Send one Keep sharing message (27670 or 27675), signed by `signer`. Resolves with the node's answer about it. */
export async function sendDirect(http: DirectHttp, signer: Signer, origin: string, keep: string, message: UnsignedEvent, now: number): Promise<HostAnswer> {
  const signed = bare(await signer.signEvent(message));
  const one = (name: string) => signed.tags.find(t => t[0] === name)?.[1];
  const a = await post(http, signer, origin, DIRECT_EVENTS_PATH, JSON.stringify(signed), now);
  const refused = a.status === 'refused';
  if (a.v !== 1 || (a.status !== 'applied' && !refused)) throw new KeepDirectError('bad-answer', 200);
  if (refused && !(HOST_REFUSALS as readonly unknown[]).includes(a.reason)) throw new KeepDirectError('bad-answer', 200);
  const grant = one('grant'), room = one('room');
  if (grant === undefined) throw new Error('Not a Keep sharing message');
  // The answer must be about the very thing that was sent.
  const about = room !== undefined ? { grant, room } : { grant };
  // A refusal may leave out what the node could not read; whatever it does name must match.
  const differs = (got: unknown, sent: string | undefined) => (got === undefined && refused ? false : got !== sent);
  if (differs(a.grant, about.grant) || ('room' in about && differs(a.room, about.room))) throw new KeepDirectError('bad-answer', 200);
  let rev = 0;
  if (!('room' in about)) {
    if (a.reason === 'stale' && (!Number.isSafeInteger(a.rev) || (a.rev as number) < 1)) throw new KeepDirectError('bad-answer', 200);
    // The reply is about the message just sent, so it carries that message's number; the node's own number matters
    // only when it says ours is behind.
    rev = a.reason === 'stale' ? a.rev as number : Number(one('rev'));
  }
  return { keep, about, rev, ok: !refused, ...(refused ? { reason: a.reason as HostRefusal } : {}), at: now };
}

/** How every host grant stands at the node. Counts only: nobody in a room is named. */
export async function readDirectReports(http: DirectHttp, signer: Signer, origin: string, keep: string, now: number): Promise<HostReport[]> {
  const r = await post(http, signer, origin, DIRECT_REPORT_PATH, '{}', now);
  if (r.v !== 1 || r.keep !== keep || !Array.isArray(r.grants) || r.grants.length > KEEP_MAX_HOSTS * 64) throw new KeepDirectError('bad-answer', 200);
  const out: HostReport[] = [];
  for (const g of r.grants as Array<Record<string, unknown>>) {
    // One bad entry does not hide the others.
    if (!g || typeof g !== 'object' || typeof g.grant !== 'string' || !HEX32.test(g.grant) || typeof g.host !== 'string' || !HEX64.test(g.host)) continue;
    if (!Number.isSafeInteger(g.rev) || (g.rev as number) < 1 || !(HOST_REPORT_STATES as readonly unknown[]).includes(g.state)) continue;
    const open = Array.isArray(g.open) ? g.open as Array<Record<string, unknown>> : [];
    const rooms: HostRoomUse[] = [];
    let ok = open.length <= KEEP_HOST_MAX_ROOMS;
    for (const o of open) {
      if (!o || typeof o.id !== 'string' || !ROOM_ID.test(o.id) || rooms.some(x => x.id === o.id)
        || !Number.isSafeInteger(o.guests) || (o.guests as number) < 0) { ok = false; break; }
      rooms.push({ id: o.id, guests: o.guests as number });
    }
    const expiration = g.state !== 'revoked' && Number.isSafeInteger(g.expiration) && (g.expiration as number) >= 0 ? g.expiration as number : undefined;
    const limits = { rooms: g.rooms as number, guests: g.guests as number };
    if (ok) out.push({ keep, grant: g.grant, host: g.host, rev: g.rev as number, state: g.state as HostReportState, rooms, at: now, ...(validLimits(limits) ? { limits } : {}), ...(expiration !== undefined ? { expiration } : {}) });
  }
  return out;
}

const ERRORS: Record<string, string> = {
  unreachable: 'Couldn’t reach the Keep. Check it is on and that this phone is online.',
  'hosting-off': 'That Keep can’t share its rooms yet. It may need updating.',
  'not-found': 'The Keep isn’t sharing with this persona yet. Run pair on the Keep itself and paste its link under Add a Keep.',
  'operator-required': 'The Keep doesn’t count this persona as its owner. Pair with it using the link from the Keep itself.',
  'owner-required': 'The Keep doesn’t count this persona as its owner. Pair with it using the link from the Keep itself.',
  'node-already-paired': 'This Keep was already paired with a different key. If that was another of your personas, switch to it and paste a fresh link. Nothing was changed.',
  'pairing-expired': 'That link has run out or was already used. Run pair on the Keep again and use the new link within six minutes.',
  'other-persona': 'Another of your personas added this Keep. Switch to that persona to pair with it. Nothing was sent.',
  'invalid-authentication': 'The Keep didn’t accept the request. Check this phone’s clock is right.',
  'authentication-required': 'The Keep didn’t accept the request. Check this phone’s clock is right.',
  'request-limit': 'The Keep is busy. Try again in a moment.',
  'node-busy': 'The Keep is busy. Try again in a moment.',
  'move-proof': 'The new address couldn’t prove it belongs to your Keep. Check the address and make sure the Keep is up to date. The old address is unchanged.',
  'move-changed': 'The Keep or its address changed while you were confirming the move. Check the link and start again.',
  'bad-answer': 'The Keep gave an answer this app couldn’t read.',
  'app-only': 'Letting someone host rooms on your Keep needs the My Signet app. It can’t be done from the web.',
};

export function directErrorText(code: string): string {
  return ERRORS[code] ?? `The Keep couldn’t do that (${code.replace(/[^a-z0-9-]/gi, '').slice(0, 40)}). Try again.`;
}
