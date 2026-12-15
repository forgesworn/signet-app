/**
 * The people an owner lets host rooms on a Keep: the stored shape and the
 * state changes. Pure; `keep-service.ts` sends, and `keep-host-wire.ts` holds
 * the message format.
 *
 * A host's guests are never known here. The Keep reports counts per room only.
 */
import type { HostAnswer, HostLimits, HostRefusal, HostReport, HostReportState, HostRoomUse } from './keep-host-wire';
import { HOST_REFUSALS, HOST_REPORT_STATES, validLimits } from './keep-host-wire';
import { CLAIM_ACK_SKEW_S, clampAckTime, findKeep, withKeep, type StoredKeep } from './keep-store';
import { KEEP_HOST_GRACE_S, KEEP_HOST_WARN_S, KEEP_MAX_HOSTS, KEEP_RESEND_AFTER_S } from './keep-wire';

/** A message to the Keep about one thing, sent until it is answered. */
interface Asked {
  /** When this was made. An answer dated before it cannot be about it. */
  composedAt: number;
  /** When it was last sent (0 = not yet), unix seconds. */
  sentAt: number;
  confirmed: boolean;
  /** When the Keep's answer confirming it was read, unix seconds. */
  confirmedAt?: number;
  /** The Keep said no. */
  refused?: HostRefusal;
}

/** One that can change later. The highest `rev` wins at the Keep. */
interface Pending extends Asked {
  rev: number;
  /** True once a `stale` refusal made us number it above what the Keep had. */
  retried?: boolean;
  /** The Keep's number for it, from a `stale` refusal that wasn't followed. */
  keepRev?: number;
}

/** A room the owner closed. Kept until a report no longer lists it. */
export interface RoomClose extends Asked {
  room: string;
}

export interface StoredHost extends Pending {
  grant: string;
  /** The host's persona. */
  host: string;
  label: string;
  limits: HostLimits;
  expiration: number;
  createdAt: number;
  revoked: boolean;
  /** The Keep's last report. `expiration` is the end date the Keep holds, when it said. */
  report?: { state: HostReportState; rooms: HostRoomUse[]; at: number; expiration?: number };
  closing?: RoomClose[];
  /**
   * The number each open room is shown under, by the Keep's label for it. Given in the order rooms were first seen here
   * and never moved or used again, so "Room 2" stays the same room however the Keep orders its report.
   */
  roomNumbers?: Record<string, number>;
  /** How many rooms of this grant have been numbered so far. */
  roomsSeen?: number;
  /**
   * Taken in from the Keep's report: the grant is in force at the Keep but this phone never held it (another phone,
   * a reinstall, or Forget this Keep). Its limits and end date are not known here, so `limits` and `expiration` are
   * placeholders that are never shown or sent, and where it stands comes from the report. Setting new limits makes
   * it an ordinary grant.
   */
  fromKeep?: true;
  /**
   * When a report showed the Keep disagreeing with what this phone decided, after a restore or a roll-back: a grant
   * withdrawn here still in force, or one whose newer limits or end date the Keep had confirmed and then lost. What
   * this phone decided is then sent again.
   */
  disagreedAt?: number;
  /** An edit collided with a newer change. The row now shows what the Keep actually holds. */
  editSuperseded?: true;
}

const HEX64 = /^[0-9a-f]{64}$/;
const HEX32 = /^[0-9a-f]{32}$/;
const int = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;

function isAsked(v: Record<string, unknown>): boolean {
  return int(v.composedAt) && int(v.sentAt) && typeof v.confirmed === 'boolean'
    && (v.confirmedAt === undefined || int(v.confirmedAt))
    && (v.refused === undefined || (HOST_REFUSALS as readonly unknown[]).includes(v.refused));
}

function isPending(v: Record<string, unknown>): boolean {
  return isAsked(v) && int(v.rev) && v.rev >= 1
    && (v.retried === undefined || typeof v.retried === 'boolean') && (v.keepRev === undefined || int(v.keepRev));
}

function isReport(v: unknown): boolean {
  const r = v as StoredHost['report'];
  return !!r && typeof r === 'object' && HOST_REPORT_STATES.includes(r.state) && int(r.at) && Array.isArray(r.rooms)
    && r.rooms.every(x => !!x && typeof x.id === 'string' && int(x.guests)) && (r.expiration === undefined || int(r.expiration));
}

export function isStoredHost(v: unknown): v is StoredHost {
  if (!v || typeof v !== 'object') return false;
  const h = v as Record<string, unknown>;
  return isPending(h) && typeof h.grant === 'string' && HEX32.test(h.grant) && typeof h.host === 'string' && HEX64.test(h.host)
    && typeof h.label === 'string' && !!h.limits && typeof h.limits === 'object' && validLimits(h.limits as HostLimits)
    && int(h.expiration) && int(h.createdAt) && typeof h.revoked === 'boolean' && (h.report === undefined || isReport(h.report))
    && (h.closing === undefined || (Array.isArray(h.closing) && h.closing.every(c => !!c && typeof c === 'object' && typeof c.room === 'string' && isAsked(c))))
    && (h.roomsSeen === undefined || int(h.roomsSeen)) && (h.fromKeep === undefined || h.fromKeep === true)
    && (h.editSuperseded === undefined || h.editSuperseded === true)
    && (h.disagreedAt === undefined || int(h.disagreedAt))
    && (h.roomNumbers === undefined || (!!h.roomNumbers && typeof h.roomNumbers === 'object' && !Array.isArray(h.roomNumbers)
      && Object.values(h.roomNumbers).every(n => int(n) && n >= 1)));
}

/**
 * The highest number a grant message can carry (see `hostGrantMessage`). Saved Keeps hold it as a safe integer, and one
 * that is not makes every saved Keep unreadable, so a change that would go past it is refused instead.
 */
export const HOST_MAX_REV = Number.MAX_SAFE_INTEGER - 1;
/** How far ahead of this phone a Keep is believed to be. Further than this, its number is not taken. */
const HOST_REV_JUMP = 1_000_000;

/** True when the grant can take one more change. */
export function canChangeHost(h: StoredHost): boolean {
  return h.rev < HOST_MAX_REV;
}

export const HOST_REV_LIMIT_TEXT = 'This permission has used up the numbers it can count, so it can’t be changed from this phone. Nothing was changed.';

/** The Keep's number is one this phone follows: not too far ahead, and with room above it. */
const followable = (rev: number, keepRev: number) => keepRev < HOST_MAX_REV && keepRev - rev <= HOST_REV_JUMP;

/**
 * Nothing this phone sends about the grant can succeed: the Keep said its own number is too far ahead to follow, or
 * there is no number left above it. Trying again would only be refused the same way.
 */
export function hostStuck(h: StoredHost): boolean {
  return h.refused === 'stale' && (h.keepRev !== undefined ? !followable(h.rev, h.keepRev) : !canChangeHost(h));
}

export const HOST_STUCK_TEXT = 'The Keep says it has a far newer change to this permission than this phone can follow, so nothing more about it can be sent from here.';

const nextRev = (p: Pending | undefined, now: number): Pending => ({ rev: (p?.rev ?? 0) + 1, composedAt: now, sentAt: 0, confirmed: false, confirmedAt: undefined });

// ---- where a grant stands --------------------------------------------------

/** `grace`: it ran out, and the Keep keeps its rooms open a little longer. `ended`: that is over too. */
export type HostPhase = 'active' | 'grace' | 'ended' | 'revoked';

const phaseAt = (expiration: number, now: number): HostPhase => (now < expiration ? 'active' : now < expiration + KEEP_HOST_GRACE_S ? 'grace' : 'ended');
const LIVENESS: Record<HostPhase, number> = { revoked: 0, ended: 0, grace: 1, active: 2 };

/**
 * Where the Keep's last report puts a grant it has in force: by the end date it holds, or, when it gave none, by the
 * state it gave (for a grant made here, only from a report made after this phone's own end date). Undefined otherwise.
 */
function keepPhase(h: StoredHost, now: number): HostPhase | undefined {
  const r = h.report;
  if (!r || (r.state !== 'active' && r.state !== 'grace')) return undefined;
  if (r.expiration !== undefined) return phaseAt(r.expiration, now);
  return h.fromKeep || r.at >= h.expiration ? r.state : undefined;
}

/**
 * A grant made here goes by this phone's end date, unless the Keep's report has it in force for longer (another phone
 * extended it): then the Keep wins, so that it can still be stopped, and Forget counts it.
 */
export function hostPhase(h: StoredHost, now: number): HostPhase {
  if (h.revoked) return 'revoked';
  const atKeep = keepPhase(h, now);
  if (h.fromKeep) return atKeep ?? 'ended';
  const own = phaseAt(h.expiration, now);
  return atKeep && LIVENESS[atKeep] > LIVENESS[own] ? atKeep : own;
}

/** The end date to show: this phone's, or the Keep's when that is later. Undefined for a grant taken in with none. */
export function hostEnd(h: StoredHost): number | undefined {
  const r = h.report;
  const atKeep = r && (r.state === 'active' || r.state === 'grace') ? r.expiration : undefined;
  if (h.fromKeep) return atKeep;
  return atKeep !== undefined && atKeep > h.expiration ? atKeep : h.expiration;
}

/** The grant is one the owner can still change or withdraw. */
export function isLiveHost(h: StoredHost, now: number): boolean {
  const phase = hostPhase(h, now);
  return phase === 'active' || phase === 'grace';
}

/** Ends soon enough to warn about, or is in its grace period. */
export function hostNeedsAttention(h: StoredHost, now: number): boolean {
  const phase = hostPhase(h, now);
  return phase === 'grace' || (phase === 'active' && !h.fromKeep && (hostEnd(h) ?? h.expiration) - now < KEEP_HOST_WARN_S);
}

/** The rows to show: every grant still held here. A withdrawn one stays, saying so, until the owner removes it. */
export function shownHosts(keep: StoredKeep, now: number): StoredHost[] {
  return [...(keep.hosts ?? [])].sort((a, b) => Number(isLiveHost(b, now)) - Number(isLiveHost(a, now)) || a.label.localeCompare(b.label));
}

// ---- changes by the owner ---------------------------------------------------

/** Someone new may host. Null when they already do, or the list is full. */
export function addHost(keep: StoredKeep, a: { grant: string; host: string; label: string; limits: HostLimits; expiration: number; now: number }): StoredKeep | null {
  const hosts = keep.hosts ?? [];
  if (hosts.some(h => h.host === a.host && isLiveHost(h, a.now))) return null;
  // Only when the list is full is room made, from grants that are over; a withdrawal the Keep has not confirmed is never dropped.
  const kept = hosts.length < KEEP_MAX_HOSTS ? hosts : hosts.filter(h => !isOverHost(h, a.now));
  if (kept.length >= KEEP_MAX_HOSTS) return null;
  const { now, ...rest } = a;
  return { ...keep, hosts: [...kept, { ...rest, createdAt: now, revoked: false, ...nextRev(undefined, now) }] };
}

/** New limits or a new end date for a live grant. Null when it is over. */
export function changeHost(keep: StoredKeep, grant: string, a: { limits: HostLimits; expiration: number; now: number }): StoredKeep | null {
  const found = keep.hosts?.find(h => h.grant === grant);
  if (!found || !isLiveHost(found, a.now) || !canChangeHost(found)) return null;
  const { fromKeep: _known, disagreedAt: _old, editSuperseded: _edit, ...rest } = withoutAnswer(found);
  return replaceHost(keep, { ...rest, limits: a.limits, expiration: a.expiration, ...nextRev(found, a.now) });
}

/** The host may not host any more. Final for this grant. Null when there is nothing to withdraw. */
export function revokeHost(keep: StoredKeep, grant: string, now: number): StoredKeep | null {
  const found = keep.hosts?.find(h => h.grant === grant);
  if (!found || found.revoked || !canChangeHost(found)) return null;
  const { disagreedAt: _old, editSuperseded: _edit, ...rest } = withoutAnswer(found);
  return replaceHost(keep, { ...rest, revoked: true, ...nextRev(found, now) });
}

/** A grant that is over for good: it ran out, or it was withdrawn and the Keep has confirmed that. */
export function isOverHost(h: StoredHost, now: number): boolean {
  return h.revoked ? h.confirmed : hostPhase(h, now) === 'ended';
}

/** Take a finished grant off the list. A live one, or a withdrawal the Keep has not confirmed, stays. */
export function forgetHost(keep: StoredKeep, grant: string, now: number): StoredKeep {
  return { ...keep, hosts: (keep.hosts ?? []).filter(h => h.grant !== grant || !isOverHost(h, now)) };
}

/** The same message again, numbered afresh, after the Keep refused it. */
export function retryHost(keep: StoredKeep, grant: string, now: number): StoredKeep {
  return { ...keep, hosts: (keep.hosts ?? []).map(h => (h.grant === grant && !h.confirmed && canChangeHost(h) && !hostStuck(h)
    // Above the Keep's own number when it gave one, so that the retry isn't refused the same way.
    ? { ...withoutAnswer(h), ...nextRev({ ...h, rev: Math.max(h.rev, h.keepRev ?? 0) }, now) } : h)) };
}

/** Close one room the Keep reported. Also asks again after no answer or a refusal. Null when there is no such room to close. */
export function closeRoom(keep: StoredKeep, grant: string, room: string, now: number): StoredKeep | null {
  const found = keep.hosts?.find(h => h.grant === grant);
  if (!found || !isLiveHost(found, now) || !found.report?.rooms.some(r => r.id === room)) return null;
  const others = (found.closing ?? []).filter(c => c.room !== room);
  if (found.closing?.some(c => c.room === room && c.confirmed)) return null;
  return replaceHost(keep, { ...found, closing: [...others, { room, composedAt: now, sentAt: 0, confirmed: false }] });
}

/** The rooms to show for a host: what the Keep last reported, without those it has since closed for the owner. */
export function openRooms(h: StoredHost): Array<HostRoomUse & { closing?: RoomClose; number: number }> {
  return (h.report?.rooms ?? [])
    .map((r, i) => ({ ...r, closing: h.closing?.find(c => c.room === r.id), number: h.roomNumbers?.[r.id] ?? i + 1 }))
    .filter(r => !r.closing?.confirmed)
    .sort((a, b) => a.number - b.number);
}

function withoutAnswer<T extends Pending>(p: T): T {
  const { refused: _refused, retried: _retried, keepRev: _keepRev, ...rest } = p;
  return rest as T;
}

function replaceHost(keep: StoredKeep, next: StoredHost): StoredKeep {
  return { ...keep, hosts: (keep.hosts ?? []).map(h => (h.grant === next.grant ? next : h)) };
}

// ---- sending ----------------------------------------------------------------

export interface HostsDue {
  hosts: StoredHost[];
  closes: Array<{ grant: string; close: RoomClose }>;
}

/**
 * What the Keep has not answered yet. One that was tried and got no answer waits `KEEP_RESEND_AFTER_S` before the next
 * try, unless `now` is forced (the Keep's page was opened, or the owner asked). A grant that ran out is not sent; a
 * withdrawal always is, and it closes every room itself. A new grant waits for the stop of the same person's old one.
 */
export function hostsDue(keep: StoredKeep, now: number, force = false): HostsDue {
  if (keep.status !== 'paired') return { hosts: [], closes: [] };
  const isDue = (p: Asked) => !p.confirmed && !p.refused && (force || now - p.sentAt > KEEP_RESEND_AFTER_S);
  // A new grant for someone waits while a stop of their old one is unconfirmed: the Keep would refuse it as a second
  // live grant for the same person. It goes once the stop is confirmed, in the same pass.
  const stopping = new Set((keep.hosts ?? []).filter(h => h.revoked && !h.confirmed).map(h => h.host));
  return {
    hosts: (keep.hosts ?? []).filter(h => isDue(h) && (h.revoked || (now < h.expiration && !stopping.has(h.host)))),
    closes: (keep.hosts ?? []).filter(h => isLiveHost(h, now))
      .flatMap(h => (h.closing ?? []).filter(c => isDue(c)).map(close => ({ grant: h.grant, close }))),
  };
}

export function markHostsSent(keep: StoredKeep, sent: HostsDue, now: number): StoredKeep {
  if (sent.hosts.length === 0 && sent.closes.length === 0) return keep;
  const closes = new Set(sent.closes.map(c => c.close));
  return {
    ...keep,
    ...(keep.hosts ? { hosts: keep.hosts.map(h => ({
      ...h,
      ...(sent.hosts.includes(h) ? { sentAt: now } : {}),
      ...(h.closing ? { closing: h.closing.map(c => (closes.has(c) ? { ...c, sentAt: now } : c)) } : {}),
    })) } : {}),
  };
}

// ---- what the Keep says ------------------------------------------------------

function answered(p: StoredHost, a: HostAnswer, now: number): StoredHost {
  if (p.confirmed || p.refused || a.at < p.composedAt - CLAIM_ACK_SKEW_S || a.rev < p.rev) return p;
  if (a.ok) return a.rev === p.rev ? { ...p, confirmed: true, confirmedAt: now } : p;
  // The Keep is at or above our number (another phone, or a reset here): go one above it, once. A number far beyond
  // ours, or one with nothing left above it, is not taken: the refusal stands.
  // Never blindly repeat a stale edit over limits just set on another phone.
  if (a.reason === 'stale' && (p.revoked || p.rev === 1) && !p.retried && followable(p.rev, a.rev)) {
    return { ...p, rev: a.rev + 1, composedAt: now, sentAt: 0, retried: true };
  }
  return { ...p, refused: a.reason, ...(a.reason === 'stale' ? { keepRev: a.rev } : {}) };
}

/** Apply an answer to a grant or close-room message. The same list when nothing changed. */
export function applyHostAnswer(list: readonly StoredKeep[], answer: HostAnswer, now: number): StoredKeep[] {
  const keep = findKeep(list, answer.keep);
  if (!keep) return list as StoredKeep[];
  const { about } = answer;
  const found = keep.hosts?.find(h => h.grant === about.grant);
  if (!found) return list as StoredKeep[];
  if ('room' in about) {
    const asked = found.closing?.find(c => c.room === about.room);
    if (!asked || asked.confirmed || asked.refused || answer.at < asked.composedAt - CLAIM_ACK_SKEW_S) return list as StoredKeep[];
    const done = answer.ok ? { ...asked, confirmed: true } : { ...asked, refused: answer.reason };
    return withKeep(list, replaceHost(keep, { ...found, closing: found.closing!.map(c => (c === asked ? done : c)) }));
  }
  let next = answered(found, answer, now);
  // "Already withdrawn" is what a withdrawal wanted.
  if (found.revoked && next.refused === 'revoked') next = { ...withoutAnswer(next), confirmed: true, confirmedAt: now };
  return next === found ? list as StoredKeep[] : withKeep(list, replaceHost(keep, next));
}

/** Placeholders for a grant taken in from a report, never shown or sent (see `fromKeep`). */
const UNKNOWN_LIMITS: HostLimits = { rooms: 1, guests: 1 };

/**
 * Apply a report. A final withdrawal wins everywhere. For a confirmed grant take
 * newer limits and dates together, without replacing an outstanding local stop.
 * A grant in force at the Keep that this phone doesn't hold is taken in (`fromKeep`), so that it can be seen and stopped.
 */
export function applyHostReport(list: readonly StoredKeep[], report: HostReport, now: number): StoredKeep[] {
  const keep = findKeep(list, report.keep);
  if (!keep) return list as StoredKeep[];
  const held = keep.hosts?.find(h => h.grant === report.grant);
  if (!held && (report.state === 'active' || report.state === 'grace')) {
    const at = clampAckTime(report.at, now);
    const taken: StoredHost = {
      grant: report.grant, host: report.host, label: '', limits: UNKNOWN_LIMITS, expiration: 0, createdAt: at, revoked: false,
      rev: Math.max(1, report.rev), composedAt: at, sentAt: 0, confirmed: true, confirmedAt: at, fromKeep: true,
    };
    return applyHostReport(withKeep(list, { ...keep, hosts: [...(keep.hosts ?? []), taken] }), report, now);
  }
  let found = held;
  if (!found || found.host !== report.host) return list as StoredKeep[];
  const at = clampAckTime(report.at, now);
  // One of the same second is taken too: a Keep can be asked twice within it.
  if (found.report && at < found.report.at) return list as StoredKeep[];
  const current = at >= (found.confirmedAt ?? found.composedAt);
  const collision = found.refused === 'stale' && !hostStuck(found) && report.rev >= (found.keepRev ?? found.rev);
  if (report.state === 'revoked' && at >= found.composedAt) {
    // Revocation is terminal for this grant id, even if the phone queued a higher revision.
    const { disagreedAt: _old, editSuperseded: _edit, ...rest } = withoutAnswer(found);
    found = { ...rest, revoked: true, rev: Math.max(found.rev, report.rev), confirmed: true,
      confirmedAt: found.revoked && found.confirmed ? found.confirmedAt : at };
  } else if (!found.revoked && current && report.limits && report.expiration !== undefined
    && (collision || (found.confirmed && (report.rev > found.rev || (found.fromKeep && report.rev === found.rev))))
    && followable(found.rev, report.rev)) {
    // Use the same revision for all fields. Editing only the date must not restore old limits.
    const { fromKeep: _unknown, disagreedAt: _old, editSuperseded: _edit, ...rest } = withoutAnswer(found);
    found = { ...rest, rev: report.rev, limits: report.limits, expiration: report.expiration,
      composedAt: at, confirmed: true, confirmedAt: at, sentAt: 0, ...(collision ? { editSuperseded: true as const } : {}) };
  }
  // Withdrawn here but still in force at the Keep: the two disagree, so the withdrawal goes again, above the Keep's
  // number. Sending it once too often does no harm: the Keep answers that it is already withdrawn.
  if (found.revoked && (report.state === 'active' || report.state === 'grace') && at >= found.composedAt
    && (found.confirmed || found.refused !== undefined || report.rev >= found.rev)) {
    const above = Math.max(found.rev, report.rev);
    // With no number left above the Keep's, it can't be sent: the row says the two disagree and that the Keep said no.
    found = above < HOST_MAX_REV && report.rev - found.rev <= HOST_REV_JUMP
      ? { ...withoutAnswer(found), ...nextRev({ ...found, rev: above }, now), disagreedAt: at }
      : { ...withoutAnswer(found), confirmed: false, confirmedAt: undefined, refused: 'stale', keepRev: report.rev, disagreedAt: at };
  } else if (!found.revoked && !found.fromKeep && found.confirmed && report.rev < found.rev && report.state !== 'revoked'
    && current && now < found.expiration && canChangeHost(found)) {
    // The Keep confirmed this phone's last change and has since gone back to before it (restored from an older copy),
    // so it holds older limits or an older end date than the owner set. They are sent again, above the Keep's number.
    found = { ...withoutAnswer(found), ...nextRev(found, now), disagreedAt: at };
  }
  // A room that has left the report is closed, whoever closed it.
  const { closing, roomNumbers: _numbers, ...rest } = found;
  const still = closing?.filter(c => report.rooms.some(r => r.id === c.room));
  // Rooms keep the number they were first given; a new one takes the next, and a closed one's is never used again.
  let seen = found.roomsSeen ?? 0;
  const numbers: Record<string, number> = {};
  for (const r of report.rooms) numbers[r.id] = found.roomNumbers?.[r.id] ?? ++seen;
  return withKeep(list, replaceHost(keep, {
    ...rest, report: { state: report.state, rooms: report.rooms, at, ...(report.expiration !== undefined ? { expiration: report.expiration } : {}) },
    ...(still?.length ? { closing: still } : {}),
    ...(report.rooms.length ? { roomNumbers: numbers } : {}), ...(seen ? { roomsSeen: seen } : {}),
  }));
}

// ---- words --------------------------------------------------------------------

const REFUSALS: Record<HostRefusal, string> = {
  stale: 'it has a newer change from another device',
  malformed: 'it could not read the request',
  revoked: 'this permission was already withdrawn',
  conflict: 'this person can already host there',
  too_many: 'it has no room for more',
  expiry_too_long: 'the end date is too far away',
  expired: 'the end date has passed',
  not_allowed: 'it does not allow this',
  unknown_room: 'it doesn’t know that room',
};

/** Said in words once the Keep has confirmed the last change, so that silence never has to mean "done". */
export function confirmedText(p: Asked, now: number): string | undefined {
  if (!p.confirmed) return undefined;
  if (p.confirmedAt === undefined) return 'The Keep has this.';
  const mins = Math.floor(Math.max(0, now - p.confirmedAt) / 60);
  if (mins < 1) return 'The Keep has this. It said so just now.';
  if (mins < 60) return `The Keep has this. It said so ${mins} minute${mins === 1 ? '' : 's'} ago.`;
  return `The Keep has this. It said so on ${new Date(p.confirmedAt * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}.`;
}

/** Where the last change stands at the Keep, in words; undefined once the Keep has it. */
export function pendingText(p: Asked): string | undefined {
  if (p.confirmed) return undefined;
  if (p.refused) return `The Keep said no: ${REFUSALS[p.refused]}`;
  return p.sentAt > 0
    ? 'The Keep hasn’t confirmed this, so it may not be in force.'
    : 'Waiting for the Keep. This is not in force yet.';
}
