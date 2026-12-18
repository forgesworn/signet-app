import { BrandHeader } from '../components/BrandHeader';
import type { StorageState } from '../lib/storage-state';

type Problem = 'failed' | Exclude<StorageState, 'ok'>;

const COPY: Record<Problem, { title: string; body: string[]; button: string }> = {
  failed: {
    title: "My Signet can't open its storage on this device",
    body: [
      'Nothing has been deleted. Close any other My Signet tabs, then try again.',
      'If you went back to an older version of the app, install the newest one.',
    ],
    button: 'Try again',
  },
  blocked: {
    title: 'My Signet is open somewhere else',
    body: ['Close your other My Signet tabs or windows so this one can finish updating.'],
    button: 'Try again',
  },
  outdated: {
    title: 'My Signet was updated in another tab',
    body: ['Reload to carry on here. Changes made in this tab are not saved until you do.'],
    button: 'Reload',
  },
};

/** Shown in place of the app, and never onboarding: the identity is still there. */
export function StorageProblem({ problem, onReload }: { problem: Problem; onReload: () => void }) {
  const copy = COPY[problem];
  return (
    <div className="fade-in" role="alert" style={{ padding: '32px 20px' }}>
      <BrandHeader />
      <h1>{copy.title}</h1>
      {copy.body.map(line => (
        <p key={line} style={{ color: 'var(--text-secondary)', lineHeight: 1.6, marginTop: 12 }}>{line}</p>
      ))}
      <button type="button" className="btn btn-primary" onClick={onReload} style={{ width: '100%', marginTop: 24 }}>
        {copy.button}
      </button>
    </div>
  );
}
