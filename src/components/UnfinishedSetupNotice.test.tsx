// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { UnfinishedSetupNotice } from './UnfinishedSetupNotice';

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('UnfinishedSetupNotice', () => {
  it('clears nothing until the second tap, and says what is lost first', async () => {
    const onStartAgain = vi.fn(async () => {});
    render(<UnfinishedSetupNotice pairedChild={false} onStartAgain={onStartAgain} />);
    click('Start again');
    expect(onStartAgain).not.toHaveBeenCalled();
    expect(screen.getByText(/deletes everything My Signet has saved on this device/)).toBeTruthy();
    expect(screen.getByText(/recovery words/)).toBeTruthy();
    click('Go back');
    expect(onStartAgain).not.toHaveBeenCalled();
    click('Start again');
    click('Delete and start again');
    expect(onStartAgain).toHaveBeenCalledTimes(1);
  });

  it('sends a child back to their guardian, not to recovery words', () => {
    render(<UnfinishedSetupNotice pairedChild onStartAgain={async () => {}} />);
    expect(screen.getByText(/pair this phone with your guardian/)).toBeTruthy();
    click('Start again');
    expect(screen.queryByText(/recovery words/)).toBeNull();
  });

  it('says so when clearing failed', async () => {
    render(<UnfinishedSetupNotice pairedChild={false} onStartAgain={async () => { throw new Error('x'); }} />);
    click('Start again');
    click('Delete and start again');
    expect((await screen.findByRole('alert')).textContent).toContain("didn't work");
  });
});
