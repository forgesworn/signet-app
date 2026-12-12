/**
 * The relay connection for a child's asks and the guardian's answers.
 *
 * A phone that was asleep can keep a socket that still reads "connected" but
 * is dead: nothing arrives on it, and a send is only known to have failed ten
 * seconds later. Here a person is waiting at one end and may not know it at
 * the other, so a send always opens its own socket, and a subscription is
 * checked (every minute, and when the app comes back) and reopened when the
 * relay no longer answers. Kept apart from the shared pool in
 * `relay-service.ts`, whose sockets carry sync and backups.
 */
import { RelayClient, type NostrEvent, type NostrFilter } from 'signet-protocol';
import { isAppInForeground, subscribeAppForeground } from './app-foreground';
import { anyRelayAccepted, relayTimeout } from './relay-operations';
import { publishEvent, subscribeEvents } from './relay-service';
import { isValidRelayUrl } from './relay-url';

const CONNECT_TIMEOUT_MS = 10_000;
const ANSWER_TIMEOUT_MS = 10_000;
const CHECK_EVERY_MS = 60_000;
const RETRY_MIN_MS = 1_000;
const RETRY_MAX_MS = 30_000;

/** Send once, each relay on a socket of its own. `ok` when any relay took it. */
export async function publishAsk(event: NostrEvent, relays: string[]): Promise<{ ok: boolean; message: string }> {
  const urls = [...new Set(relays.filter(u => isValidRelayUrl(u)))];
  // No relay of its own (an old pairing record): the shared set, as before.
  if (urls.length === 0) return publishEvent(event);
  const ok = await anyRelayAccepted(urls.map(async (url) => {
    const client = new RelayClient(url, { autoReconnect: false });
    try {
      await relayTimeout(client.connect(), CONNECT_TIMEOUT_MS);
      return (await relayTimeout(client.publish(event), ANSWER_TIMEOUT_MS)).ok;
    } finally { try { client.disconnect(); } catch { /* already closed */ } }
  }));
  return { ok, message: ok ? '' : 'No relay accepted the event' };
}

interface Sub { filters: NostrFilter[]; onEvent: (ev: NostrEvent) => void; since: number; live?: string }

/** One relay, shared by every subscription on it. */
class Link {
  readonly subs = new Set<Sub>();
  private client: RelayClient | null = null;
  private connected = false;
  private checking = false;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private delay = RETRY_MIN_MS;

  constructor(private readonly url: string) { this.open(); }

  add(sub: Sub): void { this.subs.add(sub); if (this.connected) this.issue(sub); }

  remove(sub: Sub): void {
    this.subs.delete(sub);
    if (this.connected && sub.live) { try { this.client?.closeSubscription(sub.live); } catch { /* already closed */ } }
  }

  /** Ask the relay for something small; one that does not answer is replaced. */
  check(): void {
    if (this.retry !== undefined) { this.open(); return; }
    const client = this.client;
    const first = this.subs.values().next().value;
    if (!client || !this.connected || this.checking || !first) return;
    this.checking = true;
    let probe = '';
    const finish = (alive: boolean) => {
      clearTimeout(timer);
      if (this.client !== client) return;
      this.checking = false;
      if (alive) { try { client.closeSubscription(probe); } catch { /* already closed */ } } else this.open();
    };
    const timer = setTimeout(() => finish(false), ANSWER_TIMEOUT_MS);
    try { probe = client.subscribe([{ ...this.filtersNow(first)[0], limit: 1 }], () => {}, () => finish(true)); }
    catch { finish(false); }
  }

  close(): void { this.drop(); this.subs.clear(); }

  private open(): void {
    this.drop();
    const client = new RelayClient(this.url, { autoReconnect: false });
    this.client = client;
    const lost = () => { if (this.client === client) this.later(); };
    client.onStateChanged((state) => { if (state === 'disconnected' || state === 'error') lost(); });
    relayTimeout(client.connect(), CONNECT_TIMEOUT_MS).then(() => {
      if (this.client !== client) return;
      this.connected = true;
      this.delay = RETRY_MIN_MS;
      for (const sub of this.subs) this.issue(sub);
    }, lost);
  }

  private later(): void {
    this.drop();
    this.retry = setTimeout(() => this.open(), this.delay);
    this.delay = Math.min(this.delay * 2, RETRY_MAX_MS);
  }

  private drop(): void {
    clearTimeout(this.retry);
    this.retry = undefined;
    const old = this.client;
    this.client = null; // first: its own "disconnected" must not be taken for a loss
    this.connected = false;
    this.checking = false;
    try { old?.disconnect(); } catch { /* already closed */ }
  }

  /** `since` keeps its distance from now, so a later reopen does not fetch hours of old asks. */
  private filtersNow(sub: Sub): NostrFilter[] {
    const passed = Math.max(0, Math.floor(Date.now() / 1000) - sub.since);
    return sub.filters.map(f => (typeof f.since === 'number' ? { ...f, since: f.since + passed } : f));
  }

  private issue(sub: Sub): void {
    try { sub.live = this.client!.subscribe(this.filtersNow(sub), ev => { if (this.subs.has(sub)) sub.onEvent(ev); }); }
    catch { this.later(); }
  }
}

const links = new Map<string, Link>();
let stopWatching: (() => void) | null = null;

function checkAll(): void { for (const link of [...links.values()]) link.check(); }

function watch(): void {
  if (stopWatching) return;
  const timer = setInterval(checkAll, CHECK_EVERY_MS);
  const offForeground = subscribeAppForeground(() => { if (isAppInForeground()) checkAll(); });
  if (typeof document !== 'undefined') document.addEventListener('resume', checkAll);
  if (typeof window !== 'undefined') window.addEventListener('online', checkAll);
  stopWatching = () => {
    clearInterval(timer);
    offForeground();
    if (typeof document !== 'undefined') document.removeEventListener('resume', checkAll);
    if (typeof window !== 'undefined') window.removeEventListener('online', checkAll);
    stopWatching = null;
  };
}

/**
 * Stay subscribed on every relay in `relays` until the returned function is
 * called. After a reopen a relay sends stored events again, so the caller must
 * ignore what it has already seen.
 */
export function subscribeAsks(filters: NostrFilter[], relays: string[], onEvent: (ev: NostrEvent) => void): () => void {
  const opened: Array<[Link, Sub, string]> = [];
  const urls = new Set(relays.filter(u => isValidRelayUrl(u)));
  if (urls.size === 0) return subscribeEvents(filters, [], onEvent);
  for (const url of urls) {
    const sub: Sub = { filters, onEvent, since: Math.floor(Date.now() / 1000) };
    let link = links.get(url);
    if (!link) { link = new Link(url); links.set(url, link); }
    link.add(sub);
    opened.push([link, sub, url]);
  }
  watch();
  return () => {
    for (const [link, sub, url] of opened.splice(0)) {
      link.remove(sub);
      if (link.subs.size === 0) { link.close(); if (links.get(url) === link) links.delete(url); }
    }
    if (links.size === 0) stopWatching?.();
  };
}
