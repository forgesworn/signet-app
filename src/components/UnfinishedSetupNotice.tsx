import { BrandHeader } from './BrandHeader';
import { useState } from 'react';

interface Props {
  /** A child's phone: its way back is pairing with the guardian, not a new Signet. */
  pairedChild: boolean;
  /** Clears this device. Called only from the second, explicit tap. */
  onStartAgain: () => Promise<void>;
}

/**
 * The stored identity is encrypted under a key that was never locked with a PIN
 * or biometric, so nothing on this device can open it.
 */
export function UnfinishedSetupNotice({ pairedChild, onStartAgain }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function clear() {
    setBusy(true);
    setFailed(false);
    try {
      await onStartAgain();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  const text = { color: 'var(--text-secondary)', lineHeight: 1.6, marginTop: 12 } as const;
  if (!confirming) {
    return (
      <div className="fade-in" style={{ padding: '32px 20px' }}>
        <BrandHeader />
        <h1>Setup wasn't finished</h1>
        <p style={text}>
          What is saved here has no PIN or fingerprint, so it can't be opened. This happens when the app is
          closed during setup, or when a browser clears part of its storage.
        </p>
        <p style={text}>
          {pairedChild
            ? 'Start again, then pair this phone with your guardian once more.'
            : 'Start again, then restore with your recovery words, connect your signer, or make a new Signet.'}
        </p>
        <button type="button" className="btn btn-primary" onClick={() => setConfirming(true)} style={{ width: '100%', marginTop: 24 }}>
          Start again
        </button>
      </div>
    );
  }
  return (
    <div className="fade-in" style={{ padding: '32px 20px' }}>
      <BrandHeader />
      <h1>Clear this device?</h1>
      <p style={text}>This deletes everything My Signet has saved on this device. You can't undo it.</p>
      <p style={text}>
        {pairedChild
          ? 'Your guardian will need to show you a new pairing code.'
          : "If you don't have your recovery words, the Signet saved here can't be brought back."}
      </p>
      {failed && <p role="alert" style={{ color: 'var(--danger)', marginTop: 12 }}>That didn't work. Please try again.</p>}
      <button type="button" className="btn btn-danger" disabled={busy} onClick={() => { void clear(); }} style={{ width: '100%', marginTop: 24 }}>
        {busy ? 'Clearing...' : 'Delete and start again'}
      </button>
      <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setConfirming(false)} style={{ width: '100%', marginTop: 10 }}>
        Go back
      </button>
    </div>
  );
}
