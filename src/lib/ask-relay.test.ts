import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { NostrEvent, NostrFilter } from 'signet-protocol';

type Plan = { connect?: 'fail' | 'hang'; answers?: boolean; accepts?: boolean };
const relay = vi.hoisted(() => ({ clients: [] as FakeClient[], plan: (_n: number): Plan => ({}) }));
interface FakeClient { subs: Map<string, { filters: NostrFilter[]; cb: (e: NostrEvent) => void }>; closed: boolean; drop(): void; published: string[] }

vi.mock('signet-protocol', async () => {
  const actual = await vi.importActual<typeof import('signet-protocol')>('signet-protocol');
  let n = 0;
  return { ...actual, RelayClient: class {
    subs = new Map(); closed = false; published: string[] = []; plan: Plan; on: (s: string) => void = () => {}; i = 0;
    constructor(public url: string) { this.plan = relay.plan(n++); relay.clients.push(this as never); }
    onStateChanged(cb: (s: string) => void) { this.on = cb; }
    connect() { return this.plan.connect === 'fail' ? Promise.reject(new Error('no')) : this.plan.connect === 'hang' ? new Promise(() => {}) : Promise.resolve(); }
    subscribe(filters: NostrFilter[], cb: (e: NostrEvent) => void, eose?: () => void) {
      const id = `s${++this.i}`; this.subs.set(id, { filters, cb });
      if (this.plan.answers !== false && eose) queueMicrotask(eose);
      return id;
    }
    closeSubscription(id: string) { this.subs.delete(id); }
    publish(e: NostrEvent) { this.published.push(e.id); return Promise.resolve({ ok: this.plan.accepts !== false, message: '' }); }
    disconnect() { this.closed = true; this.on('disconnected'); }
    drop() { this.on('disconnected'); }
  } };
});

const pool = vi.hoisted(() => ({ publishEvent: vi.fn(async () => ({ ok: true, message: '' })), subscribeEvents: vi.fn(() => () => {}) }));
vi.mock('./relay-service', () => pool);

import { publishAsk, subscribeAsks } from './ask-relay';

const URL_A = 'wss://a.example.com';
const ev = (id: string) => ({ id, kind: 30078 }) as NostrEvent;
const open = () => relay.clients.filter(c => !c.closed);
const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_800_000_000_000); relay.clients.length = 0; });
afterEach(() => { expect(open()).toHaveLength(0); vi.useRealTimers(); });
/** Plans by the order clients are made within one test. */
function plans(...list: Plan[]) { let i = 0; relay.plan = () => list[Math.min(i++, list.length - 1)] ?? {}; }

describe('subscribeAsks', () => {
  it('delivers events, shares one socket per relay and closes it with the last subscriber', async () => {
    plans({});
    const a = vi.fn(), b = vi.fn();
    const offA = subscribeAsks([{ kinds: [30078] }], [URL_A, URL_A, 'not a url'], a);
    const offB = subscribeAsks([{ kinds: [1] }], [URL_A], b);
    await settle();
    expect(relay.clients).toHaveLength(1);
    [...relay.clients[0].subs.values()][0].cb(ev('1'));
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).not.toHaveBeenCalled();
    offA();
    expect(open()).toHaveLength(1);
    offB();
  });

  it('a relay that could not be reached at first, or drops later, is tried again', async () => {
    plans({ connect: 'fail' }, {});
    const on = vi.fn();
    const off = subscribeAsks([{ kinds: [30078], since: 100 }], [URL_A], on);
    await settle();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(open()).toHaveLength(1);
    open()[0].drop();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(open()).toHaveLength(1);
    const [sub] = [...open()[0].subs.values()];
    expect(sub.filters[0].since).toBe(102); // moved on with the clock
    sub.cb(ev('1'));
    expect(on).toHaveBeenCalledTimes(1);
    off();
  });

  it('a socket that reads connected but no longer answers is replaced', async () => {
    plans({ answers: false }, {});
    const off = subscribeAsks([{ kinds: [30078] }], [URL_A], vi.fn());
    await settle();
    await vi.advanceTimersByTimeAsync(60_000 + 10_000);
    expect(relay.clients).toHaveLength(2);
    expect(relay.clients[0].closed).toBe(true);
    expect(open()[0].subs.size).toBe(1);
    // The new one answers, so it stays.
    await vi.advanceTimersByTimeAsync(180_000);
    expect(relay.clients).toHaveLength(2);
    expect(open()[0].subs.size).toBe(1);
    off();
  });

  it('closing while still connecting leaves nothing behind', async () => {
    plans({ connect: 'hang' });
    const off = subscribeAsks([{ kinds: [30078] }], [URL_A], vi.fn());
    off();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(relay.clients).toHaveLength(1);
  });
});

describe('publishAsk', () => {
  it('uses a new socket each time and closes it', async () => {
    plans({});
    expect((await publishAsk(ev('1'), [URL_A])).ok).toBe(true);
    expect((await publishAsk(ev('1'), [URL_A])).ok).toBe(true);
    expect(relay.clients.map(c => c.published)).toEqual([['1'], ['1']]);
  });

  it('is not ok when refused or unreachable', async () => {
    plans({ accepts: false }, { connect: 'fail' });
    expect((await publishAsk(ev('1'), [URL_A])).ok).toBe(false);
    expect((await publishAsk(ev('1'), [URL_A])).ok).toBe(false);
  });

  it('with no relay of its own, both use the shared set', async () => {
    await publishAsk(ev('1'), []);
    subscribeAsks([{ kinds: [1] }], [], vi.fn())();
    expect(pool.publishEvent).toHaveBeenCalledTimes(1);
    expect(pool.subscribeEvents).toHaveBeenCalledTimes(1);
    expect(relay.clients).toHaveLength(0);
  });
});
