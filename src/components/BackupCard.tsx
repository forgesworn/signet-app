import { Z } from '../lib/z-index';

interface Props {
  /** Open Security → Backup Words. */
  onBackup: () => void;
  /** Snooze — for seven days normally, 48 hours once a dependant is held. */
  onDismiss: () => void;
  /** Card heading. Always "Write down your recovery words" today, passed in from `backupNudgeCopy`. */
  title: string;
  /** Body copy, named for whose keys are riding on it — see `backupNudgeCopy`. */
  body: string;
}

/**
 * Home-ring backup nudge (spec §10). Occupies the slot the retired no-lock nag
 * used, with the same dismiss mechanics, but says something honest and
 * actionable: the identity is already secured on this device, and the one thing
 * still missing is a way back in on a different one.
 */
export function BackupCard({ onBackup, onDismiss, title, body }: Props) {
  // The carousel is fixed over the whole page, so a card in the normal flow is
  // painted underneath it. Fixed here too, above the cards and below approvals,
  // and dark like the carousel it sits on.
  return (
    <div
      role="region"
      aria-label={title}
      data-theme="dark"
      style={{
        position: 'fixed',
        top: 'calc(env(safe-area-inset-top, 0px) + 12px)',
        left: 12,
        right: 12,
        maxWidth: 420,
        margin: '0 auto',
        zIndex: Z.carouselBanner,
        padding: 14,
        borderRadius: 'var(--radius)',
        background: 'var(--bg-secondary)',
        border: '1px solid var(--border)',
        borderLeft: '3px solid var(--accent)',
        boxShadow: 'var(--shadow-lg)',
        color: 'var(--text-primary)',
      }}
    >
      <div style={{ fontWeight: 600, fontSize: '0.9rem', marginBottom: 4 }}>{title}</div>
      <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.4, margin: '0 0 10px' }}>
        {body}
      </p>
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn btn-primary" onClick={onBackup} style={{ flex: 1, padding: '6px 12px', fontSize: '0.85rem' }}>Write them down</button>
        <button className="btn btn-ghost" onClick={onDismiss} style={{ flex: 0, padding: '6px 12px', fontSize: '0.85rem', whiteSpace: 'nowrap' }}>Not now</button>
      </div>
    </div>
  );
}
