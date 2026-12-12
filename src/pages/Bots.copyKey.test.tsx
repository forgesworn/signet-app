// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SignetIdentity } from '../types';
import { Bots } from './Bots';

const ROOT = 'a'.repeat(64), OWNER = 'c'.repeat(64);
vi.mock('../lib/bot-registry', async importOriginal => ({
  ...await importOriginal<typeof import('../lib/bot-registry')>(),
  loadBotRegistry: async () => ({ v: 1, ownerRoot: 'a'.repeat(64), allocated: [], showNew: true, preferenceUpdatedAt: 0,
    bots: [{ publicKey: 'b'.repeat(64), ownerPersona: 'c'.repeat(64), label: 'Helper', source: 'generated', privateKey: 'd'.repeat(64), hidden: false, createdAt: 1, updatedAt: 1 }] }),
}));

const writeText = vi.fn(async (_text: string) => {});
beforeEach(() => {
  vi.useFakeTimers();
  writeText.mockClear();
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

async function mountAndCopy(onExport: () => Promise<void>) {
  await act(async () => {
    render(<Bots root={ROOT} encryptionKey="k" personas={[{ publicKey: OWNER, displayName: 'Shade' }]} version={0} deviceId="d"
      identity={{} as SignetIdentity} relayUrl="wss://relay.example.com" onCreate={async () => {}} onExport={onExport}
      onOwnership={async () => {}} onChanged={() => {}} />);
  });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy bot recovery key' })); });
}

describe('Copy bot recovery key', () => {
  it('clears the clipboard after 60 seconds, and says it will', async () => {
    await mountAndCopy(async () => {});
    expect(screen.getByRole('status').textContent).toContain('60 seconds');
    act(() => { vi.advanceTimersByTime(59_000); });
    expect(writeText).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1_000); });
    expect(writeText).toHaveBeenCalledWith('');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('still clears after the page is left', async () => {
    await mountAndCopy(async () => {});
    cleanup();
    vi.advanceTimersByTime(60_000);
    expect(writeText).toHaveBeenCalledWith('');
  });

  it('leaves the clipboard alone when nothing was copied', async () => {
    await mountAndCopy(async () => { throw new Error('Unlock to copy the bot recovery key.'); });
    expect(screen.getByRole('alert').textContent).toContain('Unlock');
    vi.advanceTimersByTime(60_000);
    expect(writeText).not.toHaveBeenCalled();
  });
});
