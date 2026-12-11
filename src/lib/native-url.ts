// Native launch/open URL router (Capacitor `appUrlOpen` + `getLaunchUrl`).
//
// Three carriers reach the APK this way: the `signet-grant://` scheme, the
// `nostrconnect://` scheme (signers conventionally claim it; the OS may show a
// chooser) and verified https://mysignet.app App Links (AndroidManifest.xml claims `/pair`
// and the exact root path `/`; /.well-known/assetlinks.json vouches for the
// signing cert). Pairing keeps its existing parser. A Sign-in-with-Signet URL
// (`/?auth=1&challenge=…`) is NOT parsed here beyond validation: it is handed
// back as an href so App.tsx can feed it to `consumeUrlAuthRequest`, the same
// entry point the web page, the PWA launch queue and the focus re-consumers
// use — one parser, one approval screen.
//
// Claiming the root path also captures every OTHER web carrier the browser
// build handles via mount-time `window.location.search` effects — those
// effects are inert inside the APK (its WebView location is
// `https://localhost/`, not `https://mysignet.app/`). `?verify=…`,
// `?action=add-dependant&…` and `?nostrconnect=…` all come back here as
// `root-carrier` (a non-empty root-path query that isn't a valid sign-in
// request) so App.tsx can feed the same query string to the same
// `consumeVerifyUrl` / `consumeAddDependantUrl` / `consumeNostrConnectUrl`
// callbacks the web mount effects use. A plain `https://mysignet.app/` with
// no query, or any non-root path, is `none` (App.tsx tells the user so via
// `isUnactionableMysignetLink`).
import { parsePairingRequest, type PairingRequest } from './companion-pair';
import {
  isContactsPairingV2, parseContactsPairingRequestV2, type PairingRequestV2,
} from './companion-pair-v2';
import { parseSignInRequest } from './url-auth';
import { parseContactInviteLink } from './contact-invite-link';
import { MYSIGNET_HOSTS, QR_MAX_PAYLOAD_SIZE, isCompanionPairAppLink } from './qr-router';
import { sanitizeDisplayName } from './text-sanitize';
import { isKeepGame } from './keep-games';

/** What a `#keep-invite=1` link asks for: a Keep, a game and, optionally, who to invite. Pre-fill only. */
export interface KeepInviteRoute {
  /** The Keep's key, 64 lowercase hex. */
  keep: string;
  /** An allowlisted game scheme. */
  game: string;
  /** The persona to invite, 64 lowercase hex, when the link names one. */
  persona?: string;
  /** Untrusted display name from another app: trimmed, control characters stripped, at most 64 characters. Text only. */
  name?: string;
}

export const KEEP_INVITE_NAME_MAX = 64;
const HEX64 = /^[0-9a-f]{64}$/;
/**
 * Marks the shared display-name cleaner leaves in: the Arabic letter mark (a bidi control), the zero-width no-break
 * space, the word joiner and invisible operators, the soft hyphen, and double quotes (the screen puts the name in
 * quotes, so a name cannot close them early). Removed here, for this untrusted text only.
 */
// eslint-disable-next-line no-misleading-character-class
const EXTRA_INVISIBLE = /[\u061c\ufeff\u2060-\u2064\u00ad"\u201c\u201d\u201e\u201f]/g;

export type NativeUrlAction =
  | { type: 'companion-pair'; request: PairingRequest }
  /** Contacts v2 grant request on the same carrier, marked `v=2`. */
  | { type: 'contacts-pair-v2'; request: PairingRequestV2 }
  | { type: 'sign-in'; href: string }
  | { type: 'root-carrier'; href: string }
  /** A raw `nostrconnect://` invitation from another app (custom-scheme VIEW intent). Validated later by `parseNostrConnectURI`. */
  | { type: 'nostrconnect'; uri: string }
  /** `https://mysignet.app/#keep-invite=1&k=…&g=…[&p=…][&n=…]` (fragment): ask to open the Keep's invite screen pre-filled. */
  | { type: 'keep-invite'; invite: KeepInviteRoute }
  /** A `keep-invite` link that is malformed. Refused: it must NOT fall through to `root-carrier` or sign-in. */
  | { type: 'keep-invite-invalid' }
  | { type: 'none' };

/** https, one of our hosts, exact root path. Parses `raw` itself (and swallows
 *  a parse failure as `false`) so callers don't have to repeat the try/catch. */
function isMysignetRoot(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && MYSIGNET_HOSTS.has(u.hostname.toLowerCase()) && u.pathname === '/';
  } catch {
    return false;
  }
}

/** Shown when a mysignet.app link opens the app but carries nothing it can act on. */
export const NATIVE_LINK_NOTHING_TO_OPEN_COPY =
  "That link didn't contain a request My Signet can open.";

/**
 * True only for an https link on one of our own hosts that `routeNativeUrl`
 * classified as `none` — i.e. an App Link the OS handed us (bare
 * `https://mysignet.app/`, or a /pair link whose request did not parse) that
 * nothing acted on. A foreign host, a `signet-grant://` scheme link, or a link
 * that WAS routed (including every pairing/sign-in/carrier case) never counts,
 * so the notice cannot misfire for a link handled elsewhere.
 */
export function isUnactionableMysignetLink(url: string, action: NativeUrlAction): boolean {
  if (action.type !== 'none' || typeof url !== 'string') return false;
  try {
    const u = new URL(url.trim());
    return u.protocol === 'https:' && MYSIGNET_HOSTS.has(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * A contact invite carried on a verified App Link
 * (`https://mysignet.app/#contact-invite=…`, the same shape the web hash path
 * reads). Returns the invite serialised exactly as `pendingContactInvite`
 * holds it, or undefined for anything else — a different host or path, an
 * expired, malformed or oversized invite.
 */
export function contactInviteFromNativeUrl(url: string, now = Math.floor(Date.now() / 1000)): string | undefined {
  if (typeof url !== 'string' || url.length > QR_MAX_PAYLOAD_SIZE) return undefined;
  const raw = url.trim();
  if (!isMysignetRoot(raw)) return undefined;
  const invite = parseContactInviteLink(raw, now);
  return invite ? JSON.stringify(invite) : undefined;
}

/** Each of the link's parameters must appear at most once; a repeat is a malformed link. */
function once(params: URLSearchParams, key: string): string | null | undefined {
  const all = params.getAll(key);
  if (all.length === 0) return null;
  return all.length === 1 ? all[0] : undefined;
}

/** A `keep-invite` link's parameters, or null when it is not valid. Asks for nothing but a pre-filled screen. */
function parseKeepInvite(params: URLSearchParams): KeepInviteRoute | null {
  const k = once(params, 'k'), g = once(params, 'g'), p = once(params, 'p'), n = once(params, 'n');
  if (once(params, 'keep-invite') !== '1') return null;
  if (!k || !HEX64.test(k)) return null;
  if (!g || !isKeepGame(g)) return null;
  if (p === undefined || n === undefined) return null;
  if (p !== null && !HEX64.test(p)) return null;
  const name = n === null ? '' : sanitizeDisplayName(n.replace(EXTRA_INVISIBLE, ''), KEEP_INVITE_NAME_MAX);
  return { keep: k, game: g, ...(p ? { persona: p } : {}), ...(name ? { name } : {}) };
}

export function routeNativeUrl(url: string): NativeUrlAction {
  if (typeof url !== 'string' || url.length === 0 || url.length > QR_MAX_PAYLOAD_SIZE) return { type: 'none' };
  const raw = url.trim();

  // A raw `nostrconnect://` invitation. The scheme is matched case-insensitively and folded to lowercase (the parser
  // wants it lowercase); everything after it is passed on untouched for `parseNostrConnectURI` to validate.
  if (/^nostrconnect:\/\//i.test(raw)) return { type: 'nostrconnect', uri: `nostrconnect://${raw.slice('nostrconnect://'.length)}` };

  // A Keep invite link, checked before anything else that reads the root-path query: whatever it holds, it is
  // either this route or refused, never pairing, sign-in or a root carrier. It lives in the URL fragment (like a
  // contact invite), which a browser never sends to a server. The old query form (`?keep-invite=…`) was never released
  // and is refused; so is a link with any query beside the fragment, and one that repeats or mixes the two forms.
  if (isMysignetRoot(raw)) {
    try {
      const u = new URL(raw);
      const frag = new URLSearchParams(u.hash.slice(1));
      if (frag.has('keep-invite')) {
        if (u.search !== '' || frag.has('contact-invite')) return { type: 'keep-invite-invalid' };
        const invite = parseKeepInvite(frag);
        return invite ? { type: 'keep-invite', invite } : { type: 'keep-invite-invalid' };
      }
      if (u.searchParams.has('keep-invite')) return { type: 'keep-invite-invalid' };
    } catch { /* not a URL: handled below */ }
  }

  // Companion pairing, any carrier — checked first so a /pair App Link that
  // happens to carry auth-looking params is never read as sign-in. A pairing
  // -shaped carrier whose request doesn't actually parse (e.g. a sign-in URL
  // that merely contains the substring `pair=1` somewhere in an unrelated
  // param) falls through to sign-in/root-carrier classification below,
  // rather than dead-ending as `none` — mirrors the idiom in qr-router.ts's
  // routeQR. Host-pinned (`isMysignetRoot`) so a foreign host that merely
  // contains the substring `pair=1` can't reach the pairing parser at all.
  if (raw.startsWith('signet-grant://pair') || (isMysignetRoot(raw) && raw.includes('pair=1')) || isCompanionPairAppLink(raw)) {
    // v2 FIRST, by its explicit `v=2` marker rather than by "did the other
    // parser fail" — the same order and the same reason as `qr-router`'s
    // `routeQR`. Without this a v2 link parses cleanly as v1: the v1 parser
    // finds no tier scope and defaults to ALL tiers, so the owner would be
    // shown the legacy whole-rolodex grant screen for a capability-scoped
    // v2 request. A v2-marked carrier whose request does NOT parse is
    // refused outright rather than falling through to the v1 parser, for
    // exactly the same reason.
    if (isContactsPairingV2(raw)) {
      const { request } = parseContactsPairingRequestV2(raw);
      return request ? { type: 'contacts-pair-v2', request } : { type: 'none' };
    }
    const { request } = parsePairingRequest(raw);
    if (request) return { type: 'companion-pair', request };
  }

  if (!isMysignetRoot(raw)) return { type: 'none' };

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return { type: 'none' };
  }
  if (parsed.search.length === 0) return { type: 'none' };
  if (parsed.searchParams.get('auth') === '1' && parseSignInRequest(parsed.search)) {
    return { type: 'sign-in', href: raw };
  }
  return { type: 'root-carrier', href: raw };
}
