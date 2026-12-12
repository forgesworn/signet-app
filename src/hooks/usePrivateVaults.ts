import { useEffect, useRef, useState } from 'react';
import { vaultPurpose, vaultContentHash } from 'signet-protocol/experimental';
import type { VaultDataset } from 'signet-protocol/experimental';
import type { DecryptingSigningBackend } from '../lib/signing-backend';
import { syncPrivateVaultDataset } from '../lib/private-vault-sync';
import type { PrivateVaultSyncOptions, PrivateVaultSyncResult } from '../lib/private-vault-sync';
import { isVaultApprovalError } from '../lib/vault-approval';

export interface PrivateVaultHealth {
  phase: 'checking' | 'unsupported' | 'running' | 'idle';
  datasets: Record<string, PrivateVaultSyncResult>;
  /** How many datasets a cycle visits (A5: "Backing up 3 of 5…"). Absent until the first cycle has listed its jobs. */
  total?: number;
  /**
   * The signer refused a vault request (denied, card timed out, busy). No
   * automatic retry runs for the rest of this unlock — each would put the
   * same card back up — until `approveToken` changes.
   */
  needsApproval?: boolean;
  /**
   * Backups are not running and no dataset can say so. `listing`: the job list
   * could not be built, so a cycle visited nothing (retried on the backoff,
   * cleared once a list arrives). `contacts-import`: the contacts import failed
   * this unlock, so `ready` stays false and no cycle starts (set by the caller,
   * which owns the import).
   */
  stopped?: 'listing' | 'contacts-import';
}
export type PrivateVaultJob = Pick<PrivateVaultSyncOptions, 'adapter' | 'resolve' | 'protectedCredentialsOnly'>;

/**
 * Wrap a job so any signer refusal from its resolution or from the backend it
 * hands out is reported to `note` (and still thrown). private-vault-sync
 * swallows errors into a dataset state, so this is the only place the kind of
 * failure is still visible.
 */
function observeRefusals(job: PrivateVaultJob, note: (err: unknown) => void): PrivateVaultJob {
  const watch = (backend: DecryptingSigningBackend): DecryptingSigningBackend => new Proxy(backend, {
    get(target, prop) {
      const value = Reflect.get(target, prop, target) as unknown;
      if (typeof value !== 'function') return value;
      return (...args: unknown[]) => {
        const out = (value as (...a: unknown[]) => unknown).apply(target, args);
        return out instanceof Promise ? out.catch((err: unknown) => { note(err); throw err; }) : out;
      };
    },
  });
  return { ...job, resolve: async rotation => {
    try { return watch(await job.resolve(rotation)); }
    catch (err) { note(err); throw err; }
  } };
}

/**
 * Longest a `paused` hold is honoured. A sign-in normally settles within
 * seconds; this only stops a request that lingers unanswered from starving
 * backups for the rest of the unlock.
 */
export const PRIVATE_VAULT_PAUSE_CAP_MS = 5 * 60_000;

/**
 * Once every dataset verifies, a full cycle at this interval picks up another
 * device's edits. Unchanged heads hit the key-leg cache: no device request.
 */
export const PRIVATE_VAULT_IDLE_POLL_MS = 300_000;

/**
 * Which datasets a cycle visits. `full`: all (unlock, reconnect, relay change,
 * approveToken, `online`). `change`: those not verified this session or whose
 * local snapshot no longer hashes to the revision they verified. `retry`: those
 * not verified. Each kind's set contains the next one's, so pending requests
 * merge by taking the larger.
 */
type CycleKind = 'retry' | 'change' | 'full';
const CYCLE_RANK: Record<CycleKind, number> = { retry: 0, change: 1, full: 2 };

/**
 * One cycle at a time; mutations coalesce, offline failures retry without new
 * edits. A signer REFUSAL stops automatic retries for the unlock instead
 * (`needsApproval`); changing `approveToken` runs the jobs once more.
 */
export function usePrivateVaults(options: {
  sessionKey: string | null;
  ownerPubkey: string | null;
  encryptionKey: string | null;
  supported: boolean;
  ready: boolean;
  migrationReady?: boolean;
  /** The older credential backup could not be opened, so credentials alone wait. */
  holdCredentials?: boolean;
  changeToken: string | symbol;
  /** Bump to re-run once after `needsApproval` (the user is at the device). */
  approveToken?: number;
  /**
   * Hold new device work while something more urgent owns the signer (a
   * sign-in). A dataset already in flight finishes; no further one starts
   * until the hold lifts (or `PRIVATE_VAULT_PAUSE_CAP_MS` passes), and the
   * cycle then runs promptly rather than sitting out a backoff armed before.
   */
  paused?: boolean;
  /**
   * Bump `token` to re-sync one dataset on the next cycle even though its
   * content is unchanged, e.g. after its backup key rotated (#198): a change
   * cycle otherwise skips a verified dataset whose snapshot hash matches.
   */
  resync?: { token: number; purpose: string } | null;
  relays: { read: string[]; write: string[] };
  jobs(isCurrent: () => boolean): Promise<PrivateVaultJob[]>;
  onMerged(): void;
  onHealth?(health: PrivateVaultHealth): void;
}) {
  const [health, setHealth] = useState<PrivateVaultHealth>({ phase: 'checking', datasets: {} });
  const opts = useRef(options); opts.current = options;
  const kick = useRef<((kind?: CycleKind, purpose?: string) => void) | null>(null);
  const session = `${options.sessionKey ?? ''}:${options.encryptionKey ?? ''}`;
  const currentSession = useRef(session); currentSession.current = session;
  const relayKey = JSON.stringify(options.relays);
  // The session that hit a refusal. Survives effect re-runs (relay edits,
  // `ready` flapping) so they don't quietly retry; cleared on lock and when
  // `approveToken` moves.
  const stoppedSession = useRef<string | null>(null);
  const seenApproveToken = useRef(options.approveToken ?? 0);
  const pausedSince = useRef<number | null>(null);
  if (options.paused && pausedSince.current === null) pausedSince.current = Date.now();
  if (!options.paused) pausedSince.current = null;
  const isPaused = () => pausedSince.current !== null && Date.now() - pausedSince.current < PRIVATE_VAULT_PAUSE_CAP_MS;

  useEffect(() => {
    if (!options.sessionKey || !options.encryptionKey) stoppedSession.current = null;
    if ((options.approveToken ?? 0) !== seenApproveToken.current) {
      seenApproveToken.current = options.approveToken ?? 0;
      stoppedSession.current = null;
    }
    const stopped = stoppedSession.current === session;
    const initial: PrivateVaultHealth = stopped ? { phase: 'idle', datasets: {}, needsApproval: true }
      : { phase: options.supported ? 'checking' : 'unsupported', datasets: {} };
    setHealth(initial); opts.current.onHealth?.(initial);
    if (!options.sessionKey || !options.encryptionKey || !options.ownerPubkey || !options.supported || !options.ready) return;
    if (stopped) return;
    let cancelled = false, running = false, dirty = false, failures = 0, refused = false, held = false;
    let wanted: CycleKind | null = 'full', lastFullAt = 0;
    const want = (kind: CycleKind) => { if (!wanted || CYCLE_RANK[kind] > CYCLE_RANK[wanted]) wanted = kind; };
    const noteRefusal = (err: unknown) => { if (isVaultApprovalError(err)) refused = true; };
    let timer: ReturnType<typeof setTimeout> | undefined;
    let latest = initial;
    const valid = () => !cancelled && currentSession.current === session;
    // Per-purpose revision last verified in this effect run; a full cycle re-establishes them.
    const verifiedRevisions = new Map<string, string>();
    // Datasets a held cycle never reached: the next cycle runs them whatever its kind.
    const forced = new Set<string>();
    const needsSync = async (job: PrivateVaultJob, kind: CycleKind): Promise<boolean> => {
      const purpose = vaultPurpose(job.adapter.dataset);
      // A pending rotation handover must finish on the short retry timer, not wait for a full cycle.
      if (kind === 'full' || forced.has(purpose) || latest.datasets[purpose]?.state !== 'verified'
        || latest.datasets[purpose]?.rotationPending !== undefined) return true;
      if (kind === 'retry') return false;
      const revision = verifiedRevisions.get(purpose);
      if (!revision) return true;
      try { return vaultContentHash(await job.adapter.snapshot()) !== revision; } catch { return true; }
    };
    const emit = (next: PrivateVaultHealth) => {
      if (!valid()) return;
      latest = next; setHealth(next); opts.current.onHealth?.(next);
    };
    const schedule = (delay: number, kind?: CycleKind) => {
      if (!valid()) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { if (kind) want(kind); void run(); }, delay);
    };
    const run = async () => {
      if (!valid()) return;
      if (running) { dirty = true; return; }
      // Held: the un-pause (or the cap) kicks a fresh cycle.
      if (isPaused()) return;
      // A dataset stuck unverified keeps timed cycles at `retry`, and edits keep
      // re-arming the timer: either way, one full cycle per idle-poll interval.
      const kind = Date.now() - lastFullAt >= PRIVATE_VAULT_IDLE_POLL_MS ? 'full' : wanted ?? 'retry';
      if (kind === 'full') lastFullAt = Date.now();
      running = true; dirty = false; held = false; wanted = null;
      emit({ ...latest, phase: 'running' });
      let listed = false;
      try {
        let merged = false;
        const jobs = (await opts.current.jobs(valid)).map(job => observeRefusals(job, noteRefusal));
        listed = true;
        if (!valid()) return;
        if (latest.stopped) emit({ ...latest, stopped: undefined });
        // A dataset no longer in the jobs (a removed dependant) must not hold a stale entry.
        const purposes = new Set(jobs.map(job => vaultPurpose(job.adapter.dataset)));
        if (Object.keys(latest.datasets).some(purpose => !purposes.has(purpose))) {
          emit({ ...latest, datasets: Object.fromEntries(Object.entries(latest.datasets).filter(([purpose]) => purposes.has(purpose))) });
        }
        if (latest.total !== purposes.size) emit({ ...latest, total: purposes.size });
        for (const [index, job] of jobs.entries()) {
          if (!valid()) return;
          // One refusal is enough: every further dataset would only queue
          // more cards on a device that has just said no.
          if (refused) break;
          // Device-free: snapshots read only local storage.
          if (!await needsSync(job, kind)) continue;
          if (!valid()) return;
          // A sign-in took the device: leave the rest for when it is done.
          // A change/retry set is recomputed next time; a full one is not, so
          // its unreached datasets are carried over.
          if (isPaused()) {
            held = true;
            if (kind === 'full') for (const rest of jobs.slice(index)) forced.add(vaultPurpose(rest.adapter.dataset));
            want(kind === 'full' ? 'change' : kind);
            break;
          }
          const result = await syncPrivateVaultDataset({ ...job,
            ownerPubkey: options.ownerPubkey!, encryptionKey: options.encryptionKey!,
            relays: opts.current.relays, allowInitialPublish: opts.current.migrationReady
              && !(opts.current.holdCredentials && job.adapter.dataset === 'credentials'), isCurrent: valid, now: Math.floor(Date.now() / 1000) });
          if (!valid()) return;
          merged ||= !!result.merged;
          const purpose = vaultPurpose(job.adapter.dataset);
          forced.delete(purpose);
          if (result.state === 'verified' && result.revision) verifiedRevisions.set(purpose, result.revision);
          else verifiedRevisions.delete(purpose);
          // Once canonical, an offline retry must never re-enable legacy writes.
          const canonical = result.canonical || latest.datasets[purpose]?.canonical;
          emit({ ...latest, phase: 'running', datasets: { ...latest.datasets, [purpose]: { ...result, canonical } } });
        }
        if (valid() && merged) opts.current.onMerged();
        const unfinished = (purpose: string) => latest.datasets[purpose]?.state !== 'verified'
          || latest.datasets[purpose]?.rotationPending !== undefined;
        failures = [...purposes].some(unfinished) ? failures + 1 : 0;
      } catch (err) { noteRefusal(err); failures++; }
      finally {
        running = false;
        if (refused && valid()) {
          // Stop: no timer, and kicks are ignored until the user approves.
          stoppedSession.current = session;
          emit({ ...latest, phase: 'idle', needsApproval: true });
        } else {
          emit({ ...latest, phase: 'idle', ...(listed ? {} : { stopped: 'listing' as const }) });
          // Held part-way: no timer — the un-pause kicks the next cycle. All
          // verified: a slow full poll for other devices' edits (capped, so a clock
          // stepped backwards cannot stretch it).
          if (!held && dirty) schedule(1000);
          else if (!held && failures) schedule(Math.min(300000, 30000 * 2 ** Math.min(failures, 4)), 'retry');
          else if (!held) schedule(Math.min(PRIVATE_VAULT_IDLE_POLL_MS, Math.max(0, lastFullAt + PRIVATE_VAULT_IDLE_POLL_MS - Date.now())), 'full');
        }
      }
    };
    kick.current = (kind: CycleKind = 'change', purpose?: string) => {
      if (stoppedSession.current === session) return;
      if (purpose) forced.add(purpose);
      want(kind);
      if (running) dirty = true; else schedule(1000);
    };
    const online = () => kick.current?.('full');
    window.addEventListener('online', online);
    void run();
    return () => {
      cancelled = true; kick.current = null;
      if (timer) clearTimeout(timer);
      window.removeEventListener('online', online);
    };
  }, [session, options.supported, options.ready, relayKey, options.ownerPubkey, options.approveToken]);

  // Un-pause (or the cap running out) kicks a cycle at once, replacing any
  // long backoff armed before the hold. Only on a real transition, so mount
  // does not double-run.
  const wasPaused = useRef(!!options.paused);
  useEffect(() => {
    const was = wasPaused.current;
    wasPaused.current = !!options.paused;
    if (!options.paused) { if (was) kick.current?.(); return; }
    const cap = setTimeout(() => kick.current?.(), PRIVATE_VAULT_PAUSE_CAP_MS + 50);
    return () => clearTimeout(cap);
  }, [options.paused]);

  const lastChangeToken = useRef(options.changeToken);
  useEffect(() => {
    if (lastChangeToken.current === options.changeToken) return;
    lastChangeToken.current = options.changeToken;
    kick.current?.();
  }, [options.changeToken]);

  const lastResyncToken = useRef(options.resync?.token);
  useEffect(() => {
    if (!options.resync || lastResyncToken.current === options.resync.token) return;
    lastResyncToken.current = options.resync.token;
    kick.current?.('change', options.resync.purpose);
  }, [options.resync?.token, options.resync?.purpose]);
  return health;
}

export function legacyVaultWriteAllowed(health: PrivateVaultHealth, dataset: VaultDataset): boolean {
  if (health.phase === 'checking' || health.phase === 'unsupported') return false;
  const status = health.datasets[vaultPurpose(dataset)];
  return !!status && !status.canonical && status.state !== 'unusable' && status.state !== 'unavailable' && status.state !== 'waiting-legacy';
}
