/**
 * The people an owner lets host rooms on a Keep, and the keys blocked on it:
 * the stored shape and the state changes. Pure; `keep-service.ts` sends, and
 * `keep-host-wire.ts` holds the message format.
 *
 * A host's guests are never known here. The Keep reports counts per room only.
 */
import type { HostAnswer, HostLimits, HostRefusal, HostReport, HostReportState, HostRoomUse } from './keep-host-wire';
import { HOST_REFUSALS, HOST_REPORT_STATES, validLimits } from './keep-host-wire';
import { CLAIM_ACK_SKEW_S, clampAckTime, findKeep, withKeep, type StoredKeep } from './keep-store';
import { KEEP_HOST_GRACE_S, KEEP_HOST_WARN_S, KEEP_MAX_BLOCKS, KEEP_MAX_HOSTS, KEEP_RESEND_AFTER_S } from './keep-wire';

/** A message to the Keep about one thing, sent until it is answered. The highest `rev` wins at the Keep. */
interface Pending {
  rev: number;
  /** When this revision was made. An answer dated before it cannot be about it. */
  composedAt: number;
  /** When it was last sent (0 = not yet), unix seconds. */
  sentAt: number;
  confirmed: boolean;
  /** The Keep said no. */
  refused?: HostRefusal;
  /** True once a `stale` refusal made us number it above what the Keep had. */
  retried?: boolean;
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
  report?: { state: HostReportState; rooms: HostRoomUse[]; at: number };
}

export interface StoredBlock extends Pending {
  key: string;
  label?: string;
  blocked: boolean;
}

const HEX64 = /^[0-9a-f]{64}$/;
const HEX32 = /^[0-9a-f]{32}$/;
const int = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;

function isPending(v: Record<string, unknown>): boolean {
  return int(v.rev) && v.rev >= 1 && int(v.composedAt) && int(v.sentAt) && typeof v.confirmed === 'boolean'
    && (v.refused === undefined || (HOST_REFUSALS as readonly unknown[]).includes(v.refused))
    && (v.retried === undefined || typeof v.retried === 'boolean');
}

function isReport(v: unknown): boolean {
  const r = v as StoredHost['report'];
  return !!r && typeof r === 'object' && HOST_REPORT_STATES.includes(r.state) && int(r.at) && Array.isArray(r.rooms)
    && r.rooms.every(x => !!x && typeof x.id === 'string' && int(x.guests) && int(x.storage));
}

export function isStoredHost(v: unknown): v is StoredHost {
  if (!v || typeof v !== 'object') return false;
  const h = v as Record<string, unknown>;
  return isPending(h) && typeof h.grant === 'string' && HEX32.test(h.grant) && typeof h.host === 'string' && HEX64.test(h.host)
    && typeof h.label === 'string' && !!h.limits && typeof h.limits === 'object' && validLimits(h.limits as HostLimits)
    && int(h.expiration) && int(h.createdAt) && typeof h.revoked === 'boolean' && (h.report === undefined || isReport(h.report));
}

export function isStoredBlock(v: unknown): v is StoredBlock {
  if (!v || typeof v !== 'object') return false;
  const b = v as Record<string, unknown>;
  return isPending(b) && typeof b.key === 'string' && HEX64.test(b.key) && typeof b.blocked === 'boolean'
    && (b.label === undefined || typeof b.label === 'string');
}

const nextRev = (p: Pending | undefined, now: number): Pending => ({ rev: (p?.rev ?? 0) + 1, composedAt: now, sentAt: 0, confirmed: false });

// ---- where a grant stands --------------------------------------------------

/** `grace`: it ran out, and the Keep keeps its rooms open a little longer. `ended`: that is over too. */
export type HostPhase = 'active' | 'grace' | 'ended' | 'revoked';

export function hostPhase(h: StoredHost, now: number): HostPhase {
  if (h.revoked) return 'revoked';
  if (now < h.expiration) return 'active';
  return now < h.expiration + KEEP_HOST_GRACE_S ? 'grace' : 'ended';
}

/** The grant is one the owner can still change or withdraw. */
export function isLiveHost(h: StoredHost, now: number): boolean {
  const phase = hostPhase(h, now);
  return phase === 'active' || phase === 'grace';
}

/** Ends soon enough to warn about, or is in its grace period. */
export function hostNeedsAttention(h: StoredHost, now: number): boolean {
  const phase = hostPhase(h, now);
  return phase === 'grace' || (phase === 'active' && h.expiration - now < KEEP_HOST_WARN_S);
}

/** The rows to show: live grants, and withdrawn ones until the Keep has confirmed. */
export function shownHosts(keep: StoredKeep, now: number): StoredHost[] {
  return (keep.hosts ?? []).filter(h => (h.revoked ? !h.confirmed : true)).sort((a, b) => Number(isLiveHost(b, now)) - Number(isLiveHost(a, now)) || a.label.localeCompare(b.label));
}

export function shownBlocks(keep: StoredKeep): StoredBlock[] {
  return (keep.blocks ?? []).filter(b => b.blocked || !b.confirmed);
}

// ---- changes by the owner ---------------------------------------------------

/** Someone new may host. Null when they already do, or the list is full. */
export function addHost(keep: StoredKeep, a: { grant: string; host: string; label: string; limits: HostLimits; expiration: number; now: number }): StoredKeep | null {
  const hosts = keep.hosts ?? [];
  if (hosts.some(h => h.host === a.host && isLiveHost(h, a.now))) return null;
  // Room is made from grants that are over; a withdrawal the Keep has not confirmed is never dropped.
  const over = (h: StoredHost) => (h.revoked ? h.confirmed : hostPhase(h, a.now) === 'ended');
  const kept = hosts.filter(h => !over(h));
  if (kept.length >= KEEP_MAX_HOSTS) return null;
  const { now, ...rest } = a;
  return { ...keep, hosts: [...kept, { ...rest, createdAt: now, revoked: false, ...nextRev(undefined, now) }] };
}

/** New limits or a new end date for a live grant. Null when it is over. */
export function changeHost(keep: StoredKeep, grant: string, a: { limits: HostLimits; expiration: number; now: number }): StoredKeep | null {
  const found = keep.hosts?.find(h => h.grant === grant);
  if (!found || !isLiveHost(found, a.now)) return null;
  return replaceHost(keep, { ...withoutAnswer(found), limits: a.limits, expiration: a.expiration, ...nextRev(found, a.now) });
}

/** The host may not host any more. Final for this grant. Null when there is nothing to withdraw. */
export function revokeHost(keep: StoredKeep, grant: string, now: number): StoredKeep | null {
  const found = keep.hosts?.find(h => h.grant === grant);
  if (!found || found.revoked) return null;
  return replaceHost(keep, { ...withoutAnswer(found), revoked: true, ...nextRev(found, now) });
}

/** Take a finished grant off the list. A live one, or a withdrawal the Keep has not confirmed, stays. */
export function forgetHost(keep: StoredKeep, grant: string, now: number): StoredKeep {
  return { ...keep, hosts: (keep.hosts ?? []).filter(h => h.grant !== grant || h.revoked || hostPhase(h, now) !== 'ended') };
}

/** Block a key, or let it back in. Null when that changes nothing or the list is full. */
export function setBlock(keep: StoredKeep, key: string, blocked: boolean, now: number, label?: string): StoredKeep | null {
  const blocks = keep.blocks ?? [];
  const found = blocks.find(b => b.key === key);
  if ((found?.blocked ?? false) === blocked) return null;
  if (found) return { ...keep, blocks: blocks.map(b => (b === found ? { ...withoutAnswer(b), blocked, ...(label ? { label } : {}), ...nextRev(b, now) } : b)) };
  if (blocks.length >= KEEP_MAX_BLOCKS) return null;
  return { ...keep, blocks: [...blocks, { key, blocked, ...(label ? { label } : {}), ...nextRev(undefined, now) }] };
}

/** The same message again after the Keep refused it or gave no answer. */
export function retryHost(keep: StoredKeep, grant: string, now: number): StoredKeep {
  return { ...keep, hosts: (keep.hosts ?? []).map(h => (h.grant === grant && !h.confirmed ? { ...withoutAnswer(h), ...nextRev(h, now) } : h)) };
}

export function retryBlock(keep: StoredKeep, key: string, now: number): StoredKeep {
  return { ...keep, blocks: (keep.blocks ?? []).map(b => (b.key === key && !b.confirmed ? { ...withoutAnswer(b), ...nextRev(b, now) } : b)) };
}

/**
 * For a Keep that is being paired again: it may have been reset, so everything
 * is sent once more at a higher revision, withdrawals and blocks included.
 */
export function restartHosts(keep: StoredKeep, now: number): StoredKeep {
  const { hostsRequestedAt: _asked, ...rest } = keep;
  return {
    ...rest,
    ...(keep.hosts ? { hosts: keep.hosts.map(h => ({ ...withoutAnswer(h), ...nextRev(h, now) })) } : {}),
    ...(keep.blocks ? { blocks: keep.blocks.map(b => ({ ...withoutAnswer(b), ...nextRev(b, now) })) } : {}),
  };
}

function withoutAnswer<T extends Pending>(p: T): T {
  const { refused: _refused, retried: _retried, ...rest } = p;
  return rest as T;
}

function replaceHost(keep: StoredKeep, next: StoredHost): StoredKeep {
  return { ...keep, hosts: (keep.hosts ?? []).map(h => (h.grant === next.grant ? next : h)) };
}

// ---- sending ----------------------------------------------------------------

const isDue = (p: Pending, now: number) => !p.confirmed && !p.refused && now - p.sentAt > KEEP_RESEND_AFTER_S;

/** What the Keep has not answered yet. A grant that ran out is not sent; a withdrawal always is. */
export function hostsDue(keep: StoredKeep, now: number): { hosts: StoredHost[]; blocks: StoredBlock[] } {
  if (keep.status !== 'paired') return { hosts: [], blocks: [] };
  return {
    hosts: (keep.hosts ?? []).filter(h => isDue(h, now) && (h.revoked || now < h.expiration)),
    blocks: (keep.blocks ?? []).filter(b => isDue(b, now)),
  };
}

export function markHostsSent(keep: StoredKeep, sent: { hosts: StoredHost[]; blocks: StoredBlock[] }, now: number): StoredKeep {
  if (sent.hosts.length === 0 && sent.blocks.length === 0) return keep;
  return {
    ...keep,
    ...(keep.hosts ? { hosts: keep.hosts.map(h => (sent.hosts.includes(h) ? { ...h, sentAt: now } : h)) } : {}),
    ...(keep.blocks ? { blocks: keep.blocks.map(b => (sent.blocks.includes(b) ? { ...b, sentAt: now } : b)) } : {}),
  };
}

/** Ask for reports when the Keep's page opens and there is a host to ask about. */
export function hostsRequestDue(keep: StoredKeep, now: number, opening: boolean): boolean {
  return opening && keep.status === 'paired' && (keep.hosts ?? []).some(h => isLiveHost(h, now))
    && now - (keep.hostsRequestedAt ?? 0) > KEEP_RESEND_AFTER_S;
}

// ---- what the Keep says ------------------------------------------------------

function answered<T extends Pending>(p: T, a: HostAnswer, now: number): T {
  if (p.confirmed || p.refused || a.at < p.composedAt - CLAIM_ACK_SKEW_S || a.rev < p.rev) return p;
  if (a.ok) return a.rev === p.rev ? { ...p, confirmed: true } : p;
  // The Keep is at or above our number (another phone, or a reset here): go one above it, once.
  if (a.reason === 'stale' && !p.retried) return { ...p, rev: a.rev + 1, composedAt: now, sentAt: 0, retried: true };
  return { ...p, refused: a.reason };
}

/** Apply an answer to a host or block message. The same list when nothing changed. */
export function applyHostAnswer(list: readonly StoredKeep[], answer: HostAnswer, now: number): StoredKeep[] {
  const keep = findKeep(list, answer.keep);
  if (!keep) return list as StoredKeep[];
  const { about } = answer;
  if ('grant' in about) {
    const found = keep.hosts?.find(h => h.grant === about.grant);
    if (!found) return list as StoredKeep[];
    let next = answered(found, answer, now);
    // "Already withdrawn" is what a withdrawal wanted.
    if (found.revoked && next.refused === 'revoked') next = { ...withoutAnswer(next), confirmed: true };
    return next === found ? list as StoredKeep[] : withKeep(list, replaceHost(keep, next));
  }
  const found = keep.blocks?.find(b => b.key === about.key);
  if (!found) return list as StoredKeep[];
  const next = answered(found, answer, now);
  return next === found ? list as StoredKeep[] : withKeep(list, { ...keep, blocks: keep.blocks!.map(b => (b === found ? next : b)) });
}

/**
 * Apply a report. The newest by its real time wins. It never brings back or ends
 * a grant here: what the owner decided stands, and the report says how the Keep sees it.
 */
export function applyHostReport(list: readonly StoredKeep[], report: HostReport, now: number): StoredKeep[] {
  const keep = findKeep(list, report.keep);
  const found = keep?.hosts?.find(h => h.grant === report.grant);
  if (!keep || !found || found.host !== report.host) return list as StoredKeep[];
  const at = clampAckTime(report.at, now);
  if (found.report && at <= found.report.at) return list as StoredKeep[];
  return withKeep(list, replaceHost(keep, { ...found, report: { state: report.state, rooms: report.rooms, at } }));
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
};

/** Where the last change stands at the Keep, in words; undefined once the Keep has it. */
export function pendingText(p: Pending, now: number): string | undefined {
  if (p.confirmed) return undefined;
  if (p.refused) return `The Keep said no: ${REFUSALS[p.refused]}`;
  return now - p.composedAt > KEEP_RESEND_AFTER_S
    ? 'The Keep hasn’t answered, so this may not be in force. It may be off, or may not support hosting yet.'
    : 'Waiting for the Keep. This is not in force yet.';
}

export function storageText(bytes: number): string {
  if (bytes === 0) return 'no files';
  const units = ['bytes', 'KB', 'MB', 'GB', 'TB'];
  let n = bytes;
  let u = 0;
  while (n >= 1024 && u < units.length - 1) { n /= 1024; u++; }
  return `${u === 0 || n >= 10 || Number.isInteger(n) ? Math.round(n) : n.toFixed(1)} ${units[u]}`;
}
