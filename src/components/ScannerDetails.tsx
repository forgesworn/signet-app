import { useState } from 'react';
import { getScannerReport } from '../lib/native-scanner';

interface Props {
  /** 'dark': on the scanner's black box. 'muted': in the settings footer. */
  tone: 'dark' | 'muted';
}

/**
 * "Show scanner details" (APK): what the camera and the last scan did, as
 * text the user reads first and then copies to send to us. Nothing is sent
 * from here, and the text has no QR content and nothing about keys.
 */
export function ScannerDetails({ tone }: Props) {
  const [text, setText] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle');
  const colour = tone === 'dark' ? '#fff' : 'var(--text-muted)';

  const show = async () => {
    setLoading(true);
    setCopy('idle');
    setText(await getScannerReport());
    setLoading(false);
  };

  const copyText = async () => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopy('copied');
    } catch {
      setCopy('failed');
    }
  };

  if (text === null) {
    return (
      <button
        type="button"
        data-testid="scanner-details-show"
        onClick={() => { void show(); }}
        disabled={loading}
        style={{
          background: 'none',
          border: 0,
          padding: '8px 4px',
          minHeight: 44,
          color: colour,
          opacity: tone === 'dark' ? 0.8 : 1,
          fontSize: 13,
          textDecoration: 'underline',
          cursor: 'pointer',
        }}
      >
        {tone === 'dark' ? 'Trouble scanning? Show scanner details' : 'Scanner details'}
      </button>
    );
  }

  return (
    <div
      data-testid="scanner-details"
      style={{ width: '100%', maxWidth: 520, textAlign: 'left', color: colour, fontSize: 13, lineHeight: 1.35 }}
    >
      <p style={{ margin: '0 0 8px' }}>
        How your phone&rsquo;s camera and the last scan behaved, to send to us if codes won&rsquo;t read.
        It has no QR code content and nothing about your keys.
      </p>
      <pre
        data-testid="scanner-details-text"
        style={{
          margin: 0,
          maxHeight: tone === 'dark' ? 120 : 260,
          overflow: 'auto',
          padding: 8,
          borderRadius: 8,
          background: tone === 'dark' ? 'rgba(255,255,255,0.1)' : 'var(--bg-secondary, rgba(127,127,127,0.12))',
          color: tone === 'dark' ? '#fff' : 'var(--text-secondary)',
          fontFamily: 'var(--font-mono)',
          fontSize: 11,
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
          userSelect: 'text',
        }}
      >
        {text}
      </pre>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 8 }}>
        <button type="button" className="btn btn-secondary" data-testid="scanner-details-copy" onClick={() => { void copyText(); }}>
          Copy details
        </button>
        <span role="status" style={{ fontSize: 12 }}>
          {copy === 'copied' ? 'Copied' : copy === 'failed' ? 'Could not copy. Select the text and copy it.' : ''}
        </span>
      </div>
    </div>
  );
}
