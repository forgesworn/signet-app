// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { GuardianWaitOverlay } from './GuardianWaitOverlay';

describe('GuardianWaitOverlay', () => {
  it('names the app, says to stay, and can be cancelled after a while', () => {
    vi.useFakeTimers();
    const onCancel = vi.fn();
    render(<GuardianWaitOverlay wait={{ id: 'r1', app: 'Kinclude' }} onCancel={onCancel} />);
    expect(screen.getByRole('dialog', { name: 'Kinclude needs your guardian to say yes' })).toBeTruthy();
    expect(screen.getByText(/Keep My Signet open/)).toBeTruthy();
    expect(screen.queryByText('Cancel')).toBeNull();
    act(() => { vi.advanceTimersByTime(8_000); });
    fireEvent.click(screen.getByText('Cancel'));
    expect(onCancel).toHaveBeenCalledWith('r1');
    vi.useRealTimers();
  });
});
