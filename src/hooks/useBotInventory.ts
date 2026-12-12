import { useEffect, useState } from 'react';
import { botRegistrySnapshot, loadBotRegistry, type BotRecord } from '../lib/bot-registry';
/** `holdsKey`: a separate key is stored on this phone. Worked out here, never in the synced snapshot. */
export type BotMetadata = Omit<BotRecord, 'privateKey'> & { holdsKey?: boolean };
const EMPTY_BOTS: BotMetadata[] = [];
/** Carousel inventory never holds standalone private keys; stale loads cannot
 * expose a previous account's labels after a lock or account switch. */
export function useBotInventory(root: string | null, encryptionKey: string | null, version: number): BotMetadata[] {
  const [loaded, setLoaded] = useState<{ root: string; key: string; bots: BotMetadata[] }>();
  useEffect(() => {
    let current = true;
    if (!root || !encryptionKey) { setLoaded(undefined); return; }
    void loadBotRegistry(root, encryptionKey).then(registry => {
      const held = new Set(registry.bots.filter(b => b.privateKey).map(b => b.publicKey));
      if (current) setLoaded({ root, key: encryptionKey, bots: botRegistrySnapshot(registry).bots.map(b => ({ ...b, holdsKey: held.has(b.publicKey) })).sort((a, b) => a.createdAt - b.createdAt || a.publicKey.localeCompare(b.publicKey)) });
    }).catch(() => { if (current) setLoaded(undefined); });
    return () => { current = false; };
  }, [root, encryptionKey, version]);
  return loaded && loaded.root === root && loaded.key === encryptionKey ? loaded.bots : EMPTY_BOTS;
}
