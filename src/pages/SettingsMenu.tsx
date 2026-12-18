import { Icon } from '../components/Icon';
import { useState } from 'react';
import { CHILD_PERMISSIONS_COPY } from '../lib/child-device-copy';
import type { SignetIdentity, AppPreferences, Page } from '../types';
import { ANDROID_APP_URL, isAndroidWeb, isWebBuild } from '../lib/android-promo';
import { UpdateStatusLine } from '../components/UpdateStatusLine';
import { ScannerDetails } from '../components/ScannerDetails';
import { isNativeApp } from '../lib/native';
import { describeTakedown, EMPTY_DEVICE_WIPE_INVENTORY, type DeviceWipeInventory } from '../lib/device-wipe';

interface Props {
  identity: SignetIdentity;
  preferences: AppPreferences;
  onSetTheme: (theme: 'system' | 'light' | 'dark') => void;
  /** `takeDownOnNostr` false = wipe this phone only and publish nothing. */
  onDeleteIdentity: (opts: { takeDownOnNostr: boolean }) => void;
  /** What the removal costs; drives the confirm card. Defaults to nothing to warn about. */
  deviceWipe?: DeviceWipeInventory;
  /**
   * Called when the user taps "Remove MySignet from this phone…". Must prompt for a fresh
   * PIN / biometric and resolve `true` only after successful auth. Returning
   * `false` (or throwing) leaves the menu untouched.
   *
   * The PIN-first ordering is deliberate: the user
   * must prove presence before even seeing the confirm
   * card, so there's no chance of tapping into a dead end if they've
   * forgotten their PIN.
   */
  onRequestDeleteAuth: () => Promise<boolean>;
  powerMode: boolean;
  onSetPowerMode: (enabled: boolean) => void;
  onNavigate: (page: Page) => void;
  /**
   * True when the device holds more than one paired-child record (shared
   * family iPad). Surfaces a "Switch to another
   * child" button that navigates to the picker page.
   */
  showPairedChildSwitcher?: boolean;
  /** A child's phone paired straight to the Heartwood: link to the read-only Permissions page (spec §9.3). */
  showChildPermissions?: boolean;
  /** Places this identity is known (the card's Where you're known column). */
  knownPlaceCount?: number;
  /** Nostr Connect clients plus phone apps listed on the Connected apps page. */
  connectedAppsCount?: number;
  /** Show the home carousel on its Where you're known column. */
  onOpenKnownPlaces?: () => void;
  /**
   * Number of dependants on this device. When `> 0`, surfaces a Family
   * entry between Personas and Security that routes to the
   * `family-list` page. Restores the conventional discoverability path:
   * chrome gear → Settings → Family → pick dep → manage them. The
   * carousel-swipe path remains available.
   */
  dependantsCount: number;
  /** Number of active companion-app data-rail grants, for the Companion apps row. */
  companionGrantCount?: number;
  /** Web only: a new service-worker build is installed and waiting. */
  webUpdateReady?: boolean;
  /** Web only: apply the waiting build (skipWaiting + reload). */
  onApplyWebUpdate?: () => void;
}

export function SettingsMenu({ preferences, onSetTheme, onDeleteIdentity, deviceWipe = EMPTY_DEVICE_WIPE_INVENTORY, onRequestDeleteAuth, powerMode, onSetPowerMode, onNavigate, showPairedChildSwitcher, showChildPermissions = false, knownPlaceCount = 0, connectedAppsCount = 0, onOpenKnownPlaces, dependantsCount, companionGrantCount = 0, webUpdateReady = false, onApplyWebUpdate }: Props) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [savedAck, setSavedAck] = useState(false);
  const [takeDown, setTakeDown] = useState(false);
  const [versionTaps, setVersionTaps] = useState(0);
  // Advanced settings holds the calibration card only on an owner install.
  const offersHandshakeCalibration = preferences.signingMode !== 'paired-child';

  function handleVersionTap() {
    const next = versionTaps + 1;
    setVersionTaps(next);
    if (next >= 5) {
      setVersionTaps(0);
      alert('Verifier mode activated!');
    }
  }

  return (
    <div className="fade-in" role="main">
      <div className="section-title">Identities</div>
      <div className="card card-flush section">
        <button className="row-button" onClick={() => onNavigate('settings-profile')}>
          <Icon className="settings-link-icon" name="user" />
          <span className="row-main">
            <span className="row-label" style={{ fontWeight: 600 }}>Profile</span>
            <span className="row-sub">Name, photo, badge tier, where you're known</span>
          </span>
          <span className="row-chevron">&rsaquo;</span>
        </button>

        <button className="row-button" onClick={() => onNavigate('settings-personas')}>
          <Icon className="settings-link-icon" name="idCard" />
          <span className="row-main">
            <span className="row-label" style={{ fontWeight: 600 }}>Personas</span>
            <span className="row-sub">Real-name keypair, anonymous keypairs</span>
          </span>
          <span className="row-chevron">&rsaquo;</span>
        </button>

        {/* Family — only when this device has ≥1 dependant. Conventional
            discoverability path: chrome gear → Settings → Family → pick
            dep → manage them. The carousel-swipe path remains. */}
        {dependantsCount > 0 && (
          <button className="row-button" onClick={() => onNavigate('family-list')}>
            <Icon className="settings-link-icon" name="users" />
            <span className="row-main">
              <span className="row-label" style={{ fontWeight: 600 }}>Family</span>
              <span className="row-sub">Dependants on this device</span>
            </span>
            <span className="row-meta" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {dependantsCount}
              <span className="row-chevron">&rsaquo;</span>
            </span>
          </button>
        )}

        {preferences.signingMode !== 'paired-child' && <button className="row-button" onClick={() => onNavigate('bots')}>
          <Icon className="settings-link-icon" name="grid" />
          <span className="row-main"><span className="row-label">Bots</span><span className="row-sub">Keys and persona ownership</span></span>
          <span className="row-chevron" aria-hidden="true">&rsaquo;</span>
        </button>}
      </div>
      <div className="section-title">Access and connections</div>
      <div className="card card-flush section">
        <button className="row-button" onClick={() => onNavigate('settings-security')}>
          <Icon className="settings-link-icon" name="key" />
          <span className="row-main">
            <span className="row-label" style={{ fontWeight: 600 }}>Security &amp; Backup</span>
            <span className="row-sub">PIN, biometrics, backup words, sign-in privacy</span>
          </span>
          <span className="row-chevron">&rsaquo;</span>
        </button>

        {/* A paired child serves nothing, so its page keeps only the camera card. */}
        <button className="row-button" onClick={() => onNavigate('settings-signing')}>
          <Icon className="settings-link-icon" name="qrScan" />
          <span className="row-main">
            <span className="row-label" style={{ fontWeight: 600 }}>{preferences.signingMode === 'paired-child' ? 'Scanning' : 'Bunker & Scanning'}</span>
            <span className="row-sub">{preferences.signingMode === 'paired-child' ? 'Camera behaviour' : 'Serve signing requests, camera behaviour'}</span>
          </span>
          <span className="row-chevron">&rsaquo;</span>
        </button>

        <button className="row-button" onClick={() => onOpenKnownPlaces ? onOpenKnownPlaces() : onNavigate('home')}>
          <Icon className="settings-link-icon" name="globe" />
          <span className="row-main">
            <span className="row-label" style={{ fontWeight: 600 }}>Where you're known</span>
            <span className="row-sub">Sites and apps this identity has signed in to</span>
          </span>
          <span className="row-meta" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {knownPlaceCount > 0 && knownPlaceCount}
            <span className="row-chevron">&rsaquo;</span>
          </span>
        </button>

        <button className="row-button" onClick={() => onNavigate('connections')}>
          <Icon className="settings-link-icon" name="link" />
          <span className="row-main">
            <span className="row-label" style={{ fontWeight: 600 }}>Connected apps</span>
            <span className="row-sub">Nostr Connect clients and apps on this phone</span>
          </span>
          <span className="row-meta" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {connectedAppsCount > 0 && connectedAppsCount}
            <span className="row-chevron">&rsaquo;</span>
          </span>
        </button>

        <button className="row-button" onClick={() => onNavigate('companion-apps')}>
          <Icon className="settings-link-icon" name="devices" />
          <span className="row-main">
            <span className="row-label" style={{ fontWeight: 600 }}>Companion apps</span>
            <span className="row-sub">Apps with a live copy of your contacts</span>
          </span>
          <span className="row-meta" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {companionGrantCount > 0 && companionGrantCount}
            <span className="row-chevron">&rsaquo;</span>
          </span>
        </button>

        {preferences.signingMode !== 'paired-child' && preferences.showMyKeep === true && <button className="row-button" onClick={() => onNavigate('my-keep')}>
          <Icon className="settings-link-icon" name="landmark" />
          <span className="row-main">
            <span className="row-label" style={{ fontWeight: 600 }}>My Keep</span>
            <span className="row-sub">The Keep you have set up at home</span>
          </span>
          <span className="row-chevron" aria-hidden="true">&rsaquo;</span>
        </button>}
      </div>

      {/* Appearance */}
      <div className="card section">
        <div className="section-title">Appearance</div>
        <div style={{ display: 'flex', gap: 8 }}>
          {(['system', 'light', 'dark'] as const).map(theme => (
            <button
              key={theme}
              className={`btn ${preferences.theme === theme ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => onSetTheme(theme)}
              aria-pressed={preferences.theme === theme}
              style={{ flex: 1, padding: '8px 12px', fontSize: '0.85rem' }}
            >
              {theme.charAt(0).toUpperCase() + theme.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* Power Mode toggle + sections grouped together */}
      <div className="card section">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
          <div className="section-title" style={{ marginBottom: 0 }}>Power Mode</div>
          <button
            onClick={() => onSetPowerMode(!powerMode)}
            style={{
              width: 48,
              height: 28,
              borderRadius: 14,
              background: powerMode ? 'var(--accent)' : 'var(--border)',
              border: 'none',
              cursor: 'pointer',
              position: 'relative',
              transition: 'background 0.2s',
              flexShrink: 0,
            }}
            aria-label={powerMode ? 'Disable Power Mode' : 'Enable Power Mode'}
          >
            <span
              style={{
                position: 'absolute',
                top: 3,
                left: powerMode ? 23 : 3,
                width: 22,
                height: 22,
                borderRadius: '50%',
                background: 'var(--bg-card)',
                transition: 'left 0.2s',
                display: 'block',
              }}
            />
          </button>
        </div>
        <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 0 }}>
          Show advanced features: the identity bridge, relay settings, {offersHandshakeCalibration && 'Handshake calibration, '}and deleting this Signet.
        </p>
      </div>

      {/* Get the Android app — always visible on any web build (snooze-independent),
          so nobody has to remember mysignet.app/get. Off-Android the subtitle says
          it is for Android; the get page itself tells iPhone users to stay on the web. */}
      {isWebBuild() && (
        <div className="card section">
          <button
            className="btn btn-secondary"
            onClick={() => window.open(ANDROID_APP_URL, '_blank', 'noopener')}
            style={{ width: '100%', padding: '14px 16px', textAlign: 'left', justifyContent: 'space-between', display: 'flex', alignItems: 'center' }}
          >
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>Get the Android app</div>
              <div style={{ fontSize: '0.8rem', fontWeight: 400, opacity: 0.8 }}>
                {isAndroidWeb() ? 'Fingerprint unlock + always-on approvals' : 'For Android phones · fingerprint unlock + always-on approvals'}
              </div>
            </div>
            <span style={{ fontSize: '0.85rem', opacity: 0.5 }}>&rsaquo;</span>
          </button>
        </div>
      )}

      {powerMode && (
        <div style={{ borderLeft: '3px solid var(--accent)', paddingLeft: 12, marginLeft: 4 }}>
          <div className="card section" style={{ background: 'var(--bg-secondary)' }}>
            <button
              className="btn btn-secondary"
              onClick={() => onNavigate('settings-advanced')}
              style={{ width: '100%', padding: '14px 16px', textAlign: 'left', justifyContent: 'space-between', display: 'flex', alignItems: 'center' }}
            >
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>Advanced</div>
                <div style={{ fontSize: '0.8rem', fontWeight: 400, opacity: 0.8 }}>Bridge, relay, remote signer{offersHandshakeCalibration && ', Handshake calibration'}</div>
              </div>
              <span style={{ fontSize: '0.85rem', opacity: 0.5 }}>&rsaquo;</span>
            </button>
          </div>
        </div>
      )}

      {/* Shared-device pairing switcher */}
      {showPairedChildSwitcher && (
        <div className="card section">
          <div className="section-title">This device</div>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 8 }}>
            More than one child is paired to this device.
          </p>
          <button className="btn btn-secondary" onClick={() => onNavigate('paired-child-switcher')}>
            Switch to another child
          </button>
        </div>
      )}

      {/* What the guardian allows this phone (child-direct, spec §9.3) — read-only. */}
      {showChildPermissions && (
        <div className="card section">
          <div className="section-title">{CHILD_PERMISSIONS_COPY.titleChild}</div>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 8 }}>
            {CHILD_PERMISSIONS_COPY.childEntryBody}
          </p>
          <button className="btn btn-secondary" onClick={() => onNavigate('child-permissions')}>
            {CHILD_PERMISSIONS_COPY.childEntryButton}
          </button>
        </div>
      )}

      {/* Re-pair (paired-child surface). When the
          guardian's per-dep bunker endpoint has been revoked + regenerated
          (typically because the guardian replaced their phone) the existing
          PairedChildRecord points at a dead endpoint and every NIP-46 round-
          trip silently fails. This entry surfaces the fix — scan a fresh QR,
          update the record in place, keep PIN / audit / settings. */}
      {preferences.signingMode === 'paired-child' && (
        <div className="card section">
          <div className="section-title">Re-pair with your guardian</div>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 8 }}>
            If your guardian got a new phone, you'll need a fresh code from them so this app can
            reconnect. Your PIN and history stay the same.
          </p>
          <button className="btn btn-secondary" onClick={() => onNavigate('paired-child-repair')}>
            Scan new code
          </button>
        </div>
      )}

      {/* Activity (paired-child surface, v2). The
          guardian's app dual-addresses audit gift-wraps when visibility
          resolves true for this dep; the child's device decrypts them
          with its bunker client privkey. The Activity page handles
          empty / hidden states — we always surface the entry-point. */}
      {preferences.signingMode === 'paired-child' && (
        <div className="card section">
          <div className="section-title">Activity</div>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 8 }}>
            Things you've signed recently.
          </p>
          <button className="btn btn-secondary" onClick={() => onNavigate('activity')}>
            View activity
          </button>
        </div>
      )}

      {/* Delete — Power Mode only (2026-06-10). Destructive + irreversible;
          hidden from the default surface, revealed when Power Mode is on. */}
      {powerMode && (
      <div className="section" style={{ marginTop: 32 }}>
        {!confirmDelete ? (
          <button
            className="btn btn-ghost"
            onClick={async () => {
              try {
                const ok = await onRequestDeleteAuth();
                if (ok) setConfirmDelete(true);
              } catch {
                // Auth failure or cancellation — leave the menu untouched.
              }
            }}
            style={{ color: 'var(--danger)' }}
          >
            Remove MySignet from this phone…
          </button>
        ) : (
          (() => {
            const { phoneOnly, recoverable, takedown } = deviceWipe;
            const canTakeDown = takedown.profiles + takedown.appGrants > 0;
            // Never trust a stale tick if the counts fell to zero meanwhile.
            const takeDownOnNostr = takeDown && canTakeDown;
            const blocked = phoneOnly.length > 0 && !savedAck;
            const closeCard = () => {
              setConfirmDelete(false);
              setSavedAck(false);
              setTakeDown(false);
            };
            const listStyle = { margin: '0 0 12px', paddingLeft: 20, fontSize: '0.9rem' } as const;
            return (
              <div className="card" style={{ borderColor: 'var(--danger)' }}>
                <p style={{ marginBottom: 12, fontSize: '0.9rem' }}>
                  This removes your Signet from this phone. Nothing on Nostr changes unless you tick the box below.
                </p>
                {phoneOnly.length > 0 && (
                  <>
                    <p style={{ marginBottom: 6, fontSize: '0.9rem', fontWeight: 600 }}>
                      Only on this phone — gone unless you've saved them:
                    </p>
                    <ul style={listStyle}>
                      {phoneOnly.map(item => <li key={item.id}>{item.label}</li>)}
                    </ul>
                    <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12, fontSize: '0.9rem' }}>
                      <input
                        type="checkbox"
                        checked={savedAck}
                        onChange={e => setSavedAck(e.target.checked)}
                      />
                      I've saved these
                    </label>
                  </>
                )}
                {recoverable.length > 0 && (
                  <>
                    <p style={{ marginBottom: 6, fontSize: '0.9rem', fontWeight: 600 }}>
                      You can bring these back afterwards:
                    </p>
                    <ul style={listStyle}>
                      {recoverable.map(item => <li key={item.id}>{item.label}</li>)}
                    </ul>
                  </>
                )}
                {canTakeDown && (
                  <div style={{ marginBottom: 12 }}>
                    <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: '0.9rem' }}>
                      <input
                        type="checkbox"
                        checked={takeDown}
                        onChange={e => setTakeDown(e.target.checked)}
                      />
                      Also take it down on Nostr
                    </label>
                    <p style={{ margin: '4px 0 0 24px', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                      {describeTakedown(takedown)}
                    </p>
                    {takeDown && (
                      <p style={{ margin: '4px 0 0 24px', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                        Some relays may keep a copy. Your verifications and other relay events stay.
                      </p>
                    )}
                  </div>
                )}
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    className="btn btn-danger"
                    disabled={blocked}
                    onClick={() => onDeleteIdentity({ takeDownOnNostr })}
                    style={{ flex: 1 }}
                  >
                    {takeDownOnNostr ? 'Delete everywhere' : 'Remove from this phone'}
                  </button>
                  <button className="btn btn-secondary" onClick={closeCard} style={{ flex: 1 }}>Cancel</button>
                </div>
              </div>
            );
          })()
        )}
      </div>
      )}

      {/* About */}
      <div style={{ textAlign: 'center', marginTop: 32, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
        <div
          onClick={handleVersionTap}
          style={{ cursor: 'pointer', userSelect: 'none', padding: '4px 0' }}
        >
          MySignet v{__APP_VERSION__}{import.meta.env.DEV ? '-dev' : ''}
        </div>
        <div style={{ fontSize: '0.7rem', opacity: 0.7 }}>
          {__BUILD_TIME__.replace('T', ' ').slice(0, 16)} · {__GIT_SHA__}
        </div>
        <UpdateStatusLine webUpdateReady={webUpdateReady} onApplyWebUpdate={onApplyWebUpdate} />
        <div>Open source identity verification</div>
        {isNativeApp() && (
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: 4 }}>
            <ScannerDetails tone="muted" />
          </div>
        )}
      </div>
    </div>
  );
}
