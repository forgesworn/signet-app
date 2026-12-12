// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor, fireEvent } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  authenticateBiometric: vi.fn(async (): Promise<string | null> => null),
  authenticatePIN: vi.fn(async (): Promise<string | null> => null),
  getAuthMethod: vi.fn(() => 'biometric' as const),
  hasPinFallback: vi.fn(() => true),
}));
vi.mock('../lib/auth', () => mocks);

import { AuthScreen } from './AuthScreen';

describe('AuthScreen, biometric', () => {
  beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); });

  it('a failed prompt offers to try again, and trying again unlocks', async () => {
    const onUnlock = vi.fn();
    render(<AuthScreen onUnlock={onUnlock} />);
    const retry = await screen.findByRole('button', { name: 'Try again' });
    mocks.authenticateBiometric.mockResolvedValueOnce('k'.repeat(64));
    fireEvent.click(retry);
    await waitFor(() => expect(onUnlock).toHaveBeenCalledWith('k'.repeat(64)));
  });

  it('with no PIN behind it, does not offer a PIN that cannot open it', async () => {
    mocks.hasPinFallback.mockReturnValue(false);
    render(<AuthScreen onUnlock={vi.fn()} />);
    await screen.findByRole('button', { name: 'Try again' });
    expect(screen.queryByRole('button', { name: 'Use PIN instead' })).toBeNull();
    expect(screen.getByText('Biometric authentication failed. Try again.')).toBeTruthy();
  });

  it('with a PIN behind it, still offers it', async () => {
    mocks.hasPinFallback.mockReturnValue(true);
    render(<AuthScreen onUnlock={vi.fn()} />);
    await screen.findByRole('button', { name: 'Try again' });
    expect(screen.getByRole('button', { name: 'Use PIN instead' })).toBeTruthy();
  });
});

describe('AuthScreen, contextual authentication', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mocks.hasPinFallback.mockReturnValue(true);
  });

  it('keeps the action and dependant visible when biometrics fail and PIN is chosen', async () => {
    const onUnlock = vi.fn();
    render(<AuthScreen onUnlock={onUnlock} purposeContext={{
      purpose: 'guardian-approve-dep-action', depName: 'Alice',
      actionDescription: 'connect an app', siteName: 'Example app',
    }} />);
    await screen.findByRole('button', { name: 'Try again' });
    expect(screen.getByRole('heading', { name: 'Approve as guardian' })).toBeTruthy();
    expect(screen.getByText('Alice').tagName).toBe('STRONG');
    expect(screen.getByText('Example app').tagName).toBe('STRONG');
    fireEvent.click(screen.getByRole('button', { name: 'Use PIN instead' }));
    expect(screen.getByRole('heading', { name: 'Approve as guardian' })).toBeTruthy();
    expect(onUnlock).not.toHaveBeenCalled();
    mocks.authenticatePIN.mockResolvedValueOnce('k'.repeat(64));
    for (const digit of '123456') fireEvent.click(screen.getByRole('button', { name: digit }));
    await waitFor(() => expect(onUnlock).toHaveBeenCalledWith('k'.repeat(64)));
  });

  it('renders untrusted app labels as text, and cancellation never unlocks', async () => {
    const onUnlock = vi.fn(), onCancel = vi.fn();
    const appName = '<img src=x onerror=alert(1)>';
    const { container } = render(<AuthScreen onUnlock={onUnlock} onCancel={onCancel} purposeContext={{
      purpose: 'review-request', request: 'sign-in', siteName: appName,
    }} />);
    await screen.findByRole('button', { name: 'Try again' });
    expect(screen.getByRole('heading', { name: 'Review sign-in request' })).toBeTruthy();
    expect(screen.getByText(appName).tagName).toBe('STRONG');
    expect(container.querySelector('img')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onUnlock).not.toHaveBeenCalled();
  });
});

describe('AuthScreen, PIN lockout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mocks.getAuthMethod.mockReturnValue('pin' as never);
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    mocks.getAuthMethod.mockReturnValue('biometric' as const);
  });
  const digit = (n: string) => screen.getByRole('button', { name: n }) as HTMLButtonElement;

  it('shows the time left and turns the digits off when opened during one', () => {
    localStorage.setItem('signet-pin-locked', String(Date.now() + 20_000));
    render(<AuthScreen onUnlock={vi.fn()} />);
    expect(screen.getByText('Too many failed attempts. Try again in 20 seconds.')).toBeTruthy();
    expect(digit('1').disabled).toBe(true);
    // Delete used to remove the only explanation.
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    act(() => { vi.advanceTimersByTime(5000); });
    expect(screen.getByText('Too many failed attempts. Try again in 15 seconds.')).toBeTruthy();
  });

  it('turns the digits back on, and says so, when the time is up', () => {
    localStorage.setItem('signet-pin-locked', String(Date.now() + 3000));
    render(<AuthScreen onUnlock={vi.fn()} />);
    expect(screen.getByRole('status').textContent).toBe('');
    act(() => { vi.advanceTimersByTime(3000); });
    expect(screen.queryByText(/Too many failed attempts/)).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('You can try again now.');
    expect(digit('1').disabled).toBe(false);
    expect(localStorage.getItem('signet-pin-locked')).toBeNull();
  });

  it('starts at the fifth wrong PIN', async () => {
    localStorage.setItem('signet-pin-attempts', '4');
    render(<AuthScreen onUnlock={vi.fn()} />);
    for (const n of '999999') await act(async () => { fireEvent.click(digit(n)); });
    expect(screen.getByText('Too many failed attempts. Try again in 30 seconds.')).toBeTruthy();
    expect(digit('9').disabled).toBe(true);
  });

  it('says nothing about a lockout that ended before the screen opened', () => {
    localStorage.setItem('signet-pin-locked', String(Date.now() - 1000));
    render(<AuthScreen onUnlock={vi.fn()} />);
    expect(screen.queryByText(/Too many failed attempts/)).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('');
    expect(digit('1').disabled).toBe(false);
  });
});
