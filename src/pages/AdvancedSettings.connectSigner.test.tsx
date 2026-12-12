// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { SignetIdentity } from '../types';
import { AdvancedSettings } from './AdvancedSettings';

vi.mock('../lib/relay-health', () => ({ checkRelayHealth: vi.fn(async () => ({ status: 'reachable', latencyMs: 1, checkedAt: 0, detail: '' })) }));
afterEach(cleanup);

const K = 'k';
const identity = {
  id: 'a', mnemonic: 'some words', backedUp: true, naturalPersonActive: true,
  naturalPerson: { publicKey: 'a', privateKey: K, displayName: 'Alex' },
  persona: { publicKey: 'b', privateKey: K, displayName: 'Shade' },
  extraPersonas: [
    { publicKey: 'c', privateKey: K, displayName: 'Derived', derivationName: 'persona-2' },
    { publicKey: 'd', privateKey: K, displayName: 'Brought', derivationName: '', imported: true },
  ],
} as unknown as SignetIdentity;
const URI = `bunker://${'f'.repeat(64)}?relay=wss://relay.example.com`;

function mount(over: Partial<SignetIdentity> = {}, onConnectSigner = vi.fn(async (_uri: string) => {})) {
  render(<AdvancedSettings identity={{ ...identity, ...over }} preferences={{ id: 'current', theme: 'dark' }} relays={[]}
    onSetRelays={() => {}} onNavigateBridge={() => {}} onSetDefaultBlossomUrl={async () => {}} onSetBlossomConsent={async () => {}}
    signingMode="local" onConnectSigner={onConnectSigner} />);
  return onConnectSigner;
}
const button = (name: string) => screen.getByRole('button', { name });

describe.each([
  ['Pair my phone', () => {}, 'Pair', 'Clear and pair'],
  ['Connect signer', () => fireEvent.click(button('Connect signer')), 'Connect', 'Clear and connect'],
])('%s', (which, open, first, confirm) => {
  const start = () => {
    open();
    const inputs = screen.getAllByPlaceholderText('bunker://...');
    fireEvent.change(which === 'Pair my phone' ? inputs[0] : inputs[inputs.length - 1], { target: { value: URI } });
    fireEvent.click(button(first));
  };

  it('names what is cleared and what stays, and waits for the tick', async () => {
    const connect = mount();
    start();
    expect(connect).not.toHaveBeenCalled();
    const items = screen.getAllByRole('listitem').map(li => li.textContent);
    expect(items).toEqual(expect.arrayContaining(['Your recovery words', 'The key for "Alex"', 'The key for "Shade"', 'The key for "Derived"', '"Brought" (imported account)']));
    expect(items).not.toContain('The key for "Brought"');
    expect(button(confirm)).toHaveProperty('disabled', true);
    fireEvent.click(button(confirm));
    expect(connect).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText('I have my recovery words written down'));
    fireEvent.click(button(confirm));
    await waitFor(() => expect(connect).toHaveBeenCalledWith(URI));
  });

  it('asks again after a failed try, and says why it failed', async () => {
    const connect = mount({}, vi.fn(async () => { throw new Error('no answer'); }));
    start();
    fireEvent.click(screen.getByLabelText('I have my recovery words written down'));
    fireEvent.click(button(confirm));
    await screen.findByText('no answer');
    fireEvent.click(button(first));
    expect(button(confirm)).toHaveProperty('disabled', true);
    expect(connect).toHaveBeenCalledTimes(1);
  });
});

it('speaks of a saved key, not words, for an identity that was an imported key', () => {
  mount({ mnemonic: '', naturalPersonActive: false });
  fireEvent.change(screen.getByPlaceholderText('bunker://...'), { target: { value: URI } });
  fireEvent.click(button('Pair'));
  expect(screen.getByLabelText('I have my key saved somewhere else')).toBeDefined();
  expect(screen.queryByText('Your recovery words')).toBeNull();
});

it('App strips the stored record by the shared rule, so an imported key is never blanked', () => {
  const app = readFileSync(join(import.meta.dirname, '..', 'App.tsx'), 'utf8');
  const handler = app.slice(app.indexOf('const handleConnectSigner = '), app.indexOf('// --- Migration wizard'));
  expect(handler).toContain('const stored = await loadIdentityDecrypted(identity.id, encryptionKey);');
  expect(handler).toContain('await saveIdentityEncrypted(stripIdentityForSigner(stored), encryptionKey);');
  expect(handler).not.toContain("privateKey: ''");
});
