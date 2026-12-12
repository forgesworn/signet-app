import type { GuardianWait } from '../hooks/useNip55Server';
import { CHILD_WAITING_COPY } from '../lib/child-device-copy';
import { PairedChildApprovalWaiting } from './PairedChildApprovalWaiting';

/** The child's phone while another app's request waits for the guardian. */
export function GuardianWaitOverlay({ wait, onCancel }: { wait: GuardianWait; onCancel: (id: string) => void }) {
  const app = wait.app.replace(/\p{C}/gu, '').trim().slice(0, 40) || 'An app';
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="guardian-wait-title"
      style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'var(--scrim)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', padding: 16 }}>
      <div className="card" style={{ width: '100%', maxWidth: 480, maxHeight: '100%', overflowY: 'auto', background: 'var(--bg-card)', borderRadius: 'var(--radius-lg)', padding: 20, display: 'flex', flexDirection: 'column', gap: 12, boxShadow: 'var(--shadow-lg)' }}>
        <h2 id="guardian-wait-title" style={{ margin: 0, fontSize: '1.2rem', lineHeight: 1.3 }}>{CHILD_WAITING_COPY.appHeading(app)}</h2>
        <PairedChildApprovalWaiting key={wait.id} direct onCancel={() => onCancel(wait.id)} />
        <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{CHILD_WAITING_COPY.stayHere}</p>
      </div>
    </div>
  );
}
