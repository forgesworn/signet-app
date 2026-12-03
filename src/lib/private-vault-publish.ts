import { readVaultSnapshot } from 'signet-protocol/experimental';
import type { NostrEvent } from 'signet-protocol';
import { relayVaultReader, type VaultBackupBackend } from './private-vault';
import type { VaultEventSource } from './protected-credential-vault';
import { publishToRelays } from './sync-relays';
import { loadVaultBackup, confirmVaultBackup } from './private-vault-store';
import { isValidRelayUrl } from './relay-url';

export interface VaultPublishIo {
  publish(event: NostrEvent, relay: string): Promise<boolean>;
  reader(relay: string): VaultEventSource;
}

/** Drain the already-persisted outbox. Failure leaves it intact for retry.
 * A relay ACK is insufficient: at least one individual relay must return the
 * exact checkpoint and all chunks, decryptable with the current vault key.
 */
export async function flushVaultBackup(args: {
  backend: VaultBackupBackend; encryptionKey: string; relays: string[]; now: number; io?: VaultPublishIo; isCurrent?: () => boolean;
  requireEveryRelay?: boolean;
}): Promise<{ state: 'idle' | 'pending' | 'verified'; confirmedRelays: string[] }> {
  const current = () => args.isCurrent?.() ?? true;
  const author = args.backend.activePublicKeyHex;
  const state = await loadVaultBackup(author, args.encryptionKey);
  const pending = state.pending;
  if (!pending) return { state: 'idle', confirmedRelays: state.confirmed?.relays ?? [] };
  const publish = (event: NostrEvent, relay: string) => args.io
    ? args.io.publish(event, relay) : publishToRelays(event, [relay]);
  const expected = { author, purpose: pending.manifest.purpose, rotation: pending.manifest.rotation, publisher: pending.manifest.publisher,
    minSequence: Math.max(state.confirmed?.sequence ?? 0, pending.manifest.sequence), now: args.now };
  // Validate the encrypted stored candidate before sending anything, including
  // corruption introduced by an interrupted or incompatible local migration.
  const localReader = relayVaultReader([], args.backend, {
    checkpoints: async () => [pending.checkpoint],
    chunk: async id => pending.chunks.find(c => c.id === id) ?? null,
  });
  const local = await readVaultSnapshot(localReader, expected);
  if (local.state !== 'ready' || local.checkpoint.revision !== pending.manifest.revision) {
    return { state: 'pending', confirmedRelays: [] };
  }
  const confirmedRelays: string[] = [];
  const relays = [...new Set(args.relays.filter(isValidRelayUrl))].slice(0, 8);
  for (const relay of relays) {
    try {
      const reader = relayVaultReader([relay], args.backend, args.io?.reader(relay));
      const verified = async () => {
        const restored = await readVaultSnapshot(reader, expected);
        return restored.state === 'ready' && restored.event.id === pending.checkpoint.id
          && restored.checkpoint.revision === pending.manifest.revision;
      };
      if (args.requireEveryRelay && await verified()) {
        confirmedRelays.push(relay);
        continue;
      }
      let complete = true;
      for (const chunk of pending.chunks) {
        if (!current()) return { state: 'pending', confirmedRelays: [] };
        if (!await publish(chunk, relay) && !(args.requireEveryRelay && await reader.chunk(chunk.id))) {
          complete = false;
          break;
        }
      }
      if (!current()) return { state: 'pending', confirmedRelays: [] };
      if (!complete) continue;
      const acknowledged = await publish(pending.checkpoint, relay);
      if ((acknowledged || args.requireEveryRelay) && await verified()) confirmedRelays.push(relay);
    } catch { /* Durable outbox remains; another relay may succeed. */ }
  }
  if (!current()) return { state: 'pending', confirmedRelays: [] };
  if (!confirmedRelays.length || (args.requireEveryRelay && confirmedRelays.length !== relays.length)) {
    return { state: 'pending', confirmedRelays };
  }
  await confirmVaultBackup(author, args.encryptionKey, pending.checkpoint.id, args.now, confirmedRelays);
  return { state: 'verified', confirmedRelays };
}
