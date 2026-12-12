/**
 * NIP-55 serving on the MySignet APK: requests from other apps on the
 * phone, decided by `planNip55`, signed by the same owner backends the
 * NIP-46 server uses, answered through the native plugin.
 *
 * One request is shown at a time; the rest wait their turn. A request that
 * arrives while the app is locked waits too, and `onNeedsUnlock` asks for
 * the PIN, so the approval screen only ever renders over an unlocked app.
 */
import { subscribePurge } from '../lib/db';
import { recordKnownPlace } from '../lib/known-places-record';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { UnsignedEvent } from 'signet-protocol';
import { describeEventTemplate } from '../lib/nip46-server';
import { isNativeApp, SignetNative, type Nip55Response } from '../lib/native';
import {
  NIP55_LAST_USED_THROTTLE_MS, defaultNip55Pubkey, describeNip55, loadNip55Grants, nip55GrantFor, npubOf, parseNip55Request, planNip55, saveNip55Grants,
  type NativeNip55Request, type Nip55Grant, type Nip55Grants, type Nip55Method, type Nip55Plan, type ParsedNip55,
} from '../lib/nip55';
import type { BunkerRoute } from './useBunkerServer';
import type { ChildGateOutcome } from '../lib/child-bunker';
import type { ChildModeState } from '../lib/child-mode-sign-in';
import { withRequestCreatedAt } from '../lib/signing-backend';

export interface PendingNip55 {
  handle: number;
  id: string;
  callerPackage: string;
  /** The app's name as the phone shows it; null when only the package is known. */
  callerLabel: string | null;
  method: Nip55Method;
  description: string;
  template?: UnsignedEvent;
  peer?: string;
  /** The key the request will be answered with unless the person picks another. */
  pubkey: string | null;
  /**
   * The app named this key (`current_user`): it is answered with exactly
   * this key or not at all, never another the person picks or a default.
   */
  named: boolean;
  permissions: string[];
  /** Whether this app has been seen before. */
  existing: boolean;
  /** This phone can sign for no app (`cannotSign`): the screen explains instead of asking, and `deny` closes it. */
  unavailable: boolean;
}

interface Options {
  enabled: boolean;
  /** Owner routes: the person's own keys, each with its backend. Empty while locked. */
  routes: BunkerRoute[];
  locked: boolean;
  activePubkey: string | null;
  onNeedsUnlock?: () => void;
  /**
   * Whether the key held for phone apps has outlived its window (see
   * src/lib/phone-apps-window.ts). Asked before EVERY request, provider and
   * intent alike; when it says yes, `onKeyExpired` drops the key and the
   * request is handled as if locked, so nothing is answered with it.
   */
  keyExpired?: () => boolean;
  onKeyExpired?: () => void;
  /** Called each time a phone app is about to be served (a key, a signature, a cipher), before the answer goes back. */
  onServed?: () => void;
  /** Test seam. */
  now?: () => number;
  /**
   * Child-direct install (spec §8.3): every sign / NIP-44 request goes
   * through the child's gate (appId `nip55:<package>`) instead of the local
   * approval screen; the gate's created_at is stamped on the forwarded
   * Heartwood request. A content-provider request never waits: if the gate
   * would have to ask, it is sent back to come again as an intent, since a
   * refusal would end it in the calling app. `nip04_decrypt` never
   * reaches the gate: it has no NIP-04 policy, so a gated install refuses it.
   */
  gate?: (req: {
    persona: string; appId: string; appLabel: string; method: 'sign_event' | 'nip44_encrypt' | 'nip44_decrypt';
    template?: UnsignedEvent; peer?: string; wait: boolean;
    /** Aborted when the app gives up or the person cancels: a later Allow is not forwarded. */
    abort?: AbortSignal;
    /** The guardian is being asked: there is something to wait for. */
    onGuardianAsk?: () => void;
  }) => Promise<ChildGateOutcome>;
  /**
   * The guardian's phone in child mode (`childModeState`). NIP-55 only ever
   * serves the owner's own keys, so while it is `on` every request is refused
   * with the reject answer, an "always" grant included, nothing is shown and
   * no PIN is asked for; anything already waiting is refused too. While
   * `unknown` (start-up, before child mode as saved has been read) a request
   * waits, unplanned and with no PIN prompt, until it is known. Default `off`.
   */
  childMode?: ChildModeState;
  /**
   * This phone holds no key and reaches no signer, and never will as it is
   * paired: a child's phone paired to the guardian's phone. A request that
   * came by intent is then shown with the reason and refused when the person
   * closes it. Leave it false while keys or a signer may still arrive.
   */
  cannotSign?: boolean;
  /**
   * The person's own keys that have no route yet but still may get one: they
   * are on a Heartwood whose link is coming up, or is down and can be retried.
   * A request that needs one is shown and waits, instead of being refused as
   * if the key were not theirs. Empty once the signer has settled.
   */
  awaitedPubkeys?: string[];
}

/** An app's request waiting for the guardian's answer. */
export interface GuardianWait { id: string; app: string }

interface Waiting {
  handle: number;
  raw: NativeNip55Request;
  parsed: ParsedNip55;
  pubkey: string | null;
}

/** A standing app denial applies to every request from that package. */
function grantForRequest(grants: Nip55Grants[string] | undefined, pubkey?: string): Nip55Grant | undefined {
  const preferred = nip55GrantFor(grants);
  return preferred?.denyAlways ? preferred : nip55GrantFor(grants, pubkey);
}

/** A stable default clock: a fresh function each render would re-register the native listeners. */
const defaultNow = () => Date.now();
const NONE_AWAITED: string[] = [];

/** Refused only because the key it needs has no route yet. */
function waitsForKey(plan: Nip55Plan, parsed: ParsedNip55 | null, awaited: string[]): boolean {
  if (!parsed || plan.kind !== 'reject' || (plan.reason !== 'no-identity' && plan.reason !== 'unknown-identity')) return false;
  return parsed.currentUser ? awaited.includes(parsed.currentUser) : awaited.length > 0;
}

export function useNip55Server({ enabled, routes, locked, activePubkey, onNeedsUnlock, onServed, keyExpired, onKeyExpired, now = defaultNow, gate, childMode = 'off', cannotSign = false, awaitedPubkeys = NONE_AWAITED }: Options) {
  const childModeRef = useRef(childMode);
  childModeRef.current = childMode;
  /** Requests that arrived before child mode was known; planned once it is. */
  const heldForChildMode = useRef<NativeNip55Request[]>([]);
  const cannotSignRef = useRef(cannotSign);
  cannotSignRef.current = cannotSign;
  const awaitedRef = useRef(awaitedPubkeys);
  awaitedRef.current = awaitedPubkeys;
  const keyExpiredRef = useRef(keyExpired);
  keyExpiredRef.current = keyExpired;
  const onKeyExpiredRef = useRef(onKeyExpired);
  onKeyExpiredRef.current = onKeyExpired;
  const gateRef = useRef(gate);
  gateRef.current = gate;
  const [queue, setQueue] = useState<Waiting[]>([]);
  /** Requests inside the child's gate, by id. */
  const inGate = useRef(new Map<string, AbortController>());
  /** Those the app itself gave up on: they get no answer. */
  const withdrawnRef = useRef(new Set<string>());
  const [guardianWaits, setGuardianWaits] = useState<GuardianWait[]>([]);
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const [grants, setGrants] = useState<Nip55Grants>(() => loadNip55Grants());
  const routesRef = useRef(routes);
  routesRef.current = routes;
  const grantsRef = useRef(grants);
  const lockedRef = useRef(locked);
  lockedRef.current = locked;
  const activeRef = useRef(activePubkey);
  activeRef.current = activePubkey;
  const onNeedsUnlockRef = useRef(onNeedsUnlock);
  onNeedsUnlockRef.current = onNeedsUnlock;
  const nextHandle = useRef(1);
  const seen = useRef(new Set<string>());
  const onServedRef = useRef(onServed);
  onServedRef.current = onServed;

  const respond = useCallback(async (response: Nip55Response, cameByIntent = false) => {
    try { await SignetNative.nip55Respond(response); } catch { /* the shell is gone; nothing to answer */ }
    // An intent brought this app to the front over the caller; once the
    // answer is on its way, step back so the caller is what the person sees.
    if (cameByIntent) { try { await SignetNative.returnToPreviousApp(); } catch { /* not native, or nothing behind us */ } }
  }, []);

  const updateGrants = useCallback((change: (before: Nip55Grants) => Nip55Grants) => {
    const next = change(grantsRef.current);
    grantsRef.current = next;
    saveNip55Grants(next);
    setGrants(next);
  }, []);

  /**
   * A request from `pkg` is being executed under its grant: note when, at most
   * once an hour. Keep the order of the grants when recording use.
   */
  const touchLastUsed = useCallback((pkg: string, pubkey: string) => {
    const grant = nip55GrantFor(grantsRef.current[pkg], pubkey);
    if (!grant) return;
    const at = now();
    if (grant.lastUsedAt !== undefined && at - grant.lastUsedAt < NIP55_LAST_USED_THROTTLE_MS) return;
    updateGrants(g => ({ ...g, [pkg]: g[pkg].map(row => row === grant ? { ...row, lastUsedAt: at } : row) }));
  }, [now, updateGrants]);

  /** Signs, encrypts or decrypts with the route that holds `pubkey`, and answers. */
  const execute = useCallback(async (raw: NativeNip55Request, parsed: ParsedNip55, pubkey: string) => {
    const byIntent = !raw.viaProvider;
    // Backstop: nothing is ever answered with an owner key outside child mode 'off'.
    if (childModeRef.current !== 'off') { await respond({ id: raw.id, status: 'rejected' }, byIntent); return; }
    const route = routesRef.current.find(r => !r.dependantId && r.pubkey.toLowerCase() === pubkey);
    if (!route) { await respond({ id: raw.id, status: 'rejected' }, byIntent); return; }
    let backend: Pick<typeof route.backend, 'signEvent' | 'nip44Encrypt' | 'nip44Decrypt' | 'nip04Decrypt'> = route.signingBackend ?? route.backend;
    let template = parsed.template ? { ...parsed.template, pubkey } as UnsignedEvent : undefined;
    const g = gateRef.current;
    if (g && parsed.method !== 'get_public_key') {
      // The child's gate has no NIP-04 policy, so a child-direct install does
      // not serve it (the NIP-46 server answers the same way). `planFor`
      // refuses it first; this is the backstop for an approval that outlived
      // the plan.
      if (parsed.method === 'nip04_decrypt') { await respond({ id: raw.id, status: 'rejected' }, byIntent); return; }
      const pkg = raw.callerPackage ?? '';
      if (!pkg) { await respond({ id: raw.id, status: 'rejected' }, byIntent); return; }
      let outcome: ChildGateOutcome;
      const abort = new AbortController();
      inGate.current.set(raw.id, abort);
      try {
        outcome = await g({
          persona: pubkey, appId: `nip55:${pkg}`, appLabel: raw.callerLabel ?? pkg, method: parsed.method,
          ...(template ? { template } : {}), ...(parsed.peer ? { peer: parsed.peer } : {}), wait: byIntent,
          ...(byIntent ? {
            abort: abort.signal,
            onGuardianAsk: () => setGuardianWaits(w => [...w, { id: raw.id, app: raw.callerLabel ?? pkg }]),
          } : {}),
        });
      } catch { outcome = { ok: false, error: 'denied' }; } finally {
        inGate.current.delete(raw.id);
        if (byIntent) setGuardianWaits(w => w.filter(x => x.id !== raw.id));
      }
      // The app gave up while the guardian was deciding: there is nobody to sign for.
      if (withdrawnRef.current.delete(raw.id)) return;
      if (!outcome.ok) {
        const askAgain = !byIntent && (outcome.error === 'asked' || outcome.error === 'locked');
        await respond({ id: raw.id, status: askAgain ? 'deferred' : 'rejected' }, byIntent);
        return;
      }
      backend = withRequestCreatedAt(route.signingBackend ?? route.backend, outcome.requestCreatedAt);
      if (outcome.template) template = outcome.template;
    }
    // NIP-04 is optional on a backend: one that cannot do it (a wrapper, or a
    // signer behind a gate) is refused here, before the window is extended
    // and before anything is called.
    if (parsed.method === 'nip04_decrypt' && !backend.nip04Decrypt) { await respond({ id: raw.id, status: 'rejected' }, byIntent); return; }
    onServedRef.current?.();
    if (raw.callerPackage) touchLastUsed(raw.callerPackage, pubkey);
    try {
      switch (parsed.method) {
        case 'get_public_key':
          await respond({ id: raw.id, status: 'ok', result: npubOf(pubkey) }, byIntent);
          return;
        case 'sign_event': {
          const signed = await backend.signEvent(template!);
          await respond({ id: raw.id, status: 'ok', result: signed.sig, event: JSON.stringify(signed) }, byIntent);
          return;
        }
        case 'nip44_encrypt':
          await respond({ id: raw.id, status: 'ok', result: await backend.nip44Encrypt(parsed.peer!, parsed.payload!) }, byIntent);
          return;
        case 'nip44_decrypt':
          await respond({ id: raw.id, status: 'ok', result: await backend.nip44Decrypt(parsed.peer!, parsed.payload!) }, byIntent);
          return;
        case 'nip04_decrypt':
          await respond({ id: raw.id, status: 'ok', result: await backend.nip04Decrypt!(parsed.peer!, parsed.payload!) }, byIntent);
          return;
      }
    } catch {
      await respond({ id: raw.id, status: 'rejected' }, byIntent);
    }
  }, [respond, touchLastUsed]);

  /**
   * `planNip55`, except that on a gated (child-direct) install a sign / NIP-44
   * request never shows the local approval screen and a provider request is
   * not deferred: it goes to `execute`, where the gate decides.
   */
  const planFor = useCallback((parsed: ParsedNip55 | null, viaProvider: boolean, grant: Nip55Grant | undefined, owned: string[], active: string | null): Nip55Plan => {
    // A gated (child-direct) install does not serve NIP-04: refused before any unlock prompt or screen.
    if (gateRef.current && parsed?.method === 'nip04_decrypt') return { kind: 'reject', reason: 'unsupported' };
    const gated = !!gateRef.current && !!parsed && parsed.method !== 'get_public_key' && owned.length > 0;
    const plan = planNip55(parsed, gated ? false : viaProvider, grant, owned, active);
    if (gated && plan.kind === 'ask') return plan.pubkey ? { kind: 'forward', pubkey: plan.pubkey } : { kind: 'reject', reason: 'no-identity' };
    return plan;
  }, []);

  /** A request whose id has been seen: refused in child mode, held while child mode is not known, otherwise planned. */
  const planRequest = useCallback(async (raw: NativeNip55Request) => {
    // Child mode: refused before any unlock prompt, plan or grant is looked at.
    if (childModeRef.current === 'on') { await respond({ id: raw.id, status: 'rejected' }, !raw.viaProvider); return; }
    if (childModeRef.current === 'unknown') { heldForChildMode.current.push(raw); return; }
    // The window the key was held for may have ended while the page was
    // frozen. Drop the key first; until the lock renders, this request and
    // anything after it are treated as locked.
    if (!lockedRef.current && keyExpiredRef.current?.()) {
      lockedRef.current = true;
      onKeyExpiredRef.current?.();
    }
    const parsed = parseNip55Request(raw);
    const pkg = raw.callerPackage ?? '';
    const grant = pkg ? grantForRequest(grantsRef.current[pkg], parsed?.currentUser) : undefined;
    const owned = lockedRef.current ? [] : routesRef.current.filter(r => !r.dependantId).map(r => r.pubkey);
    const plan = planFor(parsed, raw.viaProvider, grant, owned, activeRef.current);
    // Locked and asked by intent: the plan says "no identity" only because
    // the keys are not decrypted yet. Hold the request and ask for the PIN.
    if (!raw.viaProvider && lockedRef.current && parsed && plan.kind === 'reject' && plan.reason === 'no-identity') {
      onNeedsUnlockRef.current?.();
      // A key the app named is kept; otherwise there is no key yet, and one
      // is picked once the routes that exist after the unlock are known.
      setQueue(q => [...q, { handle: nextHandle.current++, raw, parsed, pubkey: parsed.currentUser ?? null }]);
      return;
    }
    // The key is on a signer this phone has not reached yet. An intent waits on
    // the screen, which says so; a provider query is sent back as an intent.
    if (!lockedRef.current && waitsForKey(plan, parsed, awaitedRef.current)) {
      if (raw.viaProvider) { await respond({ id: raw.id, status: 'deferred' }); return; }
      setQueue(q => [...q, { handle: nextHandle.current++, raw, parsed: parsed!, pubkey: parsed!.currentUser ?? null }]);
      return;
    }
    // This phone can sign for no app: say why before refusing. Only an intent
    // has a screen; a provider query was deferred above and comes back as one.
    if (!raw.viaProvider && cannotSignRef.current && parsed && plan.kind === 'reject' && plan.reason === 'no-identity') {
      setQueue(q => [...q, { handle: nextHandle.current++, raw, parsed, pubkey: null }]);
      return;
    }
    switch (plan.kind) {
      case 'reject': await respond({ id: raw.id, status: 'rejected' }, !raw.viaProvider); return;
      case 'defer': await respond({ id: raw.id, status: 'deferred' }); return;
      case 'forward': await execute(raw, parsed!, plan.pubkey); return;
      case 'ask': setQueue(q => [...q, { handle: nextHandle.current++, raw, parsed: parsed!, pubkey: plan.pubkey }]); return;
    }
  }, [execute, respond, planFor]);

  const handleRequest = useCallback(async (raw: NativeNip55Request) => {
    if (!raw || typeof raw.id !== 'string' || seen.current.has(raw.id)) return;
    seen.current.add(raw.id);
    await planRequest(raw);
  }, [planRequest]);

  // The caller is gone (task swiped away, or the shell's timeout fired):
  // whatever was waiting for the person's decision is dropped unanswered, and
  // one waiting for the guardian is withdrawn. A request already being signed
  // is not interrupted — the shell simply has nobody left to hand its answer
  // to. Adding the id to `seen` means a copy that arrives later (a retained
  // event drained after the withdraw) is ignored too.
  const withdraw = useCallback((id: string) => {
    seen.current.add(id);
    heldForChildMode.current = heldForChildMode.current.filter(r => r.id !== id);
    setQueue(q => q.filter(w => w.raw.id !== id));
    const abort = inGate.current.get(id);
    if (abort) { withdrawnRef.current.add(id); abort.abort(); }
  }, []);

  /** The person stopped waiting for their guardian: the app is told no. */
  const cancelGuardianWait = useCallback((id: string) => { inGate.current.get(id)?.abort(); }, []);

  // Child mode settles: what waited to learn it is refused (on) or planned
  // (off), and on entering child mode everything waiting for the person (or
  // for the PIN) is refused, so an "always" grant cannot answer it after an
  // unlock either.
  useEffect(() => {
    if (childMode === 'unknown') return;
    const early = heldForChildMode.current;
    heldForChildMode.current = [];
    for (const raw of early) void planRequest(raw);
    if (childMode !== 'on') return;
    const waiting = queueRef.current;
    if (waiting.length === 0) return;
    queueRef.current = [];
    setQueue([]);
    for (const item of waiting) void respond({ id: item.raw.id, status: 'rejected' }, !item.raw.viaProvider);
  }, [childMode, planRequest, respond]);

  useEffect(() => {
    if (!enabled || !isNativeApp()) return;
    let cancelled = false;
    let withdrawHandle: { remove(): Promise<void> } | null = null;
    let handle: { remove(): Promise<void> } | null = null;
    void SignetNative.addListener('nip55Withdrawn', (event) => {
      if (event && typeof event.id === 'string') withdraw(event.id);
    }).then(h => { if (cancelled) void h.remove(); else withdrawHandle = h; });
    void SignetNative.addListener('nip55Request', (request) => { void handleRequest(request); })
      .then(h => { if (cancelled) void h.remove(); else handle = h; });
    void SignetNative.nip55Pending().then(({ requests }) => { for (const r of requests ?? []) void handleRequest(r); }).catch(() => {});
    return () => { cancelled = true; void withdrawHandle?.remove(); void handle?.remove(); };
  }, [enabled, handleRequest, withdraw]);

  // Chromium freezes this page about 60 s after it is hidden. A provider
  // query pushed to a frozen page blocked the calling app for the shell's
  // whole 15 s timeout before it fell back to the intent. Telling the shell
  // lets it send the app to the intent at once; the intent brings this app
  // forward, which thaws the page, and the hide-lock decides as it would have.
  useEffect(() => {
    if (!enabled || !isNativeApp()) return;
    const report = (frozen: boolean) => () => { void SignetNative.nip55PageFrozen({ frozen }).catch(() => {}); };
    const onFreeze = report(true);
    const onResume = report(false);
    document.addEventListener('freeze', onFreeze);
    document.addEventListener('resume', onResume);
    return () => {
      document.removeEventListener('freeze', onFreeze);
      document.removeEventListener('resume', onResume);
    };
  }, [enabled]);

  // A request held through an unlock was never planned against the keys:
  // once they are there, one the person already allowed always is answered
  // without a screen, as it would have been had the app been open.
  useEffect(() => {
    if (locked || queue.length === 0 || childMode !== 'off') return;
    const owned = routes.filter(r => !r.dependantId).map(r => r.pubkey.toLowerCase());
    // The keys are decrypted a render after the unlock; until they are here
    // there is nothing to judge against, and "no key" would be a false refusal.
    // A phone that can never sign (`cannotSign`) goes on: what is refused for
    // another reason is refused now, the rest stays up with the explanation.
    if (owned.length === 0 && !cannotSign) return;
    const settled: number[] = [];
    // A held request still waiting for the person gets its key now, once:
    // the key the app named, else the default against these routes. Fixed
    // here, it cannot switch under the person when more keys arrive later.
    const keyed = new Map<number, string>();
    for (const item of queue) {
      const grant = item.raw.callerPackage ? grantForRequest(grants[item.raw.callerPackage], item.parsed.currentUser) : undefined;
      const plan = planFor(item.parsed, item.raw.viaProvider, grant, owned, activePubkey);
      if (plan.kind === 'forward') { settled.push(item.handle); void execute(item.raw, item.parsed, plan.pubkey); }
      else if (plan.kind === 'reject' && plan.reason === 'no-identity' && cannotSign) continue;
      else if (waitsForKey(plan, item.parsed, awaitedPubkeys)) continue;
      else if (plan.kind === 'reject') { settled.push(item.handle); void respond({ id: item.raw.id, status: 'rejected' }, !item.raw.viaProvider); }
      else if (plan.kind === 'ask' && item.pubkey === null) {
        const key = plan.pubkey ?? defaultNip55Pubkey(owned, grant, activePubkey);
        if (key) keyed.set(item.handle, key);
      }
    }
    if (settled.length || keyed.size) {
      setQueue(q => q
        .filter(w => !settled.includes(w.handle))
        .map(w => (w.pubkey === null && keyed.has(w.handle) ? { ...w, pubkey: keyed.get(w.handle)! } : w)));
    }
  }, [locked, queue, routes, grants, activePubkey, execute, respond, planFor, childMode, cannotSign, awaitedPubkeys]);

  const remember = useCallback((pkg: string, grant: Nip55Grant) => {
    updateGrants(g => ({
      ...g,
      [pkg]: grant.denyAlways ? [grant] : [grant, ...(g[pkg] ?? []).filter(row => row.pubkey !== grant.pubkey && !row.denyAlways)],
    }));
  }, [updateGrants]);

  /** Display fact only: the app now has a row under the key that approved it. */
  const noteKnownPlace = useCallback((raw: { callerPackage: string | null; callerLabel?: string | null }, key: string) => {
    if (!raw.callerPackage) return;
    void recordKnownPlace({
      placeKey: `pkg:${raw.callerPackage}`,
      pubkey: key,
      kind: 'nip55',
      name: raw.callerLabel || raw.callerPackage,
      nativePackage: raw.callerPackage,
      channel: 'nip55',
      signer: 'local',
      shared: {},
    });
  }, []);

  const take = useCallback((handle: number): Waiting | undefined => {
    const item = queue.find(w => w.handle === handle);
    if (item) setQueue(q => q.filter(w => w.handle !== handle));
    return item;
  }, [queue]);

  /**
   * The key an approval may answer with, or null: one of the owner routes,
   * and, when the app named a key, exactly that one — a signature by a key
   * the app did not ask for is refused, never substituted.
   */
  const approvedKey = useCallback((item: Waiting, pubkey?: string): string | null => {
    // In child mode (or before it is known) no owner key answers anything.
    if (childModeRef.current !== 'off') return null;
    if (item.raw.callerPackage && nip55GrantFor(grantsRef.current[item.raw.callerPackage])?.denyAlways) return null;
    const key = (pubkey ?? item.pubkey)?.toLowerCase();
    if (!key) return null;
    if (item.parsed.currentUser && item.parsed.currentUser !== key) return null;
    if (!routesRef.current.some(r => !r.dependantId && r.pubkey.toLowerCase() === key)) return null;
    return key;
  }, []);

  const approveOnce = useCallback((handle: number, pubkey?: string) => {
    const item = take(handle);
    if (!item) return;
    const key = approvedKey(item, pubkey);
    if (!key) { void respond({ id: item.raw.id, status: 'rejected' }, !item.raw.viaProvider); return; }
    if (item.raw.callerPackage) {
      const prior = nip55GrantFor(grantsRef.current[item.raw.callerPackage], key);
      remember(item.raw.callerPackage, { pubkey: key, allowAlways: prior?.allowAlways === true, denyAlways: false, grantedAt: now(), lastUsedAt: prior?.lastUsedAt, label: item.raw.callerLabel ?? prior?.label });
      noteKnownPlace(item.raw, key);
    }
    void execute(item.raw, item.parsed, key);
  }, [take, approvedKey, respond, remember, noteKnownPlace, execute, now]);

  const approveAlways = useCallback((handle: number, pubkey?: string) => {
    const item = take(handle);
    if (!item) return;
    const key = approvedKey(item, pubkey);
    if (!key) { void respond({ id: item.raw.id, status: 'rejected' }, !item.raw.viaProvider); return; }
    if (item.raw.callerPackage) {
      const prior = nip55GrantFor(grantsRef.current[item.raw.callerPackage], key);
      remember(item.raw.callerPackage, { pubkey: key, allowAlways: true, denyAlways: false, grantedAt: now(), lastUsedAt: prior?.lastUsedAt, label: item.raw.callerLabel ?? prior?.label });
      noteKnownPlace(item.raw, key);
    }
    void execute(item.raw, item.parsed, key);
  }, [take, approvedKey, respond, remember, noteKnownPlace, execute, now]);

  const deny = useCallback((handle: number) => {
    const item = take(handle);
    if (item) void respond({ id: item.raw.id, status: 'rejected' }, !item.raw.viaProvider);
  }, [take, respond]);

  const denyAlways = useCallback((handle: number) => {
    const item = take(handle);
    if (!item) return;
    if (item.raw.callerPackage) {
      const key = item.pubkey ?? activeRef.current ?? '0'.repeat(64);
      const prior = nip55GrantFor(grantsRef.current[item.raw.callerPackage], key);
      remember(item.raw.callerPackage, { pubkey: key, allowAlways: false, denyAlways: true, grantedAt: now(), lastUsedAt: prior?.lastUsedAt, label: item.raw.callerLabel ?? prior?.label });
    }
    void respond({ id: item.raw.id, status: 'rejected' }, !item.raw.viaProvider);
  }, [take, remember, respond, now]);

  /**
   * The person turned the unlock down. What was held for it cannot be
   * answered without the keys, and the apps that asked are each waiting on
   * a screen of their own: refuse them now, rather than leave them to the
   * shell's five-minute timeout. Nothing is refused while unlocked.
   */
  const refuseHeld = useCallback(() => {
    if (!lockedRef.current) return;
    const held = queueRef.current;
    if (held.length === 0) return;
    queueRef.current = [];
    setQueue([]);
    for (const item of held) void respond({ id: item.raw.id, status: 'rejected' }, !item.raw.viaProvider);
  }, [respond]);

  // `purgeAllUserData` empties the localStorage grants; the in-memory copy
  // must follow or a deleted identity's "always" grants keep being honoured.
  useEffect(() => subscribePurge(() => { grantsRef.current = {}; setGrants({}); }), []);

  /**
   * Forget one persona's decision, or all decisions if no key was supplied.
   */
  const forget = useCallback((pkg: string, forPubkey?: string): boolean => {
    const grant = nip55GrantFor(grantsRef.current[pkg], forPubkey);
    if (!grant) return false;
    updateGrants(g => {
      const remaining = forPubkey === undefined ? [] : g[pkg].filter(row => row !== grant);
      const next = { ...g };
      if (remaining.length) next[pkg] = remaining;
      else delete next[pkg];
      return next;
    });
    return true;
  }, [updateGrants]);

  /**
   * Change how a remembered app is treated from the known-places list:
   * `true` signs without asking, `false` asks each time (and lifts a standing
   * refusal). No-op (returns false) for an app with no grant, or whose grant is
   * pinned to a key other than `forPubkey`. Goes through `remember` so the
   * synchronous request path sees it at once.
   */
  const setAllowAlways = useCallback((pkg: string, allow: boolean, forPubkey: string): boolean => {
    const grant = nip55GrantFor(grantsRef.current[pkg], forPubkey);
    if (!grant) return false;
    updateGrants(g => ({ ...g, [pkg]: g[pkg].map(row => row === grant ? { ...row, allowAlways: allow, denyAlways: false } : row) }));
    return true;
  }, [updateGrants]);

  const pending = useMemo<PendingNip55 | null>(() => {
    const item = queue[0];
    // Nothing is shown in child mode: there is no key a child may use here.
    if (!item || locked || childMode !== 'off') return null;
    const pkg = item.raw.callerPackage ?? '';
    return {
      handle: item.handle,
      id: item.raw.id,
      callerPackage: pkg || 'an app',
      callerLabel: item.raw.callerLabel ?? null,
      method: item.parsed.method,
      description: describeNip55(item.parsed, describeEventTemplate),
      template: item.parsed.template,
      peer: item.parsed.peer,
      // A request held through an unlock gets its key fixed by the effect
      // above; for the one render before that, the same default it will pick.
      pubkey: item.pubkey ?? defaultNip55Pubkey(routes.filter(r => !r.dependantId).map(r => r.pubkey), pkg ? nip55GrantFor(grants[pkg]) : undefined, activePubkey),
      named: !!item.parsed.currentUser,
      permissions: item.parsed.permissions,
      existing: !!(pkg && nip55GrantFor(grants[pkg], item.parsed.currentUser)),
      unavailable: cannotSign && !routes.some(r => !r.dependantId),
    };
  }, [queue, locked, grants, activePubkey, routes, childMode, cannotSign]);

  return { pending, guardianWait: guardianWaits[0] ?? null, cancelGuardianWait, waiting: queue.length, grants, approveOnce, approveAlways, deny, denyAlways, forget, refuseHeld, setAllowAlways };
}
