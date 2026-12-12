// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { OnboardingApp } from './OnboardingApp';

vi.mock('../components/QRScanner', () => ({ QRScanner: () => null }));
afterEach(cleanup);

// No `onImportWithProfile`, so the words lead straight to the by-hand choice.
async function toNameChoice() {
  render(<OnboardingApp onCreate={vi.fn()} onImport={vi.fn()} onImportLiteMnemonic={vi.fn()} onImportNsec={vi.fn()}
    onConnectHeartwood={vi.fn()} onConnectNip07={vi.fn()} onStartChildPair={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'I already have a Signet' }));
  fireEvent.click(screen.getByRole('button', { name: /recovery words/ }));
  fireEvent.change(screen.getByPlaceholderText('19 words separated by spaces'), {
    target: { value: 'edge obtain doll auto level leave morning abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await screen.findByRole('button', { name: 'Use my real name' });
}

describe('OnboardingApp: restoring by hand', () => {
  it('says what each choice means', async () => {
    await toNameChoice();
    expect(screen.getByText('Your legal name becomes your main identity.')).toBeTruthy();
    expect(screen.getByText('For everyday use. You can set up your real identity later.')).toBeTruthy();
  });

  it('asks for a legal name after "real name"', async () => {
    await toNameChoice();
    fireEvent.click(screen.getByRole('button', { name: 'Use my real name' }));
    expect(screen.getByText(/full legal name/)).toBeTruthy();
    expect(screen.queryByText(/nickname/i)).toBeNull();
  });

  it('asks for a nickname after "nickname"', async () => {
    await toNameChoice();
    fireEvent.click(screen.getByRole('button', { name: 'Use a nickname' }));
    expect(screen.getByText(/A nickname, or whatever you like/)).toBeTruthy();
    expect(screen.queryByText(/legal name/)).toBeNull();
  });
});
