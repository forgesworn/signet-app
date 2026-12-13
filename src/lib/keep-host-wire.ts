/**
 * The host messages between My Signet and a Keep: build the ones we send, read
 * the ones we get back. PROPOSED: no Keep understands them yet. This file, the
 * kind numbers in `keep-wire.ts` and docs/keep-hosts-message-format.md are the
 * only places that know the format, so a change to it is made here.
 *
 * They travel like every other Keep message: a NIP-59 gift wrap whose rumor has
 * empty content, checked by the receiver rules in `keep-messages.ts`.
 */
import type { UnsignedEvent } from 'signet-protocol';
import {
  KEEP_HOST_MAX_GUESTS, KEEP_HOST_MAX_LIFETIME_S, KEEP_HOST_MAX_ROOMS, KEEP_HOST_MAX_STORAGE, KEEP_MSG_BLOCK_KIND, KEEP_MSG_HOSTS_REQUEST_KIND,
  KEEP_MSG_HOST_ANSWER_KIND, KEEP_MSG_HOST_KIND, KEEP_MSG_HOST_REPORT_KIND,
} from './keep-wire';

const HEX64 = /^[0-9a-f]{64}$/;
const HEX32 = /^[0-9a-f]{32}$/;
const DECIMAL = /^(0|[1-9]\d{0,15})$/;

export interface HostLimits {
  /** Rooms the host may have open at once. */
  rooms: number;
  /** Guests in each room. */
  guests: number;
  /** Bytes, for all the host's rooms together. */
  storage: number;
}

export interface HostSpec {
  keep: string;
  /** 32 hex, made here; it stays the same when limits or the expiry change. */
  grant: string;
  /** The host's persona, 64 hex. */
  host: string;
  /** Counts up with each message about this grant; the highest one wins. */
  rev: number;
  revoked: boolean;
  limits: HostLimits;
  /** Unix seconds. */
  expiration: number;
}

export const HOST_REFUSALS = ['stale', 'malformed', 'revoked', 'conflict', 'too_many', 'expiry_too_long', 'expired', 'not_allowed'] as const;
export type HostRefusal = typeof HOST_REFUSALS[number];
export const HOST_REPORT_STATES = ['active', 'grace', 'ended', 'revoked'] as const;
export type HostReportState = typeof HOST_REPORT_STATES[number];

export interface HostRoomUse {
  /** The Keep's own label for the room (an opaque id, never a room name). */
  id: string;
  guests: number;
  storage: number;
}

/** How one host grant stands at the Keep. Counts only: nobody in a room is named. */
export interface HostReport {
  keep: string; grant: string; host: string; rev: number; state: HostReportState; rooms: HostRoomUse[];
  /** The rumor's real time. */
  at: number;
}

/** The Keep's answer to a host or block message. */
export interface HostAnswer {
  keep: string;
  about: { grant: string } | { key: string };
  rev: number;
  ok: boolean;
  reason?: HostRefusal;
  at: number;
}

export type HostMessage = { kind: 'host-report'; report: HostReport } | { kind: 'host-answer'; answer: HostAnswer };

type Signer = { activePublicKeyHex: string };
interface Rumor { kind: number; tags: string[][]; created_at: number; content?: string }

const inRange = (n: number, min: number, max: number) => Number.isSafeInteger(n) && n >= min && n <= max;
const validRev = (rev: number) => inRange(rev, 1, Number.MAX_SAFE_INTEGER - 1);

export function validLimits(l: HostLimits): boolean {
  return inRange(l.rooms, 1, KEEP_HOST_MAX_ROOMS) && inRange(l.guests, 1, KEEP_HOST_MAX_GUESTS) && inRange(l.storage, 0, KEEP_HOST_MAX_STORAGE);
}

function rumor(signer: Signer, kind: number, tags: string[][], now: number): UnsignedEvent {
  return { kind, pubkey: signer.activePublicKeyHex, created_at: now, tags, content: '' };
}

/** "This persona may host rooms, within these limits", or its withdrawal. A withdrawal carries no limits. */
export function hostRumor(signer: Signer, spec: HostSpec, now: number): UnsignedEvent {
  if (!HEX64.test(spec.keep) || !HEX32.test(spec.grant) || !HEX64.test(spec.host) || !validRev(spec.rev)) throw new Error('Invalid host grant');
  const tags = [['keep', spec.keep], ['grant', spec.grant], ['p', spec.host], ['rev', String(spec.rev)]];
  if (spec.revoked) return rumor(signer, KEEP_MSG_HOST_KIND, [...tags, ['state', 'revoked']], now);
  if (!validLimits(spec.limits) || !inRange(spec.expiration, 1, now + KEEP_HOST_MAX_LIFETIME_S)) throw new Error('Invalid host grant');
  return rumor(signer, KEEP_MSG_HOST_KIND, [
    ...tags, ['state', 'active'], ['rooms', String(spec.limits.rooms)], ['guests', String(spec.limits.guests)],
    ['storage', String(spec.limits.storage)], ['expiration', String(spec.expiration)],
  ], now);
}

/** Block one key on the whole Keep, or let it back in. */
export function blockRumor(signer: Signer, keep: string, key: string, rev: number, blocked: boolean, now: number): UnsignedEvent {
  if (!HEX64.test(keep) || !HEX64.test(key) || !validRev(rev)) throw new Error('Invalid block');
  return rumor(signer, KEEP_MSG_BLOCK_KIND, [['keep', keep], ['p', key], ['rev', String(rev)], ['state', blocked ? 'blocked' : 'clear']], now);
}

/** "Send me a report for every host grant you hold". */
export function hostsRequestRumor(signer: Signer, keep: string, now: number): UnsignedEvent {
  if (!HEX64.test(keep)) throw new Error('Invalid request');
  return rumor(signer, KEEP_MSG_HOSTS_REQUEST_KIND, [['keep', keep]], now);
}

/** The kinds `parseHostRumor` reads. */
export function isHostMessageKind(kind: number): boolean {
  return kind === KEEP_MSG_HOST_REPORT_KIND || kind === KEEP_MSG_HOST_ANSWER_KIND;
}

function decimal(text: string | undefined): number | undefined {
  if (text === undefined || !DECIMAL.test(text)) return undefined;
  const n = Number(text);
  return Number.isSafeInteger(n) ? n : undefined;
}

/** A report or answer from `keep` that is well formed; null otherwise. The caller has checked who signed it. */
export function parseHostRumor(r: Rumor, keep: string): HostMessage | null {
  if (!isHostMessageKind(r.kind) || !Array.isArray(r.tags) || r.tags.length > KEEP_HOST_MAX_ROOMS + 16) return null;
  if ((r.content !== undefined && r.content !== '') || !Number.isSafeInteger(r.created_at)) return null;
  if (!r.tags.every(t => Array.isArray(t) && t.length > 0 && t.every(x => typeof x === 'string'))) return null;
  // Undefined when missing or repeated.
  const one = (name: string) => { const found = r.tags.filter(t => t[0] === name); return found.length === 1 ? found[0][1] : undefined; };
  if (one('keep') !== keep) return null;
  const rev = decimal(one('rev'));
  if (rev === undefined || rev > Number.MAX_SAFE_INTEGER - 2) return null;
  const grant = one('grant');
  const key = one('p');
  const at = r.created_at;

  if (r.kind === KEEP_MSG_HOST_REPORT_KIND) {
    const state = one('state') as HostReportState | undefined;
    if (!grant || !HEX32.test(grant) || !key || !HEX64.test(key) || !state || !HOST_REPORT_STATES.includes(state)) return null;
    const rooms: HostRoomUse[] = [];
    for (const [, id, guestText, storageText] of r.tags.filter(t => t[0] === 'room')) {
      const guests = decimal(guestText);
      const storage = decimal(storageText);
      if (!id || id.length > 64 || rooms.some(x => x.id === id) || guests === undefined || storage === undefined) return null;
      rooms.push({ id, guests, storage });
    }
    if (rooms.length > KEEP_HOST_MAX_ROOMS) return null;
    return { kind: 'host-report', report: { keep, grant, host: key, rev, state, rooms, at } };
  }

  const status = one('status');
  if (status !== 'applied' && status !== 'refused') return null;
  // It answers a host message (`grant`) or a block (`p`), never both.
  if ((grant === undefined) === (key === undefined)) return null;
  if (grant !== undefined ? !HEX32.test(grant) : !HEX64.test(key!)) return null;
  const about = grant !== undefined ? { grant } : { key: key! };
  if (status === 'applied') return { kind: 'host-answer', answer: { keep, about, rev, ok: true, at } };
  const reason = one('reason') as HostRefusal | undefined;
  if (!reason || !HOST_REFUSALS.includes(reason)) return null;
  return { kind: 'host-answer', answer: { keep, about, rev, ok: false, reason, at } };
}
