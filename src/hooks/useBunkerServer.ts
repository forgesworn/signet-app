import { isKinterestAuthority, parseKinterestRequest, confirmKinterest, kinterestDescription } from '../lib/kinterest-authority';
/**
 * NIP-46 bunker server hook (Phase 2; multi-identity
 * routing added later).
 *
 * When `enabled` is true AND at least one route is provided with a valid
 * relay URL, opens a WebSocket to the relay, subscribes for kind-24133
 * events `p`-tagged with any of the route pubkeys, decrypts each into an
 * inbound NIP-46 request using the matching route's backend, and dispatches:
 *
 * - **`sign_event`**: if the route is the guardian's and the client has
 *   `allowAlways: true` in IDB, sign and publish the response immediately.
 *   Otherwise, surface the request via `pendingApproval` for user decision.
 * - **Silent crypto methods** (nip04_* / nip44_*): served only after the
 *   owner/dependant policy gates pass. No approval prompt path exists for
 *   these transport-level methods.
 * - **Management methods** (ping / switch_relays / logout / get_public_key):
 *   respond directly according to NIP-46.
 *
 * Approval callbacks:
 * - `approveOnce(handle)` — signs + publishes the response without persisting.
 * - `approveAlways(handle)` — same + saves `allowAlways: true` on the client
 *   record (guardian routes only — dependant routes use the `grants` store
 *   instead).
 * - `deny(handle)` — publishes `error: "user denied"`. Not persisted.
 * - `clearApproval(handle)` — drops the request and publishes `error:
 *   "request expired"`; writes no row, grant, audit event or lastSeenAt (on
 *   Android, sending the answer also records it as answered).
 *
 * **Routing:**
 * - `handleInboundEvent` finds the matching route by the event's `p` tag and
 *   uses that route's backend for decrypt + sign. Requests addressed to a
 *   pubkey outside the route list are dropped.
 * - `pendingApproval.route` carries the dependantId (or null for guardian)
 *   so the UI can frame the prompt accordingly.
 *
 * **Concurrency:** one outstanding approval at a time (busy guard) across
 * ALL routes — matches the mobile holodeck OQ8 decision (serial approval
 * modals). Additional requests during a pending approval are rejected
 * with `error: "busy"`. Future work may add a FIFO queue.
 *
 * **Security invariants:**
 * - Never auto-approves on timeout.
 * - Private-key material flows only through the backends provided at hook
 *   init; all nip44Encrypt/Decrypt + signEvent calls delegate.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { NostrEvent } from 'signet-protocol';
import { verifyEvent } from 'nostr-tools/pure';
import type { Event as NTEvent } from 'nostr-tools/pure';
import type { DecryptingSigningBackend } from '../lib/signing-backend';
import {
  parseInboundRequest,
  INVALID_NIP46_REQUEST,
  parseSignEventTemplate,
  describeEventTemplate,
  buildResponseEvent,
} from '../lib/nip46-server';
import type { UnsignedEvent } from 'signet-protocol';
import type { AutonomyStage, RememberedGrant, GrantSchedule } from '../types';
import { intersectSchedules, isWithinSchedule } from '../lib/grant-schedule';
import { inferScope, inferOrigin, type Scope } from '../lib/scope-inference';
import { resolvePolicy, isOriginScopedScope, dependantAllowAlwaysPersists } from '../lib/autonomy-gate';
import { checkRateLimit, type RateLimitState } from '../lib/rate-limit';
import type { AuditEventParams } from '../lib/audit';
import { connectMetadataParam, parseConnectMetadata, pairingMatches } from '../lib/app-bunker-routing';
import { isValidRelayUrl } from '../lib/relay-url';
import { ownerRoutePubkeyMismatch, ownerRouteNip44Authorised } from '../lib/persona-bunker-routes';
import { describeCryptoRequest, isDecryptMethod, runBunkerCrypto, type BunkerCryptoMethod } from '../lib/bunker-crypto-approval';
import { childGateWireError, type ChildRouteGate } from '../lib/child-bunker';
import { childModeHoldsRoute } from '../lib/child-mode-entry';
import type { ChildModeState } from '../lib/child-mode-sign-in';
import { withRequestCreatedAt } from '../lib/signing-backend';
import * as db from '../lib/db';
import { parseNip46Permissions, nip46PermissionAllows } from '../lib/nip46-permissions';
import { isNativeApp } from '../lib/native';
import { markAnswered, wasAnswered, subscribeAnswered } from '../lib/bunker-answered-store';
import { declaredAppOf, normaliseName, previewOf, type DeclaredApp } from '../lib/bunker-request-detail';
import { UNKNOWN_APP_NAME } from '../lib/bunker-display';
import { createSocketRelayAuth, isAuthRequired, type SocketRelayAuth } from '../lib/relay-auth';
import { pairingUsesRelay, withPairingRelay } from '../lib/pairing-relays';
import { pairingWindowOpen, subscribePairingWindows, type PairingWindow } from '../lib/pairing-windows';
import { normaliseRelay } from '../lib/signer-relay-recovery';

/** What unpaired apps said about themselves are remembered for at most this many clients. */
const DECLARED_APPS_CAP = 50;

/** Requests allowed once that let a persona sign in to a relay, remembered for at most this many (client, relay) pairs. */
const ALLOWED_ONCE_CAP = 50;

/**
 * The name "Always" saves for a client with NO saved row. What an app calls
 * itself is unauthenticated, so it is kept only when it is not also the name of
 * an app already paired under a different key (compared as the card compares it,
 * see `normaliseName`): saving it would give a look-alike the paired app's name
 * and drop every warning the card showed. Otherwise, or when the paired apps
 * cannot be read, "Unnamed app".
 */
async function nameForNewRow(declaredName: string | undefined, clientPubkey: string): Promise<string> {
  if (!declaredName) return 'Unnamed app';
  try {
    const wanted = normaliseName(declaredName);
    const me = clientPubkey.toLowerCase();
    const clients = await db.listConnectedClients();
    if (clients.some(c => c.clientPubkey.toLowerCase() !== me && normaliseName(c.appName) === wanted)) return 'Unnamed app';
  } catch {
    return 'Unnamed app';
  }
  return declaredName;
}

/**
 * Dev-only diagnostics for the bunker-serve socket lifecycle. Stripped from
 * production builds (Vite dead-code-eliminates the `import.meta.env.DEV` branch)
 * so the "no console output in production" invariant holds, while the
 * connect/reconnect/close traces stay available during local development.
 * Security audit 2026-06-15.
 */
const devLog = (...args: unknown[]): void => {
  if (import.meta.env.DEV) {
    // eslint-disable-next-line no-console
    console.info(...args);
  }
};

function normaliseRelayUrl(url: string): string {
  return url.trim().toLowerCase().replace(/\/+$/, '');
}

/**
 * Whether `route`'s key has a pairing recorded on `relayUrl` (pairing-relays.ts):
 * a connected client bound to this owner persona, or one of a dependant app
 * endpoint's pairings. Read from storage each time, so a pairing saved a moment
 * ago counts. Child-device, child-direct and bot routes record no relay, so
 * they never sign in to a relay that asks for AUTH.
 */
async function routePairedOnRelay(route: BunkerRoute, relayUrl: string, appPairingsKey: string | null | undefined): Promise<boolean> {
  try {
    if (route.source === 'bot' || route.childGate) return false;
    if (!route.dependantId) {
      const key = route.pubkey.toLowerCase();
      const clients = await db.listConnectedClients();
      return clients.some(c => c.boundPubkey?.toLowerCase() === key && pairingUsesRelay(c.relayUrls, relayUrl));
    }
    if (route.routeKind !== 'app' || !appPairingsKey) return false;
    const pairings = await db.listAppBunkerPairings(route.dependantId, appPairingsKey);
    return pairings.some(p => pairingUsesRelay(p.relayUrls, relayUrl));
  } catch {
    return false;
  }
}

/**
 * Whether `route`'s key may sign in to `relayUrl` (relay AUTH): it has a
 * pairing recorded on that relay (`routePairedOnRelay`), a pairing window
 * open there for a bunker link (pairing-windows.ts), or, for an owner
 * persona, a request allowed once this session that arrived through that
 * relay (`allowedOnce`). Child-device, child-direct and bot routes never do.
 */
async function routeMaySignIn(
  route: BunkerRoute,
  relayUrl: string,
  appPairingsKey: string | null | undefined,
  allowedOnce: (routePubkey: string, relayUrl: string) => boolean,
): Promise<boolean> {
  if (route.source === 'bot' || route.childGate) return false;
  if (route.dependantId && route.routeKind !== 'app') return false;
  if (pairingWindowOpen(route.pubkey, relayUrl)) return true;
  if (!route.dependantId && allowedOnce(route.pubkey, relayUrl)) return true;
  return routePairedOnRelay(route, relayUrl, appPairingsKey);
}

/**
 * The `switch_relays` answer: null when the persistent serve relay is unknown
 * or invalid, or the request already arrived on it. Otherwise the persistent
 * relay first, then the relay the request arrived on. Signet listens on one
 * relay at a time, so during a nostrconnect window it is not yet on the
 * persistent relay; a client that replaces its relays with the answer must
 * keep the relay carrying the live session, or its next request is lost.
 */
export function switchRelaysAnswer(persistentRelayUrl: string | undefined, arrivedOnRelayUrl: string | null | undefined): string[] | null {
  const persistent = persistentRelayUrl?.trim();
  if (!persistent || !isValidRelayUrl(persistent)) return null;
  const arrivedOn = arrivedOnRelayUrl?.trim();
  if (arrivedOn && normaliseRelayUrl(arrivedOn) === normaliseRelayUrl(persistent)) return null;
  return arrivedOn && isValidRelayUrl(arrivedOn) ? [persistent, arrivedOn] : [persistent];
}

/**
 * A single identity the bunker server listens for.
 *
 * **Guardian route:** `{ pubkey: guardianPubkey, backend }` — the guardian's
 * NIP-46 transport pubkey and signing key are the same identity, so one
 * backend handles both envelope transport (nip44Encrypt/Decrypt, sign the
 * kind-24133 response) and inner template signing.
 *
 * **Dependant route:** `{ pubkey: endpointPubkey, backend, signingBackend,
 * dependantId, autonomyStage }` — the endpoint keypair is a *transport*
 * identity (what the child's device encrypts to and what the response is
 * signed by). `signingBackend` wraps the dependant's *signing* keypair and
 * is used to sign the USER event template the client requested. Keeping
 * them separate prevents accidentally signing a kind-1 note with the
 * endpoint key (which would not match the dependant's pubkey).
 */
export interface BunkerRoute {
  /** Explicit discriminator: bot routes never enter the human grant handlers. */
  source?: 'human' | 'bot';
  handleBotEvent?: (event: NostrEvent, send: (response: NostrEvent) => boolean) => Promise<void>;
  /** The recipient pubkey (hex) NIP-46 requests will be `p`-tagged to. */
  pubkey: string;
  /**
   * Transport backend: nip44 encrypt/decrypt of envelopes + signs the
   * kind-24133 response events. For a guardian route this is also the
   * signing backend.
   */
  backend: DecryptingSigningBackend;
  /**
   * Signing backend for inner USER templates. When present, the policy
   * path uses this for `signEvent(template)` instead of `backend`. Absent
   * on guardian routes (defaults to `backend`).
   */
  signingBackend?: DecryptingSigningBackend;
  /**
   * When present, this route represents a paired child device for a
   * dependant. The value is the dependant's primary (signing) pubkey.
   */
  dependantId?: string;
  /**
   * Dependant-route only. The dependant's current autonomy stage — drives
   * the policy matrix in `resolvePolicy`. When absent on a dependant route,
   * the server falls back to surfacing the prompt (conservative).
   */
  autonomyStage?: AutonomyStage;
  /**
   * Dependant-route only. Snapshot of the dep's `defaultSchedule` at
   * route-construction time. Read-only here — App.tsx re-builds the
   * route when the dep record changes (including defaultSchedule), so
   * a re-render gives the bunker a fresh value. Treated as the
   * fallback-tier of schedule enforcement: applies whenever a sign
   * request lacks a per-origin grant schedule.
   */
  defaultSchedule?: GrantSchedule;
  /**
   * Dependant-route only. Current pair-in-flight secret — checked against
   * `connect` params[1] on first handshake. Persisted by the guardian pair
   * UI whenever a fresh QR is minted. Cleared server-side after a
   * successful bind via `onPairingComplete`.
   */
  pairingSecret?: string;
  /**
   * Dependant-route only. Client pubkey bound on the first successful
   * `connect`. Once set, subsequent connect / sign_event / get_public_key
   * requests must come from this pubkey or they are rejected.
   */
  authorizedClientPubkey?: string;
  /**
   * Distinguishes per-dependant route variants. Default 'device' for
   * existing routes (the child's own paired device, single-slot via
   * `authorizedClientPubkey`). 'app' routes
   * are app-bunker endpoints holding up to TRUSTED_APP_PAIRING_CAP
   * `TrustedAppPairing` records, looked up via `db.listAppBunkerPairings`
   * on every inbound request.
   */
  routeKind?: 'device' | 'app';
  /**
   * Per-persona signing-backend resolver. Returns a SigningBackend bound to
   * the requested persona pubkey, or null when no matching persona exists.
   * Used by the §5.4.1 publicProfile pre-auth path so kid-initiated kind-0
   * publishes for non-NP slots (default Persona, extra personas) sign with
   * the right key — `route.signingBackend` is bound to the dep's NP and
   * would produce a signature that doesn't verify under the persona's
   * pubkey.
   *
   * When absent, the pre-auth gate falls back to `route.signingBackend`
   * (single-key behaviour) — which still works for the dep's NP slot.
   * App.tsx wires the resolver when building dep routes; the
   * per-persona-public-profile design's Phase D depends on it.
   */
  personaSigningBackendByPubkey?: (eventPubkey: string) => DecryptingSigningBackend | null;
  /**
   * Child-direct install only (spec §8.2): the child's gate. When present the
   * route is an owner-persona route of the CHILD's bunker — `backend` is a
   * local transport key, `signingBackend` the persona's Heartwood route — and
   * every sign / NIP-44 request is decided by the gate (rules, asks to the
   * guardian) instead of connected-client rows or the approval queue. The
   * gate's `requestCreatedAt` is stamped on the forwarded Heartwood request.
   * NIP-04 is refused. Serving is not time-boxed: the gate is the policy.
   */
  childGate?: ChildRouteGate;
}

/** Shape exposed to the approval modal while a request is waiting. */
export type PendingApproval = PendingSignApproval | PendingCryptoApproval;

/**
 * An owner-route NIP-04 / NIP-44 request from a client without "Allow
 * always" (#189). Approving runs the operation once; "Allow always" also
 * saves the client, so later requests from it are answered silently.
 */
export interface PendingCryptoApproval extends Omit<PendingSignApproval, 'method' | 'template' | 'kinterestChildName' | 'kinterestChildAvatar'> {
  method: BunkerCryptoMethod;
  /** The other party's pubkey (hex). Equal to the route pubkey for data encrypted to yourself. */
  peerPubkey: string;
  /** Characters in the payload the app sent (plaintext to encrypt, or ciphertext to decrypt). */
  payloadLength: number;
  /**
   * Encrypt only: the first 280 characters of the plaintext, sanitised to one
   * line. A decrypt request carries no preview, only its size. The full payload
   * stays in the hook's `activeRequestRef`; nothing here is persisted or logged.
   */
  payloadPreview?: string;
}

export interface PendingSignApproval {
  /** Opaque id — the hook's internal handle for resolving this request. */
  handle: number;
  /**
   * When the request reached this phone (epoch ms): the envelope's own time,
   * never later than now. Bounded by the freshness gate (-300 s / +60 s), and
   * stays honest when a request is re-queued after an unlock.
   */
  askedAt: number;
  /** Client identity recovered from the envelope sender pubkey. */
  client: {
    pubkey: string;
    appName: string;
    appUrl?: string;
    existing: boolean;
    /**
     * What an UNPAIRED client said about itself in an owner-route `connect`.
     * UNAUTHENTICATED: anyone who knows a persona npub can claim any name. Set
     * only when there is no saved client row; for display, never for a decision.
     */
    declaredName?: string;
    declaredUrl?: string;
    /** From the saved row, when there is one (unix seconds). */
    connectedAt?: number;
    lastSeenAt?: number;
  };
  /** Which route received this request — lets the UI frame it per-dependant. */
  route: {
    pubkey: string;
    /** Null when the request hit the guardian's own bunker endpoint. */
    dependantId: string | null;
    /**
     * Dependant routes only: 'app' for a guardian-installed app pairing (named
     * by its label), 'device' (the default) for the dependant's own bound device.
     */
    routeKind?: 'device' | 'app';
  };
  method: 'sign_event';
  /** Event template the client wants signed. */
  template: UnsignedEvent;
  /** One-liner label suitable for modal copy. */
  description: string;
  /**
   * Whether "Allow always" would actually be saved. Always true on the
   * guardian's own routes (whole-client allowAlways); on a dependant route
   * only when `dependantAllowAlwaysPersists`. The UI offers "always" only
   * when this is true.
   */
  alwaysAvailable: boolean;
  kinterestChildName?: string;
  kinterestChildAvatar?: { hash: string; blossomUrl: string; keyHex: string };
}

/** Full context for a queued sign_event, keyed by handle. */
interface ActiveSignRequest {
  requestId: string;
  inboundEventId: string;
  clientPubkey: string;
  kinterestChildName?: string;
  template: UnsignedEvent;
  /** The route that received this request — determines which backend signs. */
  route: BunkerRoute;
  /** Cached scope/origin so resolveApproval can persist a grant without re-inference. */
  scope: Scope | null;
  origin: string | null;
  /** The unauthenticated self-declared name the card showed, saved by "Always" when no row exists. */
  declaredName?: string;
  /** The relay this request arrived on, recorded on the row "Always" saves. */
  arrivedOn?: string;
  crypto?: undefined;
}

/** Full context for a queued owner-route NIP-04 / NIP-44 request. Owner routes only. */
interface ActiveCryptoRequest {
  requestId: string;
  inboundEventId: string;
  clientPubkey: string;
  route: BunkerRoute;
  declaredName?: string;
  /** The relay this request arrived on, recorded on the row "Always" saves. */
  arrivedOn?: string;
  crypto: { method: BunkerCryptoMethod; peerPubkey: string; payload: string };
}

interface Options {
  /** Resolve a selected dependant profile and child-signed device statement after explicit approval. */
  kinterestChildLabel?: (identityPk: string) => { name: string; avatar?: { hash: string; blossomUrl: string; keyHex: string } } | null;
  kinterestChildConsent?: (template: UnsignedEvent) => Promise<string>;
  /** The real identity's (natural person) pubkey while it is active; Kinterest authority requests are refused on every other route. */
  kinterestAuthorityPubkey?: string;

  enabled: boolean;
  /** The relay this server is listening on right now (may be a temporary pairing relay). */
  relayUrl: string;
  /**
   * The relay Signet serves NIP-46 on whenever it serves at all (the
   * preference relay, or the default). Distinct from `relayUrl`, which can
   * briefly be a nostrconnect pairing relay. `switch_relays` answers with
   * this relay so a client stops depending on a relay Signet will leave.
   * Absent or invalid → `switch_relays` answers null.
   */
  persistentRelayUrl?: string;
  /**
   * Identities to listen for. At least one entry = guardian's own identity.
   * Pass an empty array (or `enabled: false`) to stop the server.
   */
  routes: BunkerRoute[];
  /**
   * Called when a dependant-route `connect` with a matching `pairingSecret`
   * succeeds, so the caller can persist the client pubkey binding and clear
   * the one-shot secret. Should be idempotent — this hook may fire it more
   * than once if multiple `connect` requests arrive before state settles.
   */
  onPairingComplete?: (dependantId: string, clientPubkey: string) => Promise<void>;
  /**
   * Called when an app-route (`routeKind === 'app'`) `connect` with a
   * matching `pairingSecret` succeeds. The caller persists a new
   * `TrustedAppPairing` to the dependant's `appBunkerEndpoint.pairings`
   * (capped at TRUSTED_APP_PAIRING_CAP) and clears the in-flight secret.
   * Sanitised label + origin captured from the consumer's NIP-46
   * metadata blob (third `connect` param).
   */
  onAppPairingComplete?: (
    dependantId: string,
    clientPubkey: string,
    label: string,
    origin?: string,
    /** The relay this `connect` arrived on, to record on the pairing. */
    relayUrl?: string,
  ) => Promise<void>;
  /**
   * Dependency for app-route per-request gating: the encryption key
   * needed to read the pairings list out of IDB on each inbound
   * request. When absent, app-route requests cannot be served. The
   * caller passes the unlock-derived key (same one used to mint
   * routes) — non-null while the user is unlocked.
   */
  appPairingsEncryptionKey?: string | null;
  /**
   * Short-lived register of pairing secrets minted by the redirect-flow
   * auto-pair (`buildAuthCallbackUrl({bunker})`). When a guardian-route
   * `connect` arrives carrying a secret found in this map, the connect
   * handler calls `onAuthFlowPairingComplete` so the caller can save a
   * `ConnectedClient` with `allowAlways: true` — the user already
   * authorised the app via the redirect screen, no extra prompt needed.
   *
   * Held in a ref by the caller so connect-time mutations (delete on
   * use, GC on TTL) don't require a re-render.
   */
  pendingAuthPairingsRef?: { current: Map<string, {
    origin: string;
    appName: string;
    signingPubkey: string;
    expiresAt: number;
    /**
     * The bunker link's pairing window (pairing-windows.ts): `signingPubkey`
     * may sign in on the relays the link names until the pairing binds, the
     * approval is withdrawn or the link expires. Closed with the entry.
     */
    pairingWindow?: PairingWindow;
  }> };
  /**
   * Fires after a guardian-route `connect` whose secret matched an entry
   * in `pendingAuthPairingsRef`. The caller persists a `ConnectedClient`
   * with `allowAlways: true` so subsequent sign_event / nip44_* requests
   * from this client skip the approval modal.
   */
  onAuthFlowPairingComplete?: (params: {
    clientPubkey: string;
    appName: string;
    origin: string;
    signingPubkey: string;
    /** The relay this `connect` arrived on, to record on the pairing. */
    relayUrl?: string;
  }) => Promise<void>;
  /**
   * Fires the FIRST time a dependant crosses the per-minute sign-request
   * cap in a given window. Intended for a debounced in-app notification
   * ("<name> is making requests faster than usual"). See
   * Not called again until the window resets.
   */
  onRateLimit?: (dependantId: string) => void;
  /**
   * Fires when an inbound request lands in the pending-approval queue
   * (the prompt path) — i.e. a human decision is now required. Native
   * shells use this to raise a local notification so a screen-off
   * guardian learns about the request. Auto-signed / auto-denied
   * requests never fire it.
   */
  onApprovalPending?: (entry: PendingApproval) => void;
  /**
   * Bump to force the serve socket to tear down and reconnect now
   * (e.g. native app resume after Doze). The socket already
   * self-reconnects on close; this is an external kick for the cases
   * where the OS silently killed the connection without an onclose.
   */
  reconnectNonce?: number;
  /**
   * Fires on every decision made against a dependant route — auto-approved
   * (grant allow / stage auto-sign), auto-denied (grant deny / stage
   * blocked), guardian-approved, guardian-denied. Not called for guardian
   * routes (the guardian's own signing decisions aren't audited). The
   * caller wraps `publishAuditEvent` with the guardian's pubkey + backend
   * + relay so this hook stays transport-agnostic. See
   * the 2026-04-22 holodeck OQ1.
   */
  onAuditEvent?: (params: AuditEventParams) => void;
  /**
   * Fires after every RememberedGrant write (approve-always, deny,
   * revoke, lastUsedAt update). Callers that drive cross-device sync
   * use this to reload the grants list from IDB and re-publish
   * after the debounced window. Safe no-op when grants sync isn't
   * active.
   */
  onGrantMutated?: () => void;
  /**
   * Returns true while an owner serve session is active. Owner-route requests
   * (no dependantId) are declined when this returns false — owner serving is
   * time-boxed. Dependant routes are exempt. Optional: when omitted, owner
   * serving is always active (back-compat).
   */
  isOwnerServingActive?: () => boolean;
  /**
   * The three-state child-mode signal, read fresh at request time. While it is
   * `'on'` or `'unknown'` the phone may be in a dependant's hands, and a
   * request on one of the guardian's OWN persona routes is answered exactly as
   * when owner serving is paused: never auto-signed, never queued for approval
   * (child-mode allowlist design, B3 and D6). Dependant routes and a child's
   * own routes are unaffected. Optional: when omitted, child mode is off.
   */
  childModeNow?: () => ChildModeState;
  /**
   * Apps handed to a Heartwood: the device answers them, so this server stays
   * silent. May answer later (a promise) while the stored list is still
   * loading; the request waits for it rather than being answered meanwhile.
   */
  isHandedOffClient?: (clientPubkey: string) => boolean | Promise<boolean>;
}

/**
 * Constant-time string compare. Plain `===` / `!==` on strings short-circuits
 * at the first mismatched character — a relay-observable timing oracle
 * against the pairing secret. XOR-accumulate over the full length of both
 * sides (padding the shorter) so the loop always runs the same number of
 * iterations regardless of where the mismatch lies.
 */
function constantTimeStringEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  const len = Math.max(ab.length, bb.length);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < len; i++) {
    diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

/** Stable-ish key for the routes dependency — avoids re-subscribing on every render. */
function routesKey(routes: BunkerRoute[]): string {
  return routes.map(r => `${r.pubkey}:${r.dependantId ?? ''}:${r.source ?? 'human'}`).sort().join('|');
}

/**
 * Extract the first `p` tag from an unsigned template and validate it as
 * a 64-char hex pubkey. Used to surface the counterparty in the audit
 * record — e.g. the DM recipient, vouch target, zap recipient. A
 * non-conforming value is dropped rather than emitted, so the audit tag
 * is always a valid pubkey or absent.
 */
function firstPTagPubkey(template: UnsignedEvent): string | undefined {
  if (!Array.isArray(template.tags)) return undefined;
  for (const tag of template.tags) {
    if (!Array.isArray(tag) || tag[0] !== 'p' || typeof tag[1] !== 'string') continue;
    const candidate = tag[1].toLowerCase();
    if (/^[0-9a-f]{64}$/.test(candidate)) return candidate;
  }
  return undefined;
}

/**
 * Truthful, low-rate view of the serve subscription's lifecycle, for the
 * Bunker panel. The panel previously asserted "Listening for requests" from
 * UI state alone — a subscription that never opened (empty relay URL, no
 * routes), was severed upstream (proxy idle timeout the device never saw),
 * or is stuck reconnecting looked identical to a healthy one. Updated only
 * on transitions and inbound frames, never per-render.
 */
export interface BunkerServeStatus {
  phase: 'off' | 'no-routes' | 'bad-relay' | 'connecting' | 'open' | 'reconnecting';
  /** Relay the socket targets (or the invalid value, for `bad-relay`). */
  relayUrl: string | null;
  /** Pubkeys in the live REQ's `#p` filter. */
  routePubkeys: string[];
  /** Epoch ms the current socket opened, null when not open. */
  openedAt: number | null;
  /** Epoch ms of the last inbound frame of ANY kind — liveness proof. */
  lastFrameAt: number | null;
  /** Epoch ms of the last NIP-46 request EVENT for our sub. */
  lastEventAt: number | null;
  /** Most recent relay NOTICE text — relays explain dropped REQs here. */
  lastNotice: string | null;
  /** Current reconnect attempt (0 while healthy). */
  reconnectAttempt: number;
  /** Total inbound frames on the current effect run. */
  frameCount: number;
}

const INITIAL_SERVE_STATUS: BunkerServeStatus = {
  phase: 'off', relayUrl: null, routePubkeys: [], openedAt: null,
  lastFrameAt: null, lastEventAt: null, lastNotice: null,
  reconnectAttempt: 0, frameCount: 0,
};

async function publishResponseToSocket(
  ws: WebSocket | null,
  backend: DecryptingSigningBackend,
  clientPubkey: string,
  requestId: string,
  result?: string,
  error?: string,
): Promise<void> {
  const response = { id: requestId, ...(result !== undefined ? { result } : {}), ...(error !== undefined ? { error } : {}) };
  let signed: NostrEvent;
  try {
    signed = await buildResponseEvent(response, clientPubkey, backend);
  } catch {
    return;
  }
  if (ws && ws.readyState === WebSocket.OPEN) {
    try { ws.send(JSON.stringify(['EVENT', signed])); } catch { /* ignore */ }
  }
}

export function useBunkerServer({ enabled, relayUrl, persistentRelayUrl, routes, onPairingComplete, onAppPairingComplete, appPairingsEncryptionKey, pendingAuthPairingsRef, onAuthFlowPairingComplete, onRateLimit, onApprovalPending, reconnectNonce, onAuditEvent, onGrantMutated, isOwnerServingActive, childModeNow, kinterestChildConsent, kinterestChildLabel, kinterestAuthorityPubkey, isHandedOffClient }: Options) {
  const isHandedOffClientRef = useRef(isHandedOffClient);
  isHandedOffClientRef.current = isHandedOffClient;
  const kinterestChildLabelRef = useRef(kinterestChildLabel);
  kinterestChildLabelRef.current = kinterestChildLabel;
  const kinterestChildConsentRef = useRef(kinterestChildConsent);
  kinterestChildConsentRef.current = kinterestChildConsent;
  const kinterestAuthorityPubkeyRef = useRef(kinterestAuthorityPubkey);
  kinterestAuthorityPubkeyRef.current = kinterestAuthorityPubkey;
  const isKinterestAuthorityRoute = (pubkey: string) => !!kinterestAuthorityPubkeyRef.current && pubkey.toLowerCase() === kinterestAuthorityPubkeyRef.current.toLowerCase();
  // Keep the onPairingComplete callback in a ref so the inbound handler
  // always sees the latest — callers typically pass inline arrows.
  const onPairingCompleteRef = useRef(onPairingComplete);
  onPairingCompleteRef.current = onPairingComplete;
  // Read isOwnerServingActive fresh at request time — never stale-capture.
  const isOwnerServingActiveRef = useRef(isOwnerServingActive);
  isOwnerServingActiveRef.current = isOwnerServingActive;
  // Same for child mode: asked when the request is handled, not captured.
  const childModeNowRef = useRef(childModeNow);
  childModeNowRef.current = childModeNow;
  const onAuthFlowPairingCompleteRef = useRef(onAuthFlowPairingComplete);
  onAuthFlowPairingCompleteRef.current = onAuthFlowPairingComplete;
  const onAppPairingCompleteRef = useRef(onAppPairingComplete);
  onAppPairingCompleteRef.current = onAppPairingComplete;
  const appPairingsKeyRef = useRef<string | null | undefined>(appPairingsEncryptionKey);
  appPairingsKeyRef.current = appPairingsEncryptionKey;
  const onRateLimitRef = useRef(onRateLimit);
  onRateLimitRef.current = onRateLimit;
  const onApprovalPendingRef = useRef(onApprovalPending);
  onApprovalPendingRef.current = onApprovalPending;
  const onAuditEventRef = useRef(onAuditEvent);
  onAuditEventRef.current = onAuditEvent;
  const onGrantMutatedRef = useRef(onGrantMutated);
  onGrantMutatedRef.current = onGrantMutated;

  const fireGrantMutated = useCallback(() => {
    try { onGrantMutatedRef.current?.(); } catch { /* non-fatal */ }
  }, []);

  /**
   * Safely fire the audit callback — swallow exceptions so an audit
   * failure never blocks the signing flow that triggered it. Auditing
   * is a secondary duty; signing is primary.
   */
  const fireAudit = useCallback((params: AuditEventParams) => {
    try { onAuditEventRef.current?.(params); } catch { /* non-fatal */ }
  }, []);
  // What unpaired apps said about themselves in an owner-route `connect`, by
  // lowercase client pubkey: the newest 50. In memory only and cleared on LOCK
  // (the unlock key going away), not with the queue, which is wiped on any
  // route-set change or serving restart while many clients send `connect` once
  // per session. UNAUTHENTICATED display hints: read only when a queue entry
  // is built, so it can never change who is prompted or who is signed for.
  const declaredAppsRef = useRef<Map<string, DeclaredApp>>(new Map());
  // Bumped when the unlock key goes away (App.tsx passes `encryptionKey ?? null`,
  // which every lock path nulls and nothing else does), so a request still being
  // handled across a lock can tell. It does not move on a route-set change.
  const lockGenerationRef = useRef(0);
  // Requests allowed once on an owner persona this session, with the relay each
  // arrived on (normalised) and whether the client had a saved row then. On a
  // relay that asks for AUTH the persona may sign in there, to send the answer
  // and the client's later answers, without saving a pairing: an approve-once
  // client keeps no row. In memory only. Dropped on lock, when serving is
  // turned off, when the client logs out, and when the saved row it had is
  // removed (a revoke); a restart forgets them all.
  const allowedOnceRef = useRef<Array<{ routePubkey: string; relay: string; clientPubkey: string; hadRow: boolean }>>([]);
  // Moves on every change to which key may sign in where: a pairing saved or
  // removed, a pairing window opened or closed, a request allowed once
  // remembered or forgotten. The serve socket reads a key's entitlement across
  // an await; when this moved during the read it reads again, so it never signs
  // in, or replaces itself, on an answer a change has already overtaken.
  const signInChangesRef = useRef(0);
  const allowedOnce = useCallback((routePubkey: string, relayUrl: string) => {
    const relay = normaliseRelay(relayUrl);
    const key = routePubkey.toLowerCase();
    return !!relay && allowedOnceRef.current.some(p => p.routePubkey === key && p.relay === relay);
  }, []);
  /** Replace the requests allowed once, and have the serve socket look again. */
  const changeAllowedOnce = useCallback((next: typeof allowedOnceRef.current) => {
    allowedOnceRef.current = next;
    signInChangesRef.current += 1;
    socketAuthRef.current?.review();
  }, []);
  useEffect(() => {
    if (!appPairingsEncryptionKey) {
      lockGenerationRef.current += 1;
      declaredAppsRef.current.clear();
      if (allowedOnceRef.current.length > 0) changeAllowedOnce([]);
    }
  }, [appPairingsEncryptionKey, changeAllowedOnce]);
  useEffect(() => {
    if (!enabled && allowedOnceRef.current.length > 0) changeAllowedOnce([]);
  }, [enabled, changeAllowedOnce]);

  // Pending queue. Mobile renders only the head via the exposed
  // `pendingApproval` alias; desktop renders the full list via
  // `pendingApprovals`. Cap at
  // PENDING_APPROVALS_CAP to bound memory under a flood that slips past
  // the per-dependant rate-limit — the cap rejects overflow
  // with `busy` to the client.
  const [pendingApprovals, setPendingApprovals] = useState<PendingApproval[]>([]);

  // Serve-status telemetry — see BunkerServeStatus. Transitions + frames only.
  const [serveStatus, setServeStatus] = useState<BunkerServeStatus>(INITIAL_SERVE_STATUS);

  // WebSocket + subscription state lives in refs — no need to re-render
  // when they change. The effect-teardown closes them.
  const wsRef = useRef<WebSocket | null>(null);
  const subIdRef = useRef<string | null>(null);
  // The socket's relay sign-in (AUTH) and the one-key subscriptions opened
  // after it; see openSocket. Closed with the socket. `review` looks again at
  // which keys may sign in on the socket's relay, after a pairing changed.
  const socketAuthRef = useRef<{ auth: SocketRelayAuth; keySubIds: Set<string>; review: () => void } | null>(null);
  // Keep only encrypted, signed replies. A relay OK retires them; a reconnect
  // republishes the same event (and never signs the user action a second time).
  // `authRetriedOn`: the socket on which a reply refused with auth-required
  // was signed in for and sent once more (never twice on one socket).
  const responseOutboxRef = useRef<Map<string, { event: NostrEvent; expiresAt: number; sentOn?: WebSocket; inboundEventId?: string; authRetriedOn?: WebSocket }>>(new Map());
  const responseGenerationRef = useRef(0);
  const liveConnectionConfigRef = useRef({ enabled, relayUrl, routesKey: routesKey(routes), reconnectNonce });
  liveConnectionConfigRef.current = { enabled, relayUrl, routesKey: routesKey(routes), reconnectNonce };
  const persistentRelayUrlRef = useRef(persistentRelayUrl);
  persistentRelayUrlRef.current = persistentRelayUrl;
  const flushResponses = useCallback(() => {
    const ws = wsRef.current;
    for (const [id, entry] of responseOutboxRef.current) {
      if (entry.expiresAt <= Date.now()) {
        responseOutboxRef.current.delete(id);
        continue;
      }
      if (!ws || ws.readyState !== WebSocket.OPEN) continue;
      if (entry.sentOn === ws) continue;
      try {
        entry.sentOn = ws;
        ws.send(JSON.stringify(['EVENT', entry.event]));
        // Recorded only once it has gone out: an answer still queued on a
        // page that is then released must be answered by the next page.
        if (entry.inboundEventId) markAnswered(entry.inboundEventId);
      }
      catch {
        // Retain the event for the next socket; close triggers normal backoff.
        try { ws.close(); } catch { /* best effort */ }
        break;
      }
    }
  }, []);
  // Live view of the current route list — lets handleInboundEvent look up
  // routes without forcing a re-subscribe on every render.
  const routesRef = useRef<BunkerRoute[]>(routes);
  routesRef.current = routes;
  // Next handle for PendingApproval — monotonically increasing so
  // stale approve/deny clicks can't resolve a fresh request.
  const handleCounterRef = useRef<number>(0);
  // Active request metadata (full context) keyed by handle.
  const activeRequestRef = useRef<Map<number, ActiveSignRequest | ActiveCryptoRequest>>(new Map());
  // Snapshot of the queue length for the sync `handleInboundEvent` path —
  // React state updates are batched / async, so a rapid inbound burst
  // would otherwise all pass the cap check before any of them landed in
  // state. The ref is updated synchronously alongside `setPendingApprovals`.
  const queueSizeRef = useRef<number>(0);
  // Dependant IDs that are currently mid-bind. Prevents a second concurrent
  // `connect` with the same (or another) valid secret from double-binding
  // while the first `onPairingComplete` IDB write is still in flight —
  // the route object in `routesRef.current` won't show the updated
  // `authorizedClientPubkey` until React re-renders. See audit pass 2.
  const bindingInFlightRef = useRef<Set<string>>(new Set());
  /**
   * How many concurrent unresolved approvals to buffer before rejecting
   * further requests with `error: busy`. 20 is well above the holodeck
   * OQ8 working assumption (one guardian, a few children, rare
   * coincidences) and far below any memory concern.
   */
  const PENDING_APPROVALS_CAP = 20;

  // Per-dependant sign-event counters for the rate limit. In-memory only; a page
  // reload resets both the bunker subscription and these counters
  // together. `notifiedInWindow` debounces the `onRateLimit` callback so
  // we fire it once per 60s window even if the compromised client keeps
  // hammering after the first reject.
  const rateLimitRef = useRef<Map<string, RateLimitState>>(new Map());
  const rateLimitNotifiedRef = useRef<Map<string, number>>(new Map());

  // Event ids already handled. Every (re)subscription asks the relay for the
  // last 60 s (`since: now - 60`), and the subscription is rebuilt whenever
  // the route set changes (a transient connect route installed or cleared, a
  // relay switch, a reconnect kick) — so without this, each rebuild replays
  // every recent request and handles it again. For a route whose key is on
  // the paired Heartwood each replay is a real NIP-46 round trip (decrypt,
  // then encrypt the response): a few rebuilds turned a handful of requests
  // into a burst of over a hundred calls that queued ahead of everything
  // else on the device. Kept across subscriptions; bounded.
  const handledEventIdsRef = useRef<Set<string>>(new Set());
  const HANDLED_EVENT_IDS_CAP = 1000;

  // Android only: a page that unlocks looks back further (see the REQ
  // `since`) to answer what arrived while nothing was serving, and skips what
  // an earlier page already answered — recorded per inbound event id in
  // storage that outlives the page (bunker-answered-store).
  const shareAnswered = isNativeApp();
  const inboundEventByRequestRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    if (!shareAnswered) return;
    return subscribeAnswered(() => {
      const retired = new Set<number>();
      for (const [handle, request] of activeRequestRef.current) {
        const key = `${request.clientPubkey}:${request.requestId}`;
        if (!wasAnswered(request.inboundEventId)) continue;
        activeRequestRef.current.delete(handle);
        if (inboundEventByRequestRef.current.get(key) === request.inboundEventId) inboundEventByRequestRef.current.delete(key);
        retired.add(handle);
      }
      if (retired.size) {
        queueSizeRef.current = activeRequestRef.current.size;
        setPendingApprovals(prev => prev.filter(request => !retired.has(request.handle)));
      }
    });
  }, [shareAnswered]);

  /** Publish a response event to the relay the client spoke to us on. */
  const publishResponse = useCallback(
    async (backend: DecryptingSigningBackend, clientPubkey: string, requestId: string, result?: string, error?: string, answeredEventId?: string) => {
      const generation = responseGenerationRef.current;
      const response = { id: requestId, ...(result !== undefined ? { result } : {}), ...(error !== undefined ? { error } : {}) };
      let event: NostrEvent;
      try { event = await buildResponseEvent(response, clientPubkey, backend); }
      catch { return; }
      // Disable, lock, relay/route changes or unmount invalidate in-flight work.
      // A socket reconnect alone retains this serving session.
      if (generation !== responseGenerationRef.current) return;
      for (const [id, entry] of responseOutboxRef.current) {
        if (entry.expiresAt <= Date.now()) responseOutboxRef.current.delete(id);
      }
      if (responseOutboxRef.current.size >= 256) {
        devLog('[bunker-serve] response buffer full');
        return;
      }
      let inboundEventId = shareAnswered ? answeredEventId : undefined;
      if (shareAnswered) {
        const key = `${clientPubkey}:${requestId}`;
        inboundEventId ??= inboundEventByRequestRef.current.get(key);
        if (inboundEventByRequestRef.current.get(key) === inboundEventId) inboundEventByRequestRef.current.delete(key);
      }
      responseOutboxRef.current.set(event.id, { event, expiresAt: Date.now() + 300_000, inboundEventId });
      flushResponses();
    },
    [flushResponses, shareAnswered],
  );

  /** Dispatch an inbound kind-24133 event to the right handler. */
  const handleInboundEvent = useCallback(async (event: NostrEvent, arrivedOn?: string) => {
    // A request is handled across many awaits. If the phone locks meanwhile,
    // the queue and the declared-app hints have already been cleared: whatever
    // this call would still add (a queue entry holding a plaintext preview, a
    // hint, an answer) must leave no trace. ONLY a lock makes it stale: a
    // route-set change or serving restart does not, and behaves as it always
    // did (its writes and its reply still happen).
    const lockGeneration = lockGenerationRef.current;
    const stale = () => lockGeneration !== lockGenerationRef.current;
    // Dropped because of a lock, an inbound request was never answered or
    // recorded as answered, so the look-back after unlock must be able to bring
    // it in again: forget that it was handled (here and in the request-id map).
    // A native `markAnswered` is NOT undone: nothing was sent, so none was set.
    let requestKey: string | undefined;
    const unmark = () => {
      if (typeof event.id !== 'string') return;
      handledEventIdsRef.current.delete(event.id);
      if (requestKey && inboundEventByRequestRef.current.get(requestKey) === event.id) inboundEventByRequestRef.current.delete(requestKey);
    };
    const reply = (...args: Parameters<typeof publishResponse>): Promise<void> => {
      if (!stale()) return publishResponse(...args);
      unmark();
      return Promise.resolve();
    };
    // Structural validation — the event is an untyped cast from a relay
    // message. A malicious or buggy relay could send anything, and we
    // access .tags before verifyEvent runs below. Without these guards,
    // a malformed payload would throw synchronously and bubble up to the
    // outer .catch in ws.onmessage — handled, but noisy.
    if (!event || typeof event !== 'object') return;
    if (typeof event.kind !== 'number' || event.kind !== 24133) return;
    if (typeof event.pubkey !== 'string') return;
    if (!Array.isArray(event.tags)) return;

    // Freshness gate — mirrors the 5-min window enforced for QR / URL-auth
    // (the project's security conventions). The relay filter already passes
    // `since: now - 60`, but it doesn't bound the upper edge (future-dated
    // events from a clock-skewed or malicious client). Reject both.
    if (typeof event.created_at !== 'number' || !Number.isFinite(event.created_at)) return;
    const nowS = Math.floor(Date.now() / 1000);
    if (event.created_at < nowS - 300 || event.created_at > nowS + 60) return;

    // NIP-46 envelopes have exactly one recipient. Reject events with
    // more than one `p` tag so an attacker can't send a dependant-
    // targeted payload through a guardian route's less-strict path.
    const pTags = event.tags.filter(t => Array.isArray(t) && t[0] === 'p');
    if (pTags.length !== 1) return;
    const pTagRaw = pTags[0][1];
    if (typeof pTagRaw !== 'string') return;
    const pTag = pTagRaw.toLowerCase();
    const route = routesRef.current.find(r => r.pubkey.toLowerCase() === pTag);
    if (!route) return;

    // Never serve our OWN outgoing NIP-46 requests. A served route whose key
    // lives on the paired signer (a RoutedBunkerSigningBackend) talks to that
    // signer on the same relay, as a request addressed to the route's
    // pubkey — exactly what this subscription listens for. Handling it
    // costs a decrypt and a reply through the same routed backend, i.e. two
    // more requests to that pubkey, each of which arrives here again: a
    // feedback loop that flooded the board (~30 requests/s) and starved the
    // connect response. Drop anything authored by this app's client keys.
    const author = event.pubkey.toLowerCase();
    if (routesRef.current.some(r =>
      r.backend.transportClientPubkeyHex === author
      || r.signingBackend?.transportClientPubkeyHex === author)) {
      return;
    }

    // An app handed to a Heartwood is the device's to answer. Any reply from
    // here (an approval prompt, a "not connected") would race the device's.
    // Right after unlock the list is still loading: wait for it, never answer
    // meanwhile (a leftover allow-always pairing would even be signed for).
    // A wait can outlast the load it was for (a lock and re-unlock meanwhile),
    // so once it lands the question is asked again of what is loaded now.
    let handedOff = route.dependantId ? false : isHandedOffClientRef.current?.(author);
    for (let asked = 0; asked < 3 && handedOff instanceof Promise; asked++) {
      await handedOff;
      handedOff = isHandedOffClientRef.current?.(author);
    }
    if (handedOff && await handedOff) return;

    // Verify envelope signature — a relay can serve forged events.
    if (!verifyEvent(event as unknown as NTEvent)) return;

    // Handle each request once (after verification, so a forged event can
    // never mark a genuine id as seen). A replay on a later subscription is
    // dropped before it can cost a decrypt.
    const handled = handledEventIdsRef.current;
    if (typeof event.id !== 'string' || handled.has(event.id)) return;
    handled.add(event.id);
    if (handled.size > HANDLED_EVENT_IDS_CAP) {
      const oldest = handled.values().next().value;
      if (oldest !== undefined) handled.delete(oldest);
    }
    if (shareAnswered && wasAnswered(event.id)) return;

    // Bot handlers authorise the verified envelope author from their own fresh
    // encrypted grants before identity decryption. Missing handler means deny;
    // it must never fall through to owner allowAlways or dependant policy.
    if (route.source === 'bot') {
      await route.handleBotEvent?.(event, response => {
        const live = routesRef.current.find(r => r.pubkey === route.pubkey && r.source === 'bot');
        const socket = wsRef.current;
        if (!live || live.handleBotEvent !== route.handleBotEvent || socket?.readyState !== WebSocket.OPEN
          || response.pubkey !== route.pubkey || response.kind !== 24133) return false;
        socket.send(JSON.stringify(['EVENT', response]));
        if (shareAnswered) markAnswered(event.id);
        return true;
      });
      return;
    }

    const request = await parseInboundRequest(event, route.backend);
    if (stale()) { unmark(); return; }
    if (!request) return;
    requestKey = `${request.clientPubkey}:${request.id}`;
    if (shareAnswered) {
      const inbound = inboundEventByRequestRef.current;
      inbound.set(`${request.clientPubkey}:${request.id}`, event.id);
      if (inbound.size > HANDLED_EVENT_IDS_CAP) {
        const oldest = inbound.keys().next().value;
        if (oldest !== undefined) inbound.delete(oldest);
      }
    }

    // Owner serving is time-boxed. Outside an active owner serve session,
    // decline owner-route requests (third-party apps acting as the user).
    // Dependant/app routes (route.dependantId set) are exempt — guardian
    // approval must work whenever the app is open. This dominates every
    // owner-route method (connect / get_public_key / nip04_* / nip44_* /
    // sign_event).
    const ownerServingActive = isOwnerServingActiveRef.current ? isOwnerServingActiveRef.current() : true;
    if (!route.dependantId && !route.childGate
      && (!ownerServingActive || childModeHoldsRoute(route, childModeNowRef.current?.() ?? 'off'))) {
      await reply(route.backend, request.clientPubkey, request.id, undefined, 'serving paused');
      return;
    }

    // Apply explicit connection scopes before every dispatch, including crypto
    // and manual approvals. Reconnecting cannot widen a saved ceiling.
    const scopedClient = await db.getConnectedClient(request.clientPubkey);
    if (stale()) { unmark(); return; }
    const requestedKind = request.method === 'sign_event'
      ? parseSignEventTemplate(request.params[0] ?? '')?.kind : undefined;
    // An invalid request names no method to scope; it is refused by id at dispatch.
    if (!request.invalid && !nip46PermissionAllows(scopedClient?.permissions, request.method, requestedKind)) {
      await reply(route.backend, request.clientPubkey, request.id, undefined, 'permission not granted');
      return;
    }

    // Remember what an owner-route app calls itself, whether or not its pairing
    // secret matches and whatever the connect is answered with, so a later
    // request from a client with no saved row can say it. Display hint only:
    // the ACK and every decision below are unaffected. A connect carrying
    // neither a name nor a url records nothing (it must not erase a known name),
    // and one with only a url adds to what an earlier connect said.
    if (request.method === 'connect' && !route.dependantId && !route.childGate) {
      const declared = declaredAppOf(request.params);
      if (declared.name || declared.url) {
        const key = request.clientPubkey.toLowerCase();
        const map = declaredAppsRef.current;
        // A url-only connect keeps the name an earlier connect gave; the
        // newest entry moves to the back so the oldest is the one dropped.
        const merged = { ...map.get(key), ...declared };
        map.delete(key);
        map.set(key, merged);
        while (map.size > DECLARED_APPS_CAP) {
          const oldest = map.keys().next().value;
          if (oldest === undefined) break;
          map.delete(oldest);
        }
      }
    }

    // A fresh QR approval may select another persona while the consumer reuses
    // its persistent NIP-46 client key. Resolve that one-shot consent before
    // checking the old binding, or the approved handshake is silently dropped.
    const register = pendingAuthPairingsRef?.current;
    let authPairing: { secret: string; origin: string; appName: string; signingPubkey: string; pairingWindow?: PairingWindow } | undefined;
    if (request.method === 'connect' && !route.dependantId && !route.childGate && register) {
      const authSecret = typeof request.params[1] === 'string' ? request.params[1] : '';
      if (authSecret.length >= 8) {
        const now = Date.now();
        for (const [secret, entry] of register) {
          if (entry.expiresAt < now) { register.delete(secret); entry.pairingWindow?.close(); continue; }
          if (entry.signingPubkey.toLowerCase() !== route.pubkey.toLowerCase()) continue;
          if (constantTimeStringEqual(secret, authSecret)) {
            authPairing = { secret, origin: entry.origin, appName: entry.appName, signingPubkey: entry.signingPubkey, pairingWindow: entry.pairingWindow };
            break;
          }
        }
      }
    }

    // A saved client belongs to the owner persona it paired with (#194). One
    // that addresses a different owner persona gets no answer at all: even a
    // refusal would tell it both personas are served by this device. A record
    // from before binding existed is bound to the first owner route it uses.
    if (!route.dependantId && !route.childGate && scopedClient) {
      const routePubkey = route.pubkey.toLowerCase();
      const bound = scopedClient.boundPubkey?.toLowerCase();
      // Only fresh consent that can be persisted may replace a binding. The
      // connect handler saves it before ACK; other methods still stay silent.
      if (bound && bound !== routePubkey && !(authPairing && onAuthFlowPairingCompleteRef.current)) return;
      if (!bound) {
        try { await db.saveConnectedClient({ ...scopedClient, boundPubkey: routePubkey }); }
        catch { /* binding is retried on the next request */ }
      }
      // A repeat `connect` records no relay. Any relay can deliver a saved
      // client's genuine `connect` again, and recording the relay it came
      // through would let that relay make this persona sign in to it. A relay
      // is recorded only by a pairing the user approves (a nostrconnect
      // approval, "Always") or by a one-time secret the pairing consumes.
    }

    // Standard connect params[2] is the requested permissions string. Some
    // older integrations use metadata JSON there; preserve that compatibility.
    if (request.method === 'connect' && request.params[2] && !request.params[2].trimStart().startsWith('{')) {
      const requested = parseNip46Permissions(request.params[2]);
      if (!requested || !scopedClient?.permissions || requested.some(p => {
        const [method, kind] = p.split(':');
        return !scopedClient.permissions!.includes(p) && !nip46PermissionAllows(scopedClient.permissions, method, kind === undefined ? undefined : Number(kind));
      })) {
        await reply(route.backend, request.clientPubkey, request.id, undefined, 'approve requested permissions with nostrconnect');
        return;
      }
    }

    // Handshake + ongoing-request methods. Guardian routes ACK
    // `connect` unconditionally (existing behaviour). Dependant
    // routes enforce the pairing secret on first `connect` and bind
    // the connecting client pubkey — subsequent requests from other
    // clients are rejected.
    if (request.method === 'connect' && route.childGate) {
      // The child's bunker ACKs any client; what it may then do is the gate's
      // call. The metadata label names the app in asks and connected apps.
      const meta = parseConnectMetadata(connectMetadataParam(request.params));
      try { route.childGate.onConnect?.(request.clientPubkey.toLowerCase(), { label: meta.label ?? '', ...(meta.origin ? { url: meta.origin } : {}) }); }
      catch { /* bookkeeping only */ }
      await reply(route.backend, request.clientPubkey, request.id, 'ack');
      return;
    }

    if (request.method === 'connect') {
      if (route.dependantId) {
        // App-route binding flow. Distinct from the device-route
        // single-slot binding below — app routes hold up to
        // TRUSTED_APP_PAIRING_CAP pairings in IDB. The pairings list IS
        // the binding state; route.authorizedClientPubkey is unused for
        // app routes.
        if (route.routeKind === 'app') {
          // Reconnects authenticate the same client key against the live stored
          // pairing. They must not need or consume another one-shot secret.
          const key = appPairingsKeyRef.current;
          if (key) {
            try {
              const pairings = await db.listAppBunkerPairings(route.dependantId, key);
              if (pairingMatches(pairings, request.clientPubkey)) {
                // Records no relay: a relay that delivers this connect again
                // must not make the endpoint sign in to it (see the owner route).
                await reply(route.backend, request.clientPubkey, request.id, 'ack');
                return;
              }
            } catch { /* fail closed; only a valid new pairing secret may bind */ }
          }
          if (!route.pairingSecret) {
            await reply(route.backend, request.clientPubkey, request.id, undefined, 'pairing not active');
            return;
          }
          const clientSecret = typeof request.params[1] === 'string' ? request.params[1] : '';
          if (!constantTimeStringEqual(clientSecret, route.pairingSecret)) {
            await reply(route.backend, request.clientPubkey, request.id, undefined, 'invalid secret');
            return;
          }
          // Defence against in-flight double-bind, same pattern as device routes.
          const flightKey = `app:${route.dependantId}`;
          if (bindingInFlightRef.current.has(flightKey)) {
            await reply(route.backend, request.clientPubkey, request.id, undefined, 'pairing in progress');
            return;
          }
          bindingInFlightRef.current.add(flightKey);
          const bindApp = onAppPairingCompleteRef.current;
          const dependantId = route.dependantId;
          // The consumer's metadata blob: fourth param per NIP-46, third from older clients.
          const meta = parseConnectMetadata(connectMetadataParam(request.params));
          let bindError: string | null = null;
          if (bindApp) {
            try {
              await bindApp(dependantId, request.clientPubkey.toLowerCase(), meta.label, meta.origin, arrivedOn);
            } catch (err) {
              const message = err instanceof Error ? err.message : 'pairing failed';
              bindError = message;
            }
          }
          bindingInFlightRef.current.delete(flightKey);
          if (!bindError) socketAuthRef.current?.review();
          if (bindError) {
            // Surface the cap rejection (and any other persistence error)
            // back to the client so the consumer-side pair UI can render
            // a clear message rather than silently timing out.
            await reply(route.backend, request.clientPubkey, request.id, undefined, bindError);
            return;
          }
          await reply(route.backend, request.clientPubkey, request.id, 'ack');
          return;
        }
        // Device route: secret-verified binding flow.
        //
        // Check-order matters for the re-pair UX. A fresh `pairingSecret`
        // (mounted by `saveDependantPairingSecret` when the guardian opens
        // a new pair QR) takes precedence over an existing
        // `authorizedClientPubkey` binding, so the guardian can re-pair a
        // new device without first tapping Revoke. An attacker can't
        // exploit this because they don't know the new secret. If the
        // pair window is closed (no secret), existing bindings are
        // enforced — a rogue client can't reach the endpoint at all.
        if (route.pairingSecret) {
          const clientSecret = typeof request.params[1] === 'string' ? request.params[1] : '';
          if (!constantTimeStringEqual(clientSecret, route.pairingSecret)) {
            await reply(route.backend, request.clientPubkey, request.id, undefined, 'invalid secret');
            return;
          }
          // Match. But guard against a concurrent `connect` that arrived
          // in the same microtask as this one and would double-bind under
          // the stale `routesRef.current` snapshot.
          if (bindingInFlightRef.current.has(route.dependantId)) {
            await reply(route.backend, request.clientPubkey, request.id, undefined, 'pairing in progress');
            return;
          }
          bindingInFlightRef.current.add(route.dependantId);
          const bind = onPairingCompleteRef.current;
          const dependantId = route.dependantId;
          // Persist the binding BEFORE ACKing. If the IDB write fails
          // (e.g. encryption key nulled mid-flight) we must NOT ACK —
          // the kid's app would otherwise mark itself paired and never
          // re-issue a `connect` (it would `reconnect` on next session,
          // which the server rejects because `authorizedClientPubkey`
          // was never written). Root cause of a bug fixed since.
          // Match the app-pairing flow: surface the failure to the
          // client so it retries the connect.
          let bindFailed = false;
          if (bind) {
            try {
              await bind(dependantId, request.clientPubkey.toLowerCase());
            } catch {
              bindFailed = true;
            }
          }
          bindingInFlightRef.current.delete(dependantId);
          if (bindFailed) {
            await reply(route.backend, request.clientPubkey, request.id, undefined, 'bind failed — try again');
            return;
          }
          await reply(route.backend, request.clientPubkey, request.id, 'ack');
          return;
        }
        if (route.authorizedClientPubkey) {
          // No pair window open — enforce existing binding.
          if (request.clientPubkey.toLowerCase() !== route.authorizedClientPubkey.toLowerCase()) {
            await reply(route.backend, request.clientPubkey, request.id, undefined, 'not paired');
            return;
          }
          await reply(route.backend, request.clientPubkey, request.id, 'ack');
          return;
        }
        // No pair in flight, no bound client — reject.
        await reply(route.backend, request.clientPubkey, request.id, undefined, 'pairing not active');
        return;
      }
      // Guardian route — unconditional ACK (existing behaviour),
      // plus the redirect-bunker auto-pair lookup. When the connect's
      // secret matches a register entry minted by the redirect-flow
      // approval, the connecting client_pubkey is auto-approved with
      // `allowAlways: true` so subsequent sign_event / nip04_* / nip44_* don't
      // surface a prompt for every event. If no match (or the register
      // is empty), behaviour is identical to before — ACK and let the
      // first sign_event prompt as usual.
      if (register && authPairing) {
        const meta = parseConnectMetadata(connectMetadataParam(request.params));
        const finishAuthPair = onAuthFlowPairingCompleteRef.current;
        if (finishAuthPair) {
          try {
            await finishAuthPair({
              clientPubkey: request.clientPubkey.toLowerCase(),
              appName: meta.label || authPairing.appName,
              origin: meta.origin || authPairing.origin,
              signingPubkey: authPairing.signingPubkey,
              ...(arrivedOn ? { relayUrl: arrivedOn } : {}),
            });
          } catch {
            // Persistence failed. Do NOT ACK this as paired: owner-route
            // silent crypto is gated on the ConnectedClient.allowAlways row,
            // so ACK-without-persist creates a "paired" client whose first
            // nip44_decrypt fails as "not connected" and cannot retry the
            // one-shot secret. Keep the secret until TTL so the consumer can
            // retry after a transient IndexedDB/version problem.
            await reply(route.backend, request.clientPubkey, request.id, undefined, 'pairing failed — try again');
            return;
          }
        }
        register.delete(authPairing.secret);
        // Bound: the pairing just saved names this relay, so the key keeps its
        // sign-in here without the link's window, which closes now.
        authPairing.pairingWindow?.close();
      }
      await reply(route.backend, request.clientPubkey, request.id, 'ack');
      return;
    }

    let authorizedAppPairing: import('../types').TrustedAppPairing | undefined;

    // For non-connect methods on a bound dependant route, enforce the
    // client-pubkey binding up front. An unpaired endpoint (no bound
    // client, no pair in flight) also refuses — same "not paired" code.
    if (route.dependantId) {
      if (route.routeKind === 'app') {
        // App route: walk the on-disk pairings list (read fresh from IDB
        // to avoid stale React state after a recent bind). Reject any
        // request whose client pubkey doesn't match a stored pairing.
        // Without an encryption key in the parent we can't load — fail
        // closed.
        const key = appPairingsKeyRef.current;
        if (!key) {
          await reply(route.backend, request.clientPubkey, request.id, undefined, 'not paired');
          return;
        }
        let pairings: import('../types').TrustedAppPairing[] = [];
        try {
          pairings = await db.listAppBunkerPairings(route.dependantId, key);
        } catch {
          pairings = [];
        }
        authorizedAppPairing = pairings.find(p => p.clientPubkey.toLowerCase() === request.clientPubkey.toLowerCase());
        if (!authorizedAppPairing) {
          await reply(route.backend, request.clientPubkey, request.id, undefined, 'not paired');
          return;
        }
        // Note `lastSeenAt` for this pairing. Per-request DB write is
        // simpler than a debounced ref-cache; the pairings store is
        // small (cap = TRUSTED_APP_PAIRING_CAP = 5) and the write goes
        // through saveDependant which already runs on each sign anyway.
        // Best-effort — never fails the inbound request.
        db.touchAppBunkerPairing(route.dependantId, request.clientPubkey, key).catch(() => { /* non-fatal */ });
      } else if (route.authorizedClientPubkey) {
        if (request.clientPubkey.toLowerCase() !== route.authorizedClientPubkey.toLowerCase()) {
          await reply(route.backend, request.clientPubkey, request.id, undefined, 'not paired');
          return;
        }
      } else {
        await reply(route.backend, request.clientPubkey, request.id, undefined, 'not paired');
        return;
      }
    }

    // A request that is not valid NIP-46 (for example `"params": null`) gets
    // this far only where a valid request from the same client would be
    // answered: past serving, persona-binding and pairing gates. Refuse it by
    // its id instead of dropping it, so the client is not left to time out.
    if (request.invalid) {
      await reply(route.backend, request.clientPubkey, request.id, undefined, INVALID_NIP46_REQUEST);
      return;
    }

    if (request.method === 'ping') {
      await reply(route.backend, request.clientPubkey, request.id, 'pong');
      return;
    }

    if (request.method === 'switch_relays') {
      // NIP-46: a JSON array of relay URLs, or JSON null for "no change".
      // Lead with the relay Signet keeps serving on, so the client's stored
      // bunker URI reaches it after a restart; also keep the relay this
      // request came through, which Signet is serving right now. The request
      // carries no relay list and no client relay set is stored, so the
      // server cannot see exactly which relays the client uses: arriving on
      // the persistent relay proves the client already reaches it, so that
      // answers null, and the client's own same-set check covers the rest.
      const relays = switchRelaysAnswer(persistentRelayUrlRef.current, liveConnectionConfigRef.current.relayUrl);
      await reply(route.backend, request.clientPubkey, request.id, JSON.stringify(relays));
      return;
    }

    if (request.method === 'logout') {
      // Per NIP-46, ACK before removing session state so the client receives a
      // definite result. Deletes are best-effort: failure should not make the
      // already-acknowledged logout look like a timeout.
      await reply(route.backend, request.clientPubkey, request.id, 'ack');
      if (!route.dependantId) {
        const client = request.clientPubkey.toLowerCase();
        changeAllowedOnce(allowedOnceRef.current.filter(p => p.clientPubkey !== client));
        db.deleteConnectedClient(request.clientPubkey).catch(() => { /* non-fatal */ });
      } else if (route.routeKind === 'app') {
        const key = appPairingsKeyRef.current;
        if (key) {
          db.removeAppBunkerPairing(route.dependantId, request.clientPubkey, key).catch(() => { /* non-fatal */ });
        }
      }
      return;
    }

    if (request.method === 'get_public_key') {
      // For dependant routes, return the DEPENDANT's signing pubkey (what
      // the client thinks it's paired with) — not the endpoint pubkey
      // which is just transport. For guardian routes the two are equal.
      const signingBackend = route.signingBackend ?? route.backend;
      await reply(route.backend, request.clientPubkey, request.id, signingBackend.activePublicKeyHex);
      return;
    }

    if (
      request.method === 'nip04_encrypt'
      || request.method === 'nip04_decrypt'
      || request.method === 'nip44_encrypt'
      || request.method === 'nip44_decrypt'
    ) {
      const theirPubkey = request.params[0];
      const payload = request.params[1];
      if (typeof theirPubkey !== 'string' || !/^[0-9a-f]{64}$/i.test(theirPubkey)
          || typeof payload !== 'string') {
        await reply(route.backend, request.clientPubkey, request.id, undefined, 'invalid params');
        return;
      }
      if (route.childGate) {
        if (request.method !== 'nip44_encrypt' && request.method !== 'nip44_decrypt') {
          await reply(route.backend, request.clientPubkey, request.id, undefined, 'method not supported');
          return;
        }
        const outcome = await route.childGate.authorise({
          clientPubkey: request.clientPubkey.toLowerCase(), method: request.method, peer: theirPubkey.toLowerCase(),
        });
        if (!outcome.ok) {
          await reply(route.backend, request.clientPubkey, request.id, undefined, childGateWireError(outcome.error));
          return;
        }
        try {
          const calls = withRequestCreatedAt(route.signingBackend ?? route.backend, outcome.requestCreatedAt);
          const result = request.method === 'nip44_encrypt'
            ? await calls.nip44Encrypt(theirPubkey, payload)
            : await calls.nip44Decrypt(theirPubkey, payload);
          await reply(route.backend, request.clientPubkey, request.id, result);
        } catch {
          await reply(route.backend, request.clientPubkey, request.id, undefined,
            request.method === 'nip44_encrypt' ? 'encryption failed' : 'decryption failed');
        }
        return;
      }
      // Owner-route gate (security audit 2026-06-15). NIP-04/NIP-44
      // encrypt/decrypt are SILENT operations — there is no approval prompt
      // for them. Without this
      // gate, any relay client could use the owner's key as a NIP-44 decryption/
      // encryption oracle during an owner-serve window (the route pubkey is the
      // user's public persona pubkey). Require the same bearer credential the
      // silent sign_event auto-approve path requires: a ConnectedClient with
      // allowAlways. Dependant/app routes are exempt — they hit the
      // autonomy-stage policy gate below instead.
      if (!route.dependantId) {
        let owner: import('../types').ConnectedClient | undefined;
        try { owner = await db.getConnectedClient(request.clientPubkey); }
        catch { owner = undefined; }
        if (stale()) { unmark(); return; }
        if (!nip46PermissionAllows(owner?.permissions, request.method)) {
          await reply(route.backend, request.clientPubkey, request.id, undefined, 'permission not granted');
          return;
        }
        if (!ownerRouteNip44Authorised(route.dependantId, owner)) {
          // Ask the owner rather than refusing silently (#189). A consumer
          // that reconnects from a stored bunker URI without a saved
          // "Allow always" (Stash unwrapping its vault key, say) used to get
          // a bare "not connected" it could not recover from. The oracle
          // stays closed: nothing runs until the owner approves.
          if (queueSizeRef.current >= PENDING_APPROVALS_CAP) {
            await reply(route.backend, request.clientPubkey, request.id, undefined, 'busy');
            return;
          }
          const method = request.method as BunkerCryptoMethod;
          const peerPubkey = theirPubkey.toLowerCase();
          if (shareAnswered && wasAnswered(event.id)) return;
          queueSizeRef.current += 1;
          const handle = ++handleCounterRef.current;
          const declared = owner ? undefined : declaredAppsRef.current.get(request.clientPubkey.toLowerCase());
          activeRequestRef.current.set(handle, {
            requestId: request.id,
            inboundEventId: event.id,
            clientPubkey: request.clientPubkey,
            route,
            ...(declared?.name ? { declaredName: declared.name } : {}),
            ...(arrivedOn ? { arrivedOn } : {}),
            crypto: { method, peerPubkey, payload },
          });
          const entry: PendingCryptoApproval = {
            handle,
            askedAt: Math.min(Date.now(), event.created_at * 1000),
            client: {
              pubkey: request.clientPubkey,
              appName: owner?.appName ?? UNKNOWN_APP_NAME,
              appUrl: owner?.appUrl,
              existing: !!owner,
              ...(owner ? { connectedAt: owner.connectedAt, lastSeenAt: owner.lastSeenAt } : {}),
              ...(declared?.name ? { declaredName: declared.name } : {}),
              ...(declared?.url ? { declaredUrl: declared.url } : {}),
            },
            route: { pubkey: route.pubkey, dependantId: null },
            method,
            peerPubkey,
            payloadLength: payload.length,
            ...(isDecryptMethod(method) ? {} : { payloadPreview: previewOf(payload).text }),
            description: describeCryptoRequest(method, peerPubkey, (route.signingBackend ?? route.backend).activePublicKeyHex),
            alwaysAvailable: true,
          };
          setPendingApprovals(prev => [...prev, entry]);
          try { onApprovalPendingRef.current?.(entry); } catch { /* non-fatal */ }
          return;
        }
      }
      // Dep-route policy gate (audit pass 4 high). Without this, a paired
      // app on a dep route could silently decrypt DMs / gift-wraps addressed
      // to the dep's signing key — bypassing Charter schedule + autonomy
      // stage + per-dep rate-limit. We treat silent crypto as null-scope (no
      // origin/scope inference possible — there's no Nostr event template).
      // Conservative this phase: ask-* policies REJECT (no prompt UI for
      // silent crypto yet — the security-correct stance is deny until we wire one);
      // auto-* policies allow and emit audit per the same matrix used by
      // sign_event. full-autonomy is silent like sign_event's `auto`.
      if (route.dependantId && route.autonomyStage) {
        // Rate-limit (same key as sign_event — share the per-dep budget).
        const prevRl = rateLimitRef.current.get(route.dependantId);
        const nowMs = Date.now();
        const rl = checkRateLimit(prevRl, nowMs);
        rateLimitRef.current.set(route.dependantId, rl.newState);
        if (!rl.allowed) {
          const lastNotified = rateLimitNotifiedRef.current.get(route.dependantId) ?? 0;
          if (lastNotified < rl.newState.windowStart) {
            rateLimitNotifiedRef.current.set(route.dependantId, nowMs);
            try { onRateLimitRef.current?.(route.dependantId); } catch { /* non-fatal */ }
          }
          await reply(route.backend, request.clientPubkey, request.id, undefined, 'rate limited');
          return;
        }
        // Charter clause #1: schedule check. Silent crypto has no per-origin grant,
        // so only the dep's defaultSchedule applies.
        if (route.defaultSchedule) {
          const decision = isWithinSchedule(route.defaultSchedule);
          if (!decision.allowed) {
            const reason: 'paused' | 'outside-allowed-hours' = route.defaultSchedule.paused
              ? 'paused'
              : 'outside-allowed-hours';
            const wireReason = reason === 'paused' ? 'paused' : 'outside_allowed_hours';
            await reply(
              route.backend,
              request.clientPubkey,
              request.id,
              undefined,
              `charter:clause_blocked:schedule:${wireReason}`,
            );
            fireAudit({
              dependantPubkey: route.dependantId,
              method: request.method,
              counterpartyPubkey: theirPubkey.toLowerCase(),
              outcome: 'clause-blocked',
              clauseType: 'schedule',
              clauseReason: reason,
              scheduleSource: 'dep-default',
              scheduleIssuedAt: route.defaultSchedule.issuedAt,
              nextAllowedAt: decision.nextAllowedAt
                ? Math.floor(decision.nextAllowedAt.getTime() / 1000)
                : undefined,
            });
            return;
          }
        }
        // Stage policy with null scope (no Nostr-event template to classify).
        const policy = resolvePolicy(route.autonomyStage, null);
        if (policy !== 'auto' && policy !== 'auto-alert' && policy !== 'auto-log') {
          // blocked / ask-origin / ask-every — deny + audit. We don't
          // surface a prompt for silent crypto yet; deny is the conservative call.
          await reply(route.backend, request.clientPubkey, request.id, undefined, 'ask your guardian — this account cannot do that');
          fireAudit({
            dependantPubkey: route.dependantId,
            method: request.method,
            counterpartyPubkey: theirPubkey.toLowerCase(),
            outcome: 'auto-denied',
          });
          return;
        }
        // auto / auto-alert / auto-log all fall through to the operation.
        // auto-alert and auto-log emit audit; pure auto is silent.
        if (policy !== 'auto') {
          fireAudit({
            dependantPubkey: route.dependantId,
            method: request.method,
            counterpartyPubkey: theirPubkey.toLowerCase(),
            outcome: 'auto-approved',
          });
        }
      }
      // For dependant routes use signingBackend (the inner identity key),
      // NOT the transport backend — the consumer's NIP-44 is addressed
      // to the dependant's signing pubkey (the one returned by
      // get_public_key for that route), not the transport pubkey.
      // Asked again here, on the silent path: the awaits above can outlast the
      // moment child mode started, and this is the last gate before the owner's
      // key runs.
      if (childModeHoldsRoute(route, childModeNowRef.current?.() ?? 'off')) {
        await reply(route.backend, request.clientPubkey, request.id, undefined, 'serving paused');
        return;
      }
      const outcome = await runBunkerCrypto(route.signingBackend ?? route.backend, request.method as BunkerCryptoMethod, theirPubkey, payload);
      if (!outcome.ok) {
        await reply(route.backend, request.clientPubkey, request.id, undefined, outcome.error);
        return;
      }
      await reply(route.backend, request.clientPubkey, request.id, outcome.result);
      // `connectedClients` rows only exist for guardian-route NIP-46
      // sessions (the guardian-route server). Dependant routes (device + app)
      // have their own lastSeenAt mechanisms and never have a
      // ConnectedClient record, so the read+write here would be a
      // guaranteed no-op IDB round-trip per nip44 call. Skip it for
      // dependant routes — the binding gate above already updated
      // lastSeenAt for app-route pairings via touchAppBunkerPairing.
      if (!route.dependantId) {
        try {
          const existing = await db.getConnectedClient(request.clientPubkey);
          if (existing) {
            await db.saveConnectedClient({ ...existing, lastSeenAt: Math.floor(Date.now() / 1000) });
          }
        } catch { /* lastSeenAt is bookkeeping; the answer already went out */ }
      }
      return;
    }

    // Other methods still reject explicitly so
    // the client gets a definite answer rather than timing out. sign_event
    // is the 80% case for today's pairings.
    if (request.method !== 'sign_event') {
      await reply(route.backend, request.clientPubkey, request.id, undefined, 'method not supported');
      return;
    }

    // Per-dependant rate-limit. Applies to dependant routes only —
    // a compromised child device must not be able to DoS the guardian's
    // approval modal by flooding sign requests. Guardian's own routes are
    // not rate-limited (same attack surface as today's guardian-route server).
    if (route.dependantId) {
      const prev = rateLimitRef.current.get(route.dependantId);
      const nowMs = Date.now();
      const rl = checkRateLimit(prev, nowMs);
      rateLimitRef.current.set(route.dependantId, rl.newState);
      if (!rl.allowed) {
        // Debounce the notification — fire once per window, not per request.
        const lastNotified = rateLimitNotifiedRef.current.get(route.dependantId) ?? 0;
        if (lastNotified < rl.newState.windowStart) {
          rateLimitNotifiedRef.current.set(route.dependantId, nowMs);
          try { onRateLimitRef.current?.(route.dependantId); } catch { /* non-fatal */ }
        }
        await reply(route.backend, request.clientPubkey, request.id, undefined, 'rate limited');
        return;
      }
    }

    // Queue cap. Before this, it was a hard one-at-a-time busy guard so
    // mobile users wouldn't see stacked modals. Now we buffer up
    // to `PENDING_APPROVALS_CAP` requests so the desktop panel can
    // render the full queue (holodeck OQ8: serial modals on mobile, list
    // on desktop). Mobile UI still only exposes the head of the queue
    // via the `pendingApproval` alias below, so its behaviour is
    // unchanged. Overflow past the cap still rejects with `busy`.
    if (queueSizeRef.current >= PENDING_APPROVALS_CAP) {
      await reply(route.backend, request.clientPubkey, request.id, undefined, 'busy');
      return;
    }

    const rawTemplate = request.params[0];
    if (typeof rawTemplate !== 'string') {
      await reply(route.backend, request.clientPubkey, request.id, undefined, 'missing template');
      return;
    }
    const template = parseSignEventTemplate(rawTemplate);
    if (!template) {
      await reply(route.backend, request.clientPubkey, request.id, undefined, 'invalid template');
      return;
    }

    // This reserved authority ceremony is never a generic or remembered signature.
    const kinterest = isKinterestAuthority(template);
    if (kinterest && (route.dependantId || !parseKinterestRequest(template))) {
      await reply(route.backend, request.clientPubkey, request.id, undefined, 'invalid Kinterest authority request');
      return;
    }
    if (kinterest && !isKinterestAuthorityRoute(route.pubkey)) {
      await reply(route.backend, request.clientPubkey, request.id, undefined, 'Kinterest authority needs your real identity');
      return;
    }

    const selectedChild = kinterest ? parseKinterestRequest(template)?.child : undefined;
    const kinterestChildProfile = selectedChild ? kinterestChildLabelRef.current?.(selectedChild.identityPk) : undefined;
    const kinterestChildName = kinterestChildProfile?.name;
    if (selectedChild && !kinterestChildName) {
      await reply(route.backend, request.clientPubkey, request.id, undefined, 'Activate your real identity and select an existing named dependant');
      return;
    }

    // Infer scope + origin once. Used by both the dependant policy path
    // (grant lookup, policy decision) and the resolveApproval grant save.
    const scope = inferScope(template);
    const origin = scope ? inferOrigin(template, scope) : null;

    // The child's bunker: the gate decides, the persona's Heartwood route signs.
    if (route.childGate) {
      const signing = route.signingBackend ?? route.backend;
      if (ownerRoutePubkeyMismatch(signing.activePublicKeyHex, template.pubkey)) {
        await reply(route.backend, request.clientPubkey, request.id, undefined, 'pubkey mismatch');
        return;
      }
      const outcome = await route.childGate.authorise({
        clientPubkey: request.clientPubkey.toLowerCase(), method: 'sign_event', template,
      });
      if (!outcome.ok) {
        await reply(route.backend, request.clientPubkey, request.id, undefined, childGateWireError(outcome.error));
        return;
      }
      try {
        const signed = await withRequestCreatedAt(signing, outcome.requestCreatedAt).signEvent(outcome.template ?? template);
        await reply(route.backend, request.clientPubkey, request.id, JSON.stringify(signed));
      } catch {
        await reply(route.backend, request.clientPubkey, request.id, undefined, 'signing failed');
      }
      return;
    }

    // Guardian-route auto-approve: whole-client "allow always" bit.
    // Dependant routes skip this — they use the per-(scope, origin) grants
    // store and the autonomy-stage policy matrix below instead.
    if (!route.dependantId) {
      // Owner persona routes are pubkey-keyed — the route's pubkey IS the
      // signing identity. Refuse a template that explicitly names a different
      // pubkey than this connection is bound to, so a client paired to persona
      // X can never obtain an event attributed to persona Y. Templates with no
      // pubkey (standard NIP-46) sign as the route's persona, unchanged. This
      // runs before both the allow-always auto-approve and the manual-approval
      // enqueue, so a mismatched request is never signed by either path.
      if (ownerRoutePubkeyMismatch(route.pubkey, template.pubkey)) {
        await reply(route.backend, request.clientPubkey, request.id, undefined, 'pubkey mismatch');
        return;
      }
      const existing = await db.getConnectedClient(request.clientPubkey);
      if (!nip46PermissionAllows(existing?.permissions, 'sign_event', template.kind)) {
        await reply(route.backend, request.clientPubkey, request.id, undefined, 'permission not granted');
        return;
      }
      // Identity-sensitive scopes (pairing new NIP-46 clients, mutating the
      // profile / display name) are never auto-approved even when a
      // connected client has `allowAlways: true`. `allowAlways` is a
      // whole-client bearer credential — without this carve-out, a single
      // "Allow always for <app>" click would authorise that app to pair
      // further bunker clients or rename the guardian's identity silently.
      // M6: a standing app permission (kind 30420) is one decision per
      // request, never covered by a remembered "allow always" either.
      const sensitiveForAllowAlways = kinterest || scope === 'pair-device' || scope === 'mutate-identity' || scope === 'app-permission' || (existing?.permissions !== undefined && template.kind === 5);
      // `askToSign` is the ONLY place the "ask each time" choice is read: it
      // makes a connected client's sign_event prompt while `allowAlways` keeps
      // meaning "connected" for the nip04/nip44 gate, so crypto stays silent.
      if (existing?.allowAlways && !existing.askToSign && !sensitiveForAllowAlways) {
        // Asked again here, on the silent path: the awaits above can outlast
        // the moment child mode started, and this is the last gate before a
        // signature leaves the phone.
        if (childModeHoldsRoute(route, childModeNowRef.current?.() ?? 'off')) {
          await reply(route.backend, request.clientPubkey, request.id, undefined, 'serving paused');
          return;
        }
        try {
          const signed = await (route.signingBackend ?? route.backend).signEvent(template);
          await reply(route.backend, request.clientPubkey, request.id, JSON.stringify(signed));
          await db.saveConnectedClient({
            ...existing,
            lastSeenAt: Math.floor(Date.now() / 1000),
          });
        } catch {
          await reply(route.backend, request.clientPubkey, request.id, undefined, 'signing failed');
        }
        return;
      }
    }

    // Dependant-route policy path (phone-as-family-bunker). Grants honoured
    // at every stage (forward-only revocation) except that full-control
    // ignores a stored allow; stage defaults only apply
    // when no grant exists for this (dependantId, scope, origin).
    if (route.dependantId && route.autonomyStage) {
      // Pre-compute audit identity fields for the decision points below.
      const auditCounterparty = firstPTagPubkey(template);

      // §5.4.1 publicProfile pre-auth gate: kid-initiated kind-0 (profile
      // publish) and kind-5 (retraction of a previous kind-0) auto-sign
      // when a valid pre-auth record exists for this (dep, persona,
      // kid-client, kind) tuple. The guardian explicitly enabled the
      // public profile from GuardianSettings — re-prompting per persona
      // per update would be high-friction and add nothing to the trust
      // story. Bypasses the charter schedule + grant + stage policy
      // layers because the per-auth record IS the authoritative policy
      // for these specific event kinds.
      //
      // Strict scoping per §5.4.1 step 3:
      //   - kind ∈ {0, 5} only
      //   - event.pubkey === pre-auth.personaPubkey (no cross-persona piggybacking)
      //   - request.clientPubkey === pre-auth.kidClientPubkey (no third-app piggybacking)
      //   - expiresAt > now (24h TTL, refreshed on each guardian save)
      // Any mismatch falls through to manual approval like any other sign_event.
      //
      // Empty-pubkey behaviour: standard NIP-46 clients send `sign_event`
      // templates WITHOUT a pubkey field (the bunker is the one bound to
      // an identity, so the client doesn't need to specify which key to
      // use). `parseInnerEventTemplate` parses missing pubkey to `''`.
      // For the gate to fire today we resolve the effective pubkey from
      // the route's bound signer when the template field is empty. Once
      // a multi-key NIP-46 extension lands that carries pubkey in the
      // template, this fallback becomes the rare case rather than the
      // common one — but the scoping invariant still holds because the
      // resolved pubkey is what actually gets signed.
      if (template.kind === 0 || template.kind === 5) {
        const effectivePubkey = template.pubkey
          || (route.signingBackend ?? route.backend).activePublicKeyHex;
        let preauth = false;
        try {
          preauth = await db.isPublicProfileSignAuthorised(
            route.dependantId,
            effectivePubkey,
            request.clientPubkey,
            template.kind,
          );
        } catch { preauth = false; }
        if (preauth) {
          try {
            // Pick the persona-specific signing backend via the resolver if
            // wired; falls back to the route's NP-bound backend. The
            // resolver is the only path that produces a signature
            // verifiable under a non-NP persona's pubkey — without it,
            // kind-0 for the dep's persona / extras would round-trip a
            // signature that doesn't match event.pubkey. Resolver lookup
            // uses the SAME effective pubkey the gate matched on.
            const personaBackend = route.personaSigningBackendByPubkey?.(effectivePubkey) ?? null;
            const signingBackend = personaBackend ?? route.signingBackend ?? route.backend;
            const signed = await signingBackend.signEvent(template);
            await reply(route.backend, request.clientPubkey, request.id, JSON.stringify(signed));
            fireAudit({
              dependantPubkey: route.dependantId,
              eventKind: template.kind,
              counterpartyPubkey: auditCounterparty,
              origin: origin ?? undefined,
              outcome: 'auto-approved',
            });
          } catch {
            await reply(route.backend, request.clientPubkey, request.id, undefined, 'signing failed');
          }
          return;
        }
      }
      // Pre-load grant so the schedule check below has the per-origin
      // schedule available before any decision branches. The actual
      // allow/deny branches still re-use this `grant` reference.
      let grant: RememberedGrant | undefined = undefined;
      if (scope && origin && isOriginScopedScope(scope)) {
        grant = await db.lookupGrant(route.dependantId, scope, origin);
      }

      // Charter clause #1: schedule check.
      // Wire format per the Charter schedule contract:
      // - error string: `charter:clause_blocked:schedule:<reason>`
      // - audit tags: `clause` = clause type, `reason` = specific cause
      // Apply BEFORE allow/deny branches so the parent's clock-bound
      // policy is enforced even when there's an existing "allow" grant.
      // An explicit deny still wins (no need to schedule-check that).
      // Intersection of per-origin (grant.schedule) and dep-default
      // (route.defaultSchedule) is the effective window — per-origin
      // can never extend dep-default. Empty = unrestricted.
      if (grant?.decision !== 'deny') {
        const effective = intersectSchedules(grant?.schedule, route.defaultSchedule);
        if (effective) {
          const decision = isWithinSchedule(effective);
          if (!decision.allowed) {
            // Distinguish paused (parent flipped the global pause) from
            // outside-allowed-hours (active clock-window is closed).
            // The contract names them as separate reasons so consumers
            // can render different copy.
            const reason: 'paused' | 'outside-allowed-hours' = effective.paused
              ? 'paused'
              : 'outside-allowed-hours';
            const wireReason = reason === 'paused' ? 'paused' : 'outside_allowed_hours';
            await reply(
              route.backend,
              request.clientPubkey,
              request.id,
              undefined,
              `charter:clause_blocked:schedule:${wireReason}`,
            );
            const sourceTag: 'per-origin' | 'dep-default' | 'intersection' =
              grant?.schedule && route.defaultSchedule
                ? 'intersection'
                : grant?.schedule
                  ? 'per-origin'
                  : 'dep-default';
            fireAudit({
              dependantPubkey: route.dependantId,
              eventKind: template.kind,
              counterpartyPubkey: auditCounterparty,
              origin: origin ?? undefined,
              outcome: 'clause-blocked',
              clauseType: 'schedule',
              clauseReason: reason,
              scheduleSource: sourceTag,
              scheduleIssuedAt: effective.issuedAt,
              nextAllowedAt: decision.nextAllowedAt
                ? Math.floor(decision.nextAllowedAt.getTime() / 1000)
                : undefined,
            });
            return;
          }
        }
      }

      // 1) Grant lookup — origin-scoped scopes only. A stored DENY wins at
      //    every stage. A stored ALLOW wins at every stage except
      //    full-control, where "always" does not exist for a dependant: the
      //    allow is ignored and the request falls through to the stage
      //    policy (ask-every → guardian queue). The grant is kept, so it
      //    works again if the stage is raised.
      if (scope && origin && isOriginScopedScope(scope)) {
        if (grant?.decision === 'allow' && route.autonomyStage !== 'full-control') {
          try {
            const signed = await (route.signingBackend ?? route.backend).signEvent(template);
            await reply(route.backend, request.clientPubkey, request.id, JSON.stringify(signed));
            await db.saveGrant({ ...grant, lastUsedAt: Math.floor(Date.now() / 1000) });
            fireGrantMutated();
            fireAudit({
              dependantPubkey: route.dependantId,
              eventKind: template.kind,
              counterpartyPubkey: auditCounterparty,
              origin,
              outcome: 'auto-approved',
            });
          } catch {
            await reply(route.backend, request.clientPubkey, request.id, undefined, 'signing failed');
          }
          return;
        }
        if (grant?.decision === 'deny') {
          await reply(route.backend, request.clientPubkey, request.id, undefined, 'user denied');
          fireAudit({
            dependantPubkey: route.dependantId,
            eventKind: template.kind,
            counterpartyPubkey: auditCounterparty,
            origin,
            outcome: 'auto-denied',
          });
          return;
        }
      }

      // 2) Stage policy for this scope (or the null-scope fallback).
      const policy = resolvePolicy(route.autonomyStage, scope);
      if (policy === 'blocked') {
        await reply(route.backend, request.clientPubkey, request.id, undefined, 'ask your guardian — this account cannot sign this');
        fireAudit({
          dependantPubkey: route.dependantId,
          eventKind: template.kind,
          counterpartyPubkey: auditCounterparty,
          origin: origin ?? undefined,
          outcome: 'auto-denied',
        });
        return;
      }
      if (policy === 'auto' || policy === 'auto-alert' || policy === 'auto-log') {
        try {
          const signed = await (route.signingBackend ?? route.backend).signEvent(template);
          await reply(route.backend, request.clientPubkey, request.id, JSON.stringify(signed));
          // `auto-log` and `auto-alert` both emit an audit record — the
          // difference is whether the guardian's app also surfaces a
          // push-style notification (future UI concern, not the publisher's
          // job). Pure `auto` (full-autonomy) is the only stage that emits
          // nothing: the dependant is functionally independent and the
          // guardian opted out of visibility. See holodeck OQ1 / spec
          // §interaction matrix.
          if (policy !== 'auto') {
            fireAudit({
              dependantPubkey: route.dependantId,
              eventKind: template.kind,
              counterpartyPubkey: auditCounterparty,
              origin: origin ?? undefined,
              outcome: 'auto-approved',
            });
          }
        } catch {
          await reply(route.backend, request.clientPubkey, request.id, undefined, 'signing failed');
        }
        return;
      }
      // ask-origin and ask-every both fall through to the prompt path below.
    }

    // Prompt path: surface to the UI for a decision. Now the
    // queue holds up to PENDING_APPROVALS_CAP entries; bump the
    // sync-visible ref alongside the React state update so the next
    // inbound-in-the-same-tick sees the new length against the cap.
    if (stale()) { unmark(); return; }
    queueSizeRef.current += 1;
    const handle = ++handleCounterRef.current;
    const askedAt = Math.min(Date.now(), event.created_at * 1000);
    const declaredHint = route.dependantId ? undefined : declaredAppsRef.current.get(request.clientPubkey.toLowerCase());
    activeRequestRef.current.set(handle, {
      requestId: request.id,
      inboundEventId: event.id,
      clientPubkey: request.clientPubkey,
      template,
      route,
      scope,
      origin,
      ...(kinterestChildName ? { kinterestChildName } : {}),
      ...(arrivedOn ? { arrivedOn } : {}),
    });
    const existing = route.dependantId ? undefined : await db.getConnectedClient(request.clientPubkey);
    // The queue was cleared while that lookup ran: nothing of this request may land.
    if (stale()) { activeRequestRef.current.delete(handle); unmark(); return; }
    // Only a name the card will show: none when a saved row names the app.
    const declared = existing ? undefined : declaredHint;
    const queued = activeRequestRef.current.get(handle);
    if (queued && declared?.name) queued.declaredName = declared.name;
    // Another view can answer while this lookup is in flight, before the
    // approval has entered React state. Do not append an already-retired entry.
    if (shareAnswered && wasAnswered(event.id)) {
      activeRequestRef.current.delete(handle);
      queueSizeRef.current = activeRequestRef.current.size;
      const key = `${request.clientPubkey}:${request.id}`;
      if (inboundEventByRequestRef.current.get(key) === event.id) inboundEventByRequestRef.current.delete(key);
      return;
    }
    const appName = authorizedAppPairing?.label ?? existing?.appName ?? UNKNOWN_APP_NAME;
    const appUrl = authorizedAppPairing?.origin ?? existing?.appUrl;
    const entry: PendingApproval = {
      handle,
      askedAt,
      client: {
        pubkey: request.clientPubkey,
        appName,
        appUrl,
        existing: !!existing,
        ...(existing ? { connectedAt: existing.connectedAt, lastSeenAt: existing.lastSeenAt } : {}),
        ...(declared?.name ? { declaredName: declared.name } : {}),
        ...(declared?.url ? { declaredUrl: declared.url } : {}),
      },
      route: {
        pubkey: route.pubkey,
        dependantId: route.dependantId ?? null,
        ...(route.dependantId ? { routeKind: route.routeKind === 'app' ? 'app' as const : 'device' as const } : {}),
      },
      method: 'sign_event',
      template,
      description: kinterestDescription(template) ?? describeEventTemplate(template),
      alwaysAvailable: route.dependantId ? dependantAllowAlwaysPersists(scope, origin, route.autonomyStage) : scope !== 'app-permission' && !(scopedClient?.permissions !== undefined && template.kind === 5),
      ...(kinterestChildName ? { kinterestChildName, kinterestChildAvatar: kinterestChildProfile?.avatar } : {}),
    };
    setPendingApprovals(prev => [...prev, entry]);
    try { onApprovalPendingRef.current?.(entry); } catch { /* non-fatal */ }
  }, [publishResponse, changeAllowedOnce]);

  /**
   * After the user allows an owner-route request once: the persona may sign in
   * to the relay the request arrived on for the rest of the session (see
   * `allowedOnceRef`), so the answer reaches a relay that asks for AUTH.
   */
  const rememberAllowedOnce = useCallback((req: ActiveSignRequest | ActiveCryptoRequest, hadRow: boolean) => {
    const route = req.route;
    if (route.dependantId || route.childGate || route.source === 'bot' || !req.arrivedOn) return;
    const relay = normaliseRelay(req.arrivedOn);
    if (!relay) return;
    const routePubkey = route.pubkey.toLowerCase();
    const clientPubkey = req.clientPubkey.toLowerCase();
    const kept = allowedOnceRef.current.filter(p => !(p.routePubkey === routePubkey && p.relay === relay && p.clientPubkey === clientPubkey));
    kept.push({ routePubkey, relay, clientPubkey, hadRow });
    changeAllowedOnce(kept.slice(-ALLOWED_ONCE_CAP));
  }, [changeAllowedOnce]);

  /** Resolve a pending approval by its handle + decision. */
  const resolveApproval = useCallback(
    async (handle: number, decision: 'approve-once' | 'approve-always' | 'deny') => {
      const req = activeRequestRef.current.get(handle);
      if (!req) return;
      const key = `${req.clientPubkey}:${req.requestId}`;
      const alreadyAnswered = shareAnswered && wasAnswered(req.inboundEventId);
      const generation = responseGenerationRef.current;
      activeRequestRef.current.delete(handle);
      setPendingApprovals(prev => {
        const next = prev.filter(p => p.handle !== handle);
        queueSizeRef.current = next.length;
        return next;
      });
      // Cross-view storage notification may arrive after a tap on stale UI.
      if (alreadyAnswered) {
        if (inboundEventByRequestRef.current.get(key) === req.inboundEventId) inboundEventByRequestRef.current.delete(key);
        return;
      }

      const { backend } = req.route;
      const respond = (result?: string, error?: string) =>
        publishResponse(backend, req.clientPubkey, req.requestId, result, error, req.inboundEventId);

      if (req.crypto) {
        // Owner-route NIP-04 / NIP-44 (#189). Only owner routes queue these.
        if (decision === 'deny') {
          if (generation !== responseGenerationRef.current) return;
          await respond(undefined, 'user denied');
          return;
        }
        const { method, peerPubkey, payload } = req.crypto;
        let client: import('../types').ConnectedClient | undefined;
        try { client = await db.getConnectedClient(req.clientPubkey); } catch { client = undefined; }
        if (!nip46PermissionAllows(client?.permissions, method)) {
          await respond(undefined, 'permission not granted');
          return;
        }
        const outcome = await runBunkerCrypto(req.route.signingBackend ?? backend, method, peerPubkey, payload);
        if (generation !== responseGenerationRef.current) return;
        if (!outcome.ok) {
          await respond(undefined, outcome.error);
          return;
        }
        if (decision === 'approve-once') rememberAllowedOnce(req, !!client);
        await respond(outcome.result);
        try {
          const now = Math.floor(Date.now() / 1000);
          if (decision === 'approve-always') {
            const relayUrls = req.arrivedOn ? withPairingRelay(client?.relayUrls, req.arrivedOn) : client?.relayUrls;
            await db.saveConnectedClient({
              ...(client?.permissions !== undefined ? { permissions: client.permissions } : {}),
              clientPubkey: req.clientPubkey,
              appName: client?.appName ?? await nameForNewRow(req.declaredName, req.clientPubkey),
              appUrl: client?.appUrl,
              connectedAt: client?.connectedAt ?? now,
              lastSeenAt: now,
              allowAlways: true,
              boundPubkey: client?.boundPubkey ?? req.route.pubkey.toLowerCase(),
              ...(relayUrls?.length ? { relayUrls } : {}),
            });
          } else if (client) {
            await db.saveConnectedClient({ ...client, lastSeenAt: now });
          }
        } catch { /* allowAlways persistence is best-effort; never leak internals */ }
        return;
      }

      if (decision === 'deny') {
        // Dependant-route denial with an origin-scoped scope: persist a deny
        // grant so the same site doesn't re-prompt on every retry.
        if (req.route.dependantId && req.scope && req.origin && isOriginScopedScope(req.scope)) {
          try {
            const existing = await db.lookupGrant(req.route.dependantId, req.scope, req.origin);
            const now = Math.floor(Date.now() / 1000);
            const grant: RememberedGrant = {
              dependantId: req.route.dependantId,
              scope: req.scope,
              origin: req.origin,
              decision: 'deny',
              decidedAt: existing?.decision === 'deny' ? existing.decidedAt : now,
              lastUsedAt: now,
            };
            await db.saveGrant(grant);
            fireGrantMutated();
          } catch { /* best-effort — denial still fires below */ }
        }
        if (generation !== responseGenerationRef.current) return;
        await respond(undefined, 'user denied');
        if (req.route.dependantId) {
          fireAudit({
            dependantPubkey: req.route.dependantId,
            eventKind: req.template.kind,
            counterpartyPubkey: firstPTagPubkey(req.template),
            origin: req.origin ?? undefined,
            outcome: 'denied',
          });
        }
        return;
      }

      const currentClient = await db.getConnectedClient(req.clientPubkey);
      if (!nip46PermissionAllows(currentClient?.permissions, 'sign_event', req.template.kind)) {
        await respond(undefined, 'permission not granted');
        return;
      }
      let signed: NostrEvent;
      try {
        // Inner USER template signed with the dependant's signing key on
        // dependant routes; with the guardian's key on guardian routes.
        const signingBackend = req.route.signingBackend ?? req.route.backend;
        let template = req.template;
        if (isKinterestAuthority(template)) {
          const authority = parseKinterestRequest(template);
          if (!authority || req.route.dependantId || !isKinterestAuthorityRoute(req.route.pubkey) || !routesRef.current.some(r => !r.dependantId && r.pubkey === req.route.pubkey && r.backend === req.route.backend && r.signingBackend === req.route.signingBackend)) throw new Error('Authority route retired');
          const childContent = authority.child ? await kinterestChildConsentRef.current?.(template) : undefined;
          if (authority.child && childContent === undefined) throw new Error('Dependant selection unavailable');
          if (childContent !== undefined && JSON.parse(childContent).name !== req.kinterestChildName) throw new Error('Selected profile changed; request a fresh approval');
          if (!isKinterestAuthorityRoute(req.route.pubkey) || !routesRef.current.some(r => !r.dependantId && r.pubkey === req.route.pubkey && r.backend === req.route.backend && r.signingBackend === req.route.signingBackend)) throw new Error('Authority route retired');
          template = confirmKinterest(template, childContent);
          decision = 'approve-once';
        }
        signed = await signingBackend.signEvent(template);
      } catch {
        if (generation !== responseGenerationRef.current) return;
        await respond(undefined, 'signing failed');
        return;
      }

      if (generation !== responseGenerationRef.current) return;
      if (decision === 'approve-once') rememberAllowedOnce(req, !!currentClient);
      // Publish BEFORE persisting the approve-always grant, so a transient
      // IDB error doesn't mask a successful sign from the client.
      await respond(JSON.stringify(signed));

      // Emit audit for dependant-route approvals (guardian-route signs of
      // the guardian's own identity aren't audited — OQ1 scope is the
      // dependant's activity, not the guardian's).
      if (req.route.dependantId) {
        fireAudit({
          dependantPubkey: req.route.dependantId,
          eventKind: req.template.kind,
          counterpartyPubkey: firstPTagPubkey(req.template),
          origin: req.origin ?? undefined,
          outcome: 'approved',
        });
      }

      if (decision === 'approve-always') {
        try {
          if (req.route.dependantId) {
            // Dependant: save a (dependantId, scope, origin) grant. For
            // non-origin-scoped scopes (pair-device, post-public, vouch,
            // mutate-identity) approve-always degrades to approve-once —
            // there's no natural origin to key the grant on.
            if (dependantAllowAlwaysPersists(req.scope, req.origin, req.route.autonomyStage)) {
              const scope = req.scope as Scope;
              const origin = req.origin as string;
              // Re-read grants before writing. If the guardian explicitly
              // denied this origin previously (either just now from another
              // surface, or long ago via the Grants screen), preserve the
              // denial rather than silently upgrading to allow. The sign was
              // already published for this single request — the next sign
              // will hit the deny path as intended.
              const existing = await db.lookupGrant(req.route.dependantId, scope, origin);
              if (existing?.decision === 'deny') {
                // Keep the deny in place. Don't promote approve-once into
                // a deny-overwriting allow-always.
                return;
              }
              const now = Math.floor(Date.now() / 1000);
              const grant: RememberedGrant = {
                dependantId: req.route.dependantId,
                scope,
                origin,
                decision: 'allow',
                decidedAt: now,
                lastUsedAt: now,
              };
              await db.saveGrant(grant);
              fireGrantMutated();
            }
          } else {
            // Guardian route: whole-client ConnectedClient.allowAlways.
            const now = Math.floor(Date.now() / 1000);
            const existing = await db.getConnectedClient(req.clientPubkey);
            // Rebuilt field by field, so a stored `askToSign` is dropped: the
            // user just chose "Allow always" for this app. Its relays are kept,
            // with the one this request arrived on.
            const relayUrls = req.arrivedOn ? withPairingRelay(existing?.relayUrls, req.arrivedOn) : existing?.relayUrls;
            await db.saveConnectedClient({
              ...(existing?.permissions !== undefined ? { permissions: existing.permissions } : {}),
              clientPubkey: req.clientPubkey,
              appName: existing?.appName ?? await nameForNewRow(req.declaredName, req.clientPubkey),
              appUrl: existing?.appUrl,
              connectedAt: existing?.connectedAt ?? now,
              lastSeenAt: now,
              allowAlways: true,
              boundPubkey: existing?.boundPubkey ?? req.route.pubkey.toLowerCase(),
              ...(relayUrls?.length ? { relayUrls } : {}),
            });
          }
        } catch { /* allowAlways persistence is best-effort; never leak internals */ }
      }
    },
    [publishResponse, shareAnswered, rememberAllowedOnce],
  );

  /**
   * Take a request off the queue WITHOUT refusing it: the app gets
   * `request expired` (never `user denied`). For a request the app has probably
   * stopped waiting for. It writes no ConnectedClient row, no deny grant on a
   * dependant route, no audit event and no `lastSeenAt` bump. The ONE write is
   * on Android: sending the answer records the inbound event id as answered
   * (`markAnswered`, via `flushResponses`), so another page of the app cannot
   * queue the same request again after a reload.
   *
   * It always removes the card, even when the handle is no longer active (a
   * request that went stale across a lock, say): removing a card is its job.
   */
  const clearApproval = useCallback(
    async (handle: number) => {
      const req = activeRequestRef.current.get(handle);
      activeRequestRef.current.delete(handle);
      setPendingApprovals(prev => {
        const next = prev.filter(p => p.handle !== handle);
        if (next.length === prev.length) return prev;
        queueSizeRef.current = next.length;
        return next;
      });
      if (!req) return;
      const key = `${req.clientPubkey}:${req.requestId}`;
      if (shareAnswered && wasAnswered(req.inboundEventId)) {
        if (inboundEventByRequestRef.current.get(key) === req.inboundEventId) inboundEventByRequestRef.current.delete(key);
        return;
      }
      await publishResponse(req.route.backend, req.clientPubkey, req.requestId, undefined, 'request expired', req.inboundEventId);
    },
    [publishResponse, shareAnswered],
  );

  const approveOnce = useCallback(
    (handle: number) => resolveApproval(handle, 'approve-once'),
    [resolveApproval],
  );
  const approveAlways = useCallback(
    (handle: number) => resolveApproval(handle, 'approve-always'),
    [resolveApproval],
  );
  const deny = useCallback(
    (handle: number) => resolveApproval(handle, 'deny'),
    [resolveApproval],
  );

  // Subscription lifecycle — open/close based on deps + auto-reconnect on
  // ws.onerror / onclose with exponential backoff. Real-world relays drop
  // connections silently (WiFi switch, idle timeout, relay restart); before
  // this loop the bunker server quietly died without user-visible signal.
  const routesKeyStr = routesKey(routes);
  useEffect(() => {
    // Every early return below was previously SILENT — an aborted subscription
    // was indistinguishable from a listening one. Each now reports its reason
    // to the panel (serveStatus) and the console.
    if (!enabled) {
      setServeStatus({ ...INITIAL_SERVE_STATUS, phase: 'off' });
      return;
    }
    if (routes.length === 0) {
      devLog('[bunker-serve] not listening: no routes to serve');
      setServeStatus({ ...INITIAL_SERVE_STATUS, phase: 'no-routes', relayUrl: relayUrl ?? null });
      return;
    }
    if (!relayUrl || !isValidRelayUrl(relayUrl)) {
      devLog('[bunker-serve] not listening: invalid relay URL:', JSON.stringify(relayUrl));
      setServeStatus({ ...INITIAL_SERVE_STATUS, phase: 'bad-relay', relayUrl: relayUrl ?? '(empty)' });
      return;
    }

    // §5.4.1 expired pre-auth sweep on mount. Cheap (typical record count
    // is single-digit), no scheduled timer needed — next mount cleans up.
    void db.sweepExpiredPublicProfileSignAuth().catch(() => { /* non-fatal */ });

    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0; // 0 = first connect; grows on each reconnect

    const pubkeys = routes.map(r => r.pubkey);

    const scheduleReconnect = () => {
      if (cancelled) return;
      // Exponential backoff capped at 30s: 500ms, 1s, 2s, 4s, 8s, 16s, 30s.
      const delay = Math.min(30_000, 500 * Math.pow(2, attempt));
      attempt += 1;
      devLog(`[bunker-serve] reconnecting in ${delay}ms (attempt ${attempt})`);
      setServeStatus(s => ({ ...s, phase: 'reconnecting', reconnectAttempt: attempt, openedAt: null }));
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        openSocket();
      }, delay);
    };

    const openSocket = () => {
      if (cancelled) return;
      const subId = 'bunker-' + Array.from(crypto.getRandomValues(new Uint8Array(8)))
        .map(b => b.toString(16).padStart(2, '0'))
        .join('');
      subIdRef.current = subId;

      devLog(`[bunker-serve] connecting to ${relayUrl} (${pubkeys.length} route(s))`);
      setServeStatus(s => ({ ...s, phase: 'connecting', relayUrl, routePubkeys: pubkeys, openedAt: null }));

      let ws: WebSocket;
      try {
        ws = new WebSocket(relayUrl);
      } catch {
        scheduleReconnect();
        return;
      }
      wsRef.current = ws;

      // Relay sign-in (AUTH). Only when the relay refuses the subscription
      // with auth-required, never merely because it sent a challenge: a relay
      // that does not need it gets no signature, and a key on another device
      // is not asked on every reconnect. A sign-in proves to the relay that
      // this device holds the key, so a key signs in only where it has a
      // pairing (a connected app or client) recorded on this relay; see
      // pairing-relays.ts. Any other persona or dependant endpoint stays
      // unproven here, and its subscription stays refused. Each key signs in
      // through its own route backend (the one that signs its kind 24133
      // replies) and gets a subscription of its own: a relay can insist that
      // a signer subscribes for exactly the key it signed in as. A key is
      // tried at most once per socket. A pairing saved while the socket is
      // open (a nostrconnect approval saves it after the listener opens) is
      // picked up through `review`.
      //
      // A relay has no sign-out: it knows a key from its sign-in until the
      // socket closes. So when a key signed in here loses its last pairing on
      // this relay (removed, revoked, or a pairing rolled back after a cancel),
      // `review` replaces the socket: it is closed and a new one opened at
      // once, which signs in only as the keys still paired here. That is the
      // least disruptive way to take one key's sign-in back. It is an ordinary
      // reconnect for everything else: replies not yet accepted are sent again
      // on the new socket, requests waiting for approval stay queued, and a
      // request already handled is not handled twice.
      const auth = createSocketRelayAuth(relayUrl, frame => {
        if (ws.readyState === WebSocket.OPEN) ws.send(frame);
      });
      const keySubIds = new Set<string>();
      // Keys signed in on this socket, or whose sign-in has started, by either
      // path (a review, or a refused reply): what `review` takes back.
      const signedKeys = new Set<string>();
      // Keys whose own subscription has been tried on this socket. Kept apart
      // from `signedKeys`: a key signed in to send a refused reply still needs
      // its subscription once the relay asks for a sign-in before any read.
      const subscribedKeys = new Set<string>();
      let retired = false;
      let filter: { kinds: number[]; '#p': string[]; since: number } | null = null;
      let signInWanted = false;
      let reviewing = false;
      let reviewAgain = false;
      const isOurSub = (id: unknown) => id === subId || (typeof id === 'string' && keySubIds.has(id));
      const socketLive = () => !cancelled && !retired && wsRef.current === ws;
      const maySignIn = (route: BunkerRoute) => routeMaySignIn(route, relayUrl, appPairingsKeyRef.current, allowedOnce);
      // `maySignIn`, read again for as long as a change to pairings, windows
      // or requests allowed once lands during the read (`signInChangesRef`):
      // a window opened and closed in one tick, or a pairing removed while it
      // was read, never leads to a sign-in or a replacement. Null once
      // `stillCurrent` fails.
      const readMaySignIn = async (route: BunkerRoute, stillCurrent: () => boolean): Promise<boolean | null> => {
        for (;;) {
          const seen = signInChangesRef.current;
          const may = await maySignIn(route);
          if (!stillCurrent()) return null;
          if (signInChangesRef.current === seen) return may;
        }
      };
      const replaceSocket = () => {
        if (!socketLive()) return;
        retired = true;
        devLog('[bunker-serve] a key signed in here has no pairing left on this relay; reconnecting without it');
        if (ws.readyState === WebSocket.OPEN) {
          for (const id of [subId, ...keySubIds]) {
            try { ws.send(JSON.stringify(['CLOSE', id])); } catch { /* ignore */ }
          }
        }
        auth.close();
        if (wsRef.current === ws) wsRef.current = null;
        if (subIdRef.current === subId) subIdRef.current = null;
        try { ws.close(); } catch { /* ignore */ }
        openSocket();
      };
      // One review at a time; a change that lands during one runs it again.
      // First a key signed in here with no pairing left on this relay replaces
      // the socket; then, once the relay has asked for a sign-in, each key newly
      // paired here signs in. Running again after a change also re-checks a key
      // whose pairing was read just before it went.
      const review = async (): Promise<void> => {
        if (!socketLive()) return;
        if (reviewing) { reviewAgain = true; return; }
        reviewing = true;
        try {
          do {
            reviewAgain = false;
            for (const key of [...signedKeys]) {
              const route = routesRef.current.find(r => r.pubkey.toLowerCase() === key);
              const stillPaired = !!route && await readMaySignIn(route, socketLive);
              if (!socketLive()) return;
              if (!stillPaired) { replaceSocket(); return; }
            }
            if (!signInWanted || !auth.challenge || !filter) continue;
            const base = filter;
            for (let i = 0; i < pubkeys.length; i++) {
              const pubkey = pubkeys[i];
              const key = pubkey.toLowerCase();
              if (subscribedKeys.has(key)) continue;
              const route = routesRef.current.find(r => r.pubkey.toLowerCase() === key);
              if (!route) continue;
              const may = await readMaySignIn(route, socketLive);
              if (!socketLive()) return;
              if (!may) continue;
              subscribedKeys.add(key);
              signedKeys.add(key);
              devLog(`[bunker-serve] relay asked for sign-in; signing in ${key.slice(0, 8)}, paired on this relay`);
              // One AUTH per key per challenge: a key the reply path already
              // signed in shares that sign-in and signs nothing more.
              void auth.authenticate(pubkey, route.backend).then(result => {
                if (!socketLive()) return;
                if (!result.ok) {
                  devLog('[bunker-serve] relay sign-in failed:', result.reason);
                  setServeStatus(s => ({ ...s, lastNotice: `Relay sign-in failed: ${result.reason}` }));
                  return;
                }
                const keySubId = `${subId}-${i}`;
                keySubIds.add(keySubId);
                try { ws.send(JSON.stringify(['REQ', keySubId, { ...base, '#p': [pubkey] }])); } catch { /* close triggers backoff */ }
                flushResponses();
              });
            }
          } while (reviewAgain && socketLive());
        } finally {
          reviewing = false;
        }
      };
      socketAuthRef.current = { auth, keySubIds, review: () => { void review(); } };

      ws.onopen = () => {
        // Reset the backoff on each successful connection.
        attempt = 0;
        filter = {
          kinds: [24133],
          '#p': pubkeys,
          // Native looks back 5 min (the request freshness bound) so a page
          // that unlocks answers what arrived while nothing was serving.
          since: Math.floor(Date.now() / 1000) - (shareAnswered ? 300 : 60),
        };
        try { ws.send(JSON.stringify(['REQ', subId, filter])); } catch { /* ignore */ }
        devLog(`[bunker-serve] open — REQ sent (#p: ${pubkeys.map(p => p.slice(0, 8)).join(',')})`);
        setServeStatus(s => ({ ...s, phase: 'open', openedAt: Date.now(), reconnectAttempt: 0 }));
        flushResponses();
      };

      ws.onmessage = (msg) => {
        if (retired) return;
        let parsed: unknown;
        try { parsed = JSON.parse(typeof msg.data === 'string' ? msg.data : String(msg.data)); }
        catch { return; }
        if (!Array.isArray(parsed)) return;
        const [tag, ...rest] = parsed as unknown[];
        // Telemetry before any filtering: every inbound frame is liveness
        // proof, and a NOTICE is the relay explaining itself (rate limit,
        // rejected REQ) — exactly what a silent serve bug needs surfaced.
        if (!cancelled) {
          const isNotice = tag === 'NOTICE' && typeof rest[0] === 'string';
          const isOurEvent = tag === 'EVENT' && isOurSub(rest[0]);
          if (isNotice) devLog('[bunker-serve] relay NOTICE:', rest[0]);
          setServeStatus(s => ({
            ...s,
            frameCount: s.frameCount + 1,
            lastFrameAt: Date.now(),
            ...(isNotice ? { lastNotice: rest[0] as string } : {}),
            ...(isOurEvent ? { lastEventAt: Date.now() } : {}),
          }));
        }
        if (tag === 'OK' && typeof rest[0] === 'string' && typeof rest[1] === 'boolean') {
          if (auth.handleOk(rest[0], rest[1], rest[2])) return;
          const id = rest[0];
          const entry = responseOutboxRef.current.get(id);
          // A reply refused until the relay knows its key: when that key is
          // paired on this relay, sign in as it (through its route backend)
          // and send the reply once more on this socket. A key with no pairing
          // here signs nothing, and the reply is dropped.
          if (!rest[1] && entry && isAuthRequired(rest[2]) && entry.authRetriedOn !== ws && auth.challenge) {
            const route = routesRef.current.find(r => r.pubkey.toLowerCase() === entry.event.pubkey.toLowerCase());
            if (route) {
              entry.authRetriedOn = ws;
              const current = () => socketLive() && responseOutboxRef.current.get(id) === entry;
              void (async () => {
                const paired = await readMaySignIn(route, current);
                if (!current()) return;
                if (!paired) {
                  responseOutboxRef.current.delete(id);
                  setServeStatus(s => ({ ...s, lastNotice: 'Reply not sent: the relay asks for sign-in and this key has no pairing on it' }));
                  return;
                }
                // Tracked like any sign-in here, and checked once more: a
                // pairing removed while that was read replaces the socket.
                signedKeys.add(entry.event.pubkey.toLowerCase());
                void review();
                const result = await auth.authenticate(entry.event.pubkey, route.backend);
                if (!current()) return;
                if (!result.ok) {
                  responseOutboxRef.current.delete(id);
                  setServeStatus(s => ({ ...s, lastNotice: `Relay sign-in failed: ${result.reason}` }));
                  return;
                }
                entry.sentOn = undefined;
                flushResponses();
              })();
              return;
            }
          }
          // Rejection is terminal too: repeating a rejected event won't repair it.
          responseOutboxRef.current.delete(id);
          if (!rest[1]) setServeStatus(s => ({ ...s, lastNotice: typeof rest[2] === 'string' ? rest[2] : 'Response rejected by relay' }));
          return;
        }
        if (tag === 'AUTH') {
          if (auth.setChallenge(rest[0]) && signInWanted) void review();
          return;
        }
        if (tag === 'CLOSED' && isOurSub(rest[0])) {
          const reason = typeof rest[1] === 'string' ? rest[1] : '';
          if (rest[0] === subId && isAuthRequired(reason)) {
            signInWanted = true;
            void review();
          } else if (!cancelled) {
            setServeStatus(s => ({ ...s, lastNotice: reason || 'Subscription closed by relay' }));
          }
          return;
        }
        if (tag !== 'EVENT' || !isOurSub(rest[0])) return;
        const event = rest[1] as NostrEvent;
        handleInboundEvent(event, relayUrl).catch(() => { /* ignored per security invariant: never leak internals */ });
      };

      // Real-world relays don't always deliver onclose cleanly; onerror
      // often fires first. Either one triggers reconnection — unless the
      // cleanup below set `cancelled`, in which case we exit quietly.
      ws.onerror = () => {
        if (cancelled || retired) return;
        try { ws.close(); } catch { /* ignore */ }
      };
      ws.onclose = (e) => {
        auth.close();
        if (cancelled || retired) return;
        devLog(`[bunker-serve] socket closed (code ${e.code})`);
        if (wsRef.current === ws) wsRef.current = null;
        if (subIdRef.current === subId) subIdRef.current = null;
        scheduleReconnect();
      };
    };

    openSocket();
    // A connected client or an app pairing saved, changed or removed (a
    // nostrconnect approval or its rollback, "Always", a revoke, a logout), or
    // a pairing window opened or closed: look again at which keys may sign in
    // on this relay. A request allowed once for a client whose saved row is
    // now gone (revoked) no longer counts.
    const reviewSignIns = () => socketAuthRef.current?.review();
    const dropRevokedAllowedOnce = async () => {
      const withRow = allowedOnceRef.current.filter(p => p.hadRow);
      if (withRow.length === 0) return;
      const revoked = new Set<string>();
      for (const p of withRow) {
        try { if (!(await db.getConnectedClient(p.clientPubkey))) revoked.add(p.clientPubkey); }
        catch { /* unreadable: kept until lock */ }
      }
      if (revoked.size > 0) changeAllowedOnce(allowedOnceRef.current.filter(p => !(p.hadRow && revoked.has(p.clientPubkey))));
    };
    // Counted at once, before any await, so a read already under way sees it.
    const signInsChanged = () => {
      signInChangesRef.current += 1;
      reviewSignIns();
    };
    const unsubscribeClients = db.subscribeConnectedClients(() => {
      signInChangesRef.current += 1;
      void dropRevokedAllowedOnce().then(reviewSignIns);
    });
    const unsubscribeAppPairings = db.subscribeAppBunkerPairings(signInsChanged);
    const unsubscribeWindows = subscribePairingWindows(signInsChanged);

    return () => {
      cancelled = true;
      unsubscribeClients();
      unsubscribeAppPairings();
      unsubscribeWindows();
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      const ws = wsRef.current;
      const subId = subIdRef.current;
      const socketAuth = socketAuthRef.current;
      const live = liveConnectionConfigRef.current;
      const reconnectOnly = live.enabled === enabled && live.relayUrl === relayUrl
        && live.routesKey === routesKeyStr && live.reconnectNonce !== reconnectNonce;
      const pendingRequests = reconnectOnly ? [] : Array.from(activeRequestRef.current.values());

      if (!reconnectOnly) {
        responseGenerationRef.current += 1;
        responseOutboxRef.current.clear();
        activeRequestRef.current.clear();
        queueSizeRef.current = 0;
        bindingInFlightRef.current.clear();
        setPendingApprovals([]);
      }

      const closeSocket = () => {
        if (ws) {
          // Polite CLOSE before socket drop.
          if (ws.readyState === WebSocket.OPEN) {
            for (const id of [subId, ...(socketAuth?.keySubIds ?? [])]) {
              if (id) try { ws.send(JSON.stringify(['CLOSE', id])); } catch { /* ignore */ }
            }
          }
          try { ws.close(); } catch { /* ignore */ }
        }
        socketAuth?.auth.close();
        if (socketAuthRef.current === socketAuth) socketAuthRef.current = null;
        if (wsRef.current === ws) wsRef.current = null;
        if (subIdRef.current === subId) subIdRef.current = null;
      };

      if (ws && ws.readyState === WebSocket.OPEN && pendingRequests.length > 0) {
        // Best-effort drain of queued approvals before teardown. Without this,
        // the requesting app waits until its own timeout even though MySignet
        // already knows the serve session ended.
        let timer: ReturnType<typeof setTimeout> | undefined;
        const drain = Promise.allSettled(pendingRequests.map(req =>
          publishResponseToSocket(
            ws,
            req.route.backend,
            req.clientPubkey,
            req.requestId,
            undefined,
            'serving stopped',
          )));
        void Promise.race([
          drain,
          new Promise<void>(resolve => {
            timer = setTimeout(resolve, 1000);
          }),
        ]).finally(() => {
          if (timer !== undefined) clearTimeout(timer);
          closeSocket();
        });
      } else {
        closeSocket();
      }
    };
    // routesKeyStr is the stable routes-list hash used instead of the
    // Array reference; handleInboundEvent reads from routesRef so it
    // doesn't need to be a dep.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, relayUrl, routesKeyStr, handleInboundEvent, reconnectNonce, allowedOnce, changeAllowedOnce]);

  // `pendingApproval` is the head-of-queue convenience alias used by the
  // BunkerApprovalModal (one-modal-at-a-time). `pendingApprovals` is the
  // full queue, consumed by the BunkerPanel pending-requests list.
  const pendingApproval = pendingApprovals[0] ?? null;
  return { pendingApproval, pendingApprovals, approveOnce, approveAlways, deny, clearApproval, serveStatus };
}
