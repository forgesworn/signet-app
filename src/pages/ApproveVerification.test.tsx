// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { ApproveVerification } from './ApproveVerification';
import { shortNpub } from '../lib/signet';
import type { VerifyRequest } from '../lib/presentation';
import type { StoredCredential } from '../types';

afterEach(cleanup);

const KEY = 'a'.repeat(64);
const sameDevice = { requestId: 'r', requiredAgeRange: '18+', origin: 'https://shop.example' } as unknown as VerifyRequest;
const otherDevice = { ...sameDevice, relayUrl: 'wss://relay.example', sessionPubkey: 'd'.repeat(64) } as VerifyRequest;
const credential = { id: 'c', event: JSON.stringify({ tags: [] }), verifiedAt: 1 } as unknown as StoredCredential;

describe('ApproveVerification', () => {
  it('names the site and lists the public key', () => {
    render(<ApproveVerification request={sameDevice} credential={credential} publicKey={KEY} onApprove={vi.fn()} onDeny={vi.fn()} />);
    expect(screen.getByText(/shop\.example wants to verify you are 18\+/)).toBeTruthy();
    expect(screen.getByText(`Your public key (${shortNpub(KEY)})`)).toBeTruthy();
    expect(screen.queryByText(/can't confirm this request/)).toBeNull();
  });

  it('an answer that could not be sent to another device says so and can be tried again', async () => {
    const onApprove = vi.fn().mockRejectedValueOnce(new Error("The answer couldn't be sent.")).mockResolvedValueOnce(undefined);
    render(<ApproveVerification request={otherDevice} credential={credential} publicKey={KEY} onApprove={onApprove} onDeny={vi.fn()} />);
    expect(screen.getByText(/can't confirm this request came from shop\.example/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect((await screen.findByRole('alert')).textContent).toBe("The answer couldn't be sent.");
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(onApprove).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
