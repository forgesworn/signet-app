// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { generateSecretKey, getPublicKey } from 'nostr-tools/pure';

vi.mock('../components/QRCode', () => ({ QRCode: ({ data }: { data: string }) => <div data-testid="qr" data-uri={data} /> }));

import { PairDependantApp } from './PairDependantApp';
import { PAIRING_WINDOW_HANDOVER_MS, pairingWindowOpen, subscribePairingWindows } from '../lib/pairing-windows';
import type { DependantIdentity, TrustedAppEndpoint, TrustedAppPairing } from '../types';

const RELAY = 'wss://relay.example';
const FALLBACK = 'wss://fallback.example';

afterEach(() => { cleanup(); });

function renderPage() {
  const endpoint: TrustedAppEndpoint = { publicKey: getPublicKey(generateSecretKey()), privateKey: '1'.repeat(64), createdAt: 1, pairings: [] };
  const pairings: TrustedAppPairing[] = [];
  const page = render(
    <PairDependantApp
      dependant={{ id: 'd'.repeat(64), displayName: 'Alice' } as DependantIdentity}
      relayUrl={RELAY}
      fallbackRelayUrls={[FALLBACK]}
      bunkerServerEnabled
      ensureAppBunkerEndpoint={async () => endpoint}
      setAppBunkerPairingSecret={async () => {}}
      listAppBunkerPairings={async () => [...pairings]}
      removeAppBunkerPairing={async () => {}}
      requestAuth={async () => 'unlocked'}
      onBack={() => {}}
    />,
  );
  return { page, endpoint, pairings };
}

describe('PairDependantApp pairing window', () => {
  it('lets the endpoint key sign in on the relays its code names only while the code is on screen', async () => {
    const { page, endpoint } = renderPage();
    await screen.findByTestId('qr');
    // The window opens in an effect after the code renders
    await waitFor(() => expect(pairingWindowOpen(endpoint.publicKey, RELAY)).toBe(true));
    expect(pairingWindowOpen(endpoint.publicKey, FALLBACK)).toBe(true);
    expect(pairingWindowOpen(endpoint.publicKey, 'wss://elsewhere.example')).toBe(false);
    page.unmount();
    expect(pairingWindowOpen(endpoint.publicKey, RELAY)).toBe(false);
  });

  it('closes the window once the code is used', async () => {
    const { endpoint, pairings } = renderPage();
    await screen.findByTestId('qr');
    await waitFor(() => expect(pairingWindowOpen(endpoint.publicKey, RELAY)).toBe(true));
    pairings.push({ clientPubkey: 'ab'.repeat(32), label: 'App', pairedAt: 1, relayUrls: [RELAY] });
    await waitFor(() => expect(screen.getByText('Paired')).toBeTruthy(), { timeout: 4000 });
    expect(pairingWindowOpen(endpoint.publicKey, RELAY)).toBe(false);
  });

  it('stops signing in a handover after its code runs out when the next code is never saved', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    try {
      const endpoint: TrustedAppEndpoint = { publicKey: getPublicKey(generateSecretKey()), privateKey: '1'.repeat(64), createdAt: 1, pairings: [] };
      let saves = 0;
      render(
        <PairDependantApp
          dependant={{ id: 'e'.repeat(64), displayName: 'Alice' } as DependantIdentity}
          relayUrl={RELAY}
          bunkerServerEnabled
          ensureAppBunkerEndpoint={async () => endpoint}
          setAppBunkerPairingSecret={() => { saves += 1; return saves === 1 ? Promise.resolve() : new Promise<void>(() => {}); }}
          listAppBunkerPairings={async () => []}
          removeAppBunkerPairing={async () => {}}
          requestAuth={async () => 'unlocked'}
          onBack={() => {}}
        />,
      );
      await screen.findByTestId('qr');
      // The window opens in an effect after the code renders: listen only once it is open
      await waitFor(() => expect(pairingWindowOpen(endpoint.publicKey, RELAY)).toBe(true));
      const seenClosed: boolean[] = [];
      const stop = subscribePairingWindows(() => { seenClosed.push(!pairingWindowOpen(endpoint.publicKey, RELAY)); });
      // Past the code's five minutes the next save is still waiting: the window holds
      await act(async () => { await vi.advanceTimersByTimeAsync(5 * 60 * 1000 + 2000); });
      expect(saves).toBe(2);
      expect(pairingWindowOpen(endpoint.publicKey, RELAY)).toBe(true);
      // Then it ends: an unattended page signs in for no longer than one code and the handover
      await act(async () => { await vi.advanceTimersByTimeAsync(PAIRING_WINDOW_HANDOVER_MS); });
      expect(pairingWindowOpen(endpoint.publicKey, RELAY)).toBe(false);
      expect(seenClosed).toEqual([true]);
      stop();
    } finally {
      vi.useRealTimers();
    }
  });
});
