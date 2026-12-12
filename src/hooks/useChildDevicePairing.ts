/**
 * Guardian side of the child-direct Heartwood pairing (spec §4 steps 1, 3, 4;
 * re-pair; §9.4 unpair; amendments A2-A4, A9).
 *
 *   start()  preconditions → ensure the rail key (`dep.bunkerEndpoint`) →
 *            one-time code → QR offer → listen on the rail relay for the
 *            child's pairing request (hashed d-tag, A2).
 *   request  first valid request (right code, unexpired, author == clientPubkey)
 *            → `confirm`: both phones show `pairCheckWords(code, clientPubkey)`.
 *            A second, DIFFERENT author for the same code aborts; the code is burned.
 *   confirmMatch()  code marked used BEFORE minting, expiry re-checked against
 *            our own offer time, legacy grants seeded into rules BEFORE compiling,
 *            then `nostrconnect_v2` with the compiled child-direct policy →
 *            `list_clients` verification → save `childDevice` +
 *            `authorizedClientPubkey` → revoke the previous phone's slot →
 *            reply on the rail.
 *   A4       any mint error (incl. the operator client's 35 s timeout) →
 *            `list_clients` reconcile, revoking a slot of ours we never confirmed.
 *   unpair() operator `revoke_client` (under the lock); only after it
 *            succeeds, the `signet:child-unpaired:v1` notice (rail key →
 *            client, best effort); then clear `childDevice` +
 *            `authorizedClientPubkey` (§9.4, A57).
 *
 * Nothing here throws out of an effect; `unpair` rejects with copy.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { generateSecretKey, getPublicKey } from 'nostr-tools/pure';
import { bytesToHex } from '@noble/hashes/utils.js';
import type { NostrEvent, NostrFilter } from 'signet-protocol';
import type { DependantIdentity } from '../types';
import type { RememberedGrant } from '../types/grants';
import type { DeviceStatus } from '../lib/heartwood-mgmt-types';
import { listClients, nostrconnectV2, revokeClient, type HeartwoodMgmtClient } from '../lib/heartwood-mgmt';
import { publishEvent, subscribeEvents } from '../lib/relay-service';
import { buildUnpairedNotice } from '../lib/child-activity';
import {
  buildChildPairUri, buildChildPairReplyEvent, CHILD_PAIR_TTL_S, newPairCode,
  openChildPairRequestEvent, pairCheckWords, pairRequestDTag, type ChildPairRequest,
} from '../lib/child-pair-wire';
import { parseNostrConnectURI } from '../lib/nip46';
import { isValidRelayUrl } from '../lib/relay-url';
import { childDirectSlotLabel, compileChildDirectPolicy } from '../lib/policy-compiler';
import { resolveAuditVisibility } from '../lib/audit-visibility';
import { listChildRules, saveChildRule } from '../lib/db';
import { rulesFromLegacyGrants } from '../lib/child-rules';
import {
  childDirectPersona, clientKeyInUse, isSameSlot, maxConnectSlots, replyPersonas, revokeChildDeviceSlot, staticPairBlock,
  supersededSlots, unconfirmedMintSlots, verifyMintedSlot, type PairBlockReason,
} from '../lib/child-device-pairing';
import { withOperatorLock } from '../lib/operator-lock';
import { CHILD_DEVICE_COPY as COPY } from '../lib/child-device-copy';
import { tapPairingTransport, type ChildPairTapOptions } from '../lib/child-pair-tap';
import { useChildPairNearby, type UseChildPairNearby } from './useChildPairNearby';

/** How the offer reaches the child: a QR code over the relay, or an NFC tap then a Bluetooth link. */
export type PairVia = 'tap' | 'qr';

export type ChildPairingState =
  | { phase: 'idle' }
  | { phase: 'checking' }
  | { phase: 'blocked'; reason: PairBlockReason; labels?: string[] }
  | { phase: 'offer'; uri: string; expiresAt: number; via: PairVia }
  | { phase: 'confirm'; words: string[]; clientPubkey: string; expiresAt: number; via: PairVia }
  | { phase: 'minting' }
  | { phase: 'paired'; clientPubkey: string; warning?: string }
  | { phase: 'aborted'; reason: 'mismatch' | 'two-requests' }
  | { phase: 'expired' }
  | { phase: 'error'; message: string };

/** Waits before sending the closing reply again when no relay took it. */
const REPLY_RETRY_MS = [1_000, 3_000];

/** Relay seam; tests inject a fake. */
export interface PairingTransport {
  publish(event: NostrEvent, relays: string[]): Promise<{ ok: boolean; message: string }>;
  subscribe(filters: NostrFilter[], relays: string[], onEvent: (ev: NostrEvent) => void): () => void;
}
const defaultTransport: PairingTransport = {
  publish: (event, relays) => publishEvent(event, { relays }),
  subscribe: (filters, relays, onEvent) => subscribeEvents(filters, relays, onEvent),
};

export interface UseChildDevicePairingOpts {
  dependant: DependantIdentity | null;
  operator: HeartwoodMgmtClient | null;
  operatorStatus: DeviceStatus | null;
  /** Set when the status probe failed; while null and `operatorStatus` is null the probe is pending (A20). */
  operatorStatusError?: string | null;
  guardianNpPubkey: string;
  /** Rail relay (the guardian's relay); carries the pairing request/reply. */
  railRelay: string;
  /** The Heartwood's relays; the child's nostrconnect listens there. */
  hwRelays: string[];
  encryptionKey: string | null;
  /** Remembered grants (for the one-off legacy seed); null while loading. */
  grants: RememberedGrant[] | null;
  /** Persist `bunkerEndpoint` + `childDevice` from `dep` (caller merges onto a fresh read). */
  onDependantUpdated(dep: DependantIdentity): Promise<void>;
  /** Rules were seeded from legacy grants; the caller reloads its rule state. */
  onRulesChanged?(): void;
  /** A25: a fresh read of the dependant at mint time (the policy compiles from it). */
  readDependant?(id: string): Promise<DependantIdentity | null>;
  /** A25: unpair clears `childDevice` through this dedicated path (generic saves preserve it). */
  clearChildDevice?(id: string): Promise<void>;
  transport?: PairingTransport;
  now?: () => number;
  /** Tap mode's radios (NFC, Bluetooth, keep-awake); tests inject fakes. */
  nearby?: ChildPairTapOptions;
}

export interface UseChildDevicePairing {
  state: ChildPairingState;
  /** `via` defaults to the QR + relay path; `'tap'` carries the offer and request over NFC + Bluetooth instead. */
  start(via?: PairVia): void;
  /** Tap-mode radios: `available`/`reason` (probe first, lead with tap or fall back to QR), `secondPhone`, `wrongScreen`. */
  nearby: UseChildPairNearby;
  cancel(): void;
  confirmMatch(): Promise<void>;
  rejectMatch(): void;
  unpair(): Promise<void>;
}

interface Session {
  gen: number;
  code: string;
  expiresAtMs: number;
  railPub: string;
  railPriv: string;
  persona: string;
  label: string;
  dep: DependantIdentity;
  hwRelays: string[];
  railRelay: string;
  request: ChildPairRequest | null;
  authors: Set<string>;
  used: boolean;
  unsub: (() => void) | null;
  timer: ReturnType<typeof setTimeout> | null;
  via: PairVia;
  /** Where this attempt's request is heard and its replies go (the link with a relay fallback in tap mode). */
  tx: PairingTransport;
  /** The tap attempt to end when this one is over (0 in QR mode). */
  tapAttempt: number;
  /** Replies still in flight: the link stays up until they settle. */
  pending: Promise<unknown>[];
}

const HEX64 = /^[0-9a-f]{64}$/;
/** A20: how long a pending device-status probe may take before the page says offline. */
export const STATUS_WAIT_MS = 10_000;
/** A25: how long the mint waits for grants to load before minting unseeded. */
export const GRANTS_WAIT_MS = 5_000;
/** A28: the oldest pairing request "They match" will still act on. */
export const PAIR_REQUEST_MAX_AGE_S = 240;
const POLL_MS = 250;
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

export function useChildDevicePairing(opts: UseChildDevicePairingOpts): UseChildDevicePairing {
  const [state, setStateRaw] = useState<ChildPairingState>({ phase: 'idle' });
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const genRef = useRef(0);
  const sessionRef = useRef<Session | null>(null);
  const mountedRef = useRef(true);
  const nearby = useChildPairNearby(opts.nearby);
  const nearbyRef = useRef(nearby);
  nearbyRef.current = nearby;

  const setState = useCallback((gen: number, s: ChildPairingState) => {
    if (!mountedRef.current || genRef.current !== gen) return;
    setStateRaw(s);
  }, []);

  const now = () => (optsRef.current.now ?? Date.now)();
  const transport = () => optsRef.current.transport ?? defaultTransport;

  const stopListening = (s: Session | null) => {
    if (!s) return;
    if (s.unsub) { try { s.unsub(); } catch { /* already closed */ } s.unsub = null; }
    if (s.timer) { clearTimeout(s.timer); s.timer = null; }
  };

  /** End the tap attempt (link, NFC, keep-awake) once nothing is still being sent over it. */
  const endTap = async (s: Session) => {
    if (s.via !== 'tap') return;
    await Promise.allSettled(s.pending);
    nearbyRef.current.tap.end(s.tapAttempt);
  };

  const teardown = useCallback(() => {
    const s = sessionRef.current;
    stopListening(s);
    sessionRef.current = null;
    // Cancel, restart or unmount: the tap attempt goes too, whatever the ceremony was doing.
    nearbyRef.current.tap.end();
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; teardown(); };
  }, [teardown]);

  /** Best-effort failure reply so an honest child stops waiting. */
  const replyFailure = async (s: Session, clientPubkeys: string[], reason: string) => {
    for (const client of clientPubkeys) {
      try {
        const ev = await buildChildPairReplyEvent({ v: 1, code: s.code, ok: false, reason, personas: [], stage: s.dep.autonomyStage }, s.railPriv, client);
        await s.tx.publish(ev, [s.railRelay]);
      } catch { /* best effort */ }
    }
  };
  /** A failure reply that the tap link waits for before it closes. */
  const failReply = (s: Session, clientPubkeys: string[], reason: string) => {
    const sent = replyFailure(s, clientPubkeys, reason);
    s.pending.push(sent);
    return sent;
  };

  const onRequestEvent = async (gen: number, ev: NostrEvent) => {
    const s = sessionRef.current;
    if (!s || s.gen !== gen || s.used) return;
    if (now() > s.expiresAtMs) return;
    const req = await openChildPairRequestEvent(ev, s.railPriv, { code: s.code, nowS: Math.floor(now() / 1000) });
    if (!req || sessionRef.current !== s || s.used) return;
    if (!s.request) {
      s.request = req;
      s.authors.add(req.clientPubkey);
      setState(gen, { phase: 'confirm', words: pairCheckWords(s.code, req.clientPubkey), clientPubkey: req.clientPubkey, expiresAt: s.expiresAtMs, via: s.via });
      return;
    }
    if (req.clientPubkey === s.request.clientPubkey) return; // the same phone again
    // A3: a second, different author answered the same code — burn it.
    s.authors.add(req.clientPubkey);
    s.used = true;
    stopListening(s);
    sessionRef.current = null;
    setState(gen, { phase: 'aborted', reason: 'two-requests' });
    await failReply(s, [...s.authors], 'two-requests');
    await endTap(s);
  };

  const start = useCallback((viaArg?: PairVia) => {
    const via: PairVia = viaArg === 'tap' ? 'tap' : 'qr';
    const gen = ++genRef.current;
    teardown();
    setState(gen, { phase: 'checking' });
    void (async () => {
      const o = optsRef.current;
      const dep = o.dependant;
      if (!dep) { setState(gen, { phase: 'error', message: COPY.errors.noDependant }); return; }
      // A20: a probe still in flight is "checking", not offline — wait up to 10 s.
      if (o.operator && !o.operatorStatus && !o.operatorStatusError) {
        for (let waited = 0; waited < STATUS_WAIT_MS; waited += POLL_MS) {
          await sleep(POLL_MS);
          if (genRef.current !== gen) return;
          const cur = optsRef.current;
          if (cur.operatorStatus || cur.operatorStatusError || !cur.operator) break;
        }
      }
      if (genRef.current !== gen) return;
      const o2 = optsRef.current;
      const block = staticPairBlock({ dependant: dep, hasOperator: !!o2.operator, status: o2.operatorStatus });
      if (block) { setState(gen, { phase: 'blocked', reason: block }); return; }
      const persona = childDirectPersona(dep)!;
      const hwRelays = [...new Set(o.hwRelays)];
      if (!isValidRelayUrl(o.railRelay) || hwRelays.length === 0 || hwRelays.length > 8
        || !hwRelays.every(r => isValidRelayUrl(r)) || !HEX64.test(o.guardianNpPubkey)) {
        setState(gen, { phase: 'error', message: COPY.errors.badRelay });
        return;
      }
      let slots;
      try { slots = await listClients(o2.operator!); } catch { setState(gen, { phase: 'blocked', reason: 'offline' }); return; }
      if (genRef.current !== gen) return;
      if (slots.length >= maxConnectSlots(o2.operatorStatus)) {
        setState(gen, { phase: 'blocked', reason: 'slots-full', labels: slots.map(sl => sl.label || `#${sl.slotIndex}`) });
        return;
      }
      // Rail key: fresh randomness, never tree-derived, never stripped.
      let working = dep;
      const ep = dep.bunkerEndpoint;
      // A rail key still in its at-rest (encrypted) form must not be minted over nor used as a key.
      if (ep?.privateKey && !HEX64.test(ep.privateKey)) { setState(gen, { phase: 'error', message: COPY.errors.generic }); return; }
      if (!ep?.privateKey || !HEX64.test(ep.publicKey ?? '')) {
        const sk = generateSecretKey();
        const endpoint = { publicKey: getPublicKey(sk), privateKey: bytesToHex(sk), createdAt: Math.floor(now() / 1000) };
        sk.fill(0);
        working = { ...dep, bunkerEndpoint: endpoint };
        try { await o.onDependantUpdated(working); } catch { setState(gen, { phase: 'error', message: COPY.errors.generic }); return; }
        if (genRef.current !== gen) return;
      }
      const code = newPairCode();
      const offerMs = now();
      const t = Math.floor(offerMs / 1000);
      const expiresAtMs = offerMs + CHILD_PAIR_TTL_S * 1000;
      let uri: string;
      try {
        uri = buildChildPairUri({ v: 2, rail: working.bunkerEndpoint!.publicKey, guardian: o.guardianNpPubkey, dependant: dep.id,
          persona, name: dep.displayName, relay: o.railRelay, hwRelays, code, t });
      } catch { setState(gen, { phase: 'error', message: COPY.errors.generic }); return; }
      const relayTx: PairingTransport = { publish: (ev, relays) => transport().publish(ev, relays), subscribe: (f, r, cb) => transport().subscribe(f, r, cb) };
      const session: Session = {
        gen, code, expiresAtMs, railPub: working.bunkerEndpoint!.publicKey, railPriv: working.bunkerEndpoint!.privateKey,
        persona, label: childDirectSlotLabel(dep.id.toLowerCase()), dep: working, hwRelays, railRelay: o.railRelay,
        request: null, authors: new Set(), used: false, unsub: null, timer: null,
        via, tapAttempt: 0, pending: [],
        // Tap mode: requests come off the link only (no relay subscription), replies go over the link with a relay fallback.
        tx: via === 'tap' ? tapPairingTransport(nearbyRef.current.tap, { publish: (ev, relays) => transport().publish(ev, relays) }) : relayTx,
      };
      sessionRef.current = session;
      const listen = () => {
        session.unsub = session.tx.subscribe(
          [{ kinds: [30078], '#p': [session.railPub], '#d': [pairRequestDTag(code)], since: t - 60 }],
          [o.railRelay],
          (ev) => { void onRequestEvent(gen, ev); },
        );
      };
      listen();
      if (via === 'tap') {
        // The offer is the same string the QR would show; it goes to the tapped phone once linked.
        const armed = await nearbyRef.current.tap.begin({ offerUri: uri });
        if (genRef.current !== gen || sessionRef.current !== session) return;
        if (armed) {
          session.tapAttempt = nearbyRef.current.tap.attempt;
        } else {
          // The radios could not be used (the reason is on `nearby`): carry on as the QR + relay pairing.
          stopListening(session);
          session.via = 'qr';
          session.tx = relayTx;
          listen();
        }
      }
      session.timer = setTimeout(() => {
        if (sessionRef.current !== session || session.used) return;
        stopListening(session);
        sessionRef.current = null;
        setState(gen, { phase: 'expired' });
        void endTap(session);
      }, expiresAtMs - offerMs);
      setState(gen, { phase: 'offer', uri, expiresAt: expiresAtMs, via: session.via });
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teardown, setState]);

  const cancel = useCallback(() => {
    const gen = ++genRef.current;
    teardown();
    setState(gen, { phase: 'idle' });
  }, [teardown, setState]);

  const rejectMatch = useCallback(() => {
    const s = sessionRef.current;
    if (!s || !s.request || s.used) return;
    s.used = true;
    stopListening(s);
    sessionRef.current = null;
    setState(s.gen, { phase: 'aborted', reason: 'mismatch' });
    void failReply(s, [...s.authors], 'check-mismatch').then(() => endTap(s));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setState]);

  const confirmInner = useCallback(async (s: Session) => {
    if (!s.request || s.used) return;
    const gen = s.gen;
    // A9: burn the code BEFORE anything is minted; expiry is our own offer time.
    s.used = true;
    stopListening(s);
    sessionRef.current = null;
    if (now() > s.expiresAtMs) { setState(gen, { phase: 'expired' }); return; }
    // A28: a request older than 240 s is refused at confirm time (the child's
    // nostrconnect handshake would be stale by the time the device answers).
    if (Math.floor(now() / 1000) - s.request.createdAt > PAIR_REQUEST_MAX_AGE_S) {
      setState(gen, { phase: 'error', message: COPY.errors.stale });
      void failReply(s, [s.request.clientPubkey], 'stale');
      return;
    }
    const o = optsRef.current;
    const op = o.operator;
    const req = s.request;
    const nc = parseNostrConnectURI(req.nostrconnect);
    if (!op || !o.encryptionKey || !nc || nc.clientPubkey.toLowerCase() !== req.clientPubkey) {
      setState(gen, { phase: 'error', message: op ? COPY.errors.generic : COPY.blocked['no-operator-key'].body });
      return;
    }
    setState(gen, { phase: 'minting' });
    // A25: compile from a FRESH read (stage / schedule may have moved since the offer).
    let dep = s.dep;
    try {
      const fresh = o.readDependant ? await o.readDependant(s.dep.id) : null;
      if (fresh) dep = { ...fresh, bunkerEndpoint: s.dep.bunkerEndpoint };
    } catch { /* keep the offer-time snapshot */ }
    if (genRef.current !== gen) return;
    const current = dep.childDevice ?? null;

    // A23: a client key the device already knows is refused before anything is minted.
    try {
      const before = await listClients(op);
      if (clientKeyInUse(before, req.clientPubkey)) {
        setState(gen, { phase: 'error', message: COPY.errors.clientReused });
        void failReply(s, [req.clientPubkey], 'client-reused');
        return;
      }
    } catch {
      setState(gen, { phase: 'blocked', reason: 'offline' });
      void failReply(s, [req.clientPubkey], 'mint-failed');
      return;
    }

    // A25: grants still loading — wait up to 5 s, else mint unseeded and seed later.
    let grants = optsRef.current.grants;
    for (let waited = 0; grants === null && waited < GRANTS_WAIT_MS; waited += POLL_MS) {
      await sleep(POLL_MS);
      grants = optsRef.current.grants;
    }
    if (genRef.current !== gen) return;
    const seedPending = grants === null;
    const nowMs = now();

    // A9: seed the rules from legacy grants BEFORE compiling the mint policy.
    let rules;
    try {
      rules = await listChildRules(dep.id, o.encryptionKey);
      if (rules.length === 0 && grants) {
        const seeded = rulesFromLegacyGrants(dep.id, grants, nowMs);
        for (const r of seeded) await saveChildRule(r, o.encryptionKey);
        rules = seeded;
        if (seeded.length > 0) o.onRulesChanged?.();
      }
    } catch { setState(gen, { phase: 'error', message: COPY.errors.generic }); return; }

    const policy = compileChildDirectPolicy({
      stage: dep.autonomyStage,
      paused: dep.defaultSchedule?.paused === true,
      rules,
      approvedOnceKinds: [],
      boundPersona: s.persona,
      auditVisible: resolveAuditVisibility(dep.autonomyStage, dep.auditVisibility),
      nowSeconds: Math.floor(nowMs / 1000),
    });

    // A46: mint → verify → save → rollback → superseded revoke is one operator-locked unit,
    // so a policy push can never interleave with a half-made slot.
    const sequence = await withOperatorLock(op, async () => {
      let minted;
      try {
        minted = await nostrconnectV2(op, {
          clientPubkey: req.clientPubkey, secret: nc.secret, createdAt: req.createdAt,
          relay: s.hwRelays[0], identity: s.persona, label: s.label, policy,
        });
      } catch (e) {
        // A4: the device may have created the slot before the reply was lost.
        const errIndex = (e as { slotIndex?: unknown })?.slotIndex;
        let clean = true;
        try {
          const slots = await listClients(op);
          for (const stray of unconfirmedMintSlots(slots, { label: s.label, clientPubkey: req.clientPubkey,
            slotIndex: typeof errIndex === 'number' ? errIndex : undefined, current })) {
            try { await revokeClient(op, { slotIndex: stray.slotIndex, secretFingerprint: stray.secretFingerprint }); } catch { clean = false; }
          }
        } catch { clean = false; }
        setState(gen, { phase: 'error', message: clean ? COPY.errors.mint : COPY.errors.mintUnconfirmed });
        void failReply(s, [req.clientPubkey], 'mint-failed');
        return null;
      }

      const revokeMinted = async () => {
        if (isSameSlot(minted, current)) return false; // A23: never the current phone's slot
        try { await revokeClient(op, { slotIndex: minted.slotIndex, secretFingerprint: minted.secretFingerprint }); return true; } catch { return false; }
      };

      // A9: the slot must now list exactly what we asked for.
      let slots;
      try { slots = await listClients(op); } catch { slots = null; }
      const verified = slots ? verifyMintedSlot(slots, { slotIndex: minted.slotIndex, secretFingerprint: minted.secretFingerprint,
        label: s.label, persona: s.persona, clientPubkey: req.clientPubkey, policy }) : null;
      if (!slots || !verified) {
        const ok = await revokeMinted();
        setState(gen, { phase: 'error', message: ok ? COPY.errors.verify : COPY.errors.mintUnconfirmed });
        void failReply(s, [req.clientPubkey], 'verify-failed');
        return null;
      }

      const updated: DependantIdentity = {
        ...dep,
        bunkerEndpoint: { ...dep.bunkerEndpoint!, authorizedClientPubkey: req.clientPubkey, pairingSecret: undefined },
        childDevice: {
          mode: 'heartwood-direct', slotLabel: s.label, secretFingerprint: minted.secretFingerprint,
          slotIndex: minted.slotIndex, clientPubkey: req.clientPubkey, boundPersona: s.persona, pairedAt: now(),
          railRelay: s.railRelay, ...(seedPending ? { seedPending: true } : {}),
          // A64: a re-pair keeps the personas the guardian already removed.
          ...(dep.childDevice?.removedPersonas?.length ? { removedPersonas: [...dep.childDevice.removedPersonas] } : {}),
        },
      };
      try {
        await o.onDependantUpdated(updated);
      } catch {
        const ok = await revokeMinted();
        setState(gen, { phase: 'error', message: ok ? COPY.errors.save : COPY.errors.mintUnconfirmed });
        void failReply(s, [req.clientPubkey], 'save-failed');
        return null;
      }

      // Re-pair: the old phone's slot goes only now the new one has answered.
      let warning: string | undefined;
      for (const old of supersededSlots(slots, s.label, minted)) {
        try { await revokeClient(op, { slotIndex: old.slotIndex, secretFingerprint: old.secretFingerprint }); }
        catch { warning = COPY.pairedOldSlotWarning; }
      }
      return { warning };
    });
    if (!sequence) return;
    // The child's phone cannot finish without this reply, so a send no relay
    // took is tried again, and said if it never went. The slot stays: the next
    // pairing replaces it.
    let sent = false;
    try {
      const reply = await buildChildPairReplyEvent({ v: 1, code: s.code, ok: true, personas: replyPersonas(dep), stage: dep.autonomyStage },
        s.railPriv, req.clientPubkey);
      for (let i = 0; !sent && i <= REPLY_RETRY_MS.length; i++) {
        if (i > 0) await new Promise(r => setTimeout(r, REPLY_RETRY_MS[i - 1]));
        try { sent = (await s.tx.publish(reply, [s.railRelay])).ok; } catch { /* tried again */ }
      }
    } catch { /* said below */ }
    const warning = [sequence.warning, sent ? undefined : COPY.pairedNotConfirmedWarning].filter(Boolean).join(' ');

    setState(gen, { phase: 'paired', clientPubkey: req.clientPubkey, ...(warning ? { warning } : {}) });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setState]);

  const confirmMatch = useCallback(async () => {
    const s = sessionRef.current;
    if (!s || !s.request || s.used) return;
    try { await confirmInner(s); } finally { await endTap(s); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirmInner]);

  const unpair = useCallback(async () => {
    const o = optsRef.current;
    const dep = o.dependant;
    if (!dep?.childDevice) return;
    if (!o.operator) throw new Error(COPY.blocked['no-operator-key'].body);
    const opc = o.operator;
    const railPriv = dep.bunkerEndpoint?.privateKey ?? '';
    const client = dep.childDevice.clientPubkey;
    const noticeRelay = dep.childDevice.railRelay ?? o.railRelay;
    try {
      await withOperatorLock(opc, async () => {
        // A57: revoke on the Heartwood FIRST; only a successful revoke tells
        // the child's phone (best effort). A failed revoke changes nothing.
        await revokeChildDeviceSlot(opc, dep);
        if (HEX64.test(railPriv) && HEX64.test(client) && isValidRelayUrl(noticeRelay)) {
          try { await transport().publish(buildUnpairedNotice(railPriv, client, Math.floor(now() / 1000)), [noticeRelay]); }
          catch { /* the Heartwood's "unauthorised" still tells the phone */ }
        }
      });
    } catch { throw new Error(COPY.errors.unpair); }
    const { childDevice: _cd, ...rest } = dep;
    void _cd;
    await o.onDependantUpdated({
      ...rest,
      bunkerEndpoint: dep.bunkerEndpoint ? { ...dep.bunkerEndpoint, authorizedClientPubkey: undefined } : undefined,
    });
    // A25: generic saves preserve childDevice; clearing takes the dedicated path.
    if (o.clearChildDevice) await o.clearChildDevice(dep.id);
    const gen = ++genRef.current;
    teardown();
    setState(gen, { phase: 'idle' });
  }, [teardown, setState]);

  return { state, start, nearby, cancel, confirmMatch, rejectMatch, unpair };
}
