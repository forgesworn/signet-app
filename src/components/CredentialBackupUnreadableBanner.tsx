import { useState } from 'react';

const buttonStyle = { fontSize: 13, padding: '2px 8px' } as const;

/**
 * The credential backup exists but could not be opened. Replacing it can lose
 * credentials for good, so that takes a second, explicit tap.
 */
export function CredentialBackupUnreadableBanner({ onRetry, onReplace }: { onRetry: () => void; onReplace: () => void }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="vault-approval-banner" role="status">
      <span className="vault-approval-banner-text">
        {confirming
          ? 'Replace the old credential backup with what is on this device? Anything saved only in the old backup will be lost.'
          : "Your credential backup couldn't be opened. Changes on this device are not being backed up."}
      </span>
      <span className="vault-approval-banner-actions">
        {confirming ? (
          <>
            <button type="button" className="btn btn-ghost" style={buttonStyle} onClick={() => setConfirming(false)}>Keep the old backup</button>
            <button type="button" className="btn btn-ghost" style={buttonStyle} onClick={onReplace}>Yes, replace it</button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-ghost" style={buttonStyle} onClick={onRetry}>Try again</button>
            <button type="button" className="btn btn-ghost" style={buttonStyle} onClick={() => setConfirming(true)}>Replace backup</button>
          </>
        )}
      </span>
    </div>
  );
}
