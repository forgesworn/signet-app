import { describe, expect, it } from 'vitest';
import { MAX_PAIRING_RELAYS, pairingUsesRelay, withPairingRelay } from './pairing-relays';

const RELAY = 'wss://signer-relay.example/-/relay';

describe('pairingUsesRelay', () => {
  it('matches the same relay with or without a trailing slash, and in any case of scheme or host', () => {
    expect(pairingUsesRelay([RELAY], RELAY)).toBe(true);
    expect(pairingUsesRelay([`${RELAY}/`], RELAY)).toBe(true);
    expect(pairingUsesRelay([RELAY], `${RELAY}/`)).toBe(true);
    expect(pairingUsesRelay(['WSS://Signer-Relay.Example/-/relay'], RELAY)).toBe(true);
    expect(pairingUsesRelay(['wss://relay.example/'], 'wss://relay.example')).toBe(true);
  });

  it('matches nothing for another relay, no list, or entries that are not relay URLs', () => {
    expect(pairingUsesRelay(['wss://other-relay.example'], RELAY)).toBe(false);
    expect(pairingUsesRelay(['wss://signer-relay.example/-/other'], RELAY)).toBe(false);
    expect(pairingUsesRelay(undefined, RELAY)).toBe(false);
    expect(pairingUsesRelay([], RELAY)).toBe(false);
    expect(pairingUsesRelay('wss://signer-relay.example/-/relay', RELAY)).toBe(false);
    expect(pairingUsesRelay([42, null, 'https://signer-relay.example/-/relay', 'ws://signer-relay.example/-/relay'], RELAY)).toBe(false);
    expect(pairingUsesRelay([RELAY], 'not a relay')).toBe(false);
  });
});

describe('withPairingRelay', () => {
  it('records a relay as given, once, as the newest entry', () => {
    expect(withPairingRelay(undefined, ` ${RELAY} `)).toEqual([RELAY]);
    expect(withPairingRelay([RELAY], `${RELAY}/`)).toEqual([`${RELAY}/`]);
    expect(withPairingRelay([RELAY, 'wss://b.example'], RELAY)).toEqual(['wss://b.example', RELAY]);
  });

  it('drops entries that are not relay URLs and duplicates, and adds nothing for a bad URL', () => {
    expect(withPairingRelay(['nonsense', RELAY, `${RELAY}/`, 7], 'wss://b.example')).toEqual([RELAY, 'wss://b.example']);
    expect(withPairingRelay([RELAY], 'https://b.example')).toEqual([RELAY]);
  });

  it('keeps at most MAX_PAIRING_RELAYS, dropping the oldest', () => {
    let list: string[] = [];
    for (let i = 0; i < MAX_PAIRING_RELAYS + 3; i++) list = withPairingRelay(list, `wss://r${i}.example`);
    expect(list).toHaveLength(MAX_PAIRING_RELAYS);
    expect(list[0]).toBe('wss://r3.example');
    expect(list.at(-1)).toBe(`wss://r${MAX_PAIRING_RELAYS + 2}.example`);
  });
});
