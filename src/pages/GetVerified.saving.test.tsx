// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ save: vi.fn(), publish: vi.fn(), code: '' }));
vi.mock('../hooks/usePublishCredential', () => ({ usePublishCredential: () => ({ publish: mocks.publish, publishing: false, published: true, error: null }) }));
vi.mock('../lib/db', () => ({ saveCredential: mocks.save }));
vi.mock('../hooks/useCamera', () => ({ useCamera: () => ({ hasPermission: true, error: null, requestPermission: vi.fn() }) }));
vi.mock('../components/QRScanner', () => ({
  QRScanner: ({ onScan }: { onScan: (data: string) => void }) => <button onClick={() => onScan(mocks.code)}>scan now</button>,
}));

import { GetVerified } from './GetVerified';

async function scanVerifier() {
  render(<GetVerified identity={{ mnemonic: '', backedUp: true }} onMarkBackedUp={vi.fn()} encryptionKey="key" />);
  fireEvent.click(screen.getByRole('button', { name: 'Enter my details' }));
  fireEvent.click(screen.getByRole('button', { name: "Scan verifier's QR" }));
  mocks.code = JSON.stringify({ type: 'signet-verifier-v1', pubkey: 'a'.repeat(64) });
  fireEvent.click(await screen.findByText('scan now'));
}
async function receive(payload: object) {
  await scanVerifier();
  fireEvent.click(screen.getByRole('button', { name: 'Receive credentials' }));
  fireEvent.click(screen.getByRole('button', { name: 'Scan credential QR' }));
  mocks.code = JSON.stringify({ type: 'signet-credentials-v1', ...payload });
  fireEvent.click(screen.getByText('scan now'));
}
const stored = (id: string) => ({ id: id.repeat(64), verifierPubkey: 'a'.repeat(64), event: '{}' });

beforeEach(() => { cleanup(); vi.clearAllMocks(); });

describe('GetVerified claims only what happened', () => {
  it('does not say details were sent after reading the verifier code', async () => {
    await scanVerifier();
    expect(screen.getByText(/has not sent them anything/)).toBeTruthy();
    expect(screen.queryByText(/have been sent|will send/)).toBeNull();
  });

  it('says nothing was saved when the code held no credential it could store', async () => {
    await receive({ naturalPerson: { id: 'b'.repeat(64), pubkey: 'a'.repeat(64) }, persona: { id: 'c'.repeat(64), pubkey: 'a'.repeat(64) } });
    await screen.findByText(/couldn't save your verification/);
    expect(mocks.save).not.toHaveBeenCalled();
    expect(screen.queryByText(/credentials have been saved/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Scan credential QR' })).toBeTruthy();
  });

  it('does not call it saved when only one of two was', async () => {
    await receive({ naturalPerson: stored('b'), persona: { id: 'c'.repeat(64) } });
    await screen.findByText(/Only part of your verification was saved/);
    expect(screen.queryByText(/credentials have been saved/)).toBeNull();
  });

  it('says so when everything was saved', async () => {
    await receive({ naturalPerson: stored('b'), persona: stored('c') });
    await screen.findByText('Verified! Your credentials have been saved.');
    expect(mocks.save).toHaveBeenCalledTimes(2);
  });
});

describe('GetVerified publishing', () => {
  async function publishTwo(second: boolean) {
    mocks.publish.mockResolvedValueOnce(true).mockResolvedValueOnce(second);
    let inject!: (events: string[]) => void;
    render(<GetVerified identity={{ mnemonic: '', backedUp: true }} onMarkBackedUp={vi.fn()} encryptionKey="key"
      relayUrl="wss://relay.example" onRegisterSavedInjector={fn => { inject = fn; }} />);
    act(() => inject(['{"n":1}', '{"n":2}']));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Publish to Nostr relay' })); });
    expect(mocks.publish).toHaveBeenCalledTimes(2);
  }

  it('is "Published" only when every credential was accepted', async () => {
    await publishTwo(false);
    expect(screen.queryByText('Published')).toBeNull();
    cleanup();
    mocks.publish.mockReset();
    await publishTwo(true);
    expect(screen.getByText('Published')).toBeTruthy();
  });
});
