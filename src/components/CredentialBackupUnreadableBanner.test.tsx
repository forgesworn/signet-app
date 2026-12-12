// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CredentialBackupUnreadableBanner } from './CredentialBackupUnreadableBanner';

afterEach(cleanup);

describe('CredentialBackupUnreadableBanner', () => {
  it('replaces the backup only after a second, explicit tap', () => {
    const onReplace = vi.fn();
    render(<CredentialBackupUnreadableBanner onRetry={vi.fn()} onReplace={onReplace} />);
    fireEvent.click(screen.getByRole('button', { name: 'Replace backup' }));
    expect(onReplace).not.toHaveBeenCalled();
    expect(screen.getByText(/saved only in the old backup will be lost/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, replace it' }));
    expect(onReplace).toHaveBeenCalledTimes(1);
  });

  it('can be backed out of, and offers another read', () => {
    const onReplace = vi.fn();
    const onRetry = vi.fn();
    render(<CredentialBackupUnreadableBanner onRetry={onRetry} onReplace={onReplace} />);
    fireEvent.click(screen.getByRole('button', { name: 'Replace backup' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep the old backup' }));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onReplace).not.toHaveBeenCalled();
  });
});
