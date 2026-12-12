import { useSecureScreen } from '../hooks/useSecureScreen';
import { PRODUCTION_RELAY_URL } from '../lib/relay-defaults';
import { useState, useEffect, useRef, type ReactNode } from 'react';
import { validateMnemonic, decodeNsec, getPublicKey, bytesToHex } from '../lib/signet';
import { fetchRestoreProfile, type RestoredProfile } from '../lib/profile-restore';
import { fetchExistingProfile, buildMatchSeed, type ExistingProfile } from '../lib/existing-profile';
import { ExistingProfilePanel, type ExistingProfileChoice } from '../components/ExistingProfilePanel';
import { isNativeApp } from '../lib/native';
import { ANDROID_APP_URL, ANDROID_APP_PITCH, isAndroidWeb } from '../lib/android-promo';
import type { PublicProfileBase, PublicProfileConfig } from '../types';
import { parseRestoreInput, consumeSecretKeyAsNsec, RESTORE_ERROR_COPY } from '../lib/recovery-words';
import { NSEC_CONFIRM_BACKUP_COPY, NSEC_CONFIRM_FROM_WORDS_COPY } from '../lib/raw-nsec-backup-copy';
import { BrandMark } from '../components/BrandMark';
import { QRScanner } from '../components/QRScanner';
import { useScannerSettings } from '../components/ScannerSettingsContext';
import { PAIR_WITH_GUARDIAN_LABEL } from '../lib/child-device-copy';
import { FullAccessChoice } from '../components/FullAccessChoice';
import { useNativeBack } from '../hooks/useNativeBack';
import type { FullAccessDecision, FullAccessOffer, HeartwoodConnectUi } from '../lib/heartwood-one-hold';

interface Props {
  onImport: (mnemonic: string, displayName: string, primaryKeypair: 'natural-person' | 'persona', isChild: boolean, guardianPubkey?: string) => Promise<void>;
  onImportLiteMnemonic: (mnemonic: string, liteIdentityName: string, displayName: string) => Promise<void>;
  /**
   * Profile-driven restore: relay had a kind-0 for the mnemonic's
   * derived pubkey(s). The parent builds the identity straight from the
   * profile and skips the manual name prompt.
   */
  onImportWithProfile?: (mnemonic: string, profile: RestoredProfile) => Promise<void>;
  /**
   * Phase C.1 — nsec import always lands in the persona slot now (no NP
   * route). The `opts` arg lets the caller seed `publicProfile` from an
   * existing kind-0 fetched at import time + whether to publish updates
   * from Signet going forward.
   */
  onImportNsec: (
    nsec: string,
    displayName: string,
    primaryKeypair: 'natural-person' | 'persona',
    opts?: { publishProfile?: boolean; existingProfile?: Partial<PublicProfileConfig>; existingEventId?: string; existingCreatedAt?: number; existingRelay?: string; existingBase?: PublicProfileBase; existingContentHash?: string },
  ) => Promise<void>;
  /**
   * `ui` lets the connect handler stop for the full-access choice (one-hold
   * pairing, A1) once the Heartwood lists the bundle method. The bundle is
   * sent only from the tap on that screen.
   */
  onConnectHeartwood: (bunkerUri: string, displayName: string, ui?: HeartwoodConnectUi) => Promise<void>;
  /** Called when the user backs out of the Heartwood screens, so a held connection can be dropped. */
  onCancelHeartwood?: () => void;
  onConnectNip07: (displayName: string) => Promise<void>;
  /** Child-device pair path. Parent navigates to PairChildOnboarding. */
  onStartChildPair?: () => void;
  /**
   * Create a brand-new Signet: one persona display name, then `SetupAuth`.
   * The real-name slot is created dormant (spec §4.2) — no real-name step, no
   * child question, no continuity question.
   */
  onCreate: (displayName: string) => Promise<void>;
}

/** Swallows the Android back gesture on a step with no (enabled) Back. */
const NO_BACK = () => {};

type Flow = 'welcome' | 'create' | 'signet-restore' | 'nostr-native' | 'import' | 'import-lite' | 'import-nsec' | 'heartwood' | 'nip07';
type ImportStep = 'phrase' | 'fetching' | 'name-choice' | 'name' | 'done';
type LiteImportStep = 'phrase' | 'name' | 'done';
type HeartwoodStep = 'uri' | 'name' | 'connecting' | 'full-access';

export function OnboardingApp({ onImport, onImportLiteMnemonic, onImportWithProfile, onImportNsec, onConnectHeartwood, onCancelHeartwood, onConnectNip07, onStartChildPair, onCreate }: Props) {
  const [flow, setFlow] = useState<Flow>('welcome');
  const [creating, setCreating] = useState(false);
  const [importStep, setImportStep] = useState<ImportStep>('phrase');
  const [liteImportStep, setLiteImportStep] = useState<LiteImportStep>('phrase');
  const [importProfileMissed, setImportProfileMissed] = useState(false);
  // The boxes that take recovery words or an nsec.
  useSecureScreen(flow === 'import' || flow === 'import-lite' || flow === 'import-nsec');

  // Shared state
  const [displayName, setDisplayName] = useState('');
  const [primaryKeypair, setPrimaryKeypair] = useState<'natural-person' | 'persona'>('natural-person');
  const [isChild] = useState(false);
  const [guardianPubkey] = useState('');
  const [importWords, setImportWords] = useState('');
  // The BIP-39 mnemonic parsed out of importWords. importWords holds what the
  // user typed (recovery words, or a legacy 12-word backup); everything
  // downstream of the parse takes the mnemonic.
  const [importMnemonic, setImportMnemonic] = useState('');
  // Explicit user choice, never sniffed from the word count.
  const [legacyImport, setLegacyImport] = useState(false);
  const [liteImportWords, setLiteImportWords] = useState('');
  const [liteIdentityName, setLiteIdentityName] = useState('default');
  const [nsecInput, setNsecInput] = useState('');
  // Phase C.1: replaced the old `nsec → name-choice → name` 3-step flow
  // with `nsec → fetching → confirm`. The name-choice step (which routed to
  // NP slot for "real name") is removed — every nsec import lands in the
  // persona slot now. See per-persona public-profile design §4.2.1.
  const [nsecStep, setNsecStep] = useState<'nsec' | 'fetching' | 'confirm'>('nsec');
  // The kind-0 this key already has public, found by the multi-relay lookup.
  const [nsecExisting, setNsecExisting] = useState<ExistingProfile | null>(null);
  // "Match it in My Signet" (default) vs "Keep it private in My Signet".
  const [nsecChoice, setNsecChoice] = useState<ExistingProfileChoice>('match');
  // The lookup reached no relay at all — said quietly, never as "nothing there".
  const [nsecLookupUnreachable, setNsecLookupUnreachable] = useState(false);
  const [nsecPublishProfile, setNsecPublishProfile] = useState(false);
  const [heartwoodStep, setHeartwoodStep] = useState<HeartwoodStep>('uri');
  const [bunkerUri, setBunkerUri] = useState('');
  // The camera on the remote-signer step. Starts on its own when the user's
  // Camera setting says so (default on); a scan stops it either way.
  const scannerSettings = useScannerSettings();
  const [bunkerScanning, setBunkerScanning] = useState(false);
  const [heartwoodConnecting, setHeartwoodConnecting] = useState(false);
  // The full-access choice (A1): the offer from the connect handler and the
  // resolver that carries the owner's decision back to it.
  const [fullAccess, setFullAccess] = useState<{ offer: FullAccessOffer; resolve: (d: FullAccessDecision) => void } | null>(null);
  const [nip07Detected, setNip07Detected] = useState(false);
  const [nip07Connecting, setNip07Connecting] = useState(false);
  const [nsecImporting, setNsecImporting] = useState(false);
  // The nsec came from raw-nsec recovery words typed in the restore box, not
  // from the nsec box. Back then returns to the words screen, and the nsec box
  // never displays a key the user did not paste there.
  const [nsecFromWords, setNsecFromWords] = useState(false);
  const [error, setError] = useState('');

  // Detect NIP-07 extension — may inject after page load
  useEffect(() => {
    const check = () => setNip07Detected(!!window.nostr);
    check();
    const timer = setTimeout(check, 500);
    return () => clearTimeout(timer);
  }, []);

  // --- Import flow ---
  // Leaving a restore or import, or starting one afresh: whoever picks the
  // phone up next must not find the last person's words or key in the box.
  // Stepping back inside a flow keeps them, so a typo can be fixed.
  const forgetTypedKeys = () => {
    setImportWords('');
    setImportMnemonic('');
    setLegacyImport(false);
    setLiteImportWords('');
    setNsecInput('');
    setError('');
  };

  const handleImportPhrase = async () => {
    const parsed = parseRestoreInput(importWords, legacyImport ? 'legacy-bip39' : 'recovery-words');
    if (!parsed.ok) {
      setError(
        parsed.reason === 'legacy-invalid'
          ? "That doesn't look right. Check you have exactly 12 words, separated by spaces."
          : RESTORE_ERROR_COPY[parsed.reason],
      );
      return;
    }
    if (parsed.kind === 'raw-nsec') {
      // One imported Nostr key, not a Signet: hand it to the existing nsec
      // import (persona slot, relay profile lookup) rather than a second path.
      // The words box is cleared; the nsec is never shown in the nsec box.
      const nsec = consumeSecretKeyAsNsec(parsed.secretKey);
      setImportWords('');
      setNsecFromWords(true);
      setDisplayName('');
      setNsecInput(nsec);
      setNsecStep('fetching');
      setFlow('import-nsec');
      await startNsecImport(nsec);
      return;
    }
    const words = parsed.mnemonic;
    setImportMnemonic(words);
    setError('');
    setImportProfileMissed(false);

    // If the caller hasn't wired profile-restore, fall straight through to
    // the manual name-choice flow (keeps ApproveOnboarding's simpler path
    // from changing behaviour).
    if (!onImportWithProfile) {
      setImportStep('name-choice');
      return;
    }

    setImportStep('fetching');
    let profile: RestoredProfile | null = null;
    try {
      profile = await fetchRestoreProfile(words);
    } catch {
      profile = null;
    }
    if (profile) {
      await onImportWithProfile(words, profile);
      setImportWords('');
      setImportMnemonic('');
      return;
    }
    // No profile on the relay → fall back to the manual flow with a banner.
    setImportProfileMissed(true);
    setImportStep('name-choice');
  };

  const handleImportNameChoice = (choice: 'natural-person' | 'persona') => {
    setPrimaryKeypair(choice);
    setImportStep('name');
  };

  const handleImportComplete = async () => {
    if (!displayName.trim()) return;
    await onImport(importMnemonic, displayName.trim(), primaryKeypair, isChild, guardianPubkey || undefined);
    setImportWords('');
    setImportMnemonic('');
  };

  const handleCreateComplete = async () => {
    const name = displayName.trim();
    if (!name || creating) return;
    setCreating(true);
    setError('');
    try {
      await onCreate(name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create your Signet — please try again');
      setCreating(false);
    }
  };

  const handleLiteImportPhrase = () => {
    const words = liteImportWords.trim().toLowerCase();
    if (!validateMnemonic(words)) {
      setError("That doesn't look right. Check you have exactly 12 words, separated by spaces.");
      return;
    }
    if (!liteIdentityName.trim()) {
      setError('Enter the identity name from Lite. If you did not change it, use default.');
      return;
    }
    setError('');
    setLiteImportStep('name');
  };

  const handleLiteImportComplete = async () => {
    if (!displayName.trim()) return;
    await onImportLiteMnemonic(liteImportWords.trim().toLowerCase(), liteIdentityName.trim(), displayName.trim());
    setLiteImportWords('');
  };

  // --- Import nsec flow (Phase C.1) ---
  //
  // Three steps now (was: nsec → name-choice → name):
  //   1. nsec     — paste + format validation
  //   2. fetching — derive pubkey, query relay for existing kind-0 (2s timeout)
  //   3. confirm  — display name input + info-card about Persona vs NP +
  //                 optional "Keep publishing my profile from Signet" checkbox
  //
  // Always lands in the persona slot. The "Use my real name → NP" route is
  // gone per the design — even users who want to publish under their real
  // name pick "Persona" with their real name as the display name.

  const handleNsecSubmit = async () => {
    setNsecFromWords(false);
    await startNsecImport(nsecInput);
  };

  // Shared by the nsec box and by raw-nsec recovery words from the restore
  // box: validate, look up an existing profile, then confirm.
  const startNsecImport = async (nsec: string) => {
    const trimmed = nsec.trim();
    let pubkey: string;
    try {
      const skBytes = decodeNsec(trimmed);
      try {
        pubkey = getPublicKey(bytesToHex(skBytes));
      } finally {
        skBytes.fill(0);
      }
    } catch {
      if (trimmed.toLowerCase().startsWith('npub1')) {
        setError("That's your public key — we need your nsec (private), or connect your extension.");
      } else {
        setError("That doesn't look like a valid Nostr private key. Check it starts with 'nsec1' and is complete.");
      }
      return;
    }
    setError('');
    setNsecStep('fetching');

    // First-time users have no preferences record, so the relay set is the
    // production default plus the public lookup relays (inside
    // `fetchExistingProfile`). (Keep the default in sync with
    // src/lib/relay-service.ts.)
    const productionRelay = PRODUCTION_RELAY_URL;
    // In the Capacitor APK the WebView origin IS localhost — that must not
    // select the dev relay. Only a real browser tab on a dev server does.
    // A dev server looks ONLY at the dev relay: no external lookups in dev/e2e.
    const devRelay = typeof window !== 'undefined' && window.location?.hostname === 'localhost' && !isNativeApp()
      ? 'ws://localhost:7777' : null;

    let found: ExistingProfile | null | 'unreachable' = null;
    try {
      found = devRelay
        ? await fetchExistingProfile(pubkey, [devRelay], undefined, { includeLookupRelays: false })
        : await fetchExistingProfile(pubkey, [productionRelay]);
    } catch {
      found = 'unreachable';
    }

    setNsecLookupUnreachable(found === 'unreachable');
    if (found && found !== 'unreachable') {
      setNsecExisting(found);
      setNsecChoice('match');
      // Pre-fill display name from kind-0. parseKindZeroContent merges the
      // raw `name` field into `displayName` when no `display_name` exists,
      // so we only need to read displayName here.
      const seedName = found.profile.displayName || '';
      if (seedName) setDisplayName(seedName);
      setNsecPublishProfile(true);
    } else {
      setNsecExisting(null);
      setNsecPublishProfile(false);  // default-off when no kind-0
    }
    setNsecStep('confirm');
  };

  const handleNsecComplete = async () => {
    if (!displayName.trim() || nsecImporting) return;
    // Always persona slot. When the key is already public and the user chose
    // "Match it", seed the slot from the found kind-0 (nothing is published —
    // the event is already on the relay) plus the device-local base.
    let opts: Parameters<typeof onImportNsec>[3];
    if (nsecExisting && nsecChoice === 'match') {
      const seed = buildMatchSeed(nsecExisting, displayName);
      opts = {
        publishProfile: true,
        existingProfile: { ...nsecExisting.profile, displayName: seed.config.displayName },
        existingEventId: nsecExisting.event.id,
        existingCreatedAt: nsecExisting.event.created_at,
        existingRelay: nsecExisting.relay,
        existingBase: seed.base,
        existingContentHash: seed.state.lastPublishedContentHash,
      };
    } else if (!nsecExisting && nsecPublishProfile) {
      opts = { publishProfile: true };  // wants to publish, but no kind-0 found yet
    }
    setNsecImporting(true);
    setError('');
    try {
      await onImportNsec(nsecInput.trim(), displayName.trim(), 'persona', opts);
      setNsecInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setNsecImporting(false);
    }
  };

  // --- NIP-07 flow ---
  const handleNip07Complete = async () => {
    if (!displayName.trim()) return;
    setNip07Connecting(true);
    setError('');
    try {
      await onConnectNip07(displayName.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection failed');
      setNip07Connecting(false);
    }
  };

  // --- Heartwood flow ---
  function isValidBunkerUri(uri: string): boolean {
    // Accept either an unencoded `relay=wss://…` (the canonical form
    // Heartwood emits) or a URL-encoded `relay=wss%3A%2F%2F…` (the form
    // emitted by `buildPhoneBunkerUrl` on the phone side). Matches the
    // validator used in AdvancedSettings → "Pair my phone".
    return /^bunker:\/\/[0-9a-f]{64}\?.*relay=(wss:\/\/|wss%3a%2f%2f)/i.test(uri.trim());
  }

  const handleHeartwoodUri = () => {
    if (!isValidBunkerUri(bunkerUri)) {
      setError('Enter a valid bunker:// URI with a relay address.');
      return;
    }
    setError('');
    setHeartwoodStep('name');
  };

  // One scan per camera run (QRScanner stops after a hit). A bunker:// code
  // goes straight on to the name step; anything else stops the camera and
  // says so, with "Scan again" to retry.
  const handleBunkerScan = (data: string) => {
    const scanned = data.trim();
    setBunkerScanning(false);
    if (!isValidBunkerUri(scanned)) {
      setError("That QR code isn't a bunker:// connection. Scan the code your signer shows, or paste it below.");
      return;
    }
    setBunkerUri(scanned);
    setError('');
    setHeartwoodStep('name');
  };

  const handleHeartwoodComplete = async () => {
    if (!displayName.trim()) return;
    setHeartwoodStep('connecting');
    setHeartwoodConnecting(true);
    setError('');
    const ui: HeartwoodConnectUi = {
      chooseFullAccess: (offer) => new Promise<FullAccessDecision>((resolve) => {
        setFullAccess({ offer, resolve });
        setHeartwoodStep('full-access');
      }),
    };
    try {
      await onConnectHeartwood(bunkerUri.trim(), displayName.trim(), ui);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection failed');
      setFullAccess(null);
      setHeartwoodStep('name');
      setHeartwoodConnecting(false);
    }
  };

  const decideFullAccess = (d: FullAccessDecision) => {
    const pending = fullAccess;
    setFullAccess(null);
    setHeartwoodStep('connecting');
    pending?.resolve(d);
  };

  // m9: the connect handshake waits on the choice screen. Any way out other
  // than its own buttons (an unmount, a flow reset, the cancel below) answers
  // 'cancel', so the signer socket is closed and `heartwoodConnecting` clears
  // instead of waiting forever. Nothing is sent: the bundle needs a tap.
  const pendingFullAccess = useRef(fullAccess);
  pendingFullAccess.current = fullAccess;
  useEffect(() => () => { pendingFullAccess.current?.resolve({ mode: 'cancel' }); }, []);
  useEffect(() => {
    if (fullAccess && (flow !== 'heartwood' || heartwoodStep !== 'full-access')) {
      fullAccess.resolve({ mode: 'cancel' });
      setFullAccess(null);
    }
  }, [fullAccess, flow, heartwoodStep]);
  const cancelHeartwood = () => {
    pendingFullAccess.current?.resolve({ mode: 'cancel' });
    setFullAccess(null);
    onCancelHeartwood?.();
  };

  // --- Render: compute the current stage's body ---
  // The Android back gesture does what the step's on-screen Back does: each
  // Back button registers its action through `asBack` while rendering. A step
  // with no Back (or a disabled one) swallows the gesture; the welcome screen
  // keeps Capacitor's default.
  let backAction: (() => void) | null = null;
  const asBack = (action: () => void, disabled = false) => {
    backAction = disabled ? NO_BACK : action;
    return action;
  };
  const body = renderMobile();
  useNativeBack(flow === 'welcome' ? null : (backAction ?? NO_BACK));

  return body;

  // ============ Mobile branch ============
  function renderMobile(): ReactNode {
    if (flow === 'welcome') {
      return (
        <div className="page fade-in" role="main" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', minHeight: 'calc(var(--app-vh, 100dvh) * 0.8)' }}>
          <div style={{ textAlign: 'center', marginBottom: 48 }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 36 }}>
              <BrandMark variant="stacked" size={136} />
            </div>
            <p style={{
              textTransform: 'uppercase', fontSize: '0.72rem', letterSpacing: '0.14em',
              color: 'var(--text-secondary)', marginBottom: 20,
            }}>
              Identity · Sovereignty · Community
            </p>
            <h1 style={{ marginBottom: 8, fontSize: '1.4rem' }}>Verified. Not identified.</h1>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {/* Android web: the app is the preferred route, and installing it
                before creating saves restoring the Signet into it later. */}
            {isAndroidWeb() && (
              <div className="card" style={{ borderLeft: '3px solid var(--accent)', padding: '14px 16px', marginBottom: 8 }}>
                <div style={{ fontWeight: 600, marginBottom: 4 }}>Best on Android: get the app</div>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', margin: '0 0 12px' }}>
                  {ANDROID_APP_PITCH}
                </p>
                <a className="btn btn-primary" href={ANDROID_APP_URL} target="_blank" rel="noopener" style={{ display: 'block', textAlign: 'center', textDecoration: 'none' }}>
                  Get the app
                </a>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', margin: '8px 0 0', textAlign: 'center' }}>
                  or carry on in the browser below
                </p>
              </div>
            )}
            <button
              className="btn btn-primary"
              style={{ fontSize: '1.05rem', padding: '14px 20px' }}
              onClick={() => { setDisplayName(''); setError(''); setFlow('create'); }}
            >
              Create my Signet
            </button>
            <p style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem', margin: '-4px 0 4px' }}>
              under a minute · yours to back up
            </p>
            <button className="btn btn-secondary" onClick={() => setFlow('signet-restore')}>
              I already have a Signet
            </button>
            <p style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem', marginTop: 12 }}>
              Just want to hold a Nostr key?{' '}
              <a
                href="https://lite.mysignet.app"
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: 'var(--accent)' }}
              >
                Signet Lite →
              </a>
            </p>
            {!isNativeApp() && !isAndroidWeb() && (
              <p style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem', margin: 0 }}>
                On Android?{' '}
                <a href={ANDROID_APP_URL} target="_blank" rel="noopener" style={{ color: 'var(--accent)' }}>
                  Get the app →
                </a>
              </p>
            )}
          </div>
        </div>
      );
    }

    if (flow === 'create') {
      return (
        <div className="page fade-in" role="main" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', minHeight: 'calc(var(--app-vh, 100dvh) * 0.8)' }}>
          <h1 style={{ marginBottom: 8 }}>Create my Signet</h1>
          <p style={{ color: 'var(--text-secondary)', marginBottom: 24 }}>
            This is your anonymous persona. You can add your real identity later, when
            something needs it.
          </p>
          {error && (
            <div style={{ padding: 8, background: 'var(--danger-light)', borderRadius: 'var(--radius-sm)', marginBottom: 12, color: 'var(--danger)', fontSize: '0.9rem' }}>
              {error}
            </div>
          )}
          <label className="row-label" htmlFor="persona-name" style={{ fontWeight: 600 }}>
            What should we call you?
          </label>
          <input
            id="persona-name"
            className="input"
            type="text"
            placeholder="Name or handle"
            value={displayName}
            onChange={e => setDisplayName(e.target.value.slice(0, 100))}
            maxLength={100}
            autoComplete="off"
            spellCheck={false}
            autoFocus
            style={{ marginTop: 8 }}
          />
          <button
            className="btn btn-primary"
            onClick={handleCreateComplete}
            disabled={!displayName.trim() || creating}
            style={{ marginTop: 16 }}
          >
            {creating ? 'Creating…' : 'Continue'}
          </button>
          <button className="btn btn-ghost" onClick={asBack(() => setFlow('welcome'), creating)} style={{ marginTop: 8 }} disabled={creating}>
            Back
          </button>
        </div>
      );
    }

    if (flow === 'signet-restore') {
      return (
        <div className="page fade-in" role="main">
          <h1 style={{ marginBottom: 8 }}>I already have a Signet</h1>
          <p style={{ color: 'var(--text-secondary)', marginBottom: 24 }}>
            Restore your identity using your backup or an existing signing device.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <button className="btn btn-primary" onClick={() => { forgetTypedKeys(); setImportStep('phrase'); setFlow('import'); }}>
              Enter my recovery words
            </button>
            <button className="btn btn-secondary" onClick={() => { setHeartwoodStep('uri'); setBunkerUri(''); setError(''); setBunkerScanning(scannerSettings.autoStart); setFlow('heartwood'); }}>
              Connect a remote signer
            </button>
            <button
              className="btn btn-secondary"
              onClick={() => {
                setLiteImportStep('phrase');
                setLiteImportWords('');
                setLiteIdentityName('default');
                setDisplayName('');
                setError('');
                setFlow('import-lite');
              }}
            >
              Restore from Signet Lite
            </button>
            {onStartChildPair && (
              <button className="btn btn-secondary" onClick={onStartChildPair}>
                {PAIR_WITH_GUARDIAN_LABEL}
              </button>
            )}
            <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', margin: '12px 0 0' }}>
              If you only need a signer for this key, Signet Lite is lighter.
            </p>
            <button
              className="btn btn-ghost"
              style={{ fontSize: '0.9rem', marginTop: 0 }}
              onClick={() => setFlow('nostr-native')}
            >
              Import a Nostr key (nsec / extension)
            </button>
          </div>
          <button className="btn btn-ghost" onClick={asBack(() => setFlow('welcome'))} style={{ marginTop: 8 }}>
            Back
          </button>
        </div>
      );
    }

    if (flow === 'nostr-native') {
      return (
        <div className="page fade-in" role="main">
          <h1 style={{ marginBottom: 8 }}>Already on Nostr?</h1>
          <p style={{ color: 'var(--text-secondary)', marginBottom: 24 }}>
            Connect your existing Nostr identity to Signet.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {nip07Detected && (
              <button className="btn btn-primary" onClick={() => { setDisplayName(''); setError(''); setFlow('nip07'); }}>
                Connect Nostr extension
              </button>
            )}
            <button
              className={nip07Detected ? 'btn btn-secondary' : 'btn btn-primary'}
              onClick={() => { setNsecInput(''); setNsecFromWords(false); setNsecStep('nsec'); setDisplayName(''); setError(''); setFlow('import-nsec'); }}
            >
              Paste your nsec
            </button>
          </div>
          <button className="btn btn-ghost" onClick={asBack(() => setFlow('signet-restore'))} style={{ marginTop: 8 }}>
            Back
          </button>
        </div>
      );
    }

    if (flow === 'import') {
      if (importStep === 'phrase') {
        return (
          <div className="page fade-in" role="main">
            <h1 style={{ marginBottom: 8 }}>
              {legacyImport ? 'Enter your older 12-word backup' : 'Enter your recovery words'}
            </h1>
            <p style={{ color: 'var(--text-secondary)', marginBottom: 24 }}>
              {legacyImport
                ? 'Type or paste your 12 words, separated by spaces.'
                : 'Your recovery words (19 or 31 words). Type or paste them, separated by spaces.'}
            </p>
            {error && (
              <div style={{ padding: 8, background: 'var(--danger-light)', borderRadius: 'var(--radius-sm)', marginBottom: 12, color: 'var(--danger)', fontSize: '0.9rem' }}>
                {error}
              </div>
            )}
            <textarea
              className="input"
              rows={4}
              placeholder={legacyImport ? '12 words separated by spaces' : '19 words separated by spaces'}
              value={importWords}
              onChange={e => setImportWords(e.target.value)}
              style={{ resize: 'none' }}
              autoComplete="off"
              spellCheck={false}
              autoCorrect="off"
              autoFocus
            />
            <button
              className="btn btn-ghost"
              onClick={() => { setLegacyImport(!legacyImport); setError(''); }}
              style={{ marginTop: 8, fontSize: '0.85rem' }}
            >
              {legacyImport ? 'I have recovery words' : 'I have an older 12-word backup'}
            </button>
            <button className="btn btn-primary" onClick={handleImportPhrase} style={{ marginTop: 16 }}>
              Continue
            </button>
            <button className="btn btn-ghost" onClick={asBack(() => { forgetTypedKeys(); setFlow('signet-restore'); })} style={{ marginTop: 8 }}>
              Back
            </button>
          </div>
        );
      }

      if (importStep === 'fetching') {
        return (
          <div className="page fade-in" role="main" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', minHeight: '60vh', textAlign: 'center' }}>
            <h1 style={{ marginBottom: 8 }}>Restoring your Signet…</h1>
            <p style={{ color: 'var(--text-secondary)' }}>
              Checking the relay for your existing profile.
            </p>
          </div>
        );
      }

      if (importStep === 'name-choice') {
        return (
          <div className="page fade-in" role="main">
            <h1 style={{ marginBottom: 8 }}>How do you want to appear?</h1>
            <p style={{ color: 'var(--text-secondary)', marginBottom: 24 }}>
              This sets your main identity on this device. Choose the one you used before.
            </p>
            {importProfileMissed && (
              <div style={{ padding: 12, background: 'var(--warning-light)', border: '1px solid var(--warning)', borderRadius: 'var(--radius-sm)', marginBottom: 16, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                Couldn't reach your relay, or no existing profile was found — continue below to set up this device by hand.
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <button className="btn btn-primary" aria-describedby="import-real-hint" onClick={() => handleImportNameChoice('natural-person')}>Use my real name</button>
              <p id="import-real-hint" className="field-hint" style={{ margin: '-4px 0 8px' }}>Your legal name becomes your main identity.</p>
              <button className="btn btn-secondary" aria-describedby="import-nickname-hint" onClick={() => handleImportNameChoice('persona')}>Use a nickname</button>
              <p id="import-nickname-hint" className="field-hint" style={{ margin: '-4px 0 0' }}>For everyday use. You can set up your real identity later.</p>
            </div>
            <button className="btn btn-ghost" onClick={asBack(() => setImportStep('phrase'))} style={{ marginTop: 8 }}>
              Back
            </button>
          </div>
        );
      }

      if (importStep === 'name') {
        return (
          <div className="page fade-in" role="main">
            <h1 style={{ marginBottom: 8 }}>What should we call you?</h1>
            <p style={{ color: 'var(--text-secondary)', marginBottom: 8 }}>
              {primaryKeypair === 'natural-person'
                ? 'Your full legal name, as it appears on your passport or driving licence.'
                : 'A nickname, or whatever you like. You can change it anytime.'}
            </p>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: 24 }}>
              {primaryKeypair === 'natural-person' ? 'e.g. "Margaret Smith"' : 'e.g. "DarkWolf99"'}
            </p>
            <input
              className="input"
              placeholder="Your name or nickname"
              value={displayName}
              onChange={e => setDisplayName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleImportComplete()}
              maxLength={100}
              autoFocus
            />
            <button className="btn btn-primary" onClick={handleImportComplete} disabled={!displayName.trim()} style={{ marginTop: 16 }}>
              Restore MySignet
            </button>
            <button className="btn btn-ghost" onClick={asBack(() => setImportStep('name-choice'))} style={{ marginTop: 8 }}>
              Back
            </button>
          </div>
        );
      }

      return null;
    }

    if (flow === 'import-lite') {
      if (liteImportStep === 'phrase') {
        return (
          <div className="page fade-in" role="main">
            <h1 style={{ marginBottom: 8 }}>Restore from Signet Lite</h1>
            <p style={{ color: 'var(--text-secondary)', marginBottom: 24 }}>
              Use your Lite recovery phrase and identity name to keep the same Nostr account.
            </p>
            {error && (
              <div style={{ padding: 8, background: 'var(--danger-light)', borderRadius: 'var(--radius-sm)', marginBottom: 12, color: 'var(--danger)', fontSize: '0.9rem' }}>
                {error}
              </div>
            )}
            <label style={{ fontSize: '0.85rem', fontWeight: 600 }}>Lite recovery phrase</label>
            <textarea
              className="input"
              rows={4}
              placeholder="word1 word2 word3 ..."
              value={liteImportWords}
              onChange={e => setLiteImportWords(e.target.value)}
              style={{ resize: 'none', marginTop: 4, marginBottom: 14 }}
              autoComplete="off"
              spellCheck={false}
              autoCorrect="off"
              autoFocus
            />
            <label style={{ fontSize: '0.85rem', fontWeight: 600 }}>Lite identity name</label>
            <input
              className="input"
              placeholder="default"
              value={liteIdentityName}
              onChange={e => setLiteIdentityName(e.target.value)}
              maxLength={100}
              style={{ marginTop: 4, marginBottom: 14 }}
              autoComplete="off"
              spellCheck={false}
            />
            <button className="btn btn-primary" onClick={handleLiteImportPhrase}>
              Continue
            </button>
            <button className="btn btn-ghost" onClick={asBack(() => { forgetTypedKeys(); setFlow('signet-restore'); })} style={{ marginTop: 8 }}>
              Back
            </button>
          </div>
        );
      }

      if (liteImportStep === 'name') {
        return (
          <div className="page fade-in" role="main">
            <h1 style={{ marginBottom: 8 }}>What should we call you?</h1>
            <p style={{ color: 'var(--text-secondary)', marginBottom: 24 }}>
              This name is shown on your migrated Persona. You can change it anytime.
            </p>
            <input
              className="input"
              placeholder="Your name or nickname"
              value={displayName}
              onChange={e => setDisplayName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleLiteImportComplete()}
              maxLength={100}
              autoFocus
            />
            <button className="btn btn-primary" onClick={handleLiteImportComplete} disabled={!displayName.trim()} style={{ marginTop: 16 }}>
              Restore Lite Identity
            </button>
            <button className="btn btn-ghost" onClick={asBack(() => setLiteImportStep('phrase'))} style={{ marginTop: 8 }}>
              Back
            </button>
          </div>
        );
      }

      return null;
    }

    if (flow === 'import-nsec') {
      if (nsecStep === 'nsec') {
        return (
          <div className="page fade-in" role="main">
            <h1 style={{ marginBottom: 8 }}>Enter your Nostr private key</h1>
            <p style={{ color: 'var(--text-secondary)', marginBottom: 24 }}>
              Paste your nsec key to import your existing Nostr account into Signet.
            </p>
            {error && (
              <div style={{ padding: 8, background: 'var(--danger-light)', borderRadius: 'var(--radius-sm)', marginBottom: 12, color: 'var(--danger)', fontSize: '0.9rem' }}>
                {error}
              </div>
            )}
            <textarea
              className="input"
              rows={3}
              placeholder="nsec1..."
              value={nsecInput}
              onChange={e => setNsecInput(e.target.value)}
              style={{ resize: 'none', fontFamily: 'var(--font-mono)', fontSize: '0.9rem' }}
              autoComplete="off"
              spellCheck={false}
              autoCorrect="off"
              autoFocus
            />
            <button className="btn btn-primary" onClick={handleNsecSubmit} style={{ marginTop: 16 }}>
              Continue
            </button>
            <button className="btn btn-ghost" onClick={asBack(() => { forgetTypedKeys(); setFlow('nostr-native'); })} style={{ marginTop: 8 }}>
              Back
            </button>
          </div>
        );
      }

      if (nsecStep === 'fetching') {
        return (
          <div className="page fade-in" role="main">
            <h1 style={{ marginBottom: 8 }}>Looking for an existing Nostr profile…</h1>
            <p style={{ color: 'var(--text-secondary)', marginBottom: 24 }}>
              Checking Nostr relays for a profile this key already has.
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 12, background: 'var(--bg-secondary)', borderRadius: 'var(--radius)' }}>
              <span
                aria-hidden="true"
                style={{
                  width: 16,
                  height: 16,
                  borderRadius: '50%',
                  border: '2px solid var(--accent)',
                  borderTopColor: 'transparent',
                  animation: 'authpin-spin 0.8s linear infinite',
                  display: 'inline-block',
                }}
              />
              <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>One moment…</span>
              <style>{`@keyframes authpin-spin { to { transform: rotate(360deg); } }`}</style>
            </div>
          </div>
        );
      }

      if (nsecStep === 'confirm') {
        const found = !!nsecExisting;
        return (
          <div className="page fade-in" role="main">
            <h1 style={{ marginBottom: 8 }}>{found ? 'Welcome back to Nostr' : 'Importing your Nostr account'}</h1>
            {found && nsecExisting ? (
              <>
                <ExistingProfilePanel
                  profile={nsecExisting.profile}
                  choice={nsecChoice}
                  onChoice={setNsecChoice}
                  disabled={nsecImporting}
                />
                <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 16 }}>
                  Your followers, posts, and follows are preserved — they're tied to your key, not to any one client.
                </p>
              </>
            ) : (
              <>
                <p style={{ color: 'var(--text-secondary)', marginBottom: 16 }}>
                  Pick a display name for your new Persona. You can change it anytime.
                </p>
                {nsecLookupUnreachable && (
                  <p role="status" style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 16 }}>
                    Couldn&rsquo;t reach Nostr relays to look for an existing profile. You can check again later from the persona&rsquo;s Advanced page.
                  </p>
                )}
              </>
            )}

            <div className="card section" style={{ marginBottom: 16, background: 'var(--bg-secondary)' }}>
              <div style={{ fontWeight: 600, marginBottom: 6, fontSize: '0.9rem' }}>About Personas vs. Natural Person</div>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
                Even if you use your real name above, your imported Nostr account goes in your <strong>Persona</strong> slot.
                Your <strong>Natural Person</strong> is a separate key Signet reserves for signing official documents, ID and age verifications, venue entries, and other real-world verifications — the things you do as a physical person.
                Keeping them separate means anyone watching your posts can't automatically see what you've cryptographically vouched for in person, and vice versa.
              </p>
            </div>

            <div style={{ padding: 12, background: 'var(--warning-light)', border: '1px solid var(--warning)', borderRadius: 'var(--radius-sm)', marginBottom: 16, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              <strong>{nsecFromWords ? NSEC_CONFIRM_FROM_WORDS_COPY : NSEC_CONFIRM_BACKUP_COPY}</strong>
            </div>

            <label style={{ fontSize: '0.85rem', fontWeight: 600 }}>Display name</label>
            <input
              className="input"
              placeholder="Your name or nickname (e.g. Margaret Smith, DarkWolf99)"
              value={displayName}
              onChange={e => setDisplayName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleNsecComplete()}
              maxLength={100}
              autoFocus
              style={{ marginTop: 4, marginBottom: 14 }}
            />

            {!found && (
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: '0.85rem', marginBottom: 16, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={nsecPublishProfile}
                  onChange={e => setNsecPublishProfile(e.target.checked)}
                  style={{ marginTop: 3 }}
                />
                <span>
                  Publish a public Nostr profile for this persona
                  <br />
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                    You can turn this on later in Settings. Off by default.
                  </span>
                </span>
              </label>
            )}

            {error && (
              <div style={{ padding: 8, background: 'var(--danger-light)', borderRadius: 'var(--radius-sm)', marginBottom: 12, color: 'var(--danger)', fontSize: '0.9rem' }}>
                {error}
              </div>
            )}

            <button className="btn btn-primary" onClick={handleNsecComplete} disabled={!displayName.trim() || nsecImporting} style={{ marginTop: 8 }}>
              {nsecImporting ? 'Importing...' : 'Import as Persona'}
            </button>
            <button
              className="btn btn-ghost"
              onClick={asBack(() => {
                if (nsecFromWords) {
                  // Back to the words screen, and drop the key derived from them.
                  setNsecInput('');
                  setNsecFromWords(false);
                  setNsecStep('nsec');
                  setFlow('import');
                  setImportStep('phrase');
                } else {
                  setNsecStep('nsec');
                }
              }, nsecImporting)}
              style={{ marginTop: 8 }}
              disabled={nsecImporting}
            >
              Back
            </button>
          </div>
        );
      }

      return null;
    }

    if (flow === 'nip07') {
      return (
        <div className="page fade-in" role="main">
          <h1 style={{ marginBottom: 8 }}>Sign with Browser Extension</h1>
          <p style={{ color: 'var(--text-secondary)', marginBottom: 8 }}>
            Your keys stay in your browser extension. Signet will ask it to sign events on your behalf.
          </p>
          {error && (
            <div style={{ padding: 8, background: 'var(--danger-light)', borderRadius: 'var(--radius-sm)', marginBottom: 12, color: 'var(--danger)', fontSize: '0.9rem' }}>
              {error}
            </div>
          )}
          <input
            className="input"
            placeholder="Your name or nickname"
            value={displayName}
            onChange={e => setDisplayName(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleNip07Complete()}
            maxLength={100}
            autoFocus
          />
          <button className="btn btn-primary" onClick={handleNip07Complete} disabled={!displayName.trim() || nip07Connecting} style={{ marginTop: 16 }}>
            {nip07Connecting ? 'Connecting...' : 'Connect Extension'}
          </button>
          <button className="btn btn-ghost" onClick={asBack(() => { setFlow('nostr-native'); setDisplayName(''); setError(''); }, nip07Connecting)} disabled={nip07Connecting} style={{ marginTop: 8 }}>
            Back
          </button>
        </div>
      );
    }

    if (flow === 'heartwood') {
      if (heartwoodStep === 'uri') {
        return (
          <div className="page fade-in" role="main">
            <h1 style={{ marginBottom: 8 }}>Connect your remote signer</h1>
            <p style={{ color: 'var(--text-secondary)', marginBottom: 16 }}>
              Scan the bunker:// QR code from your phone, Heartwood device or other NIP-46 signer, or paste the connection below.
            </p>
            {error && (
              <div style={{ padding: 8, background: 'var(--danger-light)', borderRadius: 'var(--radius-sm)', marginBottom: 12, color: 'var(--danger)', fontSize: '0.9rem' }}>
                {error}
              </div>
            )}
            {bunkerScanning ? (
              <div style={{ marginBottom: 16 }}>
                <QRScanner active compact onScan={handleBunkerScan} />
              </div>
            ) : (
              <button className="btn btn-secondary" onClick={() => { setError(''); setBunkerScanning(true); }} style={{ marginBottom: 16 }}>
                {error ? 'Scan again' : 'Scan QR code'}
              </button>
            )}
            <label htmlFor="bunker-uri" style={{ display: 'block', fontSize: '0.9rem', color: 'var(--text-secondary)', marginBottom: 6 }}>
              Or paste it
            </label>
            <textarea
              id="bunker-uri"
              className="input"
              rows={3}
              placeholder="bunker://..."
              value={bunkerUri}
              onChange={e => { setBunkerUri(e.target.value); setError(''); }}
              style={{ resize: 'none', fontFamily: 'var(--font-mono)', fontSize: '0.9rem' }}
              autoComplete="off"
              spellCheck={false}
            />
            <button className="btn btn-primary" onClick={handleHeartwoodUri} disabled={!bunkerUri.trim()} style={{ marginTop: 16 }}>
              Continue
            </button>
            <button className="btn btn-ghost" onClick={asBack(() => { cancelHeartwood(); setBunkerScanning(false); setFlow('signet-restore'); setBunkerUri(''); setError(''); })} style={{ marginTop: 8 }}>
              Back
            </button>
          </div>
        );
      }

      if (heartwoodStep === 'name') {
        return (
          <div className="page fade-in" role="main">
            <h1 style={{ marginBottom: 8 }}>What should we call you?</h1>
            <p style={{ color: 'var(--text-secondary)', marginBottom: 8 }}>
              This names your persona. Use a name or handle, not your real name.
            </p>
            {error && (
              <div style={{ padding: 8, background: 'var(--danger-light)', borderRadius: 'var(--radius-sm)', marginBottom: 12, color: 'var(--danger)', fontSize: '0.9rem' }}>
                {error}
              </div>
            )}
            <input
              className="input"
              placeholder="Name or handle"
              value={displayName}
              onChange={e => setDisplayName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleHeartwoodComplete()}
              maxLength={100}
              autoFocus
            />
            <button className="btn btn-primary" onClick={handleHeartwoodComplete} disabled={!displayName.trim() || heartwoodConnecting} style={{ marginTop: 16 }}>
              {heartwoodConnecting ? 'Connecting...' : error ? 'Try again' : 'Connect'}
            </button>
            {heartwoodConnecting && (
              <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: 8 }}>
                If your Heartwood asks, press its button to approve. It may ask more than once.
              </p>
            )}
            <button className="btn btn-ghost" onClick={asBack(() => { cancelHeartwood(); setHeartwoodStep('uri'); }, heartwoodConnecting)} disabled={heartwoodConnecting} style={{ marginTop: 8 }}>
              Back
            </button>
          </div>
        );
      }

      if (heartwoodStep === 'full-access' && fullAccess) {
        return (
          <FullAccessChoice
            words={fullAccess.offer.words}
            includeRealName={false}
            onRun={fullAccess.offer.run}
            // The style on file is the device's answer (`reply.style`), not the tap.
            onApproved={(reply) => decideFullAccess({ mode: 'bundle', reply, style: reply.style })}
            onSeparately={() => decideFullAccess({ mode: 'separate' })}
            onBack={() => decideFullAccess({ mode: 'cancel' })}
            showSeparatelyHint
          />
        );
      }

      if (heartwoodStep === 'connecting') {
        return (
          <div className="page fade-in" role="main" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', minHeight: '60vh' }}>
            <p style={{ color: 'var(--text-secondary)', fontSize: '1.1rem' }}>Connecting to your signer...</p>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: 8 }}>Approve the connection on your signer.</p>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: 8, textAlign: 'center' }}>If your Heartwood asks, press its button to approve. It may ask more than once.</p>
          </div>
        );
      }

      return null;
    }

    return null;
  }
}
