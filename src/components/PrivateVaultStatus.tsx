import { useRef, useState } from 'react';
import type { PrivateVaultHealth } from '../hooks/usePrivateVaults';

function relayHost(url: string): string {
  try { return new URL(url).hostname; } catch { return url; }
}

/**
 * True when a backup has a problem worth raising above Settings, not just on
 * the backup page. A failed validation counts at any time. Waiting on a relay
 * or an upload counts only once a check has settled, because mid-check the
 * status still reads "Checking private backups". Healthy and in-progress
 * states stay on Security & Backup.
 *
 * A signer that refused comes first: its refused or timed-out decrypts read as
 * `unusable` or `unavailable`, which would falsely say a backup failed
 * validation right next to the banner asking for the approval.
 */
export function privateVaultNeedsAttention(health: PrivateVaultHealth): boolean {
  if (health.needsApproval) return false;
  if (health.stopped) return true;
  const states = Object.values(health.datasets);
  if (states.some(s => s.state === 'unusable')) return true;
  return health.phase === 'idle' && states.some(s => s.state === 'unavailable' || s.state === 'pending');
}

/**
 * Should the Settings warning be on screen? Once shown it stays through a
 * re-check, so an open details element keeps its place and a key change's result
 * message survives; the decision is taken again when the check settles.
 */
export function privateVaultWarningVisible(health: PrivateVaultHealth, wasVisible: boolean): boolean {
  if (health.needsApproval) return false;
  if (privateVaultNeedsAttention(health)) return true;
  // Not `checking`: a signer that drops holds that phase, and the heading would
  // then claim a migration check for as long as it stays away.
  return wasVisible && health.phase === 'running';
}

const STOPPED_COPY: Record<NonNullable<PrivateVaultHealth['stopped']>, string> = {
  listing: 'Signet could not list what to back up on this phone. It tries again by itself while it is open, and locking and unlocking also tries again.',
  'contacts-import': 'Signet could not prepare your contacts for backup, and backups wait for that step. Lock and unlock Signet to try again.',
};

export function PrivateVaultStatus({ health, importedDependants, onRotate, canRotate, onDisableRelay, canDisableRelay }: {
  health: PrivateVaultHealth; importedDependants: number;
  onRotate?: (purpose: string) => Promise<string>;
  canRotate?: (purpose: string) => boolean;
  /** Switch one write relay off (kept in the list, reversible in Advanced settings). */
  onDisableRelay?: (url: string) => void;
  /** False when switching that relay off would do nothing (no other write relay, not in the list). Absent means yes. */
  canDisableRelay?: (url: string) => boolean;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const running = useRef(false);
  const rotate = async (purpose: string) => {
    if (!onRotate || running.current) return;
    running.current = true; setBusy(purpose); setMessage('');
    try { setMessage(await onRotate(purpose)); }
    catch { setMessage('The backup key could not be changed. Your saved backups are retained. Try again after checking your connection.'); }
    finally { running.current = false; setBusy(null); }
  };
  const states = Object.values(health.datasets);
  const verified = states.filter(s => s.state === 'verified').length;
  // A refused signer request reads as unusable too. The approval banner covers
  // that, and it says nothing about the backup itself.
  const invalid = !health.needsApproval && states.some(s => s.state === 'unusable');
  const unavailable = states.some(s => s.state === 'unavailable');
  // A5: the counter belongs to a first sync, when this device is actually
  // sending backups. Every unlock re-checks all datasets from scratch, and
  // that quiet check must not read as "Backing up 1 of 5". Datasets that have
  // finished (verified or not) count; one that ended unavailable no longer
  // freezes the number.
  const sending = states.some(s => s.published);
  const finished = states.length;
  const heading = health.phase === 'unsupported' ? 'Recovery-derived backups unavailable'
    : health.stopped ? 'Private backups have stopped'
    : invalid ? 'A private backup needs attention'
    : health.phase === 'checking' ? 'Checking existing backups before migration'
    : health.phase === 'running' && sending && health.total !== undefined && health.total > 0 && finished < health.total
      ? `Backing up ${Math.min(finished + 1, health.total)} of ${health.total}…`
    : health.phase === 'running' ? 'Checking private backups'
    : states.some(s => s.state === 'waiting-legacy') ? 'Waiting for existing backups before migration'
    : unavailable ? 'Private backups are waiting for a connection'
    : verified === states.length && verified > 0 ? `${verified} private datasets verified`
    : 'Private backup changes are waiting to upload';
  // Distinct relays that blocked an unavailable dataset, in first-seen order.
  const blocking = [...new Set(states.filter(s => s.state === 'unavailable').flatMap(s => s.failedRelays ?? []))];
  // Turning off the only relay holding a dataset's confirmed copy would turn a
  // transient wait into an unusable backup, so that relay gets no button.
  const soleHolders = new Set(states.map(s => [...new Set(s.heldOn ?? s.confirmedRelays ?? [])])
    .filter(held => held.length === 1).map(held => held[0]));
  const offerable = blocking.filter(url => !soleHolders.has(url) && (canDisableRelay?.(url) ?? true));
  const confirmedAt = Math.max(0, ...states.map(s => s.confirmedAt ?? 0));
  return <details className="sync-backup-banner" style={{ padding: '8px 16px', fontSize: 13 }}>
    <summary>{heading}</summary>
    {health.phase === 'unsupported'
      ? <p>This identity needs its original Signet recovery tree or a compatible Heartwood connection for private vaults. Existing backup formats remain available.</p>
      : health.stopped ? <p>{STOPPED_COPY[health.stopped]}</p>
      : <p>Profiles, contacts, credentials and portable settings migrate separately after a complete encrypted copy is read back. Queued changes retry automatically while Signet is open.</p>}
    {invalid && <p>A backup could not be validated. Signet has paused replacement of that dataset and kept the local copy.</p>}
    {blocking.length > 0 && <p data-vault-blocking-relays>
      Backups wait until every relay you save to answers. Not answering: {[...new Set(blocking.map(relayHost))].join(', ')}.
      {blocking.filter(url => soleHolders.has(url)).map(url => <span key={url}> {relayHost(url)} holds your only checked copy of a backup. Backups carry on once it answers.</span>)}
      {onDisableRelay && offerable.map(url => <button key={url} className="btn btn-ghost" onClick={() => onDisableRelay(url)}>
        Turn off {relayHost(url)}
      </button>)}
    </p>}
    {confirmedAt > 0 && <p>Last verified copy: {new Date(confirmedAt * 1000).toLocaleString()}.</p>}
    {states.length > 0 && <ul>{Object.entries(health.datasets).map(([purpose, status]) =>
      <li key={purpose} data-vault-purpose={purpose}>{purpose.replace('signet:vault:', '')}: {status.state === 'verified'
        ? `verified on ${status.confirmedRelays?.length ?? 0} relay(s)` : status.state}
        {status.rotation !== undefined && <span> · key version {status.rotation}</span>}
        {status.rotationPending !== undefined && <span> · key change unfinished</span>}
        {onRotate && (canRotate?.(purpose) ?? true) && (status.state === 'verified' || status.rotationPending !== undefined) && <button
          className="btn btn-ghost" disabled={busy !== null}
          aria-label={`${status.rotationPending !== undefined ? 'Resume key change for' : 'Change backup key for'} ${purpose.replace('signet:vault:', '')}`}
          onClick={() => void rotate(purpose)}>
          {busy === purpose ? 'Changing key…' : status.rotationPending !== undefined ? 'Resume key change' : 'Change backup key'}
        </button>}
      </li>)}</ul>}
    {onRotate && <p>Changing a backup key verifies a complete copy under the new key before linking it from the old backup. Your recovery words stay the same. This does not remove access from anyone who has those words. Heartwood may ask you to approve several operations.</p>}
    {message && <p role="status">{message}</p>}
    {importedDependants > 0 && <p>{importedDependants} imported dependant(s) have no recovery-tree path. Their contacts keep the existing backup format.</p>}
    <p>Recovery words do not restore separately imported private keys, generated or imported bot keys, identity documents or local photos. Keep their original recovery material and exports.</p>
  </details>;
}
