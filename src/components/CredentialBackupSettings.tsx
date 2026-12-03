import { useEffect, useState } from 'react';
import type { CredentialBackupState } from '../lib/credential-backup-state';
import { RecoveryWordsGrid } from './RecoveryWordsGrid';

export type CredentialBackupMode = CredentialBackupState['mode'] | 'checking' | 'unavailable';

export function CredentialBackupSettings({ mode, canCreate, canRestore, canRotate, usesHeartwood, sourceReady, onCreateWords, onEnrol, onChangeWords, onUseLegacy }: {
  mode: CredentialBackupMode;
  canCreate: boolean;
  canRestore: boolean;
  canRotate: boolean;
  usesHeartwood: boolean;
  sourceReady: boolean;
  onCreateWords(): Promise<string | null>;
  onEnrol(words: string, confirmation: string | null): Promise<string>;
  onChangeWords(words?: string): Promise<string>;
  onUseLegacy(): Promise<string>;
}) {
  const [draft, setDraft] = useState<{ words: string; rotation: boolean } | null>(null);
  const [confirmation, setConfirmation] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [updatedDevices, setUpdatedDevices] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const reset = () => { setDraft(null); setConfirmation(''); setRestoring(false); setUpdatedDevices(false); };
  useEffect(() => {
    if (!draft) return;
    const timer = setTimeout(() => { reset(); setMessage('Backup words hidden. Start again when you are ready.'); }, 90_000);
    return () => clearTimeout(timer);
  }, [draft]);
  async function run(task: () => Promise<void>) {
    setBusy(true);
    setMessage('');
    try { await task(); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not change the credential backup. Try again.'); }
    finally { setBusy(false); }
  }
  async function start(rotation: boolean) {
    const words = await onCreateWords();
    if (words) setDraft({ words, rotation });
  }

  return <section className="card section" aria-labelledby="credential-backup-title">
    <h2 className="section-title" id="credential-backup-title">Credential backup</h2>
    {mode === 'checking' && <p>Checking the backup on this device…</p>}
    {mode === 'unavailable' && <p>Signet could not read the saved backup settings. Unlock again to retry.</p>}
    {mode === 'choose' && <p>Choose how to restore credential backups. Saving credentials to relays is paused until you choose.</p>}
    {mode === 'legacy' && <p>This device uses the older credential backup format.</p>}
    {mode === 'enrolling' && <p>Waiting to verify the protected copy. Signet retries while open. This device has paused older credential backups.</p>}
    {mode === 'protected' && <p>This device uses your separate credential backup words. Keep them and the relay addresses with your recovery records.</p>}
    {mode === 'retired' && <p>The backup words on this device were retired. Restore with your latest backup words to resume credential sync.</p>}
    {mode === 'rotating' && <p>Waiting to verify the change. Keep both sets of words and leave your other devices closed until it finishes.</p>}
    {!draft && !restoring && <>
      {canCreate && mode === 'legacy' && <button type="button" className="btn btn-secondary" disabled={busy || !sourceReady}
        onClick={() => void run(() => start(false))}>
        Set up protected backup
      </button>}
      {canCreate && mode === 'legacy' && !sourceReady && <p>Connect to your relays and let the existing credential backup finish checking.</p>}
      {canRotate && mode === 'protected' && <button type="button" className="btn btn-secondary" disabled={busy}
        onClick={() => void run(() => start(true))}>Change credential backup words</button>}
      {canRotate && mode === 'rotating' && <button type="button" className="btn btn-secondary" disabled={busy}
        onClick={() => void run(async () => setMessage(await onChangeWords()))}>Resume backup word change</button>}
      {canRestore && (mode === 'legacy' || mode === 'choose' || mode === 'retired') && <button type="button" className="btn btn-ghost" disabled={busy}
        onClick={() => { setMessage(''); setRestoring(true); }}>
        Restore with credential backup words
      </button>}
      {mode === 'choose' && <button type="button" className="btn btn-ghost" disabled={busy}
        onClick={() => void run(async () => setMessage(await onUseLegacy()))}>
        Use the older credential backup format
      </button>}
    </>}
    {(draft || restoring) && <>
      {draft
        ? <>
          <p>Save these 24 words separately from your Signet recovery words. A fresh install needs these words and the same backup relays.</p>
          {draft.rotation && <p>Keep your previous words until the replacement is verified. Earlier backups may still be held by relays.</p>}
          {usesHeartwood && !draft.rotation && <p>Keep Heartwood online and approve any requests to read your earlier credential backups.</p>}
          <RecoveryWordsGrid words={draft.words.split(' ')} bare />
          <label>
            <input type="checkbox" checked={updatedDevices} onChange={e => setUpdatedDevices(e.target.checked)} disabled={busy} />
            I have closed Signet on my other devices. I’ll update them and restore this backup before using them again.
          </label>
        </>
        : <p>Enter your separate 24 credential backup words. Use the relays you saved the backup to.</p>}
      <label htmlFor="credential-backup-words">{draft ? 'Confirm the 24 words you saved' : 'Credential backup words'}</label>
      <textarea id="credential-backup-words" autoComplete="off" autoCapitalize="none" spellCheck={false}
        value={confirmation} onChange={event => setConfirmation(event.target.value)} disabled={busy} />
      <button type="button" className="btn btn-primary" disabled={busy || !confirmation.trim() || (!!draft && !updatedDevices)}
        onClick={() => void run(async () => {
          if (draft && confirmation.trim().toLowerCase().split(/\s+/).join(' ') !== draft.words) throw new Error('Re-enter the words in the order shown.');
          const result = draft?.rotation ? await onChangeWords(draft.words) : await onEnrol(draft?.words ?? confirmation, draft ? confirmation : null);
          setMessage(result);
          reset();
        })}>
        {draft?.rotation ? 'Verify replacement backup' : draft ? 'Verify protected backup' : 'Restore credentials'}
      </button>
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={reset}>Cancel</button>
    </>}
    {message && <p role="status">{message}</p>}
  </section>;
}
