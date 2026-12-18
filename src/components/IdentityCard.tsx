import { PersonaNav, PersonaDeck, PersonaWaves, type PersonaNavigation } from './PersonaNav';
import { HandshakeButton } from './HandshakeButton';
import { useRef, useState, useEffect, useCallback, useMemo, type CSSProperties, type ReactNode } from 'react';
import type { CarouselRow } from '../types';
import type { KnownPlace } from '../types/known-places';
import type { Badge } from '../lib/known-place-badges';
import type { ResolvedIdentity } from '../lib/carousel-utils';
import { encodeNpub, hexToBytes, isValidHexKey } from '../lib/signet';
import { computeAge } from '../lib/date-utils';
import { Portrait } from './Portrait';
import { initialFromName, colourFromPubkey } from '../lib/avatar';
import { useResolvedAvatar } from '../hooks/useResolvedAvatar';
import { BACKDROP_PRIVACY_COPY, useCardBackdrop, type BackdropSetResult } from '../hooks/useCardBackdrop';
import { BACKDROP_COPY } from '../lib/child-device-copy';
import { safeImageOrLinkUrl } from '../lib/public-profile-publish';
import { BrandMark } from './BrandMark';
import { KnownPlacesStrip } from './KnownPlacesStrip';
import { Icon } from './Icon';
import { useCarouselArrows } from './CarouselArrowContext';
import { armPickerGrace } from '../lib/picker-grace';
import type { ChildSignerKind } from '../lib/child-bunker';
import { CHILD_SIDE_COPY } from '../lib/child-device-copy';
import { CHILD_READY_COPY } from '../lib/child-ready-copy';

/**
 * One place this identity is known (a signed-in site, a paired app), with the
 * badge and icon its chip shows. Carousel routes these through its
 * `knownPlacesFor` / `onOpenPlace` props.
 */
export interface KnownPlaceItem {
  place: KnownPlace;
  badge: Badge | null;
  /** A data-URL app icon, or null for the letter tile. */
  iconUrl?: string | null;
}

export interface IdentityCardProps {
  personaNav?: PersonaNavigation;
  onEnterDependant?: () => void;
  onHandshake?: () => void;
  row: CarouselRow;
  resolved: ResolvedIdentity;
  childMode: boolean;
  /**
   * Child mode is on and this card is not the child's (the guardian's ring can
   * show for a moment around a lock): the card is shown with no action at all.
   */
  foreign?: boolean;
  /**
   * On a paired-child install when the guardian has set
   * `autonomyStage: full-control`. Renders the dormant surface —
   * dependant card + soft indicator + "ask your guardian" copy.
   * See OQ1-139 of the
   * 2026-04-22 child-stage-awareness holodeck.
   */
  childDormant?: boolean;
  /**
   * Which signer actually covers this dormant paired-child device
   * (family-bunker §11.1.7). 'heartwood' when the family runs a Heartwood
   * signer that answered the capabilities probe, so the kid's sign-ins are
   * served by the device rather than parked on a guardian's phone.
   * 'heartwood-connecting': a phone paired straight to the Heartwood whose
   * connection is not up yet (it still never signs on a guardian's phone);
   * 'heartwood-unreachable': still not up after a minute;
   * 'unpaired': the guardian has unpaired this phone.
   */
  childSignerKind?: ChildSignerKind;
  /** The unpaired notice's "Pair again" button; omitted, the notice has no button. */
  onPairAgain?: () => void;
  /**
   * Guardian's display name, surfaced in the dormant copy. Falls back
   * to "your guardian" when the status-sync payload didn't include it.
   */
  cachedGuardianName?: string;
  /** Pairing status for dependant rows. Undefined for non-dependants. */
  pairingStatus?: { paired: true } | { paired: false } | null;
  /** Dependant rows on the guardian's phone: the child-direct ready check's notice (compact). */
  readyNotice?: ReactNode;
  /** Optional resolved photo URL. When provided externally, overrides the
   *  internally-resolved per-persona avatar — used by tests / callers that
   *  want full control. When omitted, this component resolves the avatar
   *  itself from `resolved.avatarHash/Url/Key` via `useResolvedAvatar`. */
  photoUrl?: string | null;
  /** When set, renders a Pro pill under the identity type. Tap navigates to Professional Dashboard. */
  proAnchorActive?: boolean;
  /** Called when the Pro pill is tapped. Navigates to `professional` page. */
  onProPillTap?: () => void;
  /** Places this identity is known. An array (even empty) shows the strip, with a quiet
   *  "Not known anywhere yet" line when empty; undefined hides it. */
  knownPlaceItems?: KnownPlaceItem[];
  /** The app is locked: show one unlock chip instead of the (hidden) place chips. */
  placesLocked?: boolean;
  onUnlockRequest?: () => void;
  /** A chip was tapped: the id of the place to open in the known-places column. The card
   *  then jumps to that column itself; the "+N" chip jumps with no id. */
  onOpenPlace?: (placeId: string) => void;
  /** Active contacts on this identity's private list. null/undefined hides the pill
   *  (dependant rows, locked directory, still loading). */
  contactsCount?: number | null;
  /**
   * Transient "Signed in as <persona>" caption shown after the user
   * approves a sign-in using one of this dep's personas/extras. The
   * parent ring only exposes the dep's NP card, so this chip is the
   * only place persona-level disambiguation surfaces post-approval.
   */
  recentSignInLabel?: string;
  /**
   * When true, the identity name and avatar render blurred with a
   * tap-to-reveal that auto-re-blurs after ~4 s. The role/type label
   * stays sharp at all times. When false/undefined, everything renders
   * normally. Driven by `shouldBlurIdentity(prefs)`.
   */
  blurIdentityNames?: boolean;
  /**
   * This card's own position in the ring. The arrow context only knows the
   * row the carousel has settled on, so during a vertical slide the incoming
   * card would show the outgoing card's position until the slide ended.
   */
  rowIndex?: number;
  /**
   * Called when an unnamed persona commits a name (blur or Enter). The parent
   * should persist it via `updateDisplayName(...)`. Only fires while the
   * inline editor is shown (`!resolved.displayNameIsSet`).
   * May be async.
   */
  onRenameActive?: (name: string) => void | Promise<void>;
}

const BACKDROP_NOTE_MS = 4000;

/** The line shown after a pick: the privacy line that fits where the picture goes, or why it did not go. */
function backdropSetNote(result: BackdropSetResult, link: { name: string; sent: boolean } | null): string {
  if (!result.ok) return result.reason;
  if (!link) return BACKDROP_PRIVACY_COPY;
  if (result.send && !result.send.ok) return BACKDROP_COPY.notSent(link.name, result.send.reason, link.sent);
  return BACKDROP_COPY.dependantPrivacy(link.name);
}

const CHILD_NOTICE_STYLE: CSSProperties = {
  padding: '12px 14px',
  borderRadius: 'var(--radius)',
  background: 'var(--bg-card-alt)',
  border: '1px solid var(--border)',
  fontSize: '0.85rem',
  lineHeight: 1.4,
  textAlign: 'center',
};

export function IdentityCard({ personaNav, onEnterDependant, onHandshake, row, resolved, childMode, foreign = false, childDormant, childSignerKind, onPairAgain, cachedGuardianName, pairingStatus, readyNotice, photoUrl, proAnchorActive, onProPillTap, knownPlaceItems, placesLocked, onUnlockRequest, onOpenPlace, contactsCount, recentSignInLabel, blurIdentityNames, rowIndex, onRenameActive }: IdentityCardProps) {
  const isDependant = row.type === 'dependant';
  const isChildCard = isDependant && !childMode;
  const arrows = useCarouselArrows();

  // ── Card backdrop — this identity's wallpaper (device-local) ──
  const backdrop = useCardBackdrop(resolved.publicKey || undefined);
  const backdropInputRef = useRef<HTMLInputElement | null>(null);
  const backdropEditRef = useRef<HTMLDivElement | null>(null);
  const [backdropMenuOpen, setBackdropMenuOpen] = useState(false);
  const [backdropNote, setBackdropNote] = useState<string | null>(null);
  const backdropNoteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Cosmetic and device-local, so it never waits on signing: a guardian's
  // dependant card and a child's own phone offer it too. A dormant child
  // (the guardian has not raised the stage yet) is the common state of a
  // freshly paired phone, so dormancy does not hide it; only a phone the
  // guardian has unpaired, a card with no key yet and a foreign card do.
  const canEditBackdrop = !!resolved.publicKey && childSignerKind !== 'unpaired' && !foreign;
  // The system picker hides the page; without the grace that hide locks the
  // app and unmounts this input before the pick lands.
  const openBackdropPicker = () => { armPickerGrace(); backdropInputRef.current?.click(); };

  // Any press outside the control closes its menu — including on the tab
  // bar, which a scrim inside the (transformed) card could never cover.
  useEffect(() => {
    if (!backdropMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (backdropEditRef.current && e.target instanceof Node && backdropEditRef.current.contains(e.target)) return;
      setBackdropMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [backdropMenuOpen]);

  const showBackdropNote = useCallback((note: string) => {
    setBackdropNote(note);
    if (backdropNoteTimer.current) clearTimeout(backdropNoteTimer.current);
    backdropNoteTimer.current = setTimeout(() => { setBackdropNote(null); backdropNoteTimer.current = null; }, BACKDROP_NOTE_MS);
  }, []);
  useEffect(() => () => { if (backdropNoteTimer.current) clearTimeout(backdropNoteTimer.current); }, []);

  // Guardian name for the dormant notice — falls back to the generic form
  // when the guardian's status-publish carried no name (see `cachedGuardianName`).
  const guardianName = cachedGuardianName && cachedGuardianName.trim() ? cachedGuardianName : 'your guardian';

  // Resolve the per-persona avatar from the metadata on `resolved`. The
  // external `photoUrl` prop wins if set (test overrides, future custom
  // callers); otherwise we fetch + decrypt the persona's encrypted blob
  // from Blossom via `useResolvedAvatar`. Returns null while loading,
  // when no avatar is set, or on fetch failure — and the existing
  // initial+gradient fallback below picks up cleanly.
  const internalAvatarUrl = useResolvedAvatar({
    avatarHash: resolved.avatarHash,
    avatarBlossomUrl: resolved.avatarBlossomUrl,
    avatarKey: resolved.avatarKey,
  });

  // Public kind-0 picture (e.g. adopted by "Match it in Signet") — the last
  // resort when the slot has no decrypted in-app avatar. Untrusted URL: only
  // https (or loopback http) survives `safeImageOrLinkUrl`. A load failure is
  // remembered per-URL, so a changed URL gets a fresh attempt. A slot with an
  // in-app avatar never falls back to it: useResolvedAvatar reads null while
  // loading, and the public picture would flash in before the avatar.
  const publicPictureHref = resolved.pictureUrl && !resolved.avatarHash
    ? safeImageOrLinkUrl(resolved.pictureUrl)?.href ?? null
    : null;
  const [failedPictureHref, setFailedPictureHref] = useState<string | null>(null);
  const publicPictureUrl =
    publicPictureHref && publicPictureHref !== failedPictureHref ? publicPictureHref : null;
  const effectivePhotoUrl = photoUrl ?? internalAvatarUrl ?? publicPictureUrl;
  const showingPublicPicture = !photoUrl && !internalAvatarUrl && !!publicPictureUrl;

  // ── Blur / tap-to-reveal state ──────────────────────────────────────────
  // `revealed` is local to this card instance — resets naturally on
  // row change because the Carousel re-renders a fresh IdentityCard.
  const [revealed, setRevealed] = useState(false);
  const revealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clean up the auto-re-blur timer on unmount to avoid stale updates.
  useEffect(() => {
    return () => {
      if (revealTimerRef.current) clearTimeout(revealTimerRef.current);
    };
  }, []);

  const handleRevealTap = useCallback((e: React.MouseEvent | React.TouchEvent | React.KeyboardEvent) => {
    if (!blurIdentityNames) return;
    // Prevent the tap from bubbling to the Carousel's tap handler
    // (which would trigger child-mode entry on dependant rows).
    e.stopPropagation();
    if (revealed) return; // already revealed — ignore re-taps; let timer run
    setRevealed(true);
    if (revealTimerRef.current) clearTimeout(revealTimerRef.current);
    revealTimerRef.current = setTimeout(() => {
      setRevealed(false);
      revealTimerRef.current = null;
    }, 4000);
  }, [blurIdentityNames, revealed]);

  // When the blur setting is turned OFF mid-session, cancel any running timer.
  useEffect(() => {
    if (!blurIdentityNames) {
      if (revealTimerRef.current) {
        clearTimeout(revealTimerRef.current);
        revealTimerRef.current = null;
      }
      setRevealed(false);
    }
  }, [blurIdentityNames]);

  const blurActive = blurIdentityNames && !revealed;

  // The strip takes plain lookups; the badge and icon ride beside each place.
  const { stripPlaces, stripBadges, stripIcons } = useMemo(() => {
    const sites = knownPlaceItems ?? [];
    return {
      stripPlaces: sites.map(s => s.place),
      stripBadges: new Map(sites.map(s => [s.place.id, s.badge] as const)),
      stripIcons: new Map(sites.map(s => [s.place.id, s.iconUrl ?? null] as const)),
    };
  }, [knownPlaceItems]);
  // ────────────────────────────────────────────────────────────────────────

  // ── Inline name editor ──────────────────────────────────────
  // Any unnamed persona gets the inline "Add your name / handle" editor.
  const showNameEditor = !resolved.displayNameIsSet && !!onRenameActive;
  const [nameInput, setNameInput] = useState('');

  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const commitName = useCallback(async () => {
    const trimmed = nameInput.trim();
    if (trimmed && onRenameActive) {
      await onRenameActive(trimmed);
    }
  }, [nameInput, onRenameActive]);

  const handleNameKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') { void commitName(); }
  }, [commitName]);
  // ──────────────────────────────────────────────────────────────────────────

  const age = isDependant && row.dependant.dateOfBirth
    ? computeAge(row.dependant.dateOfBirth)
    : null;

  let npubDisplay = '';
  if (isValidHexKey(resolved.publicKey)) {
    const npub = encodeNpub(hexToBytes(resolved.publicKey));
    npubDisplay = npub.slice(0, 12) + '...' + npub.slice(-6);
  }

  const initial = initialFromName(resolved.displayName);
  // Keep the same palette when a persona is moved or another one is added.
  const tone = isValidHexKey(resolved.publicKey) ? parseInt(resolved.publicKey.slice(0, 7), 16) % 5 : 0;
  const ownerCard = !isChildCard && !childDormant && !foreign;
  // The role label doubles as the way into the identity switcher once the
  // ring has more than one row; on its own it stays a plain label.
  const canSwitch = !!arrows && arrows.rowCount > 1;
  const typeLabel = isDependant
    ? (
      <>
        Dependant
        {age ? (
          <>
            {' · '}
            <span style={blurActive ? { filter: 'blur(5px)', userSelect: 'none' } : undefined}>
              Age {age}
            </span>
          </>
        ) : null}
      </>
    )
    : resolved.type;

  const backdropControl = canEditBackdrop && (
    <div className="card-backdrop-edit" ref={backdropEditRef}>
      <input
        ref={backdropInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={e => {
          const file = e.target.files?.[0];
          e.target.value = '';
          setBackdropMenuOpen(false);
          if (!file) return;
          void backdrop.set(file).then(result => { showBackdropNote(backdropSetNote(result, backdrop.link)); });
        }}
      />
      <button
        type="button"
        className="card-backdrop-btn"
        aria-label="Customise card backdrop"
        aria-expanded={backdrop.url ? backdropMenuOpen : undefined}
        onClick={e => {
          e.stopPropagation();
          if (backdrop.url) setBackdropMenuOpen(open => !open);
          else openBackdropPicker();
        }}
      >
        <Icon name="image" size={16} />
      </button>
      {backdropMenuOpen && backdrop.url && (
        <div className="card-backdrop-menu" role="menu" onClick={e => e.stopPropagation()}>
          <button type="button" role="menuitem" onClick={() => { setBackdropMenuOpen(false); openBackdropPicker(); }}>
            Change image
          </button>
          {backdrop.link && backdrop.unsent && (
            <button type="button" role="menuitem" onClick={() => {
              setBackdropMenuOpen(false);
              const link = backdrop.link;
              if (!link) return;
              void backdrop.retrySend().then(result => {
                showBackdropNote(result.ok
                  ? BACKDROP_COPY.dependantPrivacy(link.name)
                  : BACKDROP_COPY.notSent(link.name, result.reason, link.sent));
              });
            }}>
              {`Send to ${backdrop.link.name}'s phone`}
            </button>
          )}
          {/* The guardian's picture is theirs to remove, not the child's. */}
          {backdrop.source !== 'guardian' && !backdrop.removeBlocked && (
            <button type="button" role="menuitem" onClick={() => { setBackdropMenuOpen(false); void backdrop.clear(); }}>
              Remove
            </button>
          )}
        </div>
      )}
    </div>
  );
  const places = (placesLocked || knownPlaceItems) && (
    <KnownPlacesStrip
      places={stripPlaces}
      badges={p => stripBadges.get(p.id) ?? null}
      iconFor={p => stripIcons.get(p.id) ?? null}
      locked={!!placesLocked}
      onUnlock={() => onUnlockRequest?.()}
      onOpenPlace={id => { if (id) onOpenPlace?.(id); arrows?.jump(3); }}
      blur={blurActive}
    />
  );

  // The owner’s real identity and Nostr personas share the same destinations.
  // Child and paired screens keep their own controls and handover restrictions.
  const ownerHome = ownerCard && !childMode && (!!personaNav || row.type === 'natural-person');
  return (
    <div className="id-card persona-home">
      {backdropNote && (
        <div className="card-backdrop-note" role="status">{backdropNote}</div>
      )}
      {recentSignInLabel && (
        <div className="signin-ack-chip" role="status" aria-live="polite">
          <span className="signin-ack-tick">&#10003;</span>
          Signed in as{' '}
          <span style={blurActive ? { filter: 'blur(6px)', userSelect: 'none' } : undefined}>{recentSignInLabel}</span>
        </div>
      )}
      <div className="card-inner">
        <div className="persona-heading">
          <BrandMark variant="emblem" size={36} tone="on-dark" decorative />
          <BrandMark variant="wordmark" size={23} tone="on-dark" />
          {personaNav && <PersonaNav {...personaNav} />}
          {backdropControl}
        </div>
        {/* Avatar, name, role label, Pro pill and npub read as one group — and
            share one readability plate when a backdrop is set. */}
        <div className="card-identity" data-tone={tone}>
          <PersonaWaves />
          {personaNav && <PersonaDeck {...personaNav} />}
          {/* ── Blurred identity area (avatar + name) ── */}
          {/* The role/type label sits outside this wrapper and stays sharp. */}
          <div className="persona-details"
            onClick={blurActive ? handleRevealTap : undefined}
            onTouchEnd={blurActive ? handleRevealTap : undefined}
            style={blurActive ? {
              filter: 'blur(6px)',
              userSelect: 'none',
              cursor: 'pointer',
              WebkitUserSelect: 'none',
            } : undefined}
            role={blurActive ? 'button' : undefined}
            tabIndex={blurActive ? 0 : undefined}
            onKeyDown={blurActive ? e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleRevealTap(e);
              }
            } : undefined}
            aria-label={blurActive ? 'Tap to reveal identity' : undefined}
          >
            <div className="card-photo-wrap">
              <div
                className="card-photo"
                style={{
                  background: effectivePhotoUrl ? '#0000' : colourFromPubkey(resolved.publicKey),
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#fff',
                  fontWeight: 600,
                  fontSize: '1.3rem',
                  overflow: 'hidden',
                }}
              >
                {effectivePhotoUrl ? (
                  <img
                    src={effectivePhotoUrl}
                    alt={blurActive ? '' : `${resolved.displayName ?? 'Identity'}'s image`}
                    {...(showingPublicPicture ? {
                      referrerPolicy: 'no-referrer' as const,
                      onError: () => setFailedPictureHref(publicPictureUrl),
                    } : {})}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  <Portrait seed={resolved.publicKey} initial={initial} />
                )}
              </div>
            </div>

            <div className="card-name-block">
              {showNameEditor ? (
                // No name set yet — render an inline editable placeholder.
                // MiniIdBadge keeps receiving resolved.displayName (its fallback).
                <input
                  ref={nameInputRef}
                  className="card-name-input"
                  type="text"
                  value={nameInput}
                  onChange={e => setNameInput(e.target.value)}
                  onBlur={() => { void commitName(); }}
                  onKeyDown={handleNameKeyDown}
                  placeholder="Add your name / handle"
                  maxLength={100}
                  aria-label="Add your name or handle"
                  style={{
                    background: 'transparent',
                    border: 'none',
                    borderBottom: '1px dashed var(--border)',
                    color: 'var(--text-muted)',
                    fontSize: 'inherit',
                    fontFamily: 'inherit',
                    fontWeight: 'inherit',
                    width: '100%',
                    outline: 'none',
                    padding: '2px 0',
                    cursor: 'text',
                  }}
                />
              ) : (
                <div className="card-name" title={blurActive ? undefined : resolved.displayName}>{resolved.displayName}</div>
              )}
            </div>
          </div>

          {/* ── Role/type label — the role word stays sharp; a dependant's age
              is identifying, so it blurs with the rest of the identity ── */}
          {canSwitch && !personaNav ? (
            <button
              type="button"
              className="card-type card-type-switch"
              aria-label={`${isDependant ? 'Dependant' : resolved.type}, identity ${(rowIndex ?? arrows!.rowIndex) + 1} of ${arrows!.rowCount}. Switch identity`}
              onClick={e => { e.stopPropagation(); arrows!.openSwitcher(); }}
            >
              {typeLabel}
              <span className="card-type-count" aria-hidden="true">{(rowIndex ?? arrows!.rowIndex) + 1}/{arrows!.rowCount}</span>
              <span className="card-type-chevron" aria-hidden="true">&#8964;</span>
            </button>
          ) : (
            <div className="card-type">{typeLabel}</div>
          )}

          {proAnchorActive && (
            <div className="card-tier-row">
              <button
                onClick={e => {
                  e.stopPropagation();
                  onProPillTap?.();
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: '2px 10px',
                  borderRadius: 10,
                  background: 'var(--accent)',
                  color: 'var(--on-accent)',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  border: 'none',
                  cursor: 'pointer',
                  letterSpacing: '0.03em',
                }}
                aria-label="Pro — tap to open Professional Dashboard"
              >
                Pro
              </button>
            </div>
          )}

          {npubDisplay && (
            <div className="card-npub" aria-hidden={blurActive || undefined} style={blurActive ? { filter: 'blur(6px)', userSelect: 'none' } : undefined}
              onClick={blurActive ? handleRevealTap : undefined} onTouchEnd={blurActive ? handleRevealTap : undefined}>{npubDisplay}</div>
          )}
        </div>

        {/* ── Quick-open: this identity's sign-ins and contacts.
            Dependant rows keep their pairing/dormant surfaces instead. ── */}
        {!ownerHome && !isDependant && ownerCard && (placesLocked || knownPlaceItems || typeof contactsCount === 'number') && (
          <div className="card-quick">
            {places}
            {typeof contactsCount === 'number' && (
              <button
                type="button"
                className="card-contacts-pill"
                onClick={e => { e.stopPropagation(); arrows?.jump(2); }}
                aria-label="Open this identity's contacts"
              >
                <Icon name="users" size={16} className="icon-inline" />
                {contactsCount === 0
                  ? 'Add your first contact'
                  : `${contactsCount} ${contactsCount === 1 ? 'contact' : 'contacts'}`}
                <span className="card-pill-chevron" aria-hidden="true">&rsaquo;</span>
              </button>
            )}
          </div>
        )}

        {readyNotice}

        {childDormant && childSignerKind !== 'unpaired' && (
          <div
            className="card-dormant-notice"
            style={CHILD_NOTICE_STYLE}
          >
            <div style={{ fontWeight: 600, marginBottom: 4 }}>
              {childSignerKind === 'heartwood-unreachable'
                ? CHILD_READY_COPY.unreachableHeading
                : childSignerKind === 'heartwood' || childSignerKind === 'heartwood-connecting' ? 'Your family Heartwood signs for you.' : 'This device is dormant.'}
            </div>
            <div style={{ opacity: 0.8 }}>
              {childSignerKind === 'heartwood-unreachable' ? (
                <>{CHILD_READY_COPY.unreachableBody(guardianName)}</>
              ) : childSignerKind === 'heartwood-connecting' ? (
                <>{CHILD_SIDE_COPY.connectingHeartwood}</>
              ) : childSignerKind === 'heartwood' ? (
                <>
                  Sign-ins from this device go to your family&rsquo;s Heartwood signer. Some may still need{' '}
                  <strong>{guardianName}</strong> to say yes.
                </>
              ) : (
                <>
                  You're signed in as you, but this device can't sign anything yet. Ask{' '}
                  <strong>{guardianName}</strong> to sign for you on their phone.
                </>
              )}
            </div>
          </div>
        )}

        {/* The guardian unpaired this phone: one notice at any stage, in place of the dormant one. */}
        {childSignerKind === 'unpaired' && (
          <div className="card-dormant-notice" role="status" style={CHILD_NOTICE_STYLE}>
            <div style={{ fontWeight: 600, marginBottom: 4 }}>{CHILD_SIDE_COPY.unpaired}</div>
            <div style={{ opacity: 0.8 }}>{CHILD_SIDE_COPY.unpairedBody}</div>
            {onPairAgain && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ marginTop: 8 }}
                onClick={e => { e.stopPropagation(); onPairAgain(); }}
              >
                {CHILD_SIDE_COPY.pairAgain}
              </button>
            )}
          </div>
        )}

        {/* The notice used to be dormant-only, so a child on any other stage never learned the Heartwood was unreachable. */}
        {!childDormant && childSignerKind === 'heartwood-unreachable' && (
          <div className="card-dormant-notice" role="status" style={CHILD_NOTICE_STYLE}>
            <div style={{ fontWeight: 600, marginBottom: 4 }}>{CHILD_READY_COPY.unreachableHeading}</div>
            <div style={{ opacity: 0.8 }}>{CHILD_READY_COPY.unreachableBody(guardianName)}</div>
          </div>
        )}

        {(onHandshake || ownerCard) && (
          <div className="card-actions">
            {ownerCard && (
              <button
                type="button"
                className="btn btn-primary card-action-tile card-scan-btn"
                aria-label="Scan a QR code"
                onClick={e => { e.stopPropagation(); arrows?.jump(5); }}
              >
                <Icon name="qrScan" size={24} />
                Scan
              </button>
            )}
            {onHandshake && <HandshakeButton onStart={onHandshake} />}
            {ownerCard && (
              <button
                type="button"
                className="btn btn-secondary card-action-tile"
                aria-label="Show my QR code"
                onClick={e => { e.stopPropagation(); arrows?.jump(1); }}
              >
                <Icon name="qr" size={24} />
                My QR
              </button>
            )}
          </div>
        )}

        {personaNav?.family && (
          <button type="button" className="home-row home-handover"
            disabled={personaNav.disabled} onClick={personaNav.family} aria-haspopup="dialog">
            <Icon name="smartphone" size={22} />
            <span>Hand over this phone</span>
            <span aria-hidden="true">›</span>
          </button>
        )}
        {ownerHome && (
          <div className="home-rows">
            {(placesLocked || typeof contactsCount === 'number') && (
              <button type="button" className="home-row" onClick={() => placesLocked ? onUnlockRequest?.() : arrows?.jump(2)}>
                <Icon name="users" size={22} />
                <span>Contacts<small>{placesLocked ? 'Unlock to view' : contactsCount === 0 ? 'Add your first contact' : `${contactsCount} saved`}</small></span>
                <span aria-hidden="true">›</span>
              </button>
            )}
            <div className="home-apps" data-blurred={blurActive || undefined}>
              <button type="button" className="home-row" onClick={() => placesLocked ? onUnlockRequest?.() : arrows?.jump(3)}>
                <Icon name="globe" size={22} />
                <span>Apps and sites<small>{placesLocked ? 'Unlock to view' : stripPlaces.length === 0 ? 'No activity yet' :
                  `${stripPlaces.length} ${stripPlaces.length === 1 ? 'entry' : 'entries'}`}</small></span>
                <span aria-hidden="true">›</span>
              </button>
              {!placesLocked && stripPlaces.length > 0 && places}
            </div>
            <button type="button" className="home-row" onClick={() => arrows?.jump(4)}>
              <Icon name="user" size={22} />
              <span>My profile<small>Picture and public key</small></span>
              <span aria-hidden="true">›</span>
            </button>
          </div>
        )}

        {isChildCard && (personaNav || onEnterDependant) && (
          <button type="button" className="home-row home-handover" disabled={!onEnterDependant} onClick={onEnterDependant}>
            <Icon name="user" size={22} />
            <span>Enter <span style={blurActive ? { filter: 'blur(6px)', userSelect: 'none' } : undefined}>{resolved.displayName}</span>’s account<small>Unlock to return</small></span>
            <span aria-hidden="true">›</span>
          </button>
        )}
        {pairingStatus && (
          <button type="button" className="home-row home-pairing" disabled={personaNav?.disabled} onClick={() => arrows?.jump(4)}>
            <Icon name="smartphone" size={22} />
            <span>Phone settings<small>{pairingStatus.paired ? 'Paired' : 'No phone paired'}</small></span>
            <span aria-hidden="true">›</span>
          </button>
        )}
        {childDormant && (
          <div className="card-footer">
            <div className="card-hint">Ask your guardian</div>
          </div>
        )}
      </div>
    </div>
  );
}
