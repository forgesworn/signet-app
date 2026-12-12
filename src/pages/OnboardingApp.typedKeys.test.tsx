// @vitest-environment jsdom
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { OnboardingApp } from './OnboardingApp';

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const box = () => screen.getByRole<HTMLTextAreaElement>('textbox');
const type = (value: string) => fireEvent.change(box(), { target: { value } });
const WORDS = 'edge obtain doll auto level leave morning abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';

describe('OnboardingApp: typed keys do not outlive the screen', () => {
  beforeEach(() => {
    // No onImportWithProfile: the words step goes straight to the name choice.
    render(<OnboardingApp onCreate={vi.fn()} onImport={vi.fn()} onImportLiteMnemonic={vi.fn()} onImportNsec={vi.fn()}
      onConnectHeartwood={vi.fn()} onConnectNip07={vi.fn()} />);
    click('I already have a Signet');
  });
  afterEach(cleanup);

  it('empties the recovery words box after Back, older-backup choice included', () => {
    click('Enter my recovery words');
    click('I have an older 12-word backup');
    type('some typed words');
    click('Back');
    click('Enter my recovery words');
    expect(box().value).toBe('');
    expect(screen.getByPlaceholderText('19 words separated by spaces')).toBeDefined();
  });

  it('keeps the words when stepping back inside the restore, to fix a typo', () => {
    click('Enter my recovery words');
    type(WORDS);
    click('Continue');
    expect(screen.getByText('How do you want to appear?')).toBeDefined();
    click('Back');
    expect(box().value).toBe(WORDS);
  });

  it('empties the nsec and Lite boxes too', () => {
    click('Import a Nostr key (nsec / extension)');
    click('Paste your nsec');
    type('nsec1typed');
    click('Back');
    click('Paste your nsec');
    expect(box().value).toBe('');
    click('Back');
    click('Back');
    click('Restore from Signet Lite');
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: 'lite words' } });
    click('Back');
    click('Restore from Signet Lite');
    expect((screen.getAllByRole('textbox')[0] as HTMLTextAreaElement).value).toBe('');
  });
});
