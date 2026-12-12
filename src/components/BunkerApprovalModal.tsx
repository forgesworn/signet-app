import { useEffect, useState } from 'react';
import { fetchAvatar } from '../lib/avatar';
import { isKinterestAuthority, parseKinterestRequest } from '../lib/kinterest-authority';
import type { PendingApproval } from '../hooks/useBunkerServer';
import type { PendingChildAsk } from '../hooks/useChildAsks';
import { shortPubkey, safeAppName, safeUrl } from '../lib/bunker-display';
import { ChildAskCard, childAskOutcomeText, type ChildAskDecide } from './ChildAskCard';
import { CHILD_ASK_COPY, CHILD_DEVICE_COPY } from '../lib/child-device-copy';
import { isDecryptMethod } from '../lib/bunker-crypto-approval';
import { PendingRequestDetail, DetailToggle, DEPENDANT_FALLBACK, appHeadline, appKindOf } from './PendingRequestDetail';
import { ageText, lookalikeNote, pairedLookalike } from '../lib/bunker-request-detail';
import { withArticle } from '../lib/nip46-server';
import { useNow } from '../hooks/useNow';

/**
 * Modal surfaced when a NIP-46 client has asked the bunker server to
 * sign an event (Phase 2). Three-way choice:
 *
 * - **Allow once** — sign this request only; next request from the
 *   same client will prompt again.
 * - **Allow always for <app>** — same + persist `allowAlways` for this
 *   client pubkey in IndexedDB. Future sign_event requests auto-
 *   approve without prompting. Hidden when it would not be saved (a
 *   dependant request with no origin-scoped grant to key on).
 * - **Deny** — tell the client the user rejected the request. Denial
 *   is not persisted (user can change their mind next time).
 *
 * Rendering is handled by the caller — this component just shows the
 * card and exposes the callbacks.
 */

interface Props {
  approval: PendingApproval;
  onApproveOnce: (handle: number) => void;
  onApproveAlways: (handle: number) => void;
  onDeny: (handle: number) => void;
  /** Return to the list without answering the request (Escape does the same). Omitted: no Back button. */
  onBack?: () => void;
  /** Name of the dependant this request is for, when it is on a dependant route. */
  dependantName?: string;
  /** Display label of the owner persona the request addresses. Absent: "You". */
  ownerLabel?: string;
  /** Saved clients, to warn when an unpaired app calls itself by a paired app's name. */
  connectedClients?: readonly { clientPubkey: string; appName: string; appUrl?: string }[];
}

export function BunkerApprovalModal({ approval, onApproveOnce, onApproveAlways, onDeny, onBack, dependantName, ownerLabel, connectedClients }: Props) {
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const now = useNow();
  const sign = approval.method === 'sign_event' ? approval : null;
  const avatar = sign?.kinterestChildAvatar;
  useEffect(() => {
    let cancelled = false; let url: string | null = null;
    setAvatarUrl(null);
    if (avatar) void fetchAvatar(avatar).then(blob => { if (!cancelled) { url = URL.createObjectURL(blob); setAvatarUrl(url); } }).catch(() => {});
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [approval.handle, avatar?.hash, avatar?.keyHex, avatar?.blossomUrl]);
  useEffect(() => {
    if (!onBack) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onBack(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onBack]);
  const authority = sign ? parseKinterestRequest(sign.template) : null;
  const reserved = sign ? isKinterestAuthority(sign.template) : false;
  const decrypt = approval.method !== 'sign_event' && isDecryptMethod(approval.method);
  const name = safeAppName(approval.client.appName);
  const url = safeUrl(approval.client.appUrl);
  const headline = appHeadline(approval);
  const lookalike = appKindOf(approval) === 'none'
    ? pairedLookalike({ name: approval.client.declaredName, url: approval.client.declaredUrl }, approval.client.pubkey, connectedClients) : undefined;
  const isDevice = appKindOf(approval) === 'device';
  // The label "Allow always" carries: a dependant's own device is "this device", never "Unknown app".
  const alwaysFor = isDevice ? 'this device' : name.slice(0, 30);
  const asPerson = approval.route.dependantId ? (dependantName ? safeAppName(dependantName) : DEPENDANT_FALLBACK) : (ownerLabel ? safeAppName(ownerLabel) : 'You');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bunker-approval-title"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10000,
        background: 'var(--scrim)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        className="card"
        style={{
          width: '100%',
          maxWidth: 480,
          maxHeight: '100%',
          overflowY: 'auto',
          background: 'var(--bg-card)',
          borderRadius: 16,
          padding: 20,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          boxShadow: 'var(--shadow-lg)',
        }}
      >
        <div>
          {avatarUrl && <img src={avatarUrl} alt="Selected child" style={{width:48,height:48,borderRadius:"50%",objectFit:"cover"}} />}
          <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted)', marginBottom: 4 }}>
            {sign ? 'Signature request' : decrypt ? 'Decryption request' : 'Encryption request'}
          </div>
          <h2 id="bunker-approval-title" style={{ margin: 0, fontSize: '1.2rem', lineHeight: 1.3 }}>
            {sign
              ? <><strong>{headline.name}</strong> wants to sign {withArticle(approval.description)}.</>
              : <><strong>{headline.name}</strong> wants to: {approval.description}.</>}
          </h2>
        </div>

        <div className="card" style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)', padding: 12, borderRadius: 8, fontSize: '0.85rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
            <span>
              <span style={{ color: 'var(--text-muted)' }}>Asked: </span>
              <span>{ageText(approval.askedAt, now)}</span>
            </span>
            <DetailToggle expanded={detailOpen} onToggle={() => setDetailOpen(o => !o)} />
          </div>
          {headline.declared !== undefined && (
            <div style={{ marginBottom: 6, overflowWrap: 'anywhere' }}>{`Unknown app · calls itself "${headline.declared}"`}</div>
          )}
          {lookalike && (
            <div style={{ marginBottom: 6, color: 'var(--warning)' }}>{lookalikeNote(lookalike)}</div>
          )}
          {asPerson && (
            <div style={{ marginBottom: 6 }}>
              <span style={{ color: 'var(--text-muted)' }}>{approval.route.dependantId ? 'For: ' : sign ? 'Signing as: ' : 'As: '}</span>
              <span>{asPerson}</span>
            </div>
          )}
          {url && (
            <div style={{ marginBottom: 6 }}>
              <span style={{ color: 'var(--text-muted)' }}>App URL: </span>
              <span style={{ wordBreak: 'break-all' }}>{url}</span>
            </div>
          )}
          <div style={{ marginBottom: 6 }}>
            <span style={{ color: 'var(--text-muted)' }}>Client key: </span>
            <span style={{ fontFamily: 'var(--font-mono)' }}>{shortPubkey(approval.client.pubkey)}</span>
          </div>
          {sign ? (
            <div>
              <span style={{ color: 'var(--text-muted)' }}>Event kind: </span>
              <span style={{ fontFamily: 'var(--font-mono)' }}>{sign.template.kind}</span>
            </div>
          ) : (
            <div>
              {decrypt
                ? 'The app will see what it decrypts. Allow always lets it decrypt without asking again.'
                : 'Allow always lets this app encrypt with your key without asking again.'}
            </div>
          )}
        </div>

        {detailOpen && (
          <div className="card" style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)', padding: 12, borderRadius: 8, marginTop: -4 }}>
            <PendingRequestDetail approval={approval} now={now} dependantName={dependantName} ownerLabel={approval.route.dependantId ? undefined : ownerLabel} />
          </div>
        )}

        {authority && <div className="card">
          <strong>{authority.parentPresence ? 'Confirm parent PIN setup or reset' : authority.child ? 'Add this child and authorise their Kinterest device' : 'Authorise this Kinterest family'}</strong>
          <p>{authority.parentPresence ? 'This confirms your presence to set or reset the separate parent PIN on this Kinterest device. It does not reveal or change your My Signet PIN.' : authority.child ? 'This shares the selected dependant’s persona name and picture with Kinterest. This device may ask, tick chores and count pots; it cannot approve spending or change parent settings.' : 'This family key may manage Kinterest and back up the family to your My Signet identity. Approve only the family you are setting up.'}</p>
          <p style={{ overflowWrap: 'anywhere' }}>Family key: {authority.familyPk}</p>
          {authority.child && <><p>Selected child: <strong>{sign?.kinterestChildName}</strong></p><p style={{ overflowWrap: 'anywhere' }}>Child identity: {authority.child.identityPk}</p><p style={{ overflowWrap: 'anywhere' }}>Device key: {authority.child.devicePk}</p></>}
          <p>This approval applies once. It is never remembered for future family or child authorisations.</p>
        </div>}
        {!approval.client.existing && !isDevice && (
          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', padding: '4px 2px' }}>
            This is the first request we've seen from this client. Only approve if you started this.
          </div>
        )}

        {/* Button hierarchy is conditional on whether the parent has already
            vouched for this client once. First contact keeps "Allow once" as
            the primary — friction stays deliberate alongside the
            first-request warning above. Returning client promotes "Allow
            always" to primary so the second-and-subsequent encounters with
            a trusted site stop costing kid-side foreground-wait latency.
            Buttons keep their wiring — only the visual weight flips. */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
          {reserved ? (<button className="btn btn-primary" onClick={() => onApproveOnce(approval.handle)}>Approve this Kinterest authorisation</button>) : !approval.alwaysAvailable ? (
            <button className="btn btn-primary" onClick={() => onApproveOnce(approval.handle)}>
              Allow once
            </button>
          ) : approval.client.existing ? (
            <>
              <button className="btn btn-primary" onClick={() => onApproveAlways(approval.handle)}>
                Allow always for {alwaysFor}
              </button>
              <button className="btn btn-secondary" onClick={() => onApproveOnce(approval.handle)}>
                Allow once
              </button>
            </>
          ) : (
            <>
              <button className="btn btn-primary" onClick={() => onApproveOnce(approval.handle)}>
                Allow once
              </button>
              <button className="btn btn-secondary" onClick={() => onApproveAlways(approval.handle)}>
                Allow always for {alwaysFor}
              </button>
            </>
          )}
          {onBack && <button className="btn btn-secondary" onClick={onBack}>Back</button>}
          <button className="btn btn-ghost" onClick={() => onDeny(approval.handle)}>
            Deny
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * A dependant's own phone asking (child-direct, spec §7): the same bottom
 * sheet, ONE ask at a time, oldest first, with "N more waiting". "Later"
 * (A37) dismisses the sheet; the asks stay in the Bunker panel's "Family
 * asks" until they expire (the caller filters what was put off out of
 * `asks`). After a verdict that did not go as chosen (device unreachable,
 * ceiling full…) the sheet stays on that ask with the reason until the
 * guardian closes it.
 */
export function ChildAskApprovalModal({ asks, alwaysAvailableFor, appPermissionStandingFor, onDecide, onLater }: {
  asks: PendingChildAsk[];
  /** False at full-control (no "Always"). */
  alwaysAvailableFor: (dependantId: string) => boolean;
  appPermissionStandingFor?: (dependantId: string) => boolean;
  onDecide: ChildAskDecide;
  /** A37: put off every ask now in the sheet; they stay answerable in the Bunker panel. */
  onLater?: (askIds: string[]) => void;
}) {
  const [held, setHeld] = useState<{ pending: PendingChildAsk; text: string } | null>(null);
  const shown = held?.pending ?? asks[0];
  if (!shown) return null;
  const more = asks.filter(a => a.ask.id !== shown.ask.id).length;
  return (
    <div role="dialog" aria-modal="true" aria-label="Child request" style={{
      position: 'fixed', inset: 0, zIndex: 10000, background: 'var(--scrim)', display: 'flex', alignItems: 'flex-end',
      justifyContent: 'center', padding: 16,
    }}>
      <div className="card" style={{ width: '100%', maxWidth: 480, maxHeight: '100%', overflowY: 'auto', background: 'var(--bg-card)', borderRadius: 16, padding: 20,
        display: 'flex', flexDirection: 'column', gap: 12, boxShadow: 'var(--shadow-lg)' }}>
        {held ? (
          <>
            <div role="alert" style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--danger)' }}>{held.text}</div>
            <button className="btn btn-primary" onClick={() => setHeld(null)}>{CHILD_DEVICE_COPY.done}</button>
          </>
        ) : (
          <>
            <ChildAskCard key={shown.ask.id} pending={shown} alwaysAvailable={alwaysAvailableFor(shown.dependantId)} appPermissionStandingAvailable={appPermissionStandingFor?.(shown.dependantId)} onDecide={onDecide}
              onOutcome={(r) => { const text = childAskOutcomeText(r); if (r.sent && text) setHeld({ pending: shown, text }); }} />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span data-testid="child-ask-more" style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {more > 0 ? CHILD_ASK_COPY.moreWaiting(more) : ''}
              </span>
              {onLater && (
                <button type="button" className="btn btn-ghost" onClick={() => onLater(asks.map(a => a.ask.id))}>{CHILD_ASK_COPY.later}</button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
