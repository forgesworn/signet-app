import { useSecureScreen } from '../hooks/useSecureScreen';
import { useState, useCallback, useEffect } from 'react';
import type { SignetIdentity } from '../types';
import { splitSecretToWordsV3 } from '../lib/signet';
import { recoveryWordsCompactBytes } from '../lib/recovery-words';
import { SHAMIR_NOT_FOR_RAW_NSEC } from '../lib/raw-nsec-backup-copy';
import type { PurposeContext } from '../lib/auth-purposes';

interface Props {
  identity: SignetIdentity;
  onBack?: () => void;
  /**
   * Fresh unlock (PIN or biometric) required before the shares are generated
   * and shown, matching the Backup Words card. Resolves to a key, or null /
   * empty when the user cancels or fails; then no shares are produced.
   * Required: with no way to ask, the page never shows shares.
   */
  onRequestFreshAuth: (ctx: PurposeContext) => Promise<string | null>;
}

// Split the recovery-words envelope into 3 Shamir shares (threshold 2-of-3).
// The shared secret is the compact 28-byte serialisation of the complete
// 19-word typed sequence, not raw BIP-39 entropy, and it goes out under the
// v3 typed envelope with payloadKind 'forgesworn-recovery-words-v1'. Strict v3
// reconstruction then preserves both layers: the Shamir format/threshold/kind
// and original-secret fingerprint, then the recovery kind, public fingerprint
// and derivation inside the reconstructed payload (nsec-tree/RECOVERY.md).
function splitMnemonic(mnemonic: string): string[][] {
  const secret = recoveryWordsCompactBytes(mnemonic);
  try {
    return splitSecretToWordsV3(secret, 2, 3, {
      payloadKind: 'forgesworn-recovery-words-v1',
    });
  } finally {
    secret.fill(0);
  }
}

// Renders a numbered word grid matching the Settings "Backup Words" style
function WordGrid({ words }: { words: string[] }) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(3, 1fr)',
        gap: 8,
        marginBottom: 12,
      }}
    >
      {words.map((word, i) => (
        <div
          key={i}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: 'var(--bg-input)',
            borderRadius: 'var(--radius-sm)',
            padding: '8px 10px',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <span
            style={{
              fontSize: 11,
              fontWeight: 600,
              color: 'var(--text-muted)',
              minWidth: 18,
            }}
          >
            {i + 1}.
          </span>
          <span
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: 'var(--signet-word, var(--text-primary))',
              fontFamily: 'var(--font-mono)',
            }}
          >
            {word}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Same as the recovery words: shares on screen hide themselves. */
const SHOW_SHARES_MS = 90_000;

export function ShamirBackup({ identity, onRequestFreshAuth }: Props) {
  const [shares, setShares] = useState<string[][] | null>(null);
  const [expandedShare, setExpandedShare] = useState<number | null>(null);
  useSecureScreen(!!shares);

  const [secondsLeft, setSecondsLeft] = useState(SHOW_SHARES_MS / 1000);
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    if (!shares) return;
    const hideAt = Date.now() + SHOW_SHARES_MS;
    setSecondsLeft(SHOW_SHARES_MS / 1000);
    setTimedOut(false);
    const timer = setInterval(() => {
      const left = Math.ceil((hideAt - Date.now()) / 1000);
      if (left > 0) { setSecondsLeft(left); return; }
      setShares(null);
      setTimedOut(true);
    }, 1_000);
    return () => clearInterval(timer);
  }, [shares]);

  const isBackedUp = identity.backedUp === true;

  const [splitAuthorised, setSplitAuthorised] = useState(false);

  const handleSplit = useCallback(async () => {
    if (!identity.mnemonic || !onRequestFreshAuth) return;
    const key = await onRequestFreshAuth({ purpose: 'split-recovery-words' });
    if (!key) return;
    setSplitAuthorised(true);
  }, [identity.mnemonic, onRequestFreshAuth]);

  // Split the identity as it is after the unlock, never the one captured at
  // the tap: a page left open while locked holds the encrypted record, which
  // is not a mnemonic. Until the decrypted record arrives this waits; it never
  // shows shares without the fresh unlock above.
  useEffect(() => {
    if (!splitAuthorised || !identity.mnemonic) return;
    let result: string[][];
    try {
      result = splitMnemonic(identity.mnemonic);
    } catch {
      return;
    }
    setSplitAuthorised(false);
    setShares(result);
    setExpandedShare(0);
  }, [splitAuthorised, identity.mnemonic]);

  const toggleShare = useCallback((index: number) => {
    setExpandedShare((prev) => (prev === index ? null : index));
  }, []);

  return (
    <div className="fade-in" role="main">
      {/* Backup status */}
      <div className="card section">
        <div className="section-title">Backup Status</div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '10px 0 4px',
          }}
        >
          <span
            style={{
              display: 'inline-block',
              width: 10,
              height: 10,
              borderRadius: '50%',
              background: isBackedUp ? 'var(--success)' : 'var(--warning)',
              flexShrink: 0,
            }}
          />
          <span
            style={{
              fontSize: '0.9rem',
              fontWeight: 600,
              color: isBackedUp ? 'var(--success)' : 'var(--warning)',
            }}
          >
            {isBackedUp ? 'Backed up' : 'Not yet backed up'}
          </span>
        </div>
      </div>

      {/* Explanation */}
      <div className="card section">
        <div className="section-title">What is Shamir Backup?</div>
        <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 0 }}>
          Split your recovery words between people you trust. Any 2 of 3 shares
          together hold your words. One share on its own is not enough.
        </p>
      </div>

      {!!identity.mnemonic && (
        <div className="card section">
          <div className="section-title">Keep your recovery words too</div>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
            My Signet can't restore from shares yet. Your written recovery words are still the way back in,
            so don't throw them away.
          </p>
        </div>
      )}

      {/* No Signet mnemonic here (an identity created from an nsec, or one
          whose key lives elsewhere). Shamir v3 splits Signet recovery words
          only, so say so instead of a button that silently does nothing. */}
      {!shares && !identity.mnemonic && (
        <div className="card section">
          <p role="status" style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
            {SHAMIR_NOT_FOR_RAW_NSEC}
          </p>
        </div>
      )}

      {/* Split button (before generating) */}
      {!shares && !!identity.mnemonic && (
        <div className="section">
          {timedOut && (
            <p role="status" style={{ fontSize: '0.85rem', color: 'var(--warning)', lineHeight: 1.5, margin: '0 0 12px' }}>
              The shares were hidden after 90 seconds. If you didn't copy all three, split again and throw away
              the copies you made.
            </p>
          )}
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.5, margin: '0 0 12px' }}>
            Have pen and paper ready: the shares stay on screen for 90 seconds. Each split makes a new set, and
            shares from different sets don't work together.
          </p>
          <button className="btn btn-primary" style={{ width: '100%' }} onClick={handleSplit}>
            Split my backup
          </button>
        </div>
      )}

      {/* Generated shares */}
      {shares && (
        <>
          <div className="card section">
            <div className="section-title">Your 3 Shares</div>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 12, lineHeight: 1.5 }}>
              Give Share 1 to one person, Share 2 to another, keep Share 3 yourself.
              Store each share separately — never keep all three in the same place.
            </p>

            <div
              style={{
                fontSize: '0.8rem',
                fontWeight: 600,
                color: 'var(--warning)',
                marginBottom: 12,
                lineHeight: 1.4,
              }}
            >
              Write these down now. This set can't be shown again.{' '}
              <span role="timer">Hiding in {secondsLeft} seconds.</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {shares.map((shareWords, i) => {
                const isExpanded = expandedShare === i;
                const labels = [
                  'Give to Person A',
                  'Give to Person B',
                  'Keep yourself',
                ];
                return (
                  <div
                    key={i}
                    className="card"
                    style={{ padding: 0, overflow: 'hidden' }}
                  >
                    {/* Collapsible header */}
                    <button
                      onClick={() => toggleShare(i)}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '14px 18px',
                        background: 'transparent',
                        border: 'none',
                        cursor: 'pointer',
                        minHeight: 44,
                        WebkitTapHighlightColor: 'transparent',
                      }}
                    >
                      <div style={{ textAlign: 'left' }}>
                        <span
                          style={{
                            fontSize: 15,
                            fontWeight: 700,
                            color: 'var(--text-primary)',
                            display: 'block',
                          }}
                        >
                          Share {i + 1} of 3
                        </span>
                        <span
                          style={{
                            fontSize: 12,
                            color: 'var(--text-muted)',
                          }}
                        >
                          {labels[i]}
                        </span>
                      </div>
                      <span
                        style={{
                          fontSize: 18,
                          color: 'var(--text-muted)',
                          transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                          transition: 'transform 0.2s',
                          display: 'inline-block',
                        }}
                      >
                        &#9660;
                      </span>
                    </button>

                    {/* Share words — collapsible body */}
                    {isExpanded && (
                      <div style={{ padding: '0 18px 18px 18px' }}>
                        <WordGrid words={shareWords} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Re-split option */}
          <div className="section">
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.5, margin: '0 0 12px' }}>
              Starting over makes a new set that doesn't work with this one. Replace every copy you've made.
            </p>
            <button
              className="btn btn-secondary"
              style={{ width: '100%' }}
              onClick={() => {
                setShares(null);
                setExpandedShare(null);
              }}
            >
              Start over
            </button>
          </div>
        </>
      )}
    </div>
  );
}
