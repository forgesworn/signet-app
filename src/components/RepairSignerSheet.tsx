import { useEffect, useRef, useState } from 'react';
import { QRScanner } from './QRScanner';
import { repairErrorCopy } from '../lib/signer-repair';

export const REPAIR_SHEET_COPY = {
  title: 'Pair this phone again',
  body: (device: 'heartwood' | 'signer') =>
    `Make a new pairing code for this phone on your ${device === 'heartwood' ? 'Heartwood' : 'signer'} (${device === 'heartwood' ? 'in Sapwood, or on the device' : 'in its own app'}), then scan or paste it here. It must be for the same identity.`,
  scan: 'Scan QR code',
  scanAgain: 'Scan again',
  placeholder: 'bunker://...',
  submit: 'Pair again',
  busy: 'Pairing… If your Heartwood asks, press its button.',
  busySigner: 'Pairing… If your signer asks, approve it there.',
  cancel: 'Cancel',
} as const;

interface Props {
  open: boolean;
  onClose: () => void;
  /** Rejects on failure; the sheet shows `repairErrorCopy` of the rejection. */
  onRepair: (uri: string) => Promise<void>;
  device: 'heartwood' | 'signer';
}

/** Bottom sheet that takes a fresh pairing code for the signer this phone is
 *  already paired with, and reconnects the same identity under it. */
export function RepairSignerSheet({ open, onClose, onRepair, device }: Props) {
  const [text, setText] = useState('');
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const busyRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    if (open) return;
    setText('');
    setScanning(false);
    setError('');
  }, [open]);

  if (!open) return null;

  const trimmed = text.trim();

  const submit = async () => {
    if (busyRef.current || !trimmed) return;
    busyRef.current = true;
    setBusy(true);
    setScanning(false);
    setError('');
    try {
      await onRepair(trimmed);
      busyRef.current = false;
      if (mountedRef.current) setBusy(false);
      onClose();
    } catch (err) {
      busyRef.current = false;
      if (!mountedRef.current) return;
      setBusy(false);
      setError(repairErrorCopy(err));
    }
  };

  const handleScan = (data: string) => {
    setScanning(false);
    setText(data.trim());
    setError('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="repair-signer-title"
      style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'var(--scrim)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', padding: 16 }}
    >
      <div
        className="card"
        style={{ width: '100%', maxWidth: 480, maxHeight: '100%', overflowY: 'auto', background: 'var(--bg-card)', borderRadius: 16, padding: 20, display: 'flex', flexDirection: 'column', gap: 12, boxShadow: 'var(--shadow-lg)' }}
      >
        <h2 id="repair-signer-title" style={{ margin: 0, fontSize: '1.2rem', lineHeight: 1.3 }}>{REPAIR_SHEET_COPY.title}</h2>
        <p style={{ margin: 0, color: 'var(--text-secondary)' }}>{REPAIR_SHEET_COPY.body(device)}</p>
        {error && (
          <div role="alert" style={{ padding: 8, background: 'var(--danger-light)', borderRadius: 'var(--radius-sm)', color: 'var(--danger)', fontSize: '0.9rem' }}>
            {error}
          </div>
        )}
        {scanning ? (
          <QRScanner active compact onScan={handleScan} />
        ) : (
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => { setError(''); setScanning(true); }}>
            {error ? REPAIR_SHEET_COPY.scanAgain : REPAIR_SHEET_COPY.scan}
          </button>
        )}
        <textarea
          aria-label="Pairing code"
          className="input"
          rows={3}
          placeholder={REPAIR_SHEET_COPY.placeholder}
          value={text}
          disabled={busy}
          onChange={e => { setText(e.target.value); setError(''); }}
          style={{ resize: 'none', fontFamily: 'var(--font-mono)', fontSize: '0.9rem' }}
        />
        {busy && (
          <div role="status" style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
            {device === 'heartwood' ? REPAIR_SHEET_COPY.busy : REPAIR_SHEET_COPY.busySigner}
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button type="button" className="btn btn-primary" disabled={!trimmed || busy} onClick={() => { void submit(); }}>
            {REPAIR_SHEET_COPY.submit}
          </button>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>{REPAIR_SHEET_COPY.cancel}</button>
        </div>
      </div>
    </div>
  );
}
