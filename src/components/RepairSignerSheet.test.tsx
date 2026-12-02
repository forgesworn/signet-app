// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./QRScanner', () => ({
  QRScanner: ({ onScan }: { onScan: (data: string) => void }) => (
    <button onClick={() => onScan('  bunker://scanned  ')}>fake-scan</button>
  ),
}));

import { RepairSignerSheet } from './RepairSignerSheet';
import { RepairCodeError } from '../lib/signer-repair';

afterEach(cleanup);

function setup(onRepair = vi.fn().mockResolvedValue(undefined), device: 'heartwood' | 'signer' = 'heartwood') {
  const onClose = vi.fn();
  render(<RepairSignerSheet open onClose={onClose} onRepair={onRepair} device={device} />);
  return { onClose, onRepair };
}

describe('RepairSignerSheet', () => {
  it('renders nothing when closed', () => {
    render(<RepairSignerSheet open={false} onClose={vi.fn()} onRepair={vi.fn()} device="heartwood" />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps Pair again disabled until there is text', () => {
    setup();
    const btn = screen.getByRole('button', { name: 'Pair again' }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText('bunker://...'), { target: { value: '   ' } });
    expect(btn.disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText('bunker://...'), { target: { value: 'bunker://x' } });
    expect(btn.disabled).toBe(false);
  });

  it('calls onRepair with the trimmed text, then closes', async () => {
    const { onRepair, onClose } = setup();
    fireEvent.change(screen.getByPlaceholderText('bunker://...'), { target: { value: '  bunker://abc  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pair again' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onRepair).toHaveBeenCalledTimes(1);
    expect(onRepair).toHaveBeenCalledWith('bunker://abc');
  });

  it('shows the pairing hint while busy and ignores a second tap', async () => {
    let resolve!: () => void;
    const onRepair = vi.fn(() => new Promise<void>(r => { resolve = r; }));
    const { onClose } = setup(onRepair);
    fireEvent.change(screen.getByPlaceholderText('bunker://...'), { target: { value: 'bunker://abc' } });
    const btn = screen.getByRole('button', { name: 'Pair again' }) as HTMLButtonElement;
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(await screen.findByText('Pairing… If your Heartwood asks, press its button.')).toBeTruthy();
    expect(onRepair).toHaveBeenCalledTimes(1);
    resolve();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('shows the error copy on reject and stays open', async () => {
    const onRepair = vi.fn().mockRejectedValue(new Error('Connection timed out'));
    const { onClose } = setup(onRepair);
    fireEvent.change(screen.getByPlaceholderText('bunker://...'), { target: { value: 'bunker://abc' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pair again' }));
    expect(await screen.findByText("Your signer didn't answer. Check it's online, then try again.")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect((screen.getByRole('button', { name: 'Pair again' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('shows the code-check copy when the code is for a different signer', async () => {
    setup(vi.fn().mockRejectedValue(new RepairCodeError('different-signer')));
    fireEvent.change(screen.getByPlaceholderText('bunker://...'), { target: { value: 'bunker://abc' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pair again' }));
    expect(await screen.findByText(/different signer or identity/)).toBeTruthy();
  });

  it('uses signer wording when the device is not known to be a Heartwood', () => {
    setup(undefined, 'signer');
    expect(screen.getByText(/on your signer/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Heartwood/);
  });

  it('fills the box from a scan without submitting, and Cancel closes', () => {
    const { onRepair, onClose } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Scan QR code' }));
    fireEvent.click(screen.getByRole('button', { name: 'fake-scan' }));
    expect((screen.getByPlaceholderText('bunker://...') as HTMLTextAreaElement).value).toBe('bunker://scanned');
    expect(onRepair).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalled();
  });
});
