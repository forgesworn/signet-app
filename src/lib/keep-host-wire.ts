/**
 * The Keep sharing messages an owner signs for a Keep's room node, and the
 * shape of what the node says back. This file, the kind numbers in
 * `keep-wire.ts` and docs/keep-hosts-message-format.md are the only places
 * that know the format. `keep-direct.ts` sends them.
 */
import type { UnsignedEvent } from 'signet-protocol';
import { KEEP_HOST_MAX_GUESTS, KEEP_HOST_MAX_LIFETIME_S, KEEP_HOST_MAX_ROOMS, KEEP_MSG_HOST_KIND, KEEP_MSG_ROOM_CLOSE_KIND } from './keep-wire';

const HEX64 = /^[0-9a-f]{64}$/;
const HEX32 = /^[0-9a-f]{32}$/;

export interface HostLimits {
  /** Rooms the host may have open at once. */
  rooms: number;
  /** Guests in each room. */
  guests: number;
}

/**
 * The `storage` tag of a grant: bytes of files allowed across the host's rooms. 0 means no files. The node records
 * the value and does not enforce it yet, so this app always sends 0 for now.
 */
const STORAGE_NO_FILES = '0';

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

export const HOST_REFUSALS = ['stale', 'malformed', 'revoked', 'conflict', 'too_many', 'expiry_too_long', 'expired', 'not_allowed', 'unknown_room'] as const;
export type HostRefusal = typeof HOST_REFUSALS[number];
export const HOST_REPORT_STATES = ['active', 'grace', 'ended', 'revoked'] as const;
export type HostReportState = typeof HOST_REPORT_STATES[number];

export interface HostRoomUse {
  /** The Keep's own label for the room (an opaque id, never a room name). */
  id: string;
  guests: number;
}

/** How one host grant stands at the Keep. Counts only: nobody in a room is named. */
export interface HostReport {
  keep: string; grant: string; host: string; rev: number; state: HostReportState; rooms: HostRoomUse[];
  /** The end date the Keep holds, for a grant not withdrawn. Absent when the Keep didn't say. */
  expiration?: number;
  /** Present together when the node supplied usable limits. */
  limits?: HostLimits;
  /** The rumor's real time. */
  at: number;
}

/** The Keep's answer to a grant or close-room message. Closing a room is one-way, so it has no revision (0 here). */
export interface HostAnswer {
  keep: string;
  about: { grant: string } | { grant: string; room: string };
  rev: number;
  ok: boolean;
  reason?: HostRefusal;
  at: number;
}

type Signer = { activePublicKeyHex: string };

const inRange = (n: number, min: number, max: number) => Number.isSafeInteger(n) && n >= min && n <= max;
const validRev = (rev: number) => inRange(rev, 1, Number.MAX_SAFE_INTEGER - 1);

export function validLimits(l: HostLimits): boolean {
  return inRange(l.rooms, 1, KEEP_HOST_MAX_ROOMS) && inRange(l.guests, 1, KEEP_HOST_MAX_GUESTS);
}

function message(signer: Signer, kind: number, tags: string[][], now: number): UnsignedEvent {
  return { kind, pubkey: signer.activePublicKeyHex, created_at: now, tags, content: '' };
}

/** "This persona may host rooms, within these limits", or its withdrawal. A withdrawal carries no limits. */
export function hostGrantMessage(signer: Signer, spec: HostSpec, now: number): UnsignedEvent {
  if (!HEX64.test(spec.keep) || !HEX32.test(spec.grant) || !HEX64.test(spec.host) || !validRev(spec.rev)) throw new Error('Invalid host grant');
  const tags = [['keep', spec.keep], ['grant', spec.grant], ['p', spec.host], ['rev', String(spec.rev)]];
  if (spec.revoked) return message(signer, KEEP_MSG_HOST_KIND, [...tags, ['state', 'revoked']], now);
  if (!validLimits(spec.limits) || !inRange(spec.expiration, 1, now + KEEP_HOST_MAX_LIFETIME_S)) throw new Error('Invalid host grant');
  return message(signer, KEEP_MSG_HOST_KIND, [
    ...tags, ['state', 'active'], ['rooms', String(spec.limits.rooms)], ['guests', String(spec.limits.guests)],
    ['storage', STORAGE_NO_FILES], ['expiration', String(spec.expiration)],
  ], now);
}

/** A room label the Keep made: 1 to 64 characters. */
/** The node makes each room's id as 32 hex. Nothing else is read from a report or sent. */
export const ROOM_ID = /^[0-9a-f]{32}$/;
const validRoomId = (id: string) => ROOM_ID.test(id);

/** Close one room, named by the label the Keep gave it in a report. It stays closed; the host may open another. */
export function closeRoomMessage(signer: Signer, keep: string, grant: string, room: string, now: number): UnsignedEvent {
  if (!HEX64.test(keep) || !HEX32.test(grant) || !validRoomId(room)) throw new Error('Invalid room');
  return message(signer, KEEP_MSG_ROOM_CLOSE_KIND, [['keep', keep], ['grant', grant], ['room', room]], now);
}
