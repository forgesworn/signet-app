/** Shown instead of an empty staff list, which would invite publishing over the real one. */
export function RosterLoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" style={{ padding: 24, textAlign: 'center' }}>
      <p style={{ color: 'var(--text-secondary)', marginBottom: 16 }}>
        Couldn't load your current staff list. You can't make changes until it loads, so nobody is removed by mistake.
      </p>
      <button type="button" className="btn btn-primary" onClick={onRetry}>Try again</button>
    </div>
  );
}
