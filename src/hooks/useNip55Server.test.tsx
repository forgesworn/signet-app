// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { generateSecretKey, getPublicKey, verifyEvent } from 'nostr-tools/pure';
import { nip19 } from 'nostr-tools';
import { encrypt as nip04Encrypt } from 'nostr-tools/nip04';
import { bytesToHex } from '@noble/hashes/utils.js';

const listeners: Record<string, Array<(r: unknown) => void>> = {};
type Answer = { id: string; status: string; event?: string; result?: string };
const respond = vi.fn(async (_answer: Answer) => {});
const pendingFromShell = vi.fn(async () => ({ requests: [] as unknown[] }));
const pageFrozen = vi.fn(async (_opts: { frozen: boolean }) => {});
vi.mock('../lib/native', () => ({
  isNativeApp: () => true,
  SignetNative: {
    addListener: vi.fn(async (name: string, cb: (r: unknown) => void) => {
      (listeners[name] ??= []).push(cb);
      return { remove: vi.fn(async () => {}) };
    }),
    nip55Pending: () => pendingFromShell(),
    nip55Respond: (answer: Answer) => respond(answer),
    nip55PageFrozen: (opts: { frozen: boolean }) => pageFrozen(opts),
    returnToPreviousApp: vi.fn(async () => {}),
  },
}));

import { useNip55Server } from './useNip55Server';
import { LocalSigningBackend } from '../lib/signing-backend';
import type { BunkerRoute } from './useBunkerServer';
import * as db from '../lib/db';
import { loadNip55Grants, saveNip55Grants } from '../lib/nip55';

const sk = generateSecretKey();
const pubkey = getPublicKey(sk);
const route: BunkerRoute = { pubkey, backend: new LocalSigningBackend(bytesToHex(sk)) };

function request(over: Record<string, unknown> = {}) {
  return { id: 'req-' + Math.random().toString(36).slice(2), callerPackage: 'dev.forgesworn.kithmoot', type: 'sign_event',
    payload: JSON.stringify({ kind: 20460, content: '', tags: [['d', 'room']], created_at: 1_800_000_000 }),
    peerPubkey: null, currentUser: null, permissions: null, viaProvider: false, ...over };
}

describe('useNip55Server', () => {
  beforeEach(() => { for (const k of Object.keys(listeners)) delete listeners[k]; respond.mockClear(); pendingFromShell.mockClear(); localStorage.clear(); });

  it('opens the chooser again, signs for both approved personas and forgets only the selected grant', async () => {
    const pkg = 'dev.forgesworn.kithmoot';
    const secondKey = generateSecretKey();
    const second = getPublicKey(secondKey);
    localStorage.setItem('signet.nip55.grants', JSON.stringify({
      [pkg]: { pubkey, allowAlways: true, denyAlways: false, grantedAt: 1 },
    }));
    const routes = [route, { pubkey: second, backend: new LocalSigningBackend(bytesToHex(secondKey)) }];
    const { result } = renderHook(() => useNip55Server({ enabled: true, routes, locked: false, activePubkey: pubkey }));
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    const pick = request({ type: 'get_public_key', payload: null, choosePersona: true });
    await act(async () => { listeners.nip55Request[0](pick); });
    expect(respond).not.toHaveBeenCalled();
    expect(result.current.pending).toMatchObject({ method: 'get_public_key', pubkey });
    await act(async () => { result.current.approveAlways(result.current.pending!.handle, second); });
    expect(respond).toHaveBeenCalledWith({ id: pick.id, status: 'ok', result: nip19.npubEncode(second) });
    expect(loadNip55Grants()[pkg].map(grant => grant.pubkey)).toEqual([second, pubkey]);

    for (const identity of [pubkey, second, pubkey]) {
      const sign = request({ currentUser: identity, viaProvider: true });
      await act(async () => { listeners.nip55Request[0](sign); });
      const answer = respond.mock.lastCall?.[0];
      expect(answer).toMatchObject({ id: sign.id, status: 'ok' });
      const event = JSON.parse(answer!.event!);
      expect(verifyEvent(event)).toBe(true);
      expect(event.pubkey).toBe(identity);
    }

    act(() => { expect(result.current.forget(pkg, second)).toBe(true); });
    expect(loadNip55Grants()[pkg].map(grant => grant.pubkey)).toEqual([pubkey]);
    const forgotten = request({ currentUser: second, viaProvider: true });
    await act(async () => { listeners.nip55Request[0](forgotten); });
    expect(respond).toHaveBeenLastCalledWith({ id: forgotten.id, status: 'deferred' });
  });

  it('tells the shell when the page is frozen and resumed, and stops once unmounted', async () => {
    pageFrozen.mockClear();
    const { unmount } = renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey }));
    document.dispatchEvent(new Event('freeze'));
    expect(pageFrozen).toHaveBeenLastCalledWith({ frozen: true });
    document.dispatchEvent(new Event('resume'));
    expect(pageFrozen).toHaveBeenLastCalledWith({ frozen: false });
    unmount();
    document.dispatchEvent(new Event('freeze'));
    expect(pageFrozen).toHaveBeenCalledTimes(2);
  });

  it('asks, then signs with the owner backend on approval and answers the shell', async () => {
    const { result } = renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey }));
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    const raw = request();
    await act(async () => { listeners.nip55Request[0](raw); });
    await waitFor(() => expect(result.current.pending).not.toBeNull());
    expect(result.current.pending!.description).toBe('sign a kind 20460 event');
    expect(result.current.pending!.pubkey).toBe(pubkey);
    await act(async () => { result.current.approveOnce(result.current.pending!.handle); });
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
    const answer = respond.mock.calls[0][0];
    expect(answer.id).toBe(raw.id);
    expect(answer.status).toBe('ok');
    const event = JSON.parse(answer.event!);
    expect(event.pubkey).toBe(pubkey);
    expect(event.kind).toBe(20460);
    expect(verifyEvent(event)).toBe(true);
    expect(answer.result).toBe(event.sig);
    expect(result.current.pending).toBeNull();
  });

  it('tells the app each time a phone app is served, before the answer, and not for a refusal', async () => {
    const onServed = vi.fn();
    const { result } = renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey, onServed }));
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    await act(async () => { listeners.nip55Request[0](request()); });
    await waitFor(() => expect(result.current.pending).not.toBeNull());
    await act(async () => { result.current.deny(result.current.pending!.handle); });
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
    expect(onServed).not.toHaveBeenCalled();
    await act(async () => { listeners.nip55Request[0](request()); });
    await waitFor(() => expect(result.current.pending).not.toBeNull());
    await act(async () => { result.current.approveOnce(result.current.pending!.handle); });
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(2));
    expect(onServed).toHaveBeenCalledTimes(1);
    expect(respond.mock.calls[1][0].status).toBe('ok');
  });

  it('allow always is remembered: the next provider query is answered silently, a stranger is deferred', async () => {
    const { result } = renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey }));
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    await act(async () => { listeners.nip55Request[0](request({ viaProvider: true })); });
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
    expect(respond.mock.calls[0][0]).toMatchObject({ status: 'deferred' });

    await act(async () => { listeners.nip55Request[0](request()); });
    await waitFor(() => expect(result.current.pending).not.toBeNull());
    await act(async () => { result.current.approveAlways(result.current.pending!.handle); });
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(2));
    expect(respond.mock.calls[1][0]).toMatchObject({ status: 'ok' });
    expect(result.current.grants['dev.forgesworn.kithmoot'][0]).toMatchObject({ pubkey, allowAlways: true });

    await act(async () => { listeners.nip55Request[0](request({ viaProvider: true })); });
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(3));
    expect(respond.mock.calls[2][0]).toMatchObject({ status: 'ok' });
    expect(result.current.pending).toBeNull();

    await act(async () => { listeners.nip55Request[0](request({ viaProvider: true, callerPackage: 'com.other.app' })); });
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(4));
    expect(respond.mock.calls[3][0]).toMatchObject({ status: 'deferred' });
  });

  it('get_public_key answers with the npub of the chosen key', async () => {
    const { result } = renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey }));
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    await act(async () => { listeners.nip55Request[0](request({ type: 'get_public_key', payload: null, permissions: JSON.stringify([{ type: 'sign_event', kind: 20460 }]) })); });
    await waitFor(() => expect(result.current.pending).not.toBeNull());
    expect(result.current.pending!.permissions).toEqual(['sign_event:20460']);
    await act(async () => { result.current.approveOnce(result.current.pending!.handle, pubkey); });
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
    expect(respond.mock.calls[0][0]).toMatchObject({ status: 'ok', result: nip19.npubEncode(pubkey) });
  });

  it('a request while locked asks for the PIN and waits, and a malformed one is rejected', async () => {
    const onNeedsUnlock = vi.fn();
    const { result, rerender } = renderHook(({ locked }) => useNip55Server({ enabled: true, routes: locked ? [] : [route], locked, activePubkey: pubkey, onNeedsUnlock }), { initialProps: { locked: true } });
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    await act(async () => { listeners.nip55Request[0](request()); });
    await waitFor(() => expect(onNeedsUnlock).toHaveBeenCalledTimes(1));
    expect(result.current.pending).toBeNull();
    expect(result.current.waiting).toBe(1);
    rerender({ locked: false });
    await waitFor(() => expect(result.current.pending).not.toBeNull());

    await act(async () => { listeners.nip55Request[0](request({ payload: 'not an event' })); });
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
    expect(respond.mock.calls[0][0]).toMatchObject({ status: 'rejected' });
  });

  it('setAllowAlways changes a remembered app, lifts a refusal, and ignores an unknown app', async () => {
    localStorage.setItem('signet.nip55.grants', JSON.stringify({ 'dev.forgesworn.kithmoot': { pubkey, allowAlways: true, denyAlways: false, grantedAt: 1 }, 'dev.blocked': { pubkey, allowAlways: false, denyAlways: true, grantedAt: 1 } }));
    const { result } = renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey }));
    act(() => { result.current.setAllowAlways('dev.forgesworn.kithmoot', false, pubkey); });
    expect(result.current.grants['dev.forgesworn.kithmoot'][0]).toMatchObject({ allowAlways: false, denyAlways: false });
    expect(JSON.parse(localStorage.getItem('signet.nip55.grants')!)['dev.forgesworn.kithmoot'].allowAlways).toBe(false);
    act(() => { result.current.setAllowAlways('dev.blocked', false, pubkey); });
    expect(result.current.grants['dev.blocked'][0]).toMatchObject({ allowAlways: false, denyAlways: false });
    act(() => { result.current.setAllowAlways('dev.unknown', true, pubkey); });
    expect(result.current.grants['dev.unknown']).toBeUndefined();
  });

  it('registers the native listeners once across re-renders when no clock is passed', async () => {
    const { rerender } = renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey }));
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    pendingFromShell.mockClear();
    rerender();
    rerender();
    await new Promise(r => setTimeout(r, 20));
    expect(listeners.nip55Request.length).toBe(1);
    expect(pendingFromShell).not.toHaveBeenCalled();
  });

  it('notes when an allowed-always app was last served, at most once an hour', async () => {
    localStorage.setItem('signet.nip55.grants', JSON.stringify({ 'dev.forgesworn.kithmoot': { pubkey, allowAlways: true, denyAlways: false, grantedAt: 1 } }));
    let t = 10_000_000;
    const { result } = renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey, now: () => t }));
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    await act(async () => { listeners.nip55Request[0](request({ viaProvider: true })); });
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
    expect(result.current.grants['dev.forgesworn.kithmoot'][0].lastUsedAt).toBe(10_000_000);
    expect(JSON.parse(localStorage.getItem('signet.nip55.grants')!)['dev.forgesworn.kithmoot'].lastUsedAt).toBe(10_000_000);
    t += 59 * 60 * 1000;
    await act(async () => { listeners.nip55Request[0](request({ viaProvider: true })); });
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(2));
    expect(result.current.grants['dev.forgesworn.kithmoot'][0].lastUsedAt).toBe(10_000_000);
    t += 2 * 60 * 1000;
    await act(async () => { listeners.nip55Request[0](request({ viaProvider: true })); });
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(3));
    expect(result.current.grants['dev.forgesworn.kithmoot'][0].lastUsedAt).toBe(t);
    // Changing the setting keeps it.
    act(() => { result.current.setAllowAlways('dev.forgesworn.kithmoot', false, pubkey); });
    expect(result.current.grants['dev.forgesworn.kithmoot'][0].lastUsedAt).toBe(t);
  });

  it('setAllowAlways and forget leave a grant pinned to another identity unchanged', () => {
    const other = 'b'.repeat(64);
    localStorage.setItem('signet.nip55.grants', JSON.stringify({ 'dev.forgesworn.kithmoot': { pubkey: other, allowAlways: true, denyAlways: false, grantedAt: 1 } }));
    const { result } = renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey }));
    let changed = true;
    act(() => { changed = result.current.setAllowAlways('dev.forgesworn.kithmoot', false, pubkey); });
    expect(changed).toBe(false);
    expect(result.current.grants['dev.forgesworn.kithmoot'][0]).toMatchObject({ pubkey: other, allowAlways: true });
    let removed = true;
    act(() => { removed = result.current.forget('dev.forgesworn.kithmoot', pubkey); });
    expect(removed).toBe(false);
    expect(result.current.grants['dev.forgesworn.kithmoot']).toBeDefined();
    expect(JSON.parse(localStorage.getItem('signet.nip55.grants')!)['dev.forgesworn.kithmoot'].allowAlways).toBe(true);
    // The owning identity can still act on it.
    act(() => { removed = result.current.forget('dev.forgesworn.kithmoot', other); });
    expect(removed).toBe(true);
    expect(result.current.grants['dev.forgesworn.kithmoot']).toBeUndefined();
  });

  it('a request held through an unlock is answered silently when the app was allowed always', async () => {
    localStorage.setItem('signet.nip55.grants', JSON.stringify({ 'dev.forgesworn.kithmoot': { pubkey, allowAlways: true, denyAlways: false, grantedAt: 1 } }));
    const { result, rerender } = renderHook(({ locked }) => useNip55Server({ enabled: true, routes: locked ? [] : [route], locked, activePubkey: pubkey }), { initialProps: { locked: true } });
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    await act(async () => { listeners.nip55Request[0](request()); });
    await waitFor(() => expect(result.current.waiting).toBe(1));
    rerender({ locked: false });
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
    expect(respond.mock.calls[0][0]).toMatchObject({ status: 'ok' });
    expect(result.current.pending).toBeNull();
    expect(result.current.waiting).toBe(0);
  });

  it('an unlock whose keys arrive a render later neither refuses nor signs early', async () => {
    localStorage.setItem('signet.nip55.grants', JSON.stringify({ 'dev.forgesworn.kithmoot': { pubkey, allowAlways: true, denyAlways: false, grantedAt: 1 } }));
    const { result, rerender } = renderHook(({ locked, routes }) => useNip55Server({ enabled: true, routes, locked, activePubkey: pubkey }), { initialProps: { locked: true, routes: [] as BunkerRoute[] } });
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    await act(async () => { listeners.nip55Request[0](request({ currentUser: pubkey })); });
    await waitFor(() => expect(result.current.waiting).toBe(1));
    rerender({ locked: false, routes: [] });
    await new Promise(r => setTimeout(r, 20));
    expect(respond).not.toHaveBeenCalled();
    expect(result.current.waiting).toBe(1);
    rerender({ locked: false, routes: [route] });
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
    expect(respond.mock.calls[0][0]).toMatchObject({ status: 'ok' });
  });

  it('a request held through an unlock defaults to a key that has a route, not an unrouted active key', async () => {
    const otherSk = generateSecretKey();
    const unrouted = getPublicKey(otherSk);
    const { result, rerender } = renderHook(({ locked }) => useNip55Server({ enabled: true, routes: locked ? [] : [route], locked, activePubkey: unrouted }), { initialProps: { locked: true } });
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    await act(async () => { listeners.nip55Request[0](request({ type: 'get_public_key', payload: null })); });
    await waitFor(() => expect(result.current.waiting).toBe(1));
    rerender({ locked: false });
    await waitFor(() => expect(result.current.pending).not.toBeNull());
    expect(result.current.pending!.pubkey).toBe(pubkey);
  });

  it('a held request whose remembered key has no route falls to a routed one', async () => {
    const unrouted = getPublicKey(generateSecretKey());
    localStorage.setItem('signet.nip55.grants', JSON.stringify({ 'dev.forgesworn.kithmoot': { pubkey: unrouted, allowAlways: false, denyAlways: false, grantedAt: 1 } }));
    const { result, rerender } = renderHook(({ locked }) => useNip55Server({ enabled: true, routes: locked ? [] : [route], locked, activePubkey: null }), { initialProps: { locked: true } });
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    await act(async () => { listeners.nip55Request[0](request({ type: 'get_public_key', payload: null })); });
    await waitFor(() => expect(result.current.waiting).toBe(1));
    rerender({ locked: false });
    await waitFor(() => expect(result.current.pending).not.toBeNull());
    expect(result.current.pending!.pubkey).toBe(pubkey);
  });

  describe('held through an unlock', () => {
    const sk2 = generateSecretKey();
    const pubkey2 = getPublicKey(sk2);
    const route2: BunkerRoute = { pubkey: pubkey2, backend: new LocalSigningBackend(bytesToHex(sk2)) };
    const hold = async (raw: ReturnType<typeof request>, opts: { routes: BunkerRoute[]; active: string | null }) => {
      const view = renderHook(({ locked, routes }) => useNip55Server({ enabled: true, routes: locked ? [] : routes, locked, activePubkey: opts.active }),
        { initialProps: { locked: true, routes: opts.routes } });
      await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
      await act(async () => { listeners.nip55Request[0](raw); });
      await waitFor(() => expect(view.result.current.waiting).toBe(1));
      view.rerender({ locked: false, routes: opts.routes });
      return view;
    };

    it('a sign_event naming a key shows and signs with exactly that key, not the default', async () => {
      const { result } = await hold(request({ currentUser: pubkey2 }), { routes: [route, route2], active: pubkey });
      await waitFor(() => expect(result.current.pending).not.toBeNull());
      expect(result.current.pending!.pubkey).toBe(pubkey2);
      expect(result.current.pending!.named).toBe(true);
      await act(async () => { result.current.approveOnce(result.current.pending!.handle); });
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
      expect(JSON.parse(respond.mock.calls[0][0].event!).pubkey).toBe(pubkey2);
    });

    it('approving a named request with another key is refused, and nothing is remembered', async () => {
      const { result } = await hold(request({ currentUser: pubkey2 }), { routes: [route, route2], active: pubkey });
      await waitFor(() => expect(result.current.pending).not.toBeNull());
      await act(async () => { result.current.approveAlways(result.current.pending!.handle, pubkey); });
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
      expect(respond.mock.calls[0][0].status).toBe('rejected');
      expect(result.current.grants['dev.forgesworn.kithmoot']).toBeUndefined();
    });

    it.each(['approveOnce', 'approveAlways'] as const)('%s with a key that has no owner route is refused, and nothing is remembered', async (approve) => {
      const unrouted = getPublicKey(generateSecretKey());
      const { result } = await hold(request(), { routes: [route], active: pubkey });
      await waitFor(() => expect(result.current.pending).not.toBeNull());
      await act(async () => { result.current[approve](result.current.pending!.handle, unrouted); });
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
      expect(respond.mock.calls[0][0].status).toBe('rejected');
      expect(respond.mock.calls[0][0].event).toBeUndefined();
      expect(result.current.grants['dev.forgesworn.kithmoot']).toBeUndefined();
      expect(localStorage.getItem('signet.nip55.grants') ?? '{}').not.toContain(unrouted);
    });

    it.each(['approveOnce', 'approveAlways'] as const)('%s for a key routed when the request was fixed but gone by approval is refused, and nothing is remembered', async (approve) => {
      const view = await hold(request({ type: 'get_public_key', payload: null }), { routes: [route2, route], active: pubkey2 });
      await waitFor(() => expect(view.result.current.pending).not.toBeNull());
      expect(view.result.current.pending!.pubkey).toBe(pubkey2);
      // The device route for the shown key drops away before the person taps.
      view.rerender({ locked: false, routes: [route] });
      await act(async () => { view.result.current[approve](view.result.current.pending!.handle); });
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
      expect(respond.mock.calls[0][0].status).toBe('rejected');
      expect(view.result.current.grants['dev.forgesworn.kithmoot']).toBeUndefined();
      expect(localStorage.getItem('signet.nip55.grants') ?? '{}').not.toContain(pubkey2);
    });

    it('a named key with no route after the unlock is refused, never shown', async () => {
      const { result } = await hold(request({ type: 'nip44_encrypt', payload: 'hi', peerPubkey: pubkey, currentUser: pubkey2 }), { routes: [route], active: pubkey });
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
      expect(respond.mock.calls[0][0].status).toBe('rejected');
      expect(result.current.pending).toBeNull();
      expect(result.current.waiting).toBe(0);
    });

    it('the default is fixed once shown: more keys arriving later do not switch it', async () => {
      const view = await hold(request({ type: 'get_public_key', payload: null }), { routes: [route2], active: pubkey });
      await waitFor(() => expect(view.result.current.pending).not.toBeNull());
      expect(view.result.current.pending!.pubkey).toBe(pubkey2);
      // The active key's route arrives (Heartwood reconnects).
      view.rerender({ locked: false, routes: [route2, route] });
      await waitFor(() => expect(view.result.current.pending).not.toBeNull());
      expect(view.result.current.pending!.pubkey).toBe(pubkey2);
    });

    it('allow always for a routed key still forwards silently after the unlock', async () => {
      localStorage.setItem('signet.nip55.grants', JSON.stringify({ 'dev.forgesworn.kithmoot': { pubkey: pubkey2, allowAlways: true, denyAlways: false, grantedAt: 1 } }));
      const { result } = await hold(request(), { routes: [route, route2], active: pubkey });
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
      expect(respond.mock.calls[0][0].status).toBe('ok');
      expect(JSON.parse(respond.mock.calls[0][0].event!).pubkey).toBe(pubkey2);
      expect(result.current.pending).toBeNull();
    });

    it('allow always for a key with no route asks instead, with a routed key', async () => {
      const unrouted = getPublicKey(generateSecretKey());
      localStorage.setItem('signet.nip55.grants', JSON.stringify({ 'dev.forgesworn.kithmoot': { pubkey: unrouted, allowAlways: true, denyAlways: false, grantedAt: 1 } }));
      const { result } = await hold(request(), { routes: [route], active: null });
      await waitFor(() => expect(result.current.pending).not.toBeNull());
      expect(result.current.pending!.pubkey).toBe(pubkey);
      expect(respond).not.toHaveBeenCalled();
    });
  });

  it('a key the app names that this phone does not hold is refused, never substituted', async () => {
    renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey }));
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    await act(async () => { listeners.nip55Request[0](request({ currentUser: 'f'.repeat(64) })); });
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
    expect(respond.mock.calls[0][0]).toMatchObject({ status: 'rejected' });
  });

  it('drains what the shell held while the page was down', async () => {
    pendingFromShell.mockResolvedValueOnce({ requests: [request({ viaProvider: true, callerPackage: 'x' })] });
    renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey }));
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
    expect(respond.mock.calls[0][0]).toMatchObject({ status: 'deferred' });
  });

  it('a request whose caller went away leaves the queue unanswered', async () => {
    const { result } = renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey }));
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    await waitFor(() => expect(listeners.nip55Withdrawn?.length).toBe(1));
    const raw = request();
    await act(async () => { listeners.nip55Request[0](raw); });
    await waitFor(() => expect(result.current.pending).not.toBeNull());
    const handle = result.current.pending!.handle;
    await act(async () => { listeners.nip55Withdrawn[0]({ id: raw.id }); });
    await waitFor(() => expect(result.current.pending).toBeNull());
    expect(respond).not.toHaveBeenCalled();
    await act(async () => { result.current.approveOnce(handle); });
    expect(respond).not.toHaveBeenCalled();
  });

  describe('a request after the phone-apps window has ended', () => {
    const allowAlways = () => localStorage.setItem('signet.nip55.grants', JSON.stringify({ 'dev.forgesworn.kithmoot': { pubkey, allowAlways: true, denyAlways: false, grantedAt: 1 } }));

    it('by intent: drops the key first, then asks for the unlock instead of signing silently', async () => {
      allowAlways();
      const onKeyExpired = vi.fn();
      const onNeedsUnlock = vi.fn();
      const onServed = vi.fn();
      // As in the app: dropping the key locks it on the next render.
      const { result } = renderHook(() => {
        const [locked, setLocked] = useState(false);
        return useNip55Server({
          enabled: true, routes: locked ? [] : [route], locked, activePubkey: pubkey,
          keyExpired: () => !locked, onKeyExpired: () => { onKeyExpired(); setLocked(true); }, onNeedsUnlock, onServed,
        });
      });
      await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
      await act(async () => { listeners.nip55Request[0](request()); });
      await waitFor(() => expect(onNeedsUnlock).toHaveBeenCalledTimes(1));
      expect(onKeyExpired).toHaveBeenCalledTimes(1);
      expect(onKeyExpired.mock.invocationCallOrder[0]).toBeLessThan(onNeedsUnlock.mock.invocationCallOrder[0]);
      expect(result.current.waiting).toBe(1);
      expect(respond).not.toHaveBeenCalled();
      expect(onServed).not.toHaveBeenCalled();
    });

    it('by provider: drops the key and sends the app to the intent, never answering with it', async () => {
      allowAlways();
      const onKeyExpired = vi.fn();
      renderHook(() => {
        const [locked, setLocked] = useState(false);
        return useNip55Server({
          enabled: true, routes: locked ? [] : [route], locked, activePubkey: pubkey,
          keyExpired: () => !locked, onKeyExpired: () => { onKeyExpired(); setLocked(true); },
        });
      });
      await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
      await act(async () => { listeners.nip55Request[0](request({ viaProvider: true })); });
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
      expect(onKeyExpired).toHaveBeenCalledTimes(1);
      expect(respond.mock.calls[0][0]).toMatchObject({ status: 'deferred' });
    });

    it('inside the window an app allowed always is still answered without a screen', async () => {
      allowAlways();
      const onKeyExpired = vi.fn();
      renderHook(() => useNip55Server({
        enabled: true, routes: [route], locked: false, activePubkey: pubkey,
        keyExpired: () => false, onKeyExpired,
      }));
      await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
      await act(async () => { listeners.nip55Request[0](request({ viaProvider: true })); });
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
      expect(respond.mock.calls[0][0]).toMatchObject({ status: 'ok' });
      expect(onKeyExpired).not.toHaveBeenCalled();
    });
  });

  it('declining the unlock refuses what was held for it at once, by intent back to the app', async () => {
    const onNeedsUnlock = vi.fn();
    const { result } = renderHook(() => useNip55Server({ enabled: true, routes: [], locked: true, activePubkey: pubkey, onNeedsUnlock }));
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    const first = request();
    const second = request();
    await act(async () => { listeners.nip55Request[0](first); listeners.nip55Request[0](second); });
    await waitFor(() => expect(result.current.waiting).toBe(2));
    await act(async () => { result.current.refuseHeld(); });
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(2));
    expect(respond.mock.calls.map(c => c[0])).toEqual([{ id: first.id, status: 'rejected' }, { id: second.id, status: 'rejected' }]);
    expect(result.current.waiting).toBe(0);
  });

  it('refusing held requests does nothing once unlocked', async () => {
    const { result } = renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey }));
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    await act(async () => { listeners.nip55Request[0](request()); });
    await waitFor(() => expect(result.current.pending).not.toBeNull());
    await act(async () => { result.current.refuseHeld(); });
    expect(result.current.pending).not.toBeNull();
    expect(respond).not.toHaveBeenCalled();
  });

  it('a request held through the PIN is dropped when withdrawn before the unlock', async () => {
    const onNeedsUnlock = vi.fn();
    const { result, rerender } = renderHook(({ locked }) => useNip55Server({ enabled: true, routes: locked ? [] : [route], locked, activePubkey: pubkey, onNeedsUnlock }), { initialProps: { locked: true } });
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    await waitFor(() => expect(listeners.nip55Withdrawn?.length).toBe(1));
    const raw = request();
    await act(async () => { listeners.nip55Request[0](raw); });
    await waitFor(() => expect(onNeedsUnlock).toHaveBeenCalledTimes(1));
    expect(result.current.waiting).toBe(1);
    await act(async () => { listeners.nip55Withdrawn[0]({ id: raw.id }); });
    await waitFor(() => expect(result.current.waiting).toBe(0));
    rerender({ locked: false });
    await new Promise(r => setTimeout(r, 20));
    expect(result.current.pending).toBeNull();
    expect(respond).not.toHaveBeenCalled();
    // The same raw request re-delivered by the listener (e.g. a retained
    // event drained late) is ignored — the id is already in `seen`.
    await act(async () => { listeners.nip55Request[0](raw); });
    expect(result.current.pending).toBeNull();
    expect(respond).not.toHaveBeenCalled();
  });

  describe('nip04_decrypt (older-format messages)', () => {
    const peerSk = generateSecretKey();
    const peer = getPublicKey(peerSk);
    const sealed = (text: string, to = pubkey) => nip04Encrypt(peerSk, to, text);
    const decryptRequest = (over: Record<string, unknown> = {}) => request({ type: 'nip04_decrypt', payload: sealed('an old direct message'), peerPubkey: peer, ...over });
    /** An owner route whose backend has exactly the calls given; the rest of a real backend's surface is delegated. */
    const routeWith = (nip04Decrypt?: (peer: string, ciphertext: string) => Promise<string>): BunkerRoute => {
      const local = new LocalSigningBackend(bytesToHex(sk));
      return { pubkey, backend: {
        type: local.type, activePublicKeyHex: pubkey,
        signEvent: e => local.signEvent(e), nip44Encrypt: (p, t) => local.nip44Encrypt(p, t), nip44Decrypt: (p, t) => local.nip44Decrypt(p, t),
        ...(nip04Decrypt ? { nip04Decrypt } : {}), destroy() { /* nothing held */ },
      } as BunkerRoute['backend'] };
    };

    it('asks in plain words, then answers with the plaintext and nothing else', async () => {
      const onServed = vi.fn();
      const { result } = renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey, onServed }));
      await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
      const raw = decryptRequest();
      await act(async () => { listeners.nip55Request[0](raw); });
      await waitFor(() => expect(result.current.pending).not.toBeNull());
      expect(result.current.pending).toMatchObject({ method: 'nip04_decrypt', description: 'read an older-format message sent to you', peer, pubkey, named: false });
      expect(respond).not.toHaveBeenCalled();
      await act(async () => { result.current.approveOnce(result.current.pending!.handle); });
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
      expect(respond.mock.calls[0][0]).toEqual({ id: raw.id, status: 'ok', result: 'an old direct message' });
      expect(onServed).toHaveBeenCalledTimes(1);
      expect(result.current.pending).toBeNull();
    });

    it('a provider query is deferred until the app is allowed always, then answered without a screen', async () => {
      const { result } = renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey }));
      await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
      await act(async () => { listeners.nip55Request[0](decryptRequest({ viaProvider: true })); });
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
      expect(respond.mock.calls[0][0]).toMatchObject({ status: 'deferred' });

      await act(async () => { listeners.nip55Request[0](decryptRequest()); });
      await waitFor(() => expect(result.current.pending).not.toBeNull());
      await act(async () => { result.current.approveAlways(result.current.pending!.handle); });
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(2));

      const next = decryptRequest({ viaProvider: true, payload: sealed('a second old message') });
      await act(async () => { listeners.nip55Request[0](next); });
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(3));
      expect(respond.mock.calls[2][0]).toEqual({ id: next.id, status: 'ok', result: 'a second old message' });
      expect(result.current.pending).toBeNull();
    });

    it('nip04_encrypt is still refused, by intent and by provider: no screen, no key touched', async () => {
      const backend = route.backend as LocalSigningBackend;
      const encrypt = vi.spyOn(backend, 'nip04Encrypt');
      const decrypt = vi.spyOn(backend, 'nip04Decrypt');
      const onServed = vi.fn();
      const { result } = renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey, onServed }));
      await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
      for (const viaProvider of [false, true]) {
        await act(async () => { listeners.nip55Request[0](request({ type: 'nip04_encrypt', payload: 'hello', peerPubkey: peer, viaProvider })); });
      }
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(2));
      expect(respond.mock.calls.map(c => c[0].status)).toEqual(['rejected', 'rejected']);
      expect(respond.mock.calls.every(c => c[0].result === undefined && c[0].event === undefined)).toBe(true);
      expect(result.current.pending).toBeNull();
      expect(encrypt).not.toHaveBeenCalled();
      expect(decrypt).not.toHaveBeenCalled();
      expect(onServed).not.toHaveBeenCalled();
      encrypt.mockRestore();
      decrypt.mockRestore();
    });

    it('a request that is not NIP-04 content is rejected without a screen', async () => {
      const { result } = renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey }));
      await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
      await act(async () => { listeners.nip55Request[0](decryptRequest({ payload: 'just some text' })); });
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
      expect(respond.mock.calls[0][0].status).toBe('rejected');
      expect(result.current.pending).toBeNull();
    });

    it('decrypts with the key the app named, and refuses a key this phone has no route for', async () => {
      const sk2 = generateSecretKey();
      const pubkey2 = getPublicKey(sk2);
      const route2: BunkerRoute = { pubkey: pubkey2, backend: new LocalSigningBackend(bytesToHex(sk2)) };
      const { result } = renderHook(() => useNip55Server({ enabled: true, routes: [route, route2], locked: false, activePubkey: pubkey }));
      await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
      await act(async () => { listeners.nip55Request[0](decryptRequest({ currentUser: pubkey2, payload: sealed('for the second key', pubkey2) })); });
      await waitFor(() => expect(result.current.pending).not.toBeNull());
      expect(result.current.pending).toMatchObject({ pubkey: pubkey2, named: true });
      await act(async () => { result.current.approveOnce(result.current.pending!.handle); });
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
      expect(respond.mock.calls[0][0]).toMatchObject({ status: 'ok', result: 'for the second key' });

      // A key that is not an owner route (a dormant real identity has none) is never substituted.
      const dormant = getPublicKey(generateSecretKey());
      await act(async () => { listeners.nip55Request[0](decryptRequest({ currentUser: dormant })); });
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(2));
      expect(respond.mock.calls[1][0]).toMatchObject({ status: 'rejected' });
      expect(result.current.pending).toBeNull();
    });

    it('a ciphertext the key cannot open is rejected, with nothing about why', async () => {
      const { result } = renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey }));
      await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
      await act(async () => { listeners.nip55Request[0](decryptRequest({ payload: 'AAAA?iv=AAAAAAAAAAAAAAAAAAAAAA==' })); });
      await waitFor(() => expect(result.current.pending).not.toBeNull());
      await act(async () => { result.current.approveOnce(result.current.pending!.handle); });
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
      expect(respond.mock.calls[0][0]).toMatchObject({ status: 'rejected' });
      expect(respond.mock.calls[0][0].result).toBeUndefined();
    });

    it('a backend with no NIP-04 is refused at once, not called and not counted as serving', async () => {
      const onServed = vi.fn();
      const { result } = renderHook(() => useNip55Server({ enabled: true, routes: [routeWith()], locked: false, activePubkey: pubkey, onServed }));
      await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
      await act(async () => { listeners.nip55Request[0](decryptRequest()); });
      await waitFor(() => expect(result.current.pending).not.toBeNull());
      await act(async () => { result.current.approveOnce(result.current.pending!.handle); });
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
      expect(respond.mock.calls[0][0]).toMatchObject({ status: 'rejected' });
      expect(onServed).not.toHaveBeenCalled();
    });

    it('a signer that answers with an error (it does not do NIP-04) is rejected, by intent and by provider', async () => {
      // nostr-tools rejects with the signer's error string, not an Error.
      const failing = vi.fn(async () => { throw 'unsupported method'; });
      localStorage.setItem('signet.nip55.grants', JSON.stringify({ 'dev.forgesworn.kithmoot': { pubkey, allowAlways: true, denyAlways: false, grantedAt: 1 } }));
      renderHook(() => useNip55Server({ enabled: true, routes: [routeWith(failing)], locked: false, activePubkey: pubkey }));
      await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
      for (const viaProvider of [true, false]) {
        await act(async () => { listeners.nip55Request[0](decryptRequest({ viaProvider })); });
      }
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(2));
      expect(failing).toHaveBeenCalledTimes(2);
      expect(respond.mock.calls.map(c => c[0].status)).toEqual(['rejected', 'rejected']);
    });

    it('a request held through an unlock is decrypted once the keys are there, for an app allowed always', async () => {
      localStorage.setItem('signet.nip55.grants', JSON.stringify({ 'dev.forgesworn.kithmoot': { pubkey, allowAlways: true, denyAlways: false, grantedAt: 1 } }));
      const { rerender } = renderHook(({ locked }) => useNip55Server({ enabled: true, routes: locked ? [] : [route], locked, activePubkey: pubkey }), { initialProps: { locked: true } });
      await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
      const raw = decryptRequest();
      await act(async () => { listeners.nip55Request[0](raw); });
      rerender({ locked: false });
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
      expect(respond.mock.calls[0][0]).toEqual({ id: raw.id, status: 'ok', result: 'an old direct message' });
    });

    it('a child-direct (gated) install does not serve it: refused before any gate, screen or unlock prompt', async () => {
      const gate = vi.fn(async () => ({ ok: true as const, requestCreatedAt: 1_900_000_000 }));
      const onNeedsUnlock = vi.fn();
      const { result, rerender } = renderHook(({ locked }) => useNip55Server({ enabled: true, routes: locked ? [] : [route], locked, activePubkey: pubkey, gate, onNeedsUnlock }), { initialProps: { locked: false } });
      await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
      for (const viaProvider of [false, true]) {
        await act(async () => { listeners.nip55Request[0](decryptRequest({ viaProvider })); });
      }
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(2));
      expect(respond.mock.calls.map(c => c[0].status)).toEqual(['rejected', 'rejected']);
      // Locked, it is refused as well and the person is not asked for a PIN for it.
      rerender({ locked: true });
      await act(async () => { listeners.nip55Request[0](decryptRequest()); });
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(3));
      expect(respond.mock.calls[2][0].status).toBe('rejected');
      expect(gate).not.toHaveBeenCalled();
      expect(onNeedsUnlock).not.toHaveBeenCalled();
      expect(result.current.pending).toBeNull();
      expect(result.current.waiting).toBe(0);
    });
  });

  describe('child-direct gate (spec §8.3)', () => {
    it('an unknown app is decided by the gate, not the local screen, and signs the gate\'s template', async () => {
      const gate = vi.fn(async (req: { template?: { kind: number } }) => ({ ok: true as const, requestCreatedAt: 1_900_000_000, template: { ...req.template!, pubkey } as never }));
      const { result } = renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey, gate }));
      await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
      await act(async () => { listeners.nip55Request[0](request({ callerLabel: 'Kithmoot' })); });
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
      expect(result.current.pending).toBeNull();
      expect(gate).toHaveBeenCalledWith(expect.objectContaining({ persona: pubkey, appId: 'nip55:dev.forgesworn.kithmoot', appLabel: 'Kithmoot', method: 'sign_event', wait: true }));
      const answer = respond.mock.calls[0][0];
      expect(answer.status).toBe('ok');
      expect(verifyEvent(JSON.parse(answer.event!))).toBe(true);
    });

    it('a content-provider request never waits: one that needs the guardian is sent back as an intent', async () => {
      const gate = vi.fn(async () => ({ ok: false as const, error: 'asked' as const }));
      renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey, gate }));
      await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
      await act(async () => { listeners.nip55Request[0](request({ viaProvider: true })); });
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
      expect(gate).toHaveBeenCalledWith(expect.objectContaining({ wait: false }));
      expect(respond.mock.calls[0][0].status).toBe('deferred');
    });

    it('a content-provider request the gate refuses is still refused', async () => {
      const gate = vi.fn(async () => ({ ok: false as const, error: 'denied' as const }));
      renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey, gate }));
      await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
      await act(async () => { listeners.nip55Request[0](request({ viaProvider: true })); });
      expect(respond.mock.calls[0][0].status).toBe('rejected');
    });

    /** A gate that asks the guardian and settles as withdrawn when told to stop. */
    const askingGate = () => {
      let allow!: () => void;
      const gate = vi.fn((req: { template?: unknown; abort?: AbortSignal; onGuardianAsk?: () => void }) => new Promise<never>((resolve) => {
        req.onGuardianAsk?.();
        req.abort?.addEventListener('abort', () => resolve({ ok: false, error: 'withdrawn' } as never));
        allow = () => resolve({ ok: true, requestCreatedAt: 1_900_000_000, template: { ...(req.template as object), pubkey } } as never);
      }));
      return { gate, allow: () => allow() };
    };

    it('says which app is waiting for the guardian, until the answer', async () => {
      const { gate, allow } = askingGate();
      const { result } = renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey, gate }));
      await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
      const raw = request({ callerLabel: 'Kithmoot' });
      await act(async () => { listeners.nip55Request[0](raw); });
      expect(result.current.guardianWait).toEqual({ id: raw.id, app: 'Kithmoot' });
      await act(async () => { allow(); });
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
      expect(respond.mock.calls[0][0].status).toBe('ok');
      expect(result.current.guardianWait).toBeNull();
    });

    it('an app that gives up while the guardian decides is never signed for', async () => {
      const { gate, allow } = askingGate();
      const signEvent = vi.spyOn(route.backend, 'signEvent');
      const { result } = renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey, gate }));
      await waitFor(() => expect(listeners.nip55Withdrawn?.length).toBe(1));
      const raw = request();
      await act(async () => { listeners.nip55Request[0](raw); });
      await act(async () => { listeners.nip55Withdrawn[0]({ id: raw.id }); allow(); });
      expect(result.current.guardianWait).toBeNull();
      expect(respond).not.toHaveBeenCalled();
      expect(signEvent).not.toHaveBeenCalled();
      signEvent.mockRestore();
    });

    it('cancelling the wait tells the app no', async () => {
      const { gate } = askingGate();
      const { result } = renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey, gate }));
      await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
      const raw = request();
      await act(async () => { listeners.nip55Request[0](raw); });
      await act(async () => { result.current.cancelGuardianWait(raw.id); });
      expect(respond).toHaveBeenCalledExactlyOnceWith({ id: raw.id, status: 'rejected' });
    });

    it('D7: only the gate function it is given is called — a full gate\'s pass-forward entry never is', async () => {
      const childGate = {
        authorise: vi.fn(async (req: { template?: { kind: number } }) => ({ ok: true as const, requestCreatedAt: 1_900_000_000, ...(req.template ? { template: { ...req.template, pubkey } as never } : {}) })),
        forwardPassed: vi.fn(),
      };
      const { unmount } = renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey, gate: childGate.authorise }));
      await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
      const session = getPublicKey(generateSecretKey());
      const rumor = { kind: 29999, pubkey, created_at: 1, tags: [['session', 'ab'.repeat(32)], ['status', 'approved']], content: JSON.stringify({ event: { id: 'cd'.repeat(32) } }) };
      await act(async () => { listeners.nip55Request[0](request({ type: 'nip44_encrypt', payload: JSON.stringify(rumor), peerPubkey: session })); });
      await act(async () => { listeners.nip55Request[0](request({ payload: JSON.stringify({ kind: 13, content: 'x', tags: [], created_at: 1 }) })); });
      await waitFor(() => expect(childGate.authorise).toHaveBeenCalledTimes(2));
      // Both answered before the next test starts (its own respond count must not see these).
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(2));
      expect(childGate.forwardPassed).not.toHaveBeenCalled();
      unmount();
    });

    it('a gate refusal is rejected; get_public_key does not go through the gate', async () => {
      const gate = vi.fn(async () => ({ ok: false as const, error: 'denied' as const }));
      renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey, gate }));
      await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
      await act(async () => { listeners.nip55Request[0](request()); });
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
      expect(respond.mock.calls[0][0].status).toBe('rejected');
      gate.mockClear();
      await act(async () => { listeners.nip55Request[0](request({ type: 'get_public_key', payload: null, viaProvider: true })); });
      expect(gate).not.toHaveBeenCalled();
    });
  });
  describe('known places', () => {
    beforeEach(async () => { await db.purgeAllUserData(); });

    it('approve once and approve always each write a pkg row under the approving key; deny writes none', async () => {
      const { result } = renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey }));
      await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
      await act(async () => { listeners.nip55Request[0](request({ callerLabel: 'Kithmoot' })); });
      await waitFor(() => expect(result.current.pending).not.toBeNull());
      await act(async () => { result.current.deny(result.current.pending!.handle); });
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
      expect(await db.listKnownPlaces()).toEqual([]);

      await act(async () => { listeners.nip55Request[0](request({ callerLabel: 'Kithmoot' })); });
      await waitFor(() => expect(result.current.pending).not.toBeNull());
      await act(async () => { result.current.approveOnce(result.current.pending!.handle); });
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(2));
      await waitFor(async () => expect(await db.listKnownPlaces()).toHaveLength(1));
      expect((await db.listKnownPlaces())[0]).toMatchObject({
        id: `pkg:dev.forgesworn.kithmoot:${pubkey}`, pubkey, placeKey: 'pkg:dev.forgesworn.kithmoot',
        kind: 'nip55', name: 'Kithmoot', nativePackage: 'dev.forgesworn.kithmoot', channel: 'nip55', signer: 'local', uses: 1,
      });

      await act(async () => { listeners.nip55Request[0](request()); });
      await waitFor(() => expect(result.current.pending).not.toBeNull());
      await act(async () => { result.current.approveAlways(result.current.pending!.handle); });
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(3));
      await waitFor(async () => expect((await db.listKnownPlaces())[0].uses).toBe(2));
    });

    it('falls back to the package name when the shell gave no label', async () => {
      const { result } = renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey }));
      await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
      await act(async () => { listeners.nip55Request[0](request()); });
      await waitFor(() => expect(result.current.pending).not.toBeNull());
      await act(async () => { result.current.approveOnce(result.current.pending!.handle); });
      await waitFor(async () => expect(await db.listKnownPlaces()).toHaveLength(1));
      expect((await db.listKnownPlaces())[0].name).toBe('dev.forgesworn.kithmoot');
    });

    it('grants are gone from state and storage after purgeAllUserData', async () => {
      const { result } = renderHook(() => useNip55Server({ enabled: true, routes: [route], locked: false, activePubkey: pubkey }));
      await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
      await act(async () => { listeners.nip55Request[0](request()); });
      await waitFor(() => expect(result.current.pending).not.toBeNull());
      await act(async () => { result.current.approveAlways(result.current.pending!.handle); });
      await waitFor(() => expect(result.current.grants['dev.forgesworn.kithmoot']).toBeDefined());
      expect(localStorage.getItem('signet.nip55.grants')).not.toBeNull();
      await act(async () => { await db.purgeAllUserData(); });
      expect(result.current.grants).toEqual({});
      expect(localStorage.getItem('signet.nip55.grants')).toBeNull();
      // The next provider query is a stranger again.
      respond.mockClear();
      await act(async () => { listeners.nip55Request[0](request({ viaProvider: true })); });
      await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
      expect(respond.mock.calls[0][0]).toMatchObject({ status: 'deferred' });
    });
  });
});

// Child mode on the guardian's phone (review of the F12 fix): NIP-55 only ever
// serves the owner's own keys, so while a child holds the phone every request
// is refused with the reject answer, an "always" grant included, nothing is
// shown, nothing is signed and no PIN is asked for.
describe('useNip55Server on a phone that can never sign', () => {
  beforeEach(() => { for (const k of Object.keys(listeners)) delete listeners[k]; respond.mockClear(); pendingFromShell.mockClear(); localStorage.clear(); });
  const ask = { type: 'get_public_key', payload: null };
  const setUp = (locked: boolean, cannotSign = true) => renderHook(
    (p: { locked: boolean; cannotSign: boolean; routes?: BunkerRoute[] }) => useNip55Server({ enabled: true, routes: p.routes ?? [], locked: p.locked, activePubkey: pubkey, cannotSign: p.cannotSign }),
    { initialProps: { locked, cannotSign } as { locked: boolean; cannotSign: boolean; routes?: BunkerRoute[] } });

  it('held through the PIN: explains, then refuses when closed, remembering nothing', async () => {
    // The pairing record is read after the unlock, so the flag arrives late.
    const { result, rerender } = setUp(true, false);
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    const raw = request(ask);
    await act(async () => { listeners.nip55Request[0](raw); });
    rerender({ locked: false, cannotSign: false });
    rerender({ locked: false, cannotSign: true });
    expect(result.current.pending).toMatchObject({ unavailable: true });
    expect(respond).not.toHaveBeenCalled();
    await act(async () => { result.current.deny(result.current.pending!.handle); });
    expect(respond).toHaveBeenCalledExactlyOnceWith({ id: raw.id, status: 'rejected' });
    expect(result.current.pending).toBeNull();
    expect(loadNip55Grants()).toEqual({});
  });

  it('arriving unlocked: explains by intent, sends a provider query to the intent', async () => {
    const { result } = setUp(false);
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    const query = request({ ...ask, viaProvider: true });
    await act(async () => { listeners.nip55Request[0](query); });
    expect(respond).toHaveBeenCalledExactlyOnceWith({ id: query.id, status: 'deferred' });
    await act(async () => { listeners.nip55Request[0](request(ask)); });
    expect(result.current.pending).toMatchObject({ unavailable: true });
    expect(respond).toHaveBeenCalledTimes(1);
  });

  it('an app denied always is refused after the unlock without a screen', async () => {
    localStorage.setItem('signet.nip55.grants', JSON.stringify({ 'dev.forgesworn.kithmoot': { pubkey, allowAlways: false, denyAlways: true, grantedAt: 1 } }));
    const { result, rerender } = setUp(true);
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    const raw = request(ask);
    await act(async () => { listeners.nip55Request[0](raw); });
    rerender({ locked: false, cannotSign: true });
    await waitFor(() => expect(respond).toHaveBeenCalledExactlyOnceWith({ id: raw.id, status: 'rejected' }));
    expect(result.current.pending).toBeNull();
  });

  it('without the flag, a phone whose keys are still to come keeps waiting and is not marked', async () => {
    const { result, rerender } = setUp(true, false);
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    await act(async () => { listeners.nip55Request[0](request(ask)); });
    rerender({ locked: false, cannotSign: false });
    expect(respond).not.toHaveBeenCalled();
    rerender({ locked: false, cannotSign: false, routes: [route] });
    expect(result.current.pending).toMatchObject({ unavailable: false, pubkey });
  });
});

describe('useNip55Server in child mode', () => {
  const PKG = 'dev.forgesworn.kithmoot';
  type Props = { childMode: 'on' | 'off' | 'unknown'; locked: boolean };

  beforeEach(() => { for (const k of Object.keys(listeners)) delete listeners[k]; respond.mockClear(); pendingFromShell.mockClear(); localStorage.clear(); });

  function setUp(initialProps: Props, onNeedsUnlock = vi.fn()) {
    // An "allow always" grant for the caller, pinned to the owner key.
    saveNip55Grants({ [PKG]: [{ pubkey, allowAlways: true, denyAlways: false, grantedAt: 1 }] });
    const backend = new LocalSigningBackend(bytesToHex(sk));
    const sign = vi.spyOn(backend, 'signEvent');
    const owner: BunkerRoute = { pubkey, backend };
    const hook = renderHook(({ childMode, locked }: Props) => useNip55Server({
      enabled: true, routes: locked ? [] : [owner], locked, activePubkey: pubkey, onNeedsUnlock, childMode,
    }), { initialProps });
    return { ...hook, sign, onNeedsUnlock };
  }

  it('control: outside child mode the always grant signs silently', async () => {
    const { sign } = setUp({ childMode: 'off', locked: false });
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    await act(async () => { listeners.nip55Request[0](request({ viaProvider: true })); });
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
    expect(respond.mock.calls[0][0]).toMatchObject({ status: 'ok' });
    expect(sign).toHaveBeenCalledTimes(1);
  });

  it('refuses every request, by provider or intent, even under an always grant, and shows nothing', async () => {
    const { result, sign, onNeedsUnlock } = setUp({ childMode: 'on', locked: false });
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    const byProvider = request({ viaProvider: true });
    const byIntent = request();
    const key = request({ type: 'get_public_key', payload: null });
    await act(async () => { listeners.nip55Request[0](byProvider); listeners.nip55Request[0](byIntent); listeners.nip55Request[0](key); });
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(3));
    expect(respond.mock.calls.map(c => c[0])).toEqual([
      { id: byProvider.id, status: 'rejected' }, { id: byIntent.id, status: 'rejected' }, { id: key.id, status: 'rejected' },
    ]);
    expect(sign).not.toHaveBeenCalled();
    expect(result.current.pending).toBeNull();
    expect(result.current.waiting).toBe(0);
    expect(onNeedsUnlock).not.toHaveBeenCalled();
  });

  it('refuses while locked too, with no PIN prompt', async () => {
    const { sign, onNeedsUnlock } = setUp({ childMode: 'on', locked: true });
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    const raw = request();
    await act(async () => { listeners.nip55Request[0](raw); });
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
    expect(respond.mock.calls[0][0]).toEqual({ id: raw.id, status: 'rejected' });
    expect(onNeedsUnlock).not.toHaveBeenCalled();
    expect(sign).not.toHaveBeenCalled();
  });

  it('a request held for the PIN is refused once child mode comes on, and never signed after the unlock', async () => {
    const { result, rerender, sign, onNeedsUnlock } = setUp({ childMode: 'off', locked: true });
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    const raw = request();
    await act(async () => { listeners.nip55Request[0](raw); });
    await waitFor(() => expect(onNeedsUnlock).toHaveBeenCalledTimes(1));
    expect(result.current.waiting).toBe(1);
    rerender({ childMode: 'on', locked: true });
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
    expect(respond.mock.calls[0][0]).toEqual({ id: raw.id, status: 'rejected' });
    expect(result.current.waiting).toBe(0);
    rerender({ childMode: 'on', locked: false });
    await act(async () => { await Promise.resolve(); });
    expect(respond).toHaveBeenCalledTimes(1);
    expect(sign).not.toHaveBeenCalled();
  });

  it('a request on screen when child mode comes on is refused and the screen goes', async () => {
    localStorage.clear();
    const backend = new LocalSigningBackend(bytesToHex(sk));
    const sign = vi.spyOn(backend, 'signEvent');
    const { result, rerender } = renderHook(({ childMode }: { childMode: 'on' | 'off' }) => useNip55Server({
      enabled: true, routes: [{ pubkey, backend }], locked: false, activePubkey: pubkey, childMode,
    }), { initialProps: { childMode: 'off' as 'on' | 'off' } });
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    const raw = request();
    await act(async () => { listeners.nip55Request[0](raw); });
    await waitFor(() => expect(result.current.pending).not.toBeNull());
    const handle = result.current.pending!.handle;
    rerender({ childMode: 'on' });
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
    expect(respond.mock.calls[0][0]).toEqual({ id: raw.id, status: 'rejected' });
    expect(result.current.pending).toBeNull();
    // A stale approval from the old screen answers nothing.
    await act(async () => { result.current.approveAlways(handle); });
    expect(respond).toHaveBeenCalledTimes(1);
    expect(sign).not.toHaveBeenCalled();
  });

  it('before child mode is known (cold start) a request waits with no PIN prompt, then is refused when it is on', async () => {
    const { rerender, sign, onNeedsUnlock } = setUp({ childMode: 'unknown', locked: true });
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    const raw = request();
    await act(async () => { listeners.nip55Request[0](raw); });
    await act(async () => { await Promise.resolve(); });
    expect(onNeedsUnlock).not.toHaveBeenCalled();
    expect(respond).not.toHaveBeenCalled();
    rerender({ childMode: 'on', locked: true });
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
    expect(respond.mock.calls[0][0]).toEqual({ id: raw.id, status: 'rejected' });
    expect(onNeedsUnlock).not.toHaveBeenCalled();
    expect(sign).not.toHaveBeenCalled();
  });

  it('before child mode is known a request waits, then is handled as before when it is off', async () => {
    const { rerender, onNeedsUnlock } = setUp({ childMode: 'unknown', locked: true });
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    await act(async () => { listeners.nip55Request[0](request()); });
    expect(onNeedsUnlock).not.toHaveBeenCalled();
    rerender({ childMode: 'off', locked: true });
    await waitFor(() => expect(onNeedsUnlock).toHaveBeenCalledTimes(1));
    rerender({ childMode: 'off', locked: false });
    // The always grant answers it once unlocked, as it would have without the wait.
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
    expect(respond.mock.calls[0][0]).toMatchObject({ status: 'ok' });
  });
});

describe('useNip55Server while the keys are still on their way from the signer', () => {
  beforeEach(() => { for (const k of Object.keys(listeners)) delete listeners[k]; respond.mockClear(); localStorage.clear(); });
  const otherKey = generateSecretKey();
  const other = getPublicKey(otherKey);
  const otherRoute: BunkerRoute = { pubkey: other, backend: new LocalSigningBackend(bytesToHex(otherKey)) };
  type P = { routes: BunkerRoute[]; awaitedPubkeys: string[]; locked?: boolean };
  const setUp = (p: P) => renderHook((q: P) => useNip55Server({ enabled: true, locked: false, activePubkey: pubkey, ...q }), { initialProps: p });

  it('a sign-in waits on the screen, then offers the keys that arrive', async () => {
    const { result, rerender } = setUp({ routes: [], awaitedPubkeys: [pubkey, other] });
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    const pick = request({ type: 'get_public_key', payload: null });
    await act(async () => { listeners.nip55Request[0](pick); });
    expect(respond).not.toHaveBeenCalled();
    expect(result.current.pending).toMatchObject({ method: 'get_public_key', pubkey: null });
    await act(async () => { rerender({ routes: [route, otherRoute], awaitedPubkeys: [] }); });
    await act(async () => { result.current.approveOnce(result.current.pending!.handle, other); });
    expect(respond).toHaveBeenCalledExactlyOnceWith({ id: pick.id, status: 'ok', result: nip19.npubEncode(other) });
  });

  it('a request naming a key still to come survives the first key arriving, and is refused if it never does', async () => {
    const { result, rerender } = setUp({ routes: [], awaitedPubkeys: [pubkey, other], locked: true });
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    const sign = request({ currentUser: other });
    await act(async () => { listeners.nip55Request[0](sign); });
    await act(async () => { rerender({ routes: [route], awaitedPubkeys: [other] }); });
    expect(respond).not.toHaveBeenCalled();
    expect(result.current.pending).toMatchObject({ pubkey: other, named: true });
    await act(async () => { rerender({ routes: [route], awaitedPubkeys: [] }); });
    expect(respond).toHaveBeenCalledExactlyOnceWith({ id: sign.id, status: 'rejected' });
  });

  it('a provider query for a key still to come is sent back as an intent; a stranger key is refused', async () => {
    setUp({ routes: [route], awaitedPubkeys: [other] });
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    const mine = request({ currentUser: other, viaProvider: true });
    const stranger = request({ currentUser: getPublicKey(generateSecretKey()) });
    await act(async () => { listeners.nip55Request[0](mine); listeners.nip55Request[0](stranger); });
    expect(respond.mock.calls.map(c => c[0])).toEqual([{ id: mine.id, status: 'deferred' }, { id: stranger.id, status: 'rejected' }]);
  });

  it('an app denied for good is still refused at once', async () => {
    localStorage.setItem('signet.nip55.grants', JSON.stringify({ 'dev.forgesworn.kithmoot': { pubkey, allowAlways: false, denyAlways: true, grantedAt: 1 } }));
    setUp({ routes: [], awaitedPubkeys: [pubkey] });
    await waitFor(() => expect(listeners.nip55Request?.length).toBe(1));
    const pick = request({ type: 'get_public_key', payload: null });
    await act(async () => { listeners.nip55Request[0](pick); });
    expect(respond).toHaveBeenCalledExactlyOnceWith({ id: pick.id, status: 'rejected' });
  });
});
