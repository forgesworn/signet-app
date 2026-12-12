import { describe, it, expect, beforeEach, vi } from 'vitest';

type Handlers = { blocked(): void; blocking(): void; terminated(): void };
const openDB = vi.hoisted(() => vi.fn());
vi.mock('idb', async importOriginal => ({ ...await importOriginal<typeof import('idb')>(), openDB }));

/** Fresh modules each time: the connection is remembered for the page's life. */
async function load() {
  vi.resetModules();
  return { db: await import('./db'), storage: await import('./storage-state') };
}
const handlers = () => openDB.mock.calls.at(-1)![2] as Handlers;

describe('opening storage', () => {
  beforeEach(() => { openDB.mockReset(); });

  it('tries again after an open that failed', async () => {
    const { db } = await load();
    const connection = { close: vi.fn() };
    openDB.mockRejectedValueOnce(new Error('no storage')).mockResolvedValueOnce(connection);
    await expect(db.getDb()).rejects.toThrow('no storage');
    await expect(db.getDb()).resolves.toBe(connection);
  });

  it('says it is waiting for another tab, until the open goes through', async () => {
    const { db, storage } = await load();
    let opened!: (v: unknown) => void;
    openDB.mockReturnValue(new Promise(r => { opened = r; }));
    const pending = db.getDb();
    handlers().blocked();
    expect(storage.getStorageState()).toBe('blocked');
    opened({ close: vi.fn() });
    await pending;
    expect(storage.getStorageState()).toBe('ok');
  });

  it('lets go when another tab needs a newer layout, and asks for a reload', async () => {
    const { db, storage } = await load();
    const close = vi.fn();
    openDB.mockResolvedValue({ close });
    await db.getDb();
    handlers().blocking();
    await Promise.resolve();
    expect(close).toHaveBeenCalled();
    expect(storage.getStorageState()).toBe('outdated');
  });

  it('opens a new connection after the browser dropped the old one', async () => {
    const { db } = await load();
    openDB.mockResolvedValueOnce({ n: 1 }).mockResolvedValueOnce({ n: 2 });
    await db.getDb();
    handlers().terminated();
    await expect(db.getDb()).resolves.toEqual({ n: 2 });
  });
});
