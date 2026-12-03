import type { Page, WebSocketRoute } from '@playwright/test';
import { finalizeEvent, getPublicKey, verifyEvent } from 'nostr-tools/pure';
import { decrypt, encrypt, getConversationKey } from 'nostr-tools/nip44';
import { zeroise } from 'signet-protocol';
import { parseVaultPurpose, vaultIdentityFromMnemonic } from 'signet-protocol/experimental';

type SignerRequest = { id: string; method: string; params: string[]; heartwood?: { purpose: string; index: number } };

/** Disposable NIP-46 signer with real encrypted requests and signed responses. */
export class TestBunker {
  private readonly key = new Uint8Array(32).fill(43);
  private readonly naturalPersonKey = new Uint8Array(32).fill(44);
  private readonly personaKey = new Uint8Array(32).fill(45);
  readonly pubkey = getPublicKey(this.key);
  readonly naturalPersonPubkey = getPublicKey(this.naturalPersonKey);
  readonly personaPubkey = getPublicKey(this.personaKey);
  readonly uri = `bunker://${this.pubkey}?relay=${encodeURIComponent('wss://relay.example.com')}&secret=test-only`;
  readonly methods: string[] = [];
  readonly requests: { method: string; recipient: string; purpose?: string }[] = [];
  denyCredentialVault = false;
  private online = true;
  private readonly sockets = new Map<WebSocketRoute, Map<string, Record<string, unknown>[]>>();

  constructor(private readonly familyMnemonic?: string) {}

  setOnline(online: boolean) {
    this.online = online;
    if (!online) {
      for (const socket of this.sockets.keys()) socket.close();
      this.sockets.clear();
    }
  }

  async route(page: Page, relay: RegExp | string = /^wss:\/\//) {
    await page.routeWebSocket(relay, socket => {
      if (!this.online) { socket.close(); return; }
      const subscriptions = new Map<string, Record<string, unknown>[]>();
      this.sockets.set(socket, subscriptions);
      socket.onClose(() => this.sockets.delete(socket));
      socket.onMessage(raw => {
        const message = JSON.parse(String(raw));
        if (message[0] === 'REQ') {
          subscriptions.set(message[1], message.slice(2));
          socket.send(JSON.stringify(['EOSE', message[1]]));
        } else if (message[0] === 'CLOSE') subscriptions.delete(message[1]);
        else if (message[0] === 'EVENT') {
          const event = message[1];
          if (!verifyEvent(event)) return;
          socket.send(JSON.stringify(['OK', event.id, true, '']));
          if (event.kind !== 24133) return;
          const recipient = event.tags.find((tag: string[]) => tag[0] === 'p')?.[1];
          const addressedKey = recipient === this.pubkey ? this.key : this.familyMnemonic && recipient === this.naturalPersonPubkey
            ? this.naturalPersonKey : this.familyMnemonic && recipient === this.personaPubkey ? this.personaKey : null;
          if (!addressedKey) return;
          const conversation = getConversationKey(addressedKey, event.pubkey);
          const request: SignerRequest = JSON.parse(decrypt(event.content, conversation));
          this.methods.push(request.method);
          this.requests.push({ method: request.method, recipient, purpose: request.heartwood?.purpose });
          let result: string | undefined;
          let error: string | undefined;
          try { result = this.answer(request, addressedKey); }
          catch (failure) { error = failure instanceof Error ? failure.message : 'Signer error'; }
          const response = finalizeEvent({ kind: 24133, created_at: Math.floor(Date.now() / 1000),
            tags: [['p', event.pubkey]], content: encrypt(JSON.stringify({ id: request.id, result, error }), conversation) }, addressedKey);
          for (const [peer, filtersById] of this.sockets) {
            for (const [id, filters] of filtersById) {
              // limit:0 suppresses history, never live subscription events.
              if (filters.some(filter => (!Array.isArray(filter.kinds) || filter.kinds.includes(24133))
                && (!Array.isArray(filter.authors) || filter.authors.includes(recipient))
                && (!Array.isArray(filter['#p']) || filter['#p'].includes(event.pubkey)))) {
                peer.send(JSON.stringify(['EVENT', id, response]));
              }
            }
          }
        }
      });
    });
  }

  private answer(request: SignerRequest, addressedKey: Uint8Array): string {
    if (request.heartwood) {
      const { purpose, index } = request.heartwood;
      const dataset = parseVaultPurpose(purpose);
      if (!dataset || !this.familyMnemonic || addressedKey !== this.key) throw new Error('Unsupported vault request');
      if (dataset === 'credentials' && this.denyCredentialVault) throw new Error('User denied');
      const key = vaultIdentityFromMnemonic(this.familyMnemonic, dataset, index);
      try { return this.keyOperation(request, key.privateKey); }
      finally { zeroise(key); }
    }
    if (this.familyMnemonic && request.method === 'heartwood_capabilities') {
      return JSON.stringify({ version: 1, methods: ['connect', 'get_public_key', 'sign_event', 'nip44_encrypt', 'nip44_decrypt', 'heartwood_list_identities'] });
    }
    if (this.familyMnemonic && request.method === 'heartwood_list_identities') {
      return JSON.stringify([
        { purpose: 'nostr:persona:natural-person', index: 0, pubkey: this.naturalPersonPubkey },
        { purpose: 'nostr:persona:persona', index: 0, pubkey: this.personaPubkey },
      ]);
    }
    return this.keyOperation(request, addressedKey);
  }

  private keyOperation({ method, params }: SignerRequest, key: Uint8Array): string {
    switch (method) {
      case 'connect': return 'ack';
      case 'ping': return 'pong';
      case 'get_public_key': return getPublicKey(key);
      case 'sign_event': return JSON.stringify(finalizeEvent(JSON.parse(params[0]), key));
      case 'nip44_encrypt': return encrypt(params[1], getConversationKey(key, params[0]));
      case 'nip44_decrypt': return decrypt(params[1], getConversationKey(key, params[0]));
      default: throw new Error('Unsupported method');
    }
  }
}
