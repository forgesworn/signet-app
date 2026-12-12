import { useState } from 'react';
import type { PendingNip55 } from '../hooks/useNip55Server';
import { npubOf } from '../lib/nip55';
import { CANNOT_SIGN_COPY } from '../lib/child-device-copy';
import { APP_PERMISSION_KIND, validateAppPermissionTemplate } from '../lib/app-permission';
import { APP_PERMISSION_COPY } from '../lib/app-permission-copy';
import { SignRows } from './PendingRequestDetail';
import type { Nip55Identity, Nip55SignerNotice } from '../lib/nip55-identities';

interface Props {
  approval: PendingNip55;
  identities: Nip55Identity[];
  /** Why some or all of the person's keys are not in the list yet. */
  signerNotice?: Nip55SignerNotice;
  /** Which device holds the keys, for the wording. */
  signerDevice?: 'heartwood' | 'signer';
  /** The signer's own refusal, in words; replaces the general "can't reach" line. */
  signerRefusalText?: string | null;
  /** Try the signer link again. */
  onRetrySigner?: () => void;
  onApproveOnce: (handle: number, pubkey: string) => void;
  onApproveAlways: (handle: number, pubkey: string) => void;
  onDeny: (handle: number) => void;
  onDenyAlways: (handle: number) => void;
}

/** Both ends of the npub: the start a person knows from their profile, the end that tells two apart. */
function shortNpubish(pubkey: string): string {
  try {
    const npub = npubOf(pubkey);
    return `${npub.slice(0, 13)}…${npub.slice(-6)}`;
  } catch {
    return `${pubkey.slice(0, 8)}…${pubkey.slice(-6)}`;
  }
}

/** A package name, with the obviously hostile characters kept out of the DOM text. */
function safePackage(name: string): string {
  return name.replace(/[^A-Za-z0-9._-]/g, '').slice(0, 80) || 'an app';
}

/** The app's own name, as the phone shows it, trimmed to one line; null when there is none worth showing. */
function safeLabel(label: string | null | undefined): string | null {
  const clean = (label ?? '').replace(/[\p{C}]/gu, '').trim().slice(0, 40);
  return clean || null;
}

/**
 * The approval screen for a request from another app on this phone.
 * Same shape as the NIP-46 one so a person learns one screen; the extra is
 * the key picker, because `get_public_key` is the moment the person decides
 * which of their keys that app gets.
 */
export function Nip55ApprovalModal({ approval, identities, signerNotice = null, signerDevice = 'signer', signerRefusalText = null, onRetrySigner, onApproveOnce, onApproveAlways, onDeny, onDenyAlways }: Props) {
  // Only an explicit tap lands here; the default is derived, so it follows
  // the request and the list as they change.
  const [chosen, setChosen] = useState<string | null>(null);
  const app = safeLabel(approval.callerLabel) ?? safePackage(approval.callerPackage);
  // A key the app named is the only one it can be answered with: no picker.
  const canChoose = !approval.named && approval.method === 'get_public_key' && identities.length > 1;
  // The identities can land a render after the modal does (the keys are
  // decrypted just after unlock). The key is always one of them: a request's
  // default that is not in the list (a key with no route on this phone) would
  // be approved and then refused, so it yields to the first listed key.
  const listed = (k: string | null | undefined) => (k ? identities.find(i => i.pubkey.toLowerCase() === k.toLowerCase()) : undefined);
  // A named key is never substituted: when it is not listed, Allow is off.
  const selected = approval.named
    ? listed(approval.pubkey)
    : listed(chosen) ?? listed(approval.pubkey) ?? identities[0];
  const key = selected?.pubkey ?? null;
  const namedUnavailable = approval.named && !selected;
  // Said only where it matters: no key to answer with, or a choice of keys
  // that is not complete yet.
  const notice = !selected || (approval.method === 'get_public_key' && !approval.named) ? signerNotice : null;
  const device = signerDevice === 'heartwood' ? 'Heartwood' : 'signer';
  const noticeText = notice === 'connecting'
    ? (selected ? `Connecting to your ${device}. More of your personas will appear here.` : `Connecting to your ${device}. Your personas will appear here.`)
    : notice === 'unavailable'
      ? (signerRefusalText ?? (selected ? `Can't reach your ${device}, so some of your personas are missing.` : `Can't reach your ${device}, so your personas can't be shown.`))
      : notice === 'no-keys' ? 'My Signet has no persona it can use on this phone right now.' : null;

  const template = approval.template;
  // Asked for every time whatever is remembered, so "always" is not offered.
  const isAppPermission = template?.kind === APP_PERMISSION_KIND;
  const permission = isAppPermission && key
    ? validateAppPermissionTemplate({ kind: template.kind, pubkey: key.toLowerCase(), content: template.content, tags: template.tags }, { nowS: 0, checkTime: false })
    : null;

  // Nothing here to allow: say why, and leave one way back to the app.
  if (approval.unavailable) {
    return (
      <div role="dialog" aria-modal="true" aria-labelledby="nip55-approval-title"
        style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'var(--scrim)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', padding: 16 }}>
        <div className="card" style={{ width: '100%', maxWidth: 480, maxHeight: '100%', overflowY: 'auto', background: 'var(--bg-card)', borderRadius: 'var(--radius-lg)', padding: 20, display: 'flex', flexDirection: 'column', gap: 12, boxShadow: 'var(--shadow-lg)' }}>
          <h2 id="nip55-approval-title" style={{ margin: 0, fontSize: '1.2rem', lineHeight: 1.3 }}>{CANNOT_SIGN_COPY.heading}</h2>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>{CANNOT_SIGN_COPY.body(app)}</p>
          <button className="btn btn-primary" onClick={() => onDeny(approval.handle)}>{CANNOT_SIGN_COPY.close}</button>
        </div>
      </div>
    );
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="nip55-approval-title"
      style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'var(--scrim)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', padding: 16 }}>
      <div className="card" style={{ width: '100%', maxWidth: 480, maxHeight: '100%', overflowY: 'auto', background: 'var(--bg-card)', borderRadius: 'var(--radius-lg)', padding: 20, display: 'flex', flexDirection: 'column', gap: 12, boxShadow: 'var(--shadow-lg)' }}>
        <div>
          <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted)', marginBottom: 4 }}>
            App on this phone
          </div>
          <h2 id="nip55-approval-title" style={{ margin: 0, fontSize: '1.2rem', lineHeight: 1.3 }}>
            <strong>{app}</strong> wants to {approval.description}.
          </h2>
        </div>

        <div className="card" style={{ background: 'var(--bg-card-alt)', border: '1px solid var(--border)', padding: 12, borderRadius: 'var(--radius-sm)', fontSize: '0.85rem' }}>
          {template && (
            <div style={{ marginBottom: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <SignRows template={template} />
            </div>
          )}
          {approval.peer && (
            <div style={{ marginBottom: 6 }}>
              <span style={{ color: 'var(--text-muted)' }}>With: </span>
              <span style={{ fontFamily: 'var(--font-mono)' }}>{shortNpubish(approval.peer)}</span>
            </div>
          )}
          {approval.permissions.length > 0 && (
            <div style={{ marginBottom: 6 }}>
              <span style={{ color: 'var(--text-muted)' }}>It says it will ask for: </span>
              <span>{approval.permissions.join(', ')}</span>
            </div>
          )}
          {canChoose ? (
            <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
              <legend style={{ color: 'var(--text-muted)', marginBottom: 4 }}>Which of your keys:</legend>
              {identities.map(id => (
                <label key={id.pubkey} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '4px 0' }}>
                  <input type="radio" name="nip55-identity" value={id.pubkey} checked={key === id.pubkey} onChange={() => setChosen(id.pubkey)} />
                  <span>{id.label}</span>
                  <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>{shortNpubish(id.pubkey)}</span>
                </label>
              ))}
            </fieldset>
          ) : selected ? (
            <div>
              <span style={{ color: 'var(--text-muted)' }}>As: </span>
              <span>{selected.label}</span>{' '}
              <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>{shortNpubish(selected.pubkey)}</span>
            </div>
          ) : namedUnavailable && approval.pubkey ? (
            <div>
              <span style={{ color: 'var(--text-muted)' }}>As: </span>
              <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>{shortNpubish(approval.pubkey)}</span>
              <div style={{ marginTop: 6, color: 'var(--text-secondary)' }}>
                {app.slice(0, 30)} asked for this key, and it can't answer on this phone right now.
              </div>
            </div>
          ) : null}
        </div>

        {noticeText && (
          <div role="status" style={{ fontSize: '0.9rem', color: 'var(--text-primary)', padding: '4px 2px', display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ flex: 1 }}>{noticeText}</span>
            {notice === 'unavailable' && onRetrySigner && (
              <button className="btn btn-secondary" style={{ width: 'auto', padding: '6px 14px' }} onClick={onRetrySigner}>Retry</button>
            )}
          </div>
        )}

        {approval.method === 'nip04_decrypt' && (
          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', padding: '4px 2px' }}>
            {app} receives the decrypted text of this message. It was sent in the older NIP-04 format.
          </div>
        )}

        {permission?.ok && selected && (
          <div data-testid="nip55-permission-explained" style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', padding: '4px 2px' }}>
            {APP_PERMISSION_COPY.allowsAdult(app, selected.label, new Date(permission.details.validUntil * 1000).toLocaleDateString())}
          </div>
        )}

        {!approval.existing && (
          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', padding: '4px 2px' }}>
            First time this app has asked. Only approve if you started this.
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
          <button className="btn btn-primary" disabled={!key} onClick={() => key && onApproveOnce(approval.handle, key)}>Allow once</button>
          {!isAppPermission && (
            <>
              <button className="btn btn-secondary" disabled={!key} aria-describedby="nip55-always-note" onClick={() => key && onApproveAlways(approval.handle, key)}>Allow always for {app.slice(0, 30)}</button>
              <div id="nip55-always-note" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', padding: '0 2px' }}>
                Always means {app.slice(0, 30)} can sign and read messages as this persona without asking again.
              </div>
            </>
          )}
          <button className="btn btn-ghost" onClick={() => onDeny(approval.handle)}>Deny</button>
          <button className="btn btn-ghost" style={{ fontSize: '0.8rem' }} onClick={() => onDenyAlways(approval.handle)}>Always deny this app</button>
        </div>
      </div>
    </div>
  );
}
