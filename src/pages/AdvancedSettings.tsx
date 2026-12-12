import { useEffect, useRef, useState } from 'react';
import type { SignetIdentity, AppPreferences, RelayConfig } from '../types';
import { DEFAULT_BLOSSOM_URL } from '../lib/blossom';
import { defaultRelays, MAX_RELAYS } from '../lib/relay-service';
import { isValidRelayUrl } from '../lib/relay-url';
import { buildSignerSwitchInventory } from '../lib/device-wipe';
import { HeartwoodOperatorImport } from '../components/HeartwoodOperatorImport';
import { AwayApprovalList, type AwayApprovalListProps } from '../components/AwayApprovalList';
import { Icon } from '../components/Icon';
import { HandshakeSeamGapCard } from '../components/HandshakeSeamGapCard';
import type { OperatorImportOutcome } from '../hooks/useHeartwoodOperator';
import type { DeviceStatus } from '../lib/heartwood-mgmt-types';
import { describePushResult, type PolicyPushResult } from '../lib/policy-push';
import { shortDeviceLabel } from '../lib/heartwood-operator-import';
import { useRelayHealth } from '../hooks/useRelayHealth';
import { getRelayDeliveryStatus } from '../lib/relay-delivery-status';
import { FullAccessChoice } from '../components/FullAccessChoice';
import { HeartwoodFullAccessCard, type HeartwoodFullAccessCardProps, type OwnerChoiceKind } from '../components/HeartwoodFullAccessCard';
import { FULL_ACCESS_COPY, PAIRING_PROBLEM_COPY, type BundleRunResult, type OwnerStyle, type PairWords, type StatusStyle } from '../lib/heartwood-one-hold';

/** Operator-key + rules-push state bundle from App.tsx (C3, family-bunker §11.1.4/9). */
export interface HeartwoodOperatorSettingsProps {
  /** Public parts of the stored credential, or null when none. */
  credential: { deviceHex: string; relays: string[]; importedAt: number } | null;
  status: DeviceStatus | null;
  statusError: string | null;
  /** `null` = unverified (no/truncated status). */
  canPush: boolean | null;
  canVerdict: boolean | null;
  importLink: (text: string, pin?: string) => Promise<OperatorImportOutcome>;
  importPhrase: (words: string, deviceInput: string, relaysText: string) => Promise<OperatorImportOutcome>;
  forget: () => Promise<void>;
  push: {
    lastPushAt: number | null;
    lastResult: PolicyPushResult | null;
    pushing: boolean;
    /** The push is held while a full-access hold waits on the Heartwood. */
    waiting?: boolean;
    pushNow: () => void;
  };
  /** Pre-filled link text (from a QR scan routed here). */
  initialImportText?: string;
  /** Approve from my phone, per own app; absent hides the section. */
  awayApproval?: AwayApprovalListProps;
}

/** One-hold pairing state for Settings → Heartwood (absent unless the Heartwood lists the bundle method). */
export interface HeartwoodOwnerSettingsProps extends Omit<HeartwoodFullAccessCardProps, 'onOpenChoice'> {
  supported: boolean;
  words: PairWords | null;
  includeRealName: boolean;
  /** The real name is included only because older backups still sign with it (m12). */
  realNameForLegacyBackups?: boolean;
  /** The style on file, for re-running the hold (A8). */
  storedStyle: StatusStyle | undefined;
  /** Run ONE bundle; called from the choice screen's tap only. */
  run: (style: OwnerStyle) => Promise<BundleRunResult>;
}

interface Props {
  identity: SignetIdentity;
  preferences: AppPreferences;
  /** The user's relay set (multi-relay manager). */
  relays: RelayConfig[];
  /** Persist the full relay set. Keeps relayUrl=primary in sync upstream. */
  onSetRelays: (relays: RelayConfig[]) => void;
  /** Updates `AppPreferences.fallbackBunkerRelays` — dependant pair QRs. */
  onSetFallbackBunkerRelays?: (relays: string[]) => void;
  onConnectSigner?: (bunkerUri: string) => Promise<void>;
  onDisconnectSigner?: () => void;
  signingMode?: 'local' | 'bunker' | 'nip07' | 'paired-child';
  bunkerUri?: string;
  onNavigateBridge: () => void;
  onNavigateRoster?: () => void;
  onNavigateDeveloper?: () => void;
  /** Opens the "Migrate family to Heartwood" ceremony page. */
  onOpenMigration?: () => void;
  /**
   * Persist the default Blossom server URL — used by persona public-profile
   * picture/banner uploads (SlotProfileFields) and venue-entry photo
   * uploads (PhotoCapture). Empty string clears (disables uploads).
   */
  onSetDefaultBlossomUrl: (url: string) => Promise<void>;
  /**
   * Clear the user's saved Blossom URL so the resolver tracks
   * DEFAULT_BLOSSOM_URL again. Called by the "Restore to default" button.
   * Re-engages auto-update across future default rotations.
   */
  onResetDefaultBlossomUrl?: () => void;
  /**
   * Persist the user's consent to upload images to their chosen Blossom
   * server. Required (alongside a URL) before any upload proceeds.
   */
  onSetBlossomConsent: (consent: boolean) => Promise<void>;
  /** Show or hide My Keep in Settings. Absent where My Keep is not offered (a paired-child install). */
  onSetShowMyKeep?: (show: boolean) => void;
  /** This phone's Handshake Jigsaw edge distance in mm (calibration). */
  handshakeSeamGapMm?: number;
  /** Set (or, with `undefined`, clear) it. Absent: no Handshake card (paired child). */
  onSetHandshakeSeamGapMm?: (mm: number | undefined) => void;
  /** Heartwood operator key + rules push (absent on the paired-child surface). */
  heartwoodOperator?: HeartwoodOperatorSettingsProps;
  /** One-hold pairing status and actions (absent unless the Heartwood lists the bundle method). */
  heartwoodOwner?: HeartwoodOwnerSettingsProps;
  /** Operator keys for other Heartwoods holding some of your personas (bunker mode only). */
  otherHeartwoods?: OtherHeartwoodsProps;
  /** Open the choice screen straight away (the "approve again" banner lands here). */
  openOwnerChoice?: OwnerChoiceKind | null;
  /** The owner left the "approve this phone again" choice without holding: backups stop waiting for it. */
  onOwnerAgainDeclined?: () => void;
  onOwnerChoiceHandled?: () => void;
}

export interface OtherHeartwoodsProps {
  devices: Array<{ deviceHex: string; relays: string[] }>;
  importLink: (text: string, pin?: string) => Promise<import('../hooks/useHeartwoodOperator').OperatorImportOutcome>;
  importPhrase: (words: string, deviceInput: string, relaysText: string) => Promise<import('../hooks/useHeartwoodOperator').OperatorImportOutcome>;
  forget: (deviceHex: string) => Promise<void>;
}

function OtherHeartwoodsCard({ devices, importLink, importPhrase, forget }: OtherHeartwoodsProps) {
  const [adding, setAdding] = useState(false);
  return (
    <div className="card section">
      <div className="section-title">Other Heartwoods</div>
      <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 8 }}>
        A Heartwood that holds some of your personas, besides the one this phone is paired with. With its operator key here, apps you approve for those personas can sign with that Heartwood directly.
      </p>
      {devices.length === 0 && <p style={{ fontSize: '0.85rem', marginBottom: 8 }}>None added.</p>}
      {devices.map(d => (
        <div key={d.deviceHex} className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
          <span style={{ fontSize: '0.85rem' }}>
            Device <code>{shortDeviceLabel(d.deviceHex)}</code> · {d.relays.length} relay{d.relays.length === 1 ? '' : 's'}
          </span>
          <button className="btn btn-ghost btn-sm" onClick={() => { void forget(d.deviceHex); }}>Forget</button>
        </div>
      ))}
      {adding ? (
        <HeartwoodOperatorImport
          title="Add another Heartwood"
          intro="Paste that Heartwood's Manage from your phone link from Sapwood (Settings → Phone)."
          onImportLink={importLink}
          onImportPhrase={importPhrase}
          onImported={() => setAdding(false)}
        />
      ) : (
        <button className="btn btn-secondary" onClick={() => setAdding(true)} style={{ width: '100%' }}>Add another Heartwood</button>
      )}
    </div>
  );
}

/**
 * The last step before a signer takes over: names what leaves this device.
 * Both connect buttons go through it, since both end in the same clearing.
 */
function SignerSwitchConfirm({ identity, busy, confirmLabel, onConfirm, onCancel }: {
  identity: SignetIdentity; busy: boolean; confirmLabel: string; onConfirm: () => void; onCancel: () => void;
}) {
  const [saved, setSaved] = useState(false);
  const { cleared, kept, hasWords } = buildSignerSwitchInventory(identity);
  const text = { fontSize: '0.85rem', margin: '0 0 6px' } as const;
  const list = { fontSize: '0.85rem', margin: '0 0 12px', paddingLeft: 20 } as const;
  return (
    <div role="group" aria-label="Before you connect" style={{ marginTop: 12 }}>
      <p style={{ ...text, fontWeight: 600 }}>Connecting clears these from this device:</p>
      <ul style={list}>{cleared.map(item => <li key={item.id}>{item.label}</li>)}</ul>
      {kept.length > 0 && (
        <>
          <p style={{ ...text, fontWeight: 600 }}>These stay on this device:</p>
          <ul style={list}>{kept.map(item => <li key={item.id}>{item.label}</li>)}</ul>
        </>
      )}
      <p style={{ ...text, color: 'var(--text-secondary)', marginBottom: 12 }}>
        Your signer signs for you from then on. Anything it doesn't hold can't sign here until you restore
        {hasWords ? ' from your recovery words.' : ' from your saved key.'}
      </p>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem', marginBottom: 12 }}>
        <input type="checkbox" checked={saved} disabled={busy} onChange={e => setSaved(e.target.checked)} />
        {hasWords ? 'I have my recovery words written down' : 'I have my key saved somewhere else'}
      </label>
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn btn-primary" disabled={!saved || busy} onClick={onConfirm} style={{ flex: 1 }}>{confirmLabel}</button>
        <button className="btn btn-secondary" disabled={busy} onClick={onCancel} style={{ flex: 1 }}>Cancel</button>
      </div>
    </div>
  );
}

const OWNER_SILENT_MESSAGE = "Full access couldn't be confirmed. Check the Full access line on this page, then try again if it's off.";

export function AdvancedSettings({ identity, preferences, relays, onSetRelays, onSetFallbackBunkerRelays, onConnectSigner, onDisconnectSigner, signingMode, bunkerUri, onNavigateBridge, onNavigateRoster, onNavigateDeveloper, onOpenMigration, onSetDefaultBlossomUrl, onResetDefaultBlossomUrl, onSetBlossomConsent, onSetShowMyKeep, handshakeSeamGapMm, onSetHandshakeSeamGapMm, heartwoodOperator, heartwoodOwner, otherHeartwoods, openOwnerChoice, onOwnerAgainDeclined, onOwnerChoiceHandled }: Props) {
  const [ownerChoice, setOwnerChoice] = useState<OwnerChoiceKind | null>(null);
  useEffect(() => {
    if (!openOwnerChoice) return;
    // The choice screen needs the five words (m8). If they are not there yet
    // (a reconnect), drop the request rather than leave it to open on its own later.
    if (heartwoodOwner?.words) setOwnerChoice(openOwnerChoice);
    onOwnerChoiceHandled?.();
  }, [openOwnerChoice, heartwoodOwner, onOwnerChoiceHandled]);
  // ...and close it if the words go away while it is open (a lock, or a
  // reconnect that finished) - but never while a bundle is waiting on the
  // Heartwood: the card is still up there, and closing the screen would hide
  // the answer. The last props are kept so the screen can stay up through a
  // reconnect, and it closes once the bundle settles if they have not come back.
  const ownerWordsReady = !!heartwoodOwner?.words;
  const [ownerRunning, setOwnerRunning] = useState(false);
  // The last hold's outcome, shown in the full-access card once the choice screen is gone.
  const [ownerOutcome, setOwnerOutcome] = useState<{ text: string; problem: boolean } | null>(null);
  const lastOwnerRef = useRef<HeartwoodOwnerSettingsProps | null>(null);
  if (heartwoodOwner?.words) lastOwnerRef.current = heartwoodOwner;
  useEffect(() => {
    if (!ownerWordsReady && !ownerRunning) setOwnerChoice(null);
  }, [ownerWordsReady, ownerRunning]);
  const [confirmForgetOperator, setConfirmForgetOperator] = useState(false);
  const [forgettingOperator, setForgettingOperator] = useState(false);
  const relayList: RelayConfig[] = relays.length > 0 ? relays : defaultRelays();
  const [relayDraft, setRelayDraft] = useState('');
  const relayDraftValid = isValidRelayUrl(relayDraft.trim());
  const relayAtCap = relayList.length >= MAX_RELAYS;
  const relayDup = relayList.some(r => r.url === relayDraft.trim());
  const writeCount = relayList.filter(r => r.enabled && r.write).length;
  const relayHealth = useRelayHealth(relayList);

  function updateRelay(url: string, patch: Partial<RelayConfig>) {
    onSetRelays(relayList.map(r => (r.url === url ? { ...r, ...patch } : r)));
  }
  function removeRelay(url: string) {
    onSetRelays(relayList.filter(r => r.url !== url));
  }
  function moveRelay(index: number, offset: -1 | 1) {
    const next = index + offset;
    if (next < 0 || next >= relayList.length) return;
    const reordered = [...relayList];
    [reordered[index], reordered[next]] = [reordered[next], reordered[index]];
    onSetRelays(reordered);
  }
  function addRelay() {
    const url = relayDraft.trim();
    if (!isValidRelayUrl(url) || relayList.some(r => r.url === url) || relayList.length >= MAX_RELAYS) return;
    onSetRelays([...relayList, { url, enabled: true, read: true, write: true }]);
    setRelayDraft('');
  }
  // Blossom — fall-through resolver mirrors the relay block above. Absent
  // `defaultBlossomUrl` (the post-migration state for users who haven't
  // customised) means "track DEFAULT_BLOSSOM_URL across future rotations."
  // A literal string (including '') counts as Custom — empty string is the
  // user's deliberate-clear escape hatch (disables uploads).
  const effectiveBlossomDefault = DEFAULT_BLOSSOM_URL;
  const isCustomBlossom = typeof preferences.defaultBlossomUrl === 'string';
  const blossomUrlEffective = preferences.defaultBlossomUrl ?? effectiveBlossomDefault;
  const [editingBlossom, setEditingBlossom] = useState(false);
  const [blossomDraft, setBlossomDraft] = useState('');
  const [showBunkerInput, setShowBunkerInput] = useState(false);
  const [bunkerDraft, setBunkerDraft] = useState('');
  const [bunkerConnecting, setBunkerConnecting] = useState(false);
  const [bunkerError, setBunkerError] = useState('');
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  // Phone-pairing flow shares the same `onConnectSigner` plumbing as
  // the Heartwood "Connect signer" section below, but keeps its own
  // input state so the two sections can be open simultaneously without
  // their drafts colliding.
  const [phoneDraft, setPhoneDraft] = useState('');
  const [phoneConnecting, setPhoneConnecting] = useState(false);
  const [phoneError, setPhoneError] = useState('');
  /** Which connect button is waiting on its confirm step. */
  const [confirmSigner, setConfirmSigner] = useState<'phone' | 'signer' | null>(null);
  const fallbackRelays = preferences.fallbackBunkerRelays ?? [];
  const [fallbackDraft, setFallbackDraft] = useState('');
  const fallbackDraftValid = isValidRelayUrl(fallbackDraft.trim());
  const fallbackAtCap = fallbackRelays.length >= 4;

  // URL scheme rule for Blossom (https everywhere, http only for localhost
  // / 127.0.0.1). Blossom is HTTP rather than WS so the shared
  // `isValidRelayUrl` helper doesn't fit. Empty clears the setting (Option
  // A: deliberate-blank disables uploads).
  function isValidBlossomUrl(url: string): boolean {
    if (url === '') return true;
    return /^https:\/\//i.test(url) || /^http:\/\/(localhost|127\.0\.0\.1)([:\/]|$)/i.test(url);
  }

  function isValidBunkerUri(uri: string): boolean {
    // Accept either an unencoded `relay=wss://…` (the canonical form
    // Heartwood emits) or a URL-encoded `relay=wss%3A%2F%2F…` (the form
    // emitted by `buildPhoneBunkerUrl` on the phone side, since
    // `encodeURIComponent` is the standard way to build query params).
    // `parseBunkerInput` from nostr-tools decodes both via URLSearchParams,
    // so both reach the connect handshake fine — the difference is purely
    // at the paste-time validator.
    return /^bunker:\/\/[0-9a-f]{64}\?.*relay=(wss:\/\/|wss%3a%2f%2f)/i.test(uri.trim());
  }

  function truncateBunkerUri(uri: string): string {
    if (uri.length <= 30) return uri;
    return `${uri.slice(0, 18)}...${uri.slice(-10)}`;
  }

  // One-hold pairing (A10, A8, A11): the full-screen choice replaces the page.
  const ownerForChoice = heartwoodOwner?.words ? heartwoodOwner : (ownerRunning ? lastOwnerRef.current : null);
  if (ownerChoice && ownerForChoice?.words) {
    const owner = ownerForChoice;
    const again = ownerChoice === 'again';
    return (
      <FullAccessChoice
        words={owner.words!}
        label={owner.label}
        includeRealName={owner.includeRealName}
        realNameForLegacyBackups={owner.realNameForLegacyBackups}
        initialStyle={ownerChoice === 'again' && owner.storedStyle && owner.storedStyle !== 'custom' ? owner.storedStyle : 'everyday'}
        onRun={async (style) => {
          setOwnerRunning(true);
          let out: BundleRunResult;
          try { out = await owner.run(style); } finally { setOwnerRunning(false); }
          // A8: a pairing the Heartwood now refuses has to be made again.
          if (again && !out.ok && out.failure.code === 'strict') {
            out = { ok: false, failure: { ...out.failure, message: `${FULL_ACCESS_COPY.pairAgain}. ${PAIRING_PROBLEM_COPY.strict}` } };
          }
          // The outcome is kept in the Settings card, and the overlay shows the same
          // failure, so a no-answer line must not send the reader to Settings.
          if (!out.ok && out.failure.code === 'no-answer') {
            out = { ok: false, failure: { ...out.failure, message: FULL_ACCESS_COPY.noAnswerSettings } };
          }
          setOwnerOutcome(out.ok
            ? { text: FULL_ACCESS_COPY.approvedOutcome, problem: false }
            : { text: out.failure.message || OWNER_SILENT_MESSAGE, problem: true });
          return out;
        }}
        onApproved={() => setOwnerChoice(null)}
        onSeparately={() => {
          // A8: an explicit "Not now" answers the re-approve prompt, so the waiting backups
          // are released.
          if (again) onOwnerAgainDeclined?.();
          setOwnerChoice(null);
        }}
        // "Close" after a pairing problem is not an answer: the prompt, the style on file
        // and the backups' wait all stay until the owner holds again or says "Not now".
        onClose={() => setOwnerChoice(null)}
        separatelyLabel="Not now"
        continueLabel="Close"
        silentMessage={OWNER_SILENT_MESSAGE}
      />
    );
  }

  return (
    <div className="fade-in" role="main">
      {/* Identity Bridge */}
      <div className="card section">
        <div className="section-title">Identity Bridge</div>
        <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 8 }}>
          Link your real and anonymous identities with a ring signature proof.
        </p>
        <button className="btn btn-secondary" onClick={onNavigateBridge}>
          Open Identity Bridge
        </button>
      </div>

      {/* Handshake calibration — a per-handset measurement, so it lives with the other advanced knobs. */}
      {onSetHandshakeSeamGapMm && <HandshakeSeamGapCard mm={handshakeSeamGapMm} onSet={onSetHandshakeSeamGapMm} />}

      {/* Developer diagnostics */}
      {onNavigateDeveloper && (
        <div className="card section">
          <div className="section-title">Developer</div>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 8 }}>
            Inspect inbound Sign-in-with-Signet requests. Useful when integrating a consumer.
          </p>
          <button className="btn btn-secondary" onClick={onNavigateDeveloper}>
            Auth request log
          </button>
        </div>
      )}

      {/* Authorised Roster */}
      {onNavigateRoster && (
        <div className="card section">
          <div className="section-title">Authorised Roster</div>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 8 }}>
            Publish a signed list of authorised pubkeys with roles. External apps can subscribe for staff authorisation.
          </p>
          <button className="btn btn-secondary" onClick={onNavigateRoster}>
            Manage Roster
          </button>
        </div>
      )}

      {/* Relays — multi-relay manager (2026-06-10). Publishes fan out to every
          enabled+write relay; reads merge across enabled+read relays. */}
      <div className="card section">
        <div className="section-title">Relays</div>
        <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 12 }}>
          The app publishes to every enabled relay with write on, and reads from every enabled relay with read on. The first enabled write relay is your primary (used for pairing codes and remote signing). A sign-in started by another app replies on the relay that app requested. Private backups use only relays with write on.
        </p>
        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 8 }}>
          Move relays up or down to choose your preferred primary. Changes are saved automatically. App connection shows a socket currently in use; a reachability check is a separate snapshot. A reachable relay can still reject publishing.
        </p>
        <button type="button" className="btn btn-ghost btn-sm" onClick={relayHealth.check} style={{ width: 'auto', marginBottom: 12 }}>Check relays</button>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 12 }}>
          {relayList.map((r, idx) => {
            const isPrimary = idx === relayList.findIndex(x => x.enabled && x.write);
            const isLastWrite = r.enabled && r.write && writeCount === 1;
            const health = relayHealth.health[r.url];
            const connection = relayHealth.connections[r.url];
            const delivery = getRelayDeliveryStatus(r.url);
            return (
              <div key={r.url} role="group" aria-label={`Relay ${r.url}`} style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '10px 12px', minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ flex: 1, fontSize: '0.82rem', fontFamily: 'var(--font-mono)', wordBreak: 'break-all' }}>
                    {r.url.replace(/^wss:\/\//, '')}
                    {isPrimary && <span style={{ marginLeft: 6, fontSize: '0.65rem', color: 'var(--accent)', fontWeight: 600 }}>PREFERRED PRIMARY</span>}
                  </span>
                  <button
                    onClick={() => removeRelay(r.url)}
                    aria-label={`Delete ${r.url}`}
                    title={isLastWrite ? 'Cannot delete your only write relay' : `Delete ${r.url}`}
                    disabled={isLastWrite}
                    style={{ background: 'none', border: 'none', cursor: isLastWrite ? 'not-allowed' : 'pointer', color: isLastWrite ? 'var(--text-muted)' : 'var(--danger)', padding: '2px 6px', flexShrink: 0 }}
                  >
                    <Icon name="x" size={14} />
                  </button>
                </div>
                <div role="status" style={{ fontSize: '0.8rem', marginTop: 8, color: r.enabled && connection === 'connected' ? 'var(--success)' : 'var(--text-muted)' }}>
                  App connection: {!r.enabled ? 'Disabled' : !connection ? 'Not in use' : ({ connected: 'Connected', connecting: 'Connecting…', disconnected: 'Disconnected', error: 'Connection failed' })[connection]}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 8 }}>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Order {idx + 1}</span>
                  <button type="button" className="btn btn-ghost btn-sm" style={{ width: 'auto' }} disabled={idx === 0} aria-label={`Move ${r.url} up`} onClick={() => moveRelay(idx, -1)}>Move up</button>
                  <button type="button" className="btn btn-ghost btn-sm" style={{ width: 'auto' }} disabled={idx === relayList.length - 1} aria-label={`Move ${r.url} down`} onClick={() => moveRelay(idx, 1)}>Move down</button>
                </div>
                <div role="status" style={{ fontSize: '0.8rem', marginTop: 8, color: !r.enabled || !health || health === 'checking' ? 'var(--text-muted)' : health.status === 'reachable' ? 'var(--success)' : 'var(--warning)' }}>
                  Reachability: {' '}
                  {!r.enabled ? 'Disabled' : !health ? 'Not checked' : health === 'checking' ? 'Checking…' : <>
                    {health.status === 'reachable' ? 'Reachable' : health.status === 'restricted' ? 'Connected · read check failed' : 'Unavailable'}
                    {' · '}{health.latencyMs} ms
                    <div style={{ color: 'var(--text-secondary)', marginTop: 4 }}>{health.detail}</div>
                    <div style={{ color: 'var(--text-muted)', marginTop: 4 }}>Checked {new Date(health.checkedAt).toLocaleTimeString()}</div>
                  </>}
                </div>
                {delivery && <div style={{ fontSize: '0.8rem', marginTop: 8, color: delivery.ok ? 'var(--success)' : 'var(--warning)' }}>
                  Last delivery: {delivery.ok ? 'accepted' : 'failed'} · {new Date(delivery.checkedAt).toLocaleTimeString()}
                  <div style={{ color: 'var(--text-secondary)' }}>{delivery.reason}</div>
                </div>}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginTop: 8 }}>
                  <label
                    title={isLastWrite ? 'Cannot disable your only write relay' : undefined}
                    style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', cursor: isLastWrite ? 'not-allowed' : 'pointer' }}
                  >
                    <input type="checkbox" checked={r.enabled} disabled={isLastWrite} onChange={e => updateRelay(r.url, { enabled: e.target.checked })} />
                    Enabled
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', cursor: r.enabled ? 'pointer' : 'not-allowed', opacity: r.enabled ? 1 : 0.5 }}>
                    <input
                      type="checkbox"
                      checked={!r.write}
                      disabled={!r.enabled || isLastWrite}
                      onChange={e => updateRelay(r.url, { write: !e.target.checked, read: true })}
                    />
                    Read-only
                  </label>
                </div>
              </div>
            );
          })}
        </div>

        {!relayAtCap ? (
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="input"
              value={relayDraft}
              onChange={e => setRelayDraft(e.target.value)}
              placeholder="wss://relay.example.com"
              style={{ flex: 1 }}
            />
            <button
              className="btn btn-secondary"
              disabled={!relayDraftValid || relayDup}
              onClick={addRelay}
              style={{ flexShrink: 0, width: 'auto', padding: '4px 12px' }}
            >
              Add
            </button>
          </div>
        ) : (
          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0 }}>Maximum of {MAX_RELAYS} relays.</p>
        )}

        <button
          className="btn btn-ghost"
          onClick={() => onSetRelays(defaultRelays())}
          style={{ marginTop: 10, width: 'auto', padding: '4px 12px', fontSize: '0.8rem' }}
        >
          Restore defaults
        </button>
      </div>

      {onSetShowMyKeep && (
        <div className="card section">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 4 }}>
            <div className="section-title" style={{ marginBottom: 0 }}>Show My Keep</div>
            <button
              role="switch"
              aria-checked={preferences.showMyKeep === true}
              aria-label="Show My Keep"
              onClick={() => onSetShowMyKeep(preferences.showMyKeep !== true)}
              style={{
                width: 48, height: 28, borderRadius: 14, border: 'none', cursor: 'pointer', position: 'relative', flexShrink: 0,
                background: preferences.showMyKeep === true ? 'var(--accent)' : 'var(--border)', transition: 'background 0.2s',
              }}
            >
              <span
                style={{
                  position: 'absolute', top: 3, left: preferences.showMyKeep === true ? 23 : 3, width: 22, height: 22,
                  borderRadius: '50%', background: 'var(--bg-card)', transition: 'left 0.2s', display: 'block',
                }}
              />
            </button>
          </div>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 0 }}>
            Adds My Keep to Settings, to see and manage the Keep you have set up at home.
          </p>
        </div>
      )}

      {/* Image hosting (Blossom). Persona profile picture/banner uploads
          and venue-entry photo uploads both go through the configured
          server here. Mirrors the Relay block above — fall-through default
          + Custom/Default badge + "Restore to default" affordance so users
          who haven't customised stay tracking future rotations. */}
      <div className="card section">
        <div className="section-title">
          Image hosting (Blossom){' '}
          <span style={{ fontSize: '0.7rem', fontWeight: 500, color: isCustomBlossom ? 'var(--warning)' : 'var(--text-secondary)', marginLeft: 8 }}>
            {isCustomBlossom ? 'Custom' : 'Default'}
          </span>
        </div>
        <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 8 }}>
          Blossom servers host pictures you upload — your persona's public profile picture / banner, your in-app avatar, and your venue-entry photo.
        </p>
        {!editingBlossom ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ flex: 1, fontSize: '0.85rem', fontFamily: 'var(--font-mono)', wordBreak: 'break-all' }}>
                {blossomUrlEffective === '' ? '(uploads disabled)' : blossomUrlEffective}
              </span>
              <button className="btn btn-secondary" onClick={() => { setBlossomDraft(blossomUrlEffective); setEditingBlossom(true); }} style={{ flexShrink: 0, width: 'auto', padding: '4px 12px' }}>
                Edit
              </button>
            </div>
            {isCustomBlossom && (
              <div style={{ marginTop: 10, padding: '8px 10px', borderRadius: 6, background: 'var(--warning-light)', border: '1px solid var(--warning)' }}>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.4 }}>
                  You're on a custom Blossom server. If we update the recommended default later, this won't change automatically — you'd stay on <span style={{ fontFamily: 'var(--font-mono)' }}>{blossomUrlEffective === '' ? '(uploads disabled)' : blossomUrlEffective.replace(/^https?:\/\//, '')}</span>.
                </p>
                {onResetDefaultBlossomUrl && (
                  <button
                    className="btn btn-ghost"
                    onClick={() => onResetDefaultBlossomUrl()}
                    style={{ marginTop: 8, width: 'auto', padding: '4px 12px', fontSize: '0.8rem' }}
                  >
                    Restore to default ({effectiveBlossomDefault.replace(/^https?:\/\//, '')})
                  </button>
                )}
              </div>
            )}
          </>
        ) : (
          <div>
            <input
              className="input"
              value={blossomDraft}
              onChange={e => setBlossomDraft(e.target.value)}
              placeholder="https://blossom.example.com"
              autoFocus
            />
            <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', margin: '6px 2px 0', lineHeight: 1.4 }}>
              Saving a custom server disables auto-update — future default changes won't reach you until you Restore to default. Leave blank to disable uploads.
            </p>
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <button className="btn btn-primary" onClick={async () => {
                const url = blossomDraft.trim();
                if (!isValidBlossomUrl(url)) return;
                await onSetDefaultBlossomUrl(url);
                setEditingBlossom(false);
              }} disabled={!isValidBlossomUrl(blossomDraft.trim())} style={{ flex: 1 }}>
                Save
              </button>
              <button className="btn btn-ghost" onClick={() => setEditingBlossom(false)} style={{ flex: 1 }}>
                Cancel
              </button>
            </div>
          </div>
        )}
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, fontSize: '0.85rem', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={preferences.blossomConsent === true}
            onChange={async e => { await onSetBlossomConsent(e.target.checked); }}
          />
          <span>Allow uploading images to my chosen Blossom server</span>
        </label>
      </div>

      {/* Fallback relays for dependant pairing */}
      {onSetFallbackBunkerRelays && (
        <div className="card section">
          <div className="section-title">Pairing fallback relays</div>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 8 }}>
            Baked into pair QRs alongside your primary relay. If a child's network blocks the main one, their device tries these next.
          </p>
          {fallbackRelays.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
              {fallbackRelays.map((r) => (
                <div key={r} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ flex: 1, fontSize: '0.85rem', fontFamily: 'var(--font-mono)', wordBreak: 'break-all' }}>{r}</span>
                  <button
                    className="btn btn-ghost"
                    onClick={() => onSetFallbackBunkerRelays(fallbackRelays.filter(x => x !== r))}
                    style={{ flexShrink: 0, width: 'auto', padding: '4px 12px', color: 'var(--danger)' }}
                    aria-label={`Remove ${r}`}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
          {!fallbackAtCap ? (
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="input"
                value={fallbackDraft}
                onChange={e => setFallbackDraft(e.target.value)}
                placeholder="wss://fallback.example.com"
                style={{ flex: 1 }}
              />
              <button
                className="btn btn-secondary"
                disabled={!fallbackDraftValid || fallbackRelays.includes(fallbackDraft.trim())}
                onClick={() => {
                  const url = fallbackDraft.trim();
                  if (!isValidRelayUrl(url)) return;
                  if (fallbackRelays.includes(url)) return;
                  onSetFallbackBunkerRelays([...fallbackRelays, url]);
                  setFallbackDraft('');
                }}
                style={{ flexShrink: 0, width: 'auto', padding: '4px 12px' }}
              >
                Add
              </button>
            </div>
          ) : (
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0 }}>
              Maximum of 4 fallback relays.
            </p>
          )}
        </div>
      )}

      {/* Pair my phone — recommended path while phone-as-bunker is the
          gold standard (Heartwood is paused pending a NIP discussion on
          persona derivation). The UX wraps the same `onConnectSigner`
          handler that the Heartwood section below uses, so both surfaces
          flow through the App.tsx backup-gate + mnemonic-strip path. */}
      {(signingMode === 'local' || signingMode === undefined) && onConnectSigner && (
        <div className="card section">
          <div className="section-title">Pair my phone</div>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 8 }}>
            Recommended. Make your phone the signer for this desktop. Each sign
            request still pops on your phone for approval.
          </p>
          <ol style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', margin: '0 0 12px 0', paddingLeft: 20 }}>
            <li>On your phone, open Settings → Security → turn <strong>the Bunker</strong> on.</li>
            <li>Copy or scan the Bunker URL shown there.</li>
            <li>Paste it below and tap <strong>Pair</strong>.</li>
          </ol>
          {!identity.backedUp ? (
            <p style={{ fontSize: '0.85rem', color: 'var(--danger)', margin: 0 }}>
              Back up your recovery words first (Settings → Security → Backup Words).
              Pairing clears MySignet's stored copy of your recovery phrase.
            </p>
          ) : (
            <>
              <input
                className="input"
                value={phoneDraft}
                onChange={e => { setPhoneDraft(e.target.value); setPhoneError(''); }}
                placeholder="bunker://..."
                disabled={phoneConnecting || confirmSigner === 'phone'}
              />
              {confirmSigner === 'phone' ? (
                <SignerSwitchConfirm
                  identity={identity}
                  busy={phoneConnecting}
                  confirmLabel={phoneConnecting ? 'Pairing...' : 'Clear and pair'}
                  onCancel={() => setConfirmSigner(null)}
                  onConfirm={async () => {
                    setPhoneConnecting(true);
                    setPhoneError('');
                    try {
                      await onConnectSigner(phoneDraft.trim());
                      setPhoneDraft('');
                    } catch (err) {
                      setPhoneError(err instanceof Error ? err.message : 'Pairing failed');
                    } finally {
                      setPhoneConnecting(false);
                      setConfirmSigner(null);
                    }
                  }}
                />
              ) : (
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <button
                  className="btn btn-primary"
                  disabled={!isValidBunkerUri(phoneDraft)}
                  onClick={() => { setPhoneError(''); setConfirmSigner('phone'); }}
                  style={{ flex: 1 }}
                >
                  Pair
                </button>
              </div>
              )}
              {phoneError && (
                <p style={{ fontSize: '0.85rem', color: 'var(--danger)', marginTop: 8 }}>
                  {phoneError}
                </p>
              )}
            </>
          )}
        </div>
      )}

      {/* Migrate family to Heartwood — family-bunker migration ceremony
          (§11.1.3). Two entry states: pre-migration (local signing), gated
          behind the same backup requirement as "Pair my phone" above since
          it also strips local key material once verified; and
          post-partial-migration (bunker mode) as a "finish the family"
          re-entry — any dependant not yet moved onto the Heartwood signer
          can still be enrolled from here. */}
      {(signingMode === 'local' || signingMode === undefined || signingMode === 'bunker') && onOpenMigration && (
        <div className="card section">
          <div className="section-title">Migrate family to Heartwood</div>
          {signingMode === 'bunker' ? (
            <>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 8 }}>
                Finish enrolling any family members still signing locally onto your Heartwood signer.
              </p>
              <button className="btn btn-secondary" onClick={onOpenMigration}>
                Continue migration
              </button>
            </>
          ) : !identity.backedUp ? (
            <p style={{ fontSize: '0.85rem', color: 'var(--danger)', margin: 0 }}>
              Back up your recovery words first (Settings → Security → Backup Words).
              Migration removes local key material from this device.
            </p>
          ) : (
            <>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 8 }}>
                Move your identity and your family's identities onto a Heartwood signer, all at once.
              </p>
              <button className="btn btn-secondary" onClick={onOpenMigration}>
                Start migration
              </button>
            </>
          )}
        </div>
      )}

      {/* Heartwood operator key — C3 policy push + C4 verdicts over the
          kind-24134 operator channel (family-bunker §11.1.4/9). Shown once
          the family signs on a Heartwood (or whenever a key is on file). */}
      {heartwoodOperator && (signingMode === 'bunker' || heartwoodOperator.credential || heartwoodOperator.initialImportText) && (
        heartwoodOperator.credential ? (
          <div className="card section">
            <div className="section-title">Heartwood operator key</div>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 8, lineHeight: 1.5 }}>
              Manages device <code>{shortDeviceLabel(heartwoodOperator.credential.deviceHex)}</code> over {heartwoodOperator.credential.relays.length}{' '}
              relay{heartwoodOperator.credential.relays.length === 1 ? '' : 's'}. Family rules push automatically when they change; family asks can be answered from the Bunker tab.
            </p>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: 8, lineHeight: 1.6 }}>
              <div>
                Device: {heartwoodOperator.status
                  ? `${heartwoodOperator.status.version ? `firmware ${heartwoodOperator.status.version} · ` : ''}${
                    heartwoodOperator.canPush === true ? 'rules push supported' : heartwoodOperator.canPush === false ? 'rules push NOT supported — update firmware' : 'rules push unverified'
                  } · ${
                    heartwoodOperator.canVerdict === true ? 'verdicts supported' : heartwoodOperator.canVerdict === false ? 'verdicts NOT supported' : 'verdicts unverified'
                  }`
                  : heartwoodOperator.statusError
                    ? `unreachable (${heartwoodOperator.statusError.slice(0, 80)})`
                    : 'checking…'}
              </div>
              <div>
                Last push: {heartwoodOperator.push.pushing
                  ? 'in progress…'
                  : heartwoodOperator.push.lastPushAt && heartwoodOperator.push.lastResult
                    ? `${new Date(heartwoodOperator.push.lastPushAt).toLocaleTimeString()} — ${describePushResult(heartwoodOperator.push.lastResult)}`
                    : 'not yet this session'}
              </div>
              {heartwoodOperator.push.lastResult?.errors.map((e, i) => (
                <div key={i} style={{ color: 'var(--danger)' }}>{e.slice(0, 160)}</div>
              ))}
              {heartwoodOperator.push.lastResult?.warnings.map((w, i) => (
                <div key={`w${i}`} style={{ color: 'var(--warning)' }}>{w.slice(0, 160)}</div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                className="btn btn-secondary"
                disabled={heartwoodOperator.push.pushing || heartwoodOperator.push.waiting === true}
                onClick={() => heartwoodOperator.push.pushNow()}
                style={{ flex: 1 }}
              >
                {heartwoodOperator.push.pushing ? 'Pushing…' : heartwoodOperator.push.waiting ? 'Waiting for your Heartwood…' : 'Push rules now'}
              </button>
              {!confirmForgetOperator ? (
                <button className="btn btn-ghost" onClick={() => setConfirmForgetOperator(true)} style={{ flex: 1 }}>
                  Forget
                </button>
              ) : null}
            </div>
            {confirmForgetOperator && (
              <div style={{ marginTop: 8 }}>
                <p style={{ fontSize: '0.85rem', color: 'var(--danger)', marginBottom: 8 }}>
                  This phone will stop pushing family rules and answering family asks. Re-import the link from Sapwood to restore it.
                </p>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn btn-danger" disabled={forgettingOperator} onClick={async () => {
                    setForgettingOperator(true);
                    try { await heartwoodOperator.forget(); } finally { setForgettingOperator(false); setConfirmForgetOperator(false); }
                  }} style={{ flex: 1 }}>
                    {forgettingOperator ? 'Forgetting…' : 'Forget key'}
                  </button>
                  <button className="btn btn-secondary" onClick={() => setConfirmForgetOperator(false)} style={{ flex: 1 }}>
                    Cancel
                  </button>
                </div>
              </div>
            )}
            {heartwoodOperator.awayApproval && <AwayApprovalList {...heartwoodOperator.awayApproval} />}
          </div>
        ) : (
          <HeartwoodOperatorImport
            key={heartwoodOperator.initialImportText ?? ''}
            title="Heartwood operator key"
            intro="Paste the Manage from your phone link from Sapwood (Settings → Phone). Lets this phone answer family asks and push the family rules to the device."
            onImportLink={heartwoodOperator.importLink}
            onImportPhrase={heartwoodOperator.importPhrase}
            initialText={heartwoodOperator.initialImportText}
          />
        )
      )}
      {otherHeartwoods && signingMode === 'bunker' && <OtherHeartwoodsCard {...otherHeartwoods} />}

      {/* Remote Signer */}
      <div className="card section">
        <div className="section-title">Remote Signer</div>
        {signingMode === 'nip07' ? (
          <>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 8 }}>
              Signing via browser extension (NIP-07).
            </p>
            {!confirmDisconnect ? (
              <button className="btn btn-secondary" onClick={() => setConfirmDisconnect(true)} style={{ marginTop: 8 }}>
                Disconnect extension
              </button>
            ) : (
              <div style={{ marginTop: 8 }}>
                <p style={{ fontSize: '0.85rem', color: 'var(--danger)', marginBottom: 8 }}>
                  This will disconnect your browser extension. You will need to restore your identity to sign locally again.
                </p>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn btn-danger" onClick={() => {
                    setConfirmDisconnect(false);
                    onDisconnectSigner?.();
                  }} style={{ flex: 1 }}>
                    Disconnect
                  </button>
                  <button className="btn btn-secondary" onClick={() => setConfirmDisconnect(false)} style={{ flex: 1 }}>
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </>
        ) : signingMode === 'bunker' ? (
          <>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 8 }}>
              Connected to Heartwood signer.
            </p>
            {heartwoodOwner?.supported && (
              <HeartwoodFullAccessCard
                status={heartwoodOwner.status}
                checking={heartwoodOwner.checking}
                everHadFullAccess={heartwoodOwner.everHadFullAccess}
                label={heartwoodOwner.label}
                hasOperatorKey={heartwoodOwner.hasOperatorKey}
                canNarrow={heartwoodOwner.canNarrow}
                narrow={heartwoodOwner.narrow}
                turnOff={heartwoodOwner.turnOff}
                onOpenChoice={kind => { setOwnerOutcome(null); setOwnerChoice(kind); }}
                offerIncludesRealName={heartwoodOwner.includeRealName}
                outcome={ownerOutcome?.text ?? null}
                outcomeIsProblem={ownerOutcome?.problem ?? false}
                onOutcomeClear={() => setOwnerOutcome(null)}
              />
            )}
            {bunkerUri && (
              <span style={{ fontSize: '0.8rem', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', wordBreak: 'break-all' }}>
                {truncateBunkerUri(bunkerUri)}
              </span>
            )}
            {!confirmDisconnect ? (
              <button className="btn btn-secondary" onClick={() => setConfirmDisconnect(true)} style={{ marginTop: 8 }}>
                Disconnect signer
              </button>
            ) : (
              <div style={{ marginTop: 8 }}>
                <p style={{ fontSize: '0.85rem', color: 'var(--danger)', marginBottom: 8 }}>
                  This will disconnect your Heartwood device. You'll need to restore your identity from your recovery phrase to sign locally again.
                </p>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn btn-danger" onClick={() => {
                    setConfirmDisconnect(false);
                    onDisconnectSigner?.();
                  }} style={{ flex: 1 }}>
                    Disconnect
                  </button>
                  <button className="btn btn-secondary" onClick={() => setConfirmDisconnect(false)} style={{ flex: 1 }}>
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 8 }}>
              Advanced. Connect a Heartwood device or other NIP-46 signer with a
              <code style={{ margin: '0 4px' }}>bunker://</code>
              URI. For pairing your phone, use the section above.
            </p>
            {!showBunkerInput ? (
              <button className="btn btn-secondary" onClick={() => {
                if (!identity.backedUp) {
                  setBunkerError('Back up your recovery phrase before connecting a signer. Once connected, MySignet clears its stored copy of your recovery phrase.');
                  return;
                }
                setBunkerError('');
                setShowBunkerInput(true);
              }}>
                Connect signer
              </button>
            ) : (
              <div>
                <input
                  className="input"
                  value={bunkerDraft}
                  onChange={e => { setBunkerDraft(e.target.value); setBunkerError(''); }}
                  placeholder="bunker://..."
                  autoFocus
                  disabled={bunkerConnecting || confirmSigner === 'signer'}
                />
                {confirmSigner === 'signer' ? (
                  <SignerSwitchConfirm
                    identity={identity}
                    busy={bunkerConnecting}
                    confirmLabel={bunkerConnecting ? 'Connecting...' : 'Clear and connect'}
                    onCancel={() => setConfirmSigner(null)}
                    onConfirm={async () => {
                      setBunkerConnecting(true);
                      setBunkerError('');
                      try {
                        await onConnectSigner?.(bunkerDraft.trim());
                        setShowBunkerInput(false);
                        setBunkerDraft('');
                      } catch (err) {
                        setBunkerError(err instanceof Error ? err.message : 'Connection failed');
                      } finally {
                        setBunkerConnecting(false);
                        setConfirmSigner(null);
                      }
                    }}
                  />
                ) : (
                <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                  <button
                    className="btn btn-primary"
                    disabled={!isValidBunkerUri(bunkerDraft)}
                    onClick={() => { setBunkerError(''); setConfirmSigner('signer'); }}
                    style={{ flex: 1 }}
                  >
                    Connect
                  </button>
                  <button className="btn btn-ghost" onClick={() => { setShowBunkerInput(false); setBunkerDraft(''); setBunkerError(''); }} style={{ flex: 1 }}>
                    Cancel
                  </button>
                </div>
                )}
              </div>
            )}
            {bunkerError && (
              <p style={{ fontSize: '0.85rem', color: 'var(--danger)', marginTop: 8 }}>
                {bunkerError}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
