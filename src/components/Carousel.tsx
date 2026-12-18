import { CAROUSEL_COLUMNS } from '../types';
import { useRef, useCallback, useState, useEffect, useLayoutEffect } from 'react';
import type { ReactNode } from 'react';
import type { DependantIdentity, CarouselColumn, CarouselRow, PublicProfileConfig } from '../types';
import { wrapIndex, clampIndex, resolveActiveIdentity, resolveRenameTarget, childModeRowScope } from '../lib/carousel-utils';
import type { ResolvedIdentity } from '../lib/carousel-utils';
import { useSwipeGesture } from '../hooks/useSwipeGesture';
import { shouldShowPairingStatus } from '../lib/carousel-routing';
import { NavDots } from './NavDots';
import { IdentityCard, type KnownPlaceItem } from './IdentityCard';
import { CardStage } from './CardStage';
import { IdentitySwitcher } from './IdentitySwitcher';
import type { IdentityCardProps } from './IdentityCard';
import { QRCard, type QRCardSlots } from './QRCard';
import { SettingsCard, type AvatarResult } from './SettingsCard';
import { CameraCard } from './CameraCard';
import { AddCard } from './AddCard';
import { useRegisterCarouselArrows } from './CarouselArrowContext';
import { computeArrowState } from '../lib/carousel-arrows';
import { childModeBannerAction } from '../lib/child-mode-sign-in';
import type { PictureCrop } from '../lib/picture-crop';
import { type PersonaNavigation, Handover, personaIndices } from './PersonaNav';

interface CarouselProps {
  personaHome?: boolean;
  onHandshake?: (resolved: ResolvedIdentity) => void;
  renderBotCard?: (row: Extract<CarouselRow, { type: 'bot' }>, col: CarouselColumn) => ReactNode;
  renderInviteCard?: (row: CarouselRow, resolved: ResolvedIdentity, renderPublicCard: (slots?: QRCardSlots) => ReactNode) => ReactNode;
  /** Quick-open launcher rows for an owner identity's card (col 0). */
  knownPlacesFor?: (resolved: ResolvedIdentity) => KnownPlaceItem[];
  /** The app is locked: owner cards show one unlock chip in place of the site chips. */
  placesLocked?: boolean;
  onUnlockRequest?: () => void;
  onOpenPlace?: (placeId: string) => void;
  /** Active contacts count for an owner identity, or null to hide the pill. */
  contactsCountFor?: (resolved: ResolvedIdentity) => number | null;
  renderContactsCard?: (row: CarouselRow, resolved: ResolvedIdentity) => ReactNode;
  /** The known-places column (col 3) for an owner identity. */
  renderKnownPlacesCard?: (row: CarouselRow, resolved: ResolvedIdentity) => ReactNode;
  row: number;
  col: CarouselColumn;
  rows: CarouselRow[];
  activeIdentity: ResolvedIdentity;
  animating: boolean;
  onCommit: (row: number, col: CarouselColumn) => void;
  onAnimatingChange: (v: boolean) => void;
  swipeLocked?: boolean;
  onNavigateDeepPage: (page: string, opts?: {
    focusPersona?: string;
    dependantId?: string;
    slotTarget?: 'natural-person' | 'persona' | 'professional-persona' | string;
    /** Section anchor on the destination page (Security & Backup: 'lock' | 'backup'). */
    section?: string;
  }) => void;
  onQRScanned: (data: string) => string | void | Promise<string | void>;
  onEnterChildMode: (dependantId: string) => void;
  onExitChildMode: () => void;
  childMode: boolean;
  childDependant: DependantIdentity | null;
  /**
   * The lock-proof id of the child while child mode is on. A row is the child's
   * only if it carries this dependant; any other row (the guardian's, a sibling's)
   * offers no action in child mode. Null: no child resolved, so no row is the child's.
   */
  stableChildId?: string | null;
  /**
   * The child-mode child's name when the full record is not to hand (a record
   * that will not decrypt): the exit banner still shows, so child mode always
   * has a way out.
   */
  childModeName?: string;
  /** Child mode is only SAVED (locked cold start), not live: show the banner without Exit. */
  childModeSaved?: boolean;
  /**
   * Saved child mode that the PIN exit must be able to clear: the saved read failed
   * (child mode on with no child), or the phone is unlocked yet the restore never took.
   */
  childModeSavedExitable?: boolean;
  /**
   * Saved child mode while locked (cold start, no ring): the banner's "Unlock (PIN)"
   * button. The unlock restores the session as live child mode, with its Exit.
   */
  onUnlockSavedChildMode?: () => void;
  /**
   * Add a persona. Caller does the freshAuth + IDB write. Throws on
   * failure so AddCard can surface the error inline.
   */
  onAddPersona: (displayName: string) => Promise<void>;
  /** A new persona is being derived on the Heartwood right now (AddCard shows the "press and hold" hint). */
  addPersonaHeartwoodHold?: boolean;
  /** Navigate to the Add Dependant page (guardian only). Omit to hide the affordance (e.g. the paired-child surface). */
  onAddDependant?: () => void;
  /**
   * When true on a paired-child install, the carousel renders the
   * dormant surface — no sign
   * affordances, no persona-add. Ignored on the guardian surface.
   */
  childDormant?: boolean;
  /**
   * Which signer covers a dormant paired-child device — passed straight
   * through to IdentityCard's dormant notice (family-bunker §11.1.7).
   */
  childSignerKind?: IdentityCardProps['childSignerKind'];
  /** The unpaired notice's "Pair again" button on a paired-child card. */
  onPairAgain?: () => void;
  /**
   * Guardian display name the guardian's status-publish included, so
   * the dormant copy reads "Ask [Mum]..." rather than the generic
   * "your guardian". Optional — falls back to the generic form.
   */
  cachedGuardianName?: string;
  children?: ReactNode;
  /** Map from dependant id to DependantIdentity, used to compute pairing status. */
  dependantById?: Record<string, DependantIdentity>;
  /** Guardian's phone: the child-direct ready check's notice for a dependant's home card (null: none). */
  readyNoticeFor?: (dependantId: string) => ReactNode;
  /** When true, renders the Pro pill on the owner IdentityCard. */
  proAnchorActive?: boolean;
  /** Called when the Pro pill is tapped — navigates to Professional Dashboard. */
  onProPillTap?: () => void;
  /**
   * Transient confirmation rendered on a dependant's card after the user
   * signs in as one of that dep's personas/extras (set in App.tsx, cleared
   * after a short TTL). Only the row whose id matches `dependantId` shows
   * the chip; other rows ignore it. Undefined when no recent sign-in or
   * when the active card already conveys the keypair on its own.
   */
  recentSignInAck?: { dependantId: string; label: string } | null;
  signingMode?: 'local' | 'bunker' | 'nip07' | 'paired-child';
  /** Number of dependants — surfaces a Family section on the owner NP col-2. */
  dependantsCount?: number;
  /**
   * True when the host install is a paired-child surface
   * (`signingMode === 'paired-child'`). Passed through to col-2's
   * SettingsCard so the gear-fab is suppressed on dep rows — per
   * Appendix B the kid has no consequential actions on their persona
   * card and the §6.6.11 read-only framing is the entire surface.
   */
  isPairedChild?: boolean;

  // ─── Inline SlotProfileFields plumbing — forwarded to SettingsCard. ───
  /** Default Blossom server URL — forwarded to SlotProfileFields. */
  defaultBlossomUrl?: string;
  /** Blossom upload consent flag — forwarded to SlotProfileFields. */
  blossomConsent?: boolean;
  onSavePersonaConfig?: (
    target: 'natural-person' | 'persona' | 'professional-persona' | string,
    config: PublicProfileConfig,
  ) => Promise<void>;
  onRepublishProfile?: (
    target: 'natural-person' | 'persona' | 'professional-persona' | string,
  ) => Promise<void>;
  onUploadPersonaPicture?: (
    file: File,
    kind: 'picture' | 'banner',
    crop?: PictureCrop,
  ) => Promise<{ url: string; sha256: string }>;
  /** Delete a replaced/removed public picture or banner blob. */
  onDeletePublicBlob?: (hash: string, server: string) => Promise<import('../lib/blob-deletion').DeleteOutcome>;
  onUpdateOwnPersonaName?: (
    target: 'natural-person' | 'persona' | 'professional-persona' | string,
    name: string,
  ) => Promise<void>;
  /** Save a new encrypted in-app avatar for a user-side slot. */
  onSetPersonaAvatar?: (
    target: 'natural-person' | 'persona' | 'professional-persona' | string,
    file: File,
    crop?: PictureCrop,
  ) => Promise<AvatarResult>;
  /** Clear the avatar for a user-side slot. */
  onClearPersonaAvatar?: (
    target: 'natural-person' | 'persona' | 'professional-persona' | string,
  ) => Promise<AvatarResult>;
  /** Persist a NIP-05 check result for a user-side slot (device-local, never synced). */
  onNip05Checked?: (
    target: 'natural-person' | 'persona' | 'professional-persona' | string,
    result: import('../lib/nip05-check').Nip05CheckResult,
    checkedAt: number,
  ) => Promise<void>;
  onSaveDepPersonaConfig?: (
    depPubkey: string,
    target: 'natural-person' | 'persona' | string,
    config: PublicProfileConfig,
  ) => Promise<void>;
  onRepublishDepProfile?: (
    depPubkey: string,
    target: 'natural-person' | 'persona' | string,
  ) => Promise<void>;
  onUploadDepPersonaPicture?: (
    depPubkey: string,
    file: File,
    kind: 'picture' | 'banner',
    crop?: PictureCrop,
  ) => Promise<{ url: string; sha256: string }>;
  onUpdateDepName?: (depPubkey: string, name: string) => Promise<void>;
  onUpdateDepPersonaName?: (
    depPubkey: string,
    target: 'natural-person' | 'persona' | string,
    name: string,
  ) => Promise<void>;
  /** Save a new encrypted in-app avatar for a dep slot. */
  onSetDepPersonaAvatar?: (
    depPubkey: string,
    target: 'natural-person' | 'persona' | string,
    file: File,
    crop?: PictureCrop,
  ) => Promise<AvatarResult>;
  /** Clear the avatar for a dep slot. */
  onClearDepPersonaAvatar?: (
    depPubkey: string,
    target: 'natural-person' | 'persona' | string,
  ) => Promise<AvatarResult>;
  /** Persist a NIP-05 check result for a dep slot (device-local, never synced). */
  onDepNip05Checked?: (
    depPubkey: string,
    target: 'natural-person' | 'persona' | string,
    result: import('../lib/nip05-check').Nip05CheckResult,
    checkedAt: number,
  ) => Promise<void>;
  /**
   * When true, identity names and avatars on col-0 IdentityCards are
   * blurred with tap-to-reveal. Forwarded from App.tsx's `blurIdentityNames`
   * (derived from `shouldBlurIdentity(prefs)`). Default: undefined = no blur.
   */
  blurIdentityNames?: boolean;
  /**
   * Called when an unnamed persona commits a name from the inline editor on
   * the owner IdentityCard. Wired in App.tsx to `updateDisplayName(...)`.
   *
   * `target` is the slot of the ROW that was edited (`resolveRenameTarget`),
   * never the identity's primary keypair — the two differ on every
   * persona-primary install, where renaming from the real-identity row used to
   * rename the persona instead. Rows the owner handler must not write to
   * (dependants, `add`) never get the editor at all.
   * May be async.
   */
  onRenameActive?: (target: string, name: string) => void | Promise<void>;
}

/**
 * Returns a stable, identity-specific string for use as a React `key` on
 * the settled (current-screen) IdentityCard. Keying on this value causes
 * React to remount the card — resetting its local `revealed` state — whenever
 * the displayed identity changes, fixing the shoulder-surf leak where a
 * revealed card's blur persisted after a vertical row swipe.
 *
 * Encoding:
 *   - natural-person / persona rows:    "<type>:<identity.publicKey>"
 *   - extra-persona:                    "extra-persona:<personaIndex>:<publicKey>"
 *   - dependant / dependant-persona:    "<type>:<dependant.id>"
 *   - dependant-extra-persona:          "dependant-extra-persona:<personaIndex>:<dependant.id>"
 *   - add:                              type literal (single stable card)
 *
 * We include the row *type* in the key so that NP and Persona rows of the
 * SAME identity (same publicKey) each get their own IdentityCard instance —
 * they are visually distinct cards on adjacent rows.
 */
function identityCardKey(row: CarouselRow): string {
  switch (row.type) {
    case 'bot': return `bot:${row.bot.publicKey}`;
    case 'natural-person':
    case 'persona':
      return `${row.type}:${row.identity.naturalPerson.publicKey}`;
    case 'extra-persona':
      return `extra-persona:${row.identity.extraPersonas![row.personaIndex].publicKey}`;
    case 'dependant':
    case 'dependant-persona':
      return `${row.type}:${row.dependant.id}`;
    case 'dependant-extra-persona':
      return `dependant-extra-persona:${row.dependant.extraPersonas![row.personaIndex].publicKey}`;
    case 'add':
      // Single stable card per type, no identity payload.
      return row.type;
  }
  // Exhaustiveness guard: a future CarouselRow variant must add an explicit
  // key here (else it would silently share one card instance and leak state).
  const _exhaustive: never = row;
  return (_exhaustive as CarouselRow).type;
}

/**
 * Every handler the settings column has for changing a name, an avatar or a
 * public profile (and for uploading or checking one). In child mode the column
 * is handed none of them: the child sees it read only, and a stale call has
 * nothing to reach. Spreading the object keeps the guardian's props unchanged.
 */
function writers(props: CarouselProps) {
  return {
    onSavePersonaConfig: props.onSavePersonaConfig,
    onRepublishProfile: props.onRepublishProfile,
    onUploadPersonaPicture: props.onUploadPersonaPicture,
    onDeletePublicBlob: props.onDeletePublicBlob,
    onUpdateOwnPersonaName: props.onUpdateOwnPersonaName,
    onSetPersonaAvatar: props.onSetPersonaAvatar,
    onClearPersonaAvatar: props.onClearPersonaAvatar,
    onNip05Checked: props.onNip05Checked,
    onSaveDepPersonaConfig: props.onSaveDepPersonaConfig,
    onRepublishDepProfile: props.onRepublishDepProfile,
    onUploadDepPersonaPicture: props.onUploadDepPersonaPicture,
    onUpdateDepName: props.onUpdateDepName,
    onUpdateDepPersonaName: props.onUpdateDepPersonaName,
    onSetDepPersonaAvatar: props.onSetDepPersonaAvatar,
    onClearDepPersonaAvatar: props.onClearDepPersonaAvatar,
    onDepNip05Checked: props.onDepNip05Checked,
  };
}

function renderCard(
  row: CarouselRow,
  col: CarouselColumn,
  resolved: ResolvedIdentity,
  props: CarouselProps,
  /** Position of `row` in the ring, for the card's own "2/4" pill. */
  rowIndex: number,
  /** The card the user is looking at and not mid-transition. The incoming neighbour is never live. */
  live: boolean,
  personaNav?: PersonaNavigation,
): ReactNode {
  // Persistent "+ Add" prompt at the bottom of the ring. Non-columnar —
  // all columns render the same card. Variants:
  //  - 'guardian' = top-level surface; both Add persona + Add someone-you-look-after.
  //  - 'child'    = guardian acting-as a dependant (carousel child-mode); persona-only.
  //  - 'paired-child' = the kid's OWN device. Informational only; the kid
  //                     can't create personas — those are derived guardian-side
  //                     and arrive via the persona-inventory sync. We render
  //                     this even when childDormant so the kid still sees an
  //                     explanation instead of a blank screen.
  // A row that is not the child's, while the phone is in child mode (the
  // guardian's ring can show for a moment around a lock): its card, and nothing
  // behind it. No bot card, no QR, contacts, places, settings or camera.
  const foreign = childModeRowScope(row, props.childMode, props.stableChildId ?? null) === 'foreign';
  if (foreign && (col !== 0 || row.type === 'bot')) return null;
  if (row.type === 'bot') return props.renderBotCard?.(row, col) ?? null;
  if (row.type === 'add') {
    if (props.signingMode === 'paired-child') {
      return <AddCard context="paired-child" onAddPersona={props.onAddPersona} guardianName={props.cachedGuardianName} />;
    }
    if (props.childDormant) return null;
    return (
      <AddCard
        context={props.childMode ? 'child' : 'guardian'}
        onAddPersona={props.onAddPersona}
        heartwoodHold={props.addPersonaHeartwoodHold}
        onAddDependant={props.childMode ? undefined : props.onAddDependant}
      />
    );
  }
  // Null for dependant rows and `add` — those must never reach the owner
  // identity's rename handler, so the inline editor is not offered there.
  const renameTarget = resolveRenameTarget(row);

  // The identity's backdrop travels with it across every card of the ring.
  const node = (() => {
    switch (col) {
      case 0: {
        const pairingStatus = shouldShowPairingStatus(row.type, props.childMode, props.signingMode) && row.type === 'dependant'
          ? (props.dependantById?.[row.dependant.id]?.bunkerEndpoint?.authorizedClientPubkey
              ? { paired: true as const }
              : { paired: false as const })
          : null;
        const recentSignInLabel = (row.type === 'dependant' && props.recentSignInAck?.dependantId === row.dependant.id)
          ? props.recentSignInAck.label
          : undefined;
        return (
          <IdentityCard
            key={identityCardKey(row)}
            personaNav={personaNav}
            onEnterDependant={row.type === 'dependant' && !props.childMode && !props.isPairedChild && live && !props.animating && !props.swipeLocked
              ? () => props.onEnterChildMode(row.dependant.id) : undefined}
            row={row}
            onHandshake={props.onHandshake && !foreign ? () => props.onHandshake!(resolved) : undefined}
            foreign={foreign}
            resolved={resolved}
            childMode={props.childMode}
            childDormant={props.childDormant}
            childSignerKind={props.childSignerKind}
            onPairAgain={props.onPairAgain}
            cachedGuardianName={props.cachedGuardianName}
            pairingStatus={pairingStatus}
            readyNotice={row.type === 'dependant' ? props.readyNoticeFor?.(row.dependant.id) : undefined}
            // TODO: resolve photoHash → URL via local cache or Blossom server. Tracked as follow-up.
            photoUrl={null}
            proAnchorActive={row.type === 'natural-person' && !foreign ? props.proAnchorActive : false}
            onProPillTap={row.type === 'natural-person' && !foreign ? props.onProPillTap : undefined}
            knownPlaceItems={foreign ? undefined : props.knownPlacesFor?.(resolved)}
            placesLocked={props.placesLocked}
            onUnlockRequest={props.onUnlockRequest}
            onOpenPlace={props.onOpenPlace}
            contactsCount={foreign ? null : props.contactsCountFor?.(resolved) ?? null}
            recentSignInLabel={recentSignInLabel}
            blurIdentityNames={props.blurIdentityNames}
            rowIndex={rowIndex}
            onRenameActive={renameTarget && props.onRenameActive && !foreign && !props.isPairedChild
              ? (name: string) => props.onRenameActive!(renameTarget, name)
              : undefined}
          />
        );
      }
      case 1: {
        const renderPublicCard = (slots?: QRCardSlots) => (
          <QRCard
            // Per-row remount (same pattern as IdentityCard at case 0): the
            // carousel reuses this positional instance across vertical swipes, so
            // without a row-keyed remount QRCard's local state (contactKey,
            // customFields) would carry one persona's contact-share key onto the
            // next persona's QR. Keying on the row forces a fresh slot each swipe.
            key={identityCardKey(row)}
            resolved={resolved}
            tabs={slots?.tabs}
            footer={slots?.footer}
          />
        );
        // Child mode shows the child's npub as a plain QR: the invite card creates a
        // standing invite in the guardian's own invite vault.
        if (props.childMode) return renderPublicCard();
        return props.renderInviteCard?.(row, resolved, renderPublicCard) ?? renderPublicCard();
      }
      case 2:
        return props.renderContactsCard?.(row, resolved) ?? null;
      case 3:
        return props.renderKnownPlacesCard?.(row, resolved) ?? null;
      case 4:
        return (
          <SettingsCard
            resolved={resolved}
            row={row}
            childMode={props.childMode}
            isPairedChild={props.isPairedChild ?? false}
            childSignerKind={props.childSignerKind}
            onNavigateDeepPage={props.onNavigateDeepPage}
            dependantsCount={props.dependantsCount ?? 0}
            defaultBlossomUrl={props.defaultBlossomUrl}
            blossomConsent={props.blossomConsent}
            {...(props.childMode ? {} : writers(props))}
          />
        );
      case 5:
        return (
          <CameraCard
            resolved={resolved}
            onQRScanned={props.onQRScanned}
            live={live}
          />
        );
    }
  })();
  // The camera feed covers the whole card, so the backdrop has nothing to show there.
  if (col === 5) return node;
  return <CardStage pubkey={resolved.publicKey || undefined} blur={props.blurIdentityNames}>{node}</CardStage>;
}

/**
 * The neighbour screen mounted alongside the current one.
 *
 * `baseX`/`baseY` are the FULLY-OFFSCREEN resting offsets for the incoming
 * screen (one viewport width/height on the side the card is arriving from).
 * Its live transform is always `base + dragOffset`, so at rest during a drag
 * of `dx` it sits at `baseX + dx` — i.e. it follows the finger.
 */
interface IncomingCard {
  row: number;
  col: CarouselColumn;
  baseX: number;
  baseY: number;
}

/**
 * "Viewing as: <child> / Exit (PIN)". Shown whenever child mode is on, even
 * without the child's full record, so the PIN exit is always reachable. With no
 * `onExit` (child mode only saved, still locked) it offers `onUnlock` instead:
 * the PIN exit needs the live, unlocked child mode, which unlocking restores.
 */
export function ChildModeBanner({ name, blur, onExit, onUnlock }: { name: string; blur: boolean; onExit?: () => void; onUnlock?: () => void }) {
  return (
    <div className="child-banner">
      <span>Viewing as:{' '}
        <span style={blur ? { filter: 'blur(6px)', userSelect: 'none' } : undefined}>{name || 'a child'}</span>
      </span>
      {onExit ? (
        <button className="child-banner-exit" onClick={onExit}>
          Exit (PIN)
        </button>
      ) : onUnlock ? (
        <button className="child-banner-exit" onClick={onUnlock}>
          Unlock (PIN)
        </button>
      ) : null}
    </div>
  );
}

export function Carousel(props: CarouselProps) {
  const bannerAction = childModeBannerAction({
    live: props.childMode, saved: !!props.childModeSaved, savedExitable: !!props.childModeSavedExitable,
  });
  const { row, col, rows, animating, onCommit, onAnimatingChange, swipeLocked } = props;

  const viewportRef = useRef<HTMLDivElement>(null);
  const currentScreenRef = useRef<HTMLDivElement>(null);
  const incomingScreenRef = useRef<HTMLDivElement>(null);
  const swipeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const snapBackTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transitionInFlight = useRef(false);
  const animationFrames = useRef<number[]>([]);
  const stopTransitionListener = useRef<(() => void) | null>(null);

  const [incomingCard, setIncomingCard] = useState<IncomingCard | null>(null);

  /**
   * Synchronous mirror of `incomingCard`. The gesture handlers run between
   * React renders (many per second during a drag), so they can't read the
   * state variable to decide whether the neighbour they need is already
   * mounted — they read this instead.
   */
  const incomingRef = useRef<IncomingCard | null>(null);

  /**
   * Live drag offset applied on top of the incoming screen's base offset.
   * Read at render time so a re-render mid-drag/mid-animation re-computes the
   * SAME transform the imperative handlers last wrote (rather than snapping
   * the screen back to its mount-time position).
   */
  const dragOffsetRef = useRef({ x: 0, y: 0 });

  const setIncoming = useCallback((next: IncomingCard | null) => {
    incomingRef.current = next;
    setIncomingCard(next);
  }, []);

  const clearSnapBackTimeout = useCallback(() => {
    if (snapBackTimeoutRef.current) {
      clearTimeout(snapBackTimeoutRef.current);
      snapBackTimeoutRef.current = null;
    }
  }, []);

  /**
   * Which row/col a swipe in `direction` on `axis` would land on, or null when
   * the move is illegal (vertical edge / single row) and the card should just
   * snap back. Shared by the drag pre-mount and the release commit so the
   * neighbour that was pre-rasterised is exactly the one that gets committed.
   */
  const isPersonaHome = (index: number, column: CarouselColumn) =>
    props.personaHome && !props.childMode && column === 0 && personaIndices(rows).includes(index);
  const personaHome = isPersonaHome(row, col);
  const resolveTarget = useCallback((
    axis: 'h' | 'v',
    direction: -1 | 1,
  ): { row: number; col: CarouselColumn } | null => {
    // Keep the tools ring for a single persona. With several, horizontal
    // swipes on Home stay within the owner's personas, including at the ends.
    if (personaHome && axis === 'h') {
      const indices = personaIndices(rows);
      if (indices.length > 1) return { row: indices[wrapIndex(indices.indexOf(row) - direction, indices.length)], col };
    }
    // Do not change identity under a displayed code or an active scanner.
    if (props.personaHome && axis === 'v' && (col === 1 || col === 5)) return null;
    if (axis === 'h') {
      // Horizontal wraps — five columns form a loop. Every row is now an identity
      // (or the add) row, so there are no non-columnar rows to guard against.
      return { row, col: wrapIndex(col + (direction === -1 ? 1 : -1), CAROUSEL_COLUMNS.length) as CarouselColumn };
    }
    // Vertical is linear — hard stop at top (natural-person) and bottom
    // (last dependant / persona). Snap back when the user swipes past an edge.
    if (rows.length <= 1) return null;
    const requested = row + (direction === -1 ? 1 : -1);
    const newRow = clampIndex(requested, rows.length);
    if (newRow === row) return null;
    return { row: newRow, col };
  }, [row, col, rows, personaHome, props.personaHome]);

  // Reset the current screen's inline transform after each commit so the newly
  // rendered card starts centred. Without this, the outgoing transform persists
  // on the stable DOM node and the viewport blanks on the next swipe.
  useLayoutEffect(() => {
    // An external identity change cancels an unfinished slide, so its old
    // destination cannot overwrite the new selection when the timer fires.
    if (transitionInFlight.current) {
      transitionInFlight.current = false;
      if (swipeTimeoutRef.current) clearTimeout(swipeTimeoutRef.current);
      animationFrames.current.forEach(cancelAnimationFrame);
      animationFrames.current = [];
      stopTransitionListener.current?.();
      stopTransitionListener.current = null;
      setIncoming(null);
      onAnimatingChange(false);
    }
    if (!currentScreenRef.current) return;
    currentScreenRef.current.style.transition = 'none';
    currentScreenRef.current.style.transform = 'translate(0, 0)';
  }, [row, col]);

  // `animating` lives in useCarousel and outlives this component. A Carousel
  // that unmounts mid-slide (a lock) cancels the slide below, so it must also
  // clear the flag: nothing else will, and home stays inert until the app is
  // killed. The ref keeps the cleanup on the latest callback.
  const onAnimatingChangeRef = useRef(onAnimatingChange);
  onAnimatingChangeRef.current = onAnimatingChange;
  useEffect(() => () => {
    if (swipeTimeoutRef.current) clearTimeout(swipeTimeoutRef.current);
    if (snapBackTimeoutRef.current) clearTimeout(snapBackTimeoutRef.current);
    animationFrames.current.forEach(cancelAnimationFrame);
    stopTransitionListener.current?.();
    if (transitionInFlight.current) {
      transitionInFlight.current = false;
      onAnimatingChangeRef.current(false);
    }
  }, []);

  /**
   * Live drag. Beyond moving the current screen this MOUNTS the neighbour for
   * the current drag direction and lets it follow the finger.
   *
   * Why: the incoming screen used to be created at release time, and a phone
   * cannot rasterise a fresh card (blurred box-shadow layer, QR canvas, fonts)
   * within a frame — measured on device, the compositor animated an invisible
   * layer for ~300ms and the card popped in ~75% of the way through the slide,
   * with an empty viewport in between. Mounting it during the drag gives it
   * 100–500ms to rasterise before it has to move, and doubles as the peek
   * affordance.
   */
  const handleDrag = useCallback((axis: 'h' | 'v', dx: number, dy: number) => {
    if (animating || transitionInFlight.current || !currentScreenRef.current) return;

    // A fresh drag supersedes any pending unmount from the last snap-back.
    clearSnapBackTimeout();

    const offset = axis === 'h' ? dx : dy;
    dragOffsetRef.current = { x: axis === 'h' ? dx : 0, y: axis === 'v' ? dy : 0 };

    currentScreenRef.current.style.transition = 'none';
    currentScreenRef.current.style.transform = axis === 'h'
      ? `translate(${dx}px, 0)`
      : `translate(0, ${dy}px)`;

    const vp = viewportRef.current;
    if (!vp || offset === 0) return;

    const direction: -1 | 1 = offset < 0 ? -1 : 1;
    const target = resolveTarget(axis, direction);
    if (!target) {
      // Vertical edge — nothing to arrive, and a direction reversal mid-drag
      // must drop whatever the other direction had mounted.
      if (incomingRef.current) setIncoming(null);
      return;
    }

    const baseX = axis === 'h' ? -direction * vp.clientWidth : 0;
    const baseY = axis === 'v' ? -direction * vp.clientHeight : 0;

    const mounted = incomingRef.current;
    if (
      !mounted
      || mounted.row !== target.row
      || mounted.col !== target.col
      || mounted.baseX !== baseX
      || mounted.baseY !== baseY
    ) {
      // First mount for this direction (or the user reversed and needs the
      // other neighbour). The render below positions it at base + this same
      // offset, so it appears already following the finger.
      setIncoming({ row: target.row, col: target.col, baseX, baseY });
      return;
    }

    const incoming = incomingScreenRef.current;
    if (!incoming) return;
    incoming.style.transition = 'none';
    incoming.style.transform =
      `translate(${baseX + dragOffsetRef.current.x}px, ${baseY + dragOffsetRef.current.y}px)`;
  }, [animating, resolveTarget, setIncoming, clearSnapBackTimeout]);

  const handleSnapBack = useCallback(() => {
    const snap = 'transform 0.25s ease';
    if (currentScreenRef.current) {
      currentScreenRef.current.style.transition = snap;
      currentScreenRef.current.style.transform = 'translate(0, 0)';
    }

    const mounted = incomingRef.current;
    // Offset 0 ⇒ the incoming's rendered transform is its base (fully
    // offscreen), matching the animation target below.
    dragOffsetRef.current = { x: 0, y: 0 };
    if (!mounted) return;

    const incoming = incomingScreenRef.current;
    if (incoming) {
      incoming.style.transition = snap;
      incoming.style.transform = `translate(${mounted.baseX}px, ${mounted.baseY}px)`;
    }
    // Unmount once it's offscreen again — never leave a stale neighbour
    // mounted, or the next drag would reuse a screen for the wrong direction.
    clearSnapBackTimeout();
    snapBackTimeoutRef.current = setTimeout(() => {
      snapBackTimeoutRef.current = null;
      setIncoming(null);
    }, 250);
  }, [clearSnapBackTimeout, setIncoming]);

  /**
   * Slide to an explicit `target` along `axis` in `direction`. Shared by the
   * neighbour swipe (`handleSwipe`) and the direct jumps (a tile on the card
   * opening a column, the identity switcher picking a row), so every move
   * through the ring animates the same way.
   */
  const slideTo = useCallback((axis: 'h' | 'v', direction: -1 | 1, target: { row: number; col: CarouselColumn }, dx: number, dy: number) => {
    if (animating || transitionInFlight.current) return;
    const { row: newRow, col: newCol } = target;

    transitionInFlight.current = true;
    onAnimatingChange(true);

    const vp = viewportRef.current;
    const current = currentScreenRef.current;
    if (!vp || !current) {
      transitionInFlight.current = false;
      onAnimatingChange(false);
      return;
    }

    clearSnapBackTimeout();

    // Keyboard/arrows pass a synthetic swipe distance. With no live drag,
    // both cards must start flush rather than jumping 60px into the slide.
    const wasDragged = incomingRef.current !== null;
    const curDx = wasDragged && axis === 'h' ? dx : 0;
    const curDy = wasDragged && axis === 'v' ? dy : 0;
    const baseX = axis === 'h' ? (-direction * vp.clientWidth) : 0;
    const baseY = axis === 'v' ? (-direction * vp.clientHeight) : 0;
    const outX = axis === 'h' ? (direction * vp.clientWidth) : 0;
    const outY = axis === 'v' ? (direction * vp.clientHeight) : 0;

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      stopTransitionListener.current?.();
      stopTransitionListener.current = null;
      if (swipeTimeoutRef.current) clearTimeout(swipeTimeoutRef.current);
      swipeTimeoutRef.current = null;
      transitionInFlight.current = false;
      // Keyed screens promote the already-painted incoming component. Its
      // local state, QR canvas and effects survive the handover.
      onCommit(newRow, newCol);
      setIncoming(null);
    };

    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      finish();
      return;
    }

    const runAnimation = () => {
      animationFrames.current = [];
      const incoming = incomingScreenRef.current;
      if (!incoming) {
        transitionInFlight.current = false;
        onAnimatingChange(false);
        setIncoming(null);
        return;
      }
      const transition = 'transform 280ms cubic-bezier(0.22, 0.61, 0.36, 1)';
      const onEnd = (event: TransitionEvent) => {
        if (event.target === incoming && event.propertyName === 'transform') finish();
      };
      incoming.addEventListener('transitionend', onEnd);
      stopTransitionListener.current = () => incoming.removeEventListener('transitionend', onEnd);
      current.style.transition = transition;
      current.style.transform = `translate(${outX}px, ${outY}px)`;
      dragOffsetRef.current = { x: -baseX, y: -baseY };
      incoming.style.transition = transition;
      incoming.style.transform = 'translate(0, 0)';
      // transitionend follows the compositor; the timeout covers interrupted
      // or backgrounded WebViews where the event can be dropped.
      swipeTimeoutRef.current = setTimeout(finish, 340);
    };

    const mounted = incomingRef.current;
    const alreadyMounted = !!mounted
      && mounted.row === newRow
      && mounted.col === newCol
      && mounted.baseX === baseX
      && mounted.baseY === baseY
      && !!incomingScreenRef.current;

    if (alreadyMounted) {
      // Pre-mounted during the drag and already rasterised — animate straight
      // from where the finger left it. No setState, no double-rAF wait.
      runAnimation();
      return;
    }

    // Nothing pre-mounted (keyboard arrows, DesktopFrame arrow buttons,
    // programmatic navigation): mount it now and wait two frames as before.
    dragOffsetRef.current = { x: curDx, y: curDy };
    setIncoming({ row: newRow, col: newCol, baseX, baseY });
    animationFrames.current = [requestAnimationFrame(() => {
      animationFrames.current = [requestAnimationFrame(runAnimation)];
    })];
  }, [animating, onCommit, onAnimatingChange, setIncoming, clearSnapBackTimeout]);

  const handleSwipe = useCallback((axis: 'h' | 'v', direction: -1 | 1, dx: number, dy: number) => {
    if (animating || transitionInFlight.current) return;
    const target = resolveTarget(axis, direction);
    if (!target) {
      handleSnapBack();
      return;
    }
    slideTo(axis, direction, target, dx, dy);
  }, [animating, resolveTarget, handleSnapBack, slideTo]);

  /** Slide straight to a column on the current row, in the shorter direction round the loop. */
  const jumpToCol = useCallback((toCol: CarouselColumn) => {
    if (toCol === col) return;
    const forward = (toCol - col + CAROUSEL_COLUMNS.length) % CAROUSEL_COLUMNS.length;
    const direction: -1 | 1 = forward <= CAROUSEL_COLUMNS.length / 2 ? -1 : 1;
    slideTo('h', direction, { row, col: toCol }, 0, 0);
  }, [col, row, slideTo]);

  /** Slide vertically to another identity row, keeping the column. */
  const jumpToRow = useCallback((toRow: number) => {
    if (toRow === row || toRow < 0 || toRow >= rows.length) return;
    slideTo('v', toRow > row ? -1 : 1, { row: toRow, col }, 0, 0);
  }, [row, col, rows.length, slideTo]);

  const [handover, setHandover] = useState(false);
  const family = rows.some(r => r.type === 'dependant');
  // Paint the same layout on both sides of the transition. Only the
  // current card accepts input.
  const personaNav = (index: number, column: CarouselColumn, active: boolean): PersonaNavigation | undefined => {
    if (!props.personaHome || props.childMode || column !== 0) return;
    const personas = personaIndices(rows);
    const slot = personas.indexOf(index);
    if (slot < 0 && rows[index]?.type !== 'natural-person' && rows[index]?.type !== 'dependant') return;
    return {
      position: slot < 0 ? null : slot + 1,
      count: personas.length,
      disabled: !active || animating || !!swipeLocked,
      family: family && (slot >= 0 || rows[index].type === 'natural-person') ? () => setHandover(true) : undefined,
    };
  };
  const currentNav = personaNav(row, col, true);
  const handingOver = handover && !!currentNav?.family && !currentNav.disabled;
  const [switcherOpen, setSwitcherOpen] = useState(false);
  useEffect(() => { setSwitcherOpen(false); setHandover(false); }, [row, col, swipeLocked]);

  const handleTap = useCallback(() => {
    // A gesture that locked an axis (mounting a neighbour) but ended under the
    // tap threshold still arrives here — settle both screens before acting so
    // no stale neighbour is left mounted. No-op when nothing was dragged.
    handleSnapBack();
    const currentRow = rows[row];
    // Guardian Home has an explicit Enter button. A stray tap elsewhere
    // must not put the phone into a mode that requires a PIN to leave.
    if (!props.personaHome && currentRow?.type === 'dependant' && !props.childMode && col === 0) {
      props.onEnterChildMode(currentRow.dependant.id);
      return;
    }
    // No tap-to-navigate on the Add card — the two choice buttons
    // (Add persona / Add dependant) require an explicit tap to disambiguate.
  }, [rows, row, col, props, handleSnapBack]);

  const [longPressEngaged, setLongPressEngaged] = useState(false);

  useSwipeGesture({
    onSwipe: handleSwipe,
    onSnapBack: handleSnapBack,
    onDrag: handleDrag,
    onTap: handleTap,
    onLongPressEngage: () => setLongPressEngaged(true),
    onLongPressRelease: () => setLongPressEngaged(false),
    disabled: animating || !!swipeLocked || switcherOpen || !!handingOver,
  });

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // The switcher sheet owns the keyboard while it is open.
      if (switcherOpen || handingOver) return;
      if (animating || swipeLocked) return;
      if (e.target instanceof HTMLElement && (e.target.isContentEditable || e.target.closest('input, textarea, select'))) return;
      // Enter on a focused control activates that control; it must not also
      // run the card's tap (which enters child mode on a dependant).
      const onControl = e.target instanceof Element && !!e.target.closest('button, a, [role="button"], [role="menuitem"], [role="link"]');
      if (e.key === 'ArrowLeft') handleSwipe('h', 1, -60, 0);
      if (e.key === 'ArrowRight') handleSwipe('h', -1, 60, 0);
      if (e.key === 'ArrowUp') { e.preventDefault(); handleSwipe('v', 1, 0, -60); }
      if (e.key === 'ArrowDown') { e.preventDefault(); handleSwipe('v', -1, 0, 60); }
      if (e.key === 'Enter' && !onControl) handleTap();
      if (e.key === 'Escape' && props.childMode) props.onExitChildMode();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [animating, swipeLocked, switcherOpen, handingOver, handleSwipe, handleTap, props]);

  const registerArrows = useRegisterCarouselArrows();
  useEffect(() => {
    registerArrows({
      left: () => handleSwipe('h', 1, -60, 0),   // prev card  (ArrowLeft)
      right: () => handleSwipe('h', -1, 60, 0),  // next card  (ArrowRight)
      up: () => handleSwipe('v', 1, 0, -60),     // prev identity (ArrowUp)
      down: () => handleSwipe('v', -1, 0, 60),   // next identity (ArrowDown)
      jump: jumpToCol,
      openSwitcher: () => setSwitcherOpen(true),
      rowIndex: row,
      rowCount: rows.length,
      ...computeArrowState(row, rows.length),
      ...(props.personaHome && (col === 1 || col === 5) ? { upDisabled: true, downDisabled: true } : {}),
    });
    return () => registerArrows(null);
  }, [registerArrows, handleSwipe, jumpToCol, row, rows.length, col, props.personaHome]);

  return (
    <div className="carousel-viewport" data-theme="dark" data-carousel-cell={`${row}:${col}`} aria-busy={animating} ref={viewportRef}>
      <div
        key={`${row}:${col}`}
        inert={animating || undefined}
        className={`carousel-screen${longPressEngaged ? ' carousel-screen-engaged' : ''}`}
        ref={currentScreenRef}
      >
        {rows[row] && renderCard(rows[row], col, props.activeIdentity, props, row, !animating,
          currentNav)}
      </div>

      {incomingCard && rows[incomingCard.row] && (
        <div
          key={`${incomingCard.row}:${incomingCard.col}`}
          className="carousel-screen"
          inert
          aria-hidden="true"
          ref={incomingScreenRef}
          data-testid="carousel-incoming-screen"
          style={{
            transform: `translate(${incomingCard.baseX + dragOffsetRef.current.x}px, ${incomingCard.baseY + dragOffsetRef.current.y}px)`,
            transition: 'none',
          }}
        >
          {renderCard(
            rows[incomingCard.row],
            incomingCard.col,
            resolveActiveIdentity(rows[incomingCard.row]),
            props,
            incomingCard.row,
            false,
            personaNav(incomingCard.row, incomingCard.col, false),
          )}
        </div>
      )}

      {(!personaHome || personaIndices(rows).length < 2) && <NavDots col={col} row={row} rows={rows} />}
      {handingOver && <Handover rows={rows} blur={props.blurIdentityNames}
        close={() => setHandover(false)} enter={id => { setHandover(false); props.onEnterChildMode(id); }} />}

      {switcherOpen && (
        <IdentitySwitcher
          groupPersonas={props.personaHome && !props.childMode && col === 0}
          rows={rows}
          current={row}
          blurIdentityNames={props.blurIdentityNames}
          surface={props.signingMode === 'paired-child' ? 'paired-child' : props.childMode ? 'child' : 'guardian'}
          onPick={toRow => { setSwitcherOpen(false); jumpToRow(toRow); }}
          onClose={() => setSwitcherOpen(false)}
        />
      )}

      {(props.childMode || props.childModeSaved) && (
        <ChildModeBanner
          name={props.childDependant?.displayName || props.childModeName || ''}
          blur={!!props.blurIdentityNames}
          onExit={bannerAction === 'exit' ? props.onExitChildMode : undefined}
          onUnlock={bannerAction === 'unlock' ? props.onUnlockSavedChildMode : undefined}
        />
      )}

      {props.children}
    </div>
  );
}
