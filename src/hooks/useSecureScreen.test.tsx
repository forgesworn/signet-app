// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';

const native = vi.hoisted(() => ({ on: true, setSecureScreen: vi.fn(async (_opts: { on: boolean }) => {}) }));
vi.mock('../lib/native', async importOriginal => ({
  ...await importOriginal<typeof import('../lib/native')>(),
  isNativeApp: () => native.on,
  SignetNative: { setSecureScreen: native.setSecureScreen },
}));

import { clearSecureScreen } from '../lib/secure-screen';
import { useSecureScreen } from './useSecureScreen';
import { RecoveryWordsGrid } from '../components/RecoveryWordsGrid';

function Secret({ active = true }: { active?: boolean }) { useSecureScreen(active); return null; }
const calls = () => native.setSecureScreen.mock.calls.map(([opts]) => opts.on);

beforeEach(() => { native.on = true; clearSecureScreen(); native.setSecureScreen.mockClear(); });
afterEach(cleanup);

describe('useSecureScreen', () => {
  it('blocks while mounted and stops on unmount', () => {
    const view = render(<Secret />);
    expect(calls()).toEqual([true]);
    view.unmount();
    expect(calls()).toEqual([true, false]);
  });

  it('stays on until the last of two overlapping screens has gone', () => {
    const words = render(<Secret />), pin = render(<Secret />);
    words.unmount();
    expect(calls()).toEqual([true]);
    pin.unmount();
    expect(calls()).toEqual([true, false]);
  });

  it('follows `active` without an unmount', () => {
    const view = render(<Secret active={false} />);
    expect(calls()).toEqual([]);
    view.rerender(<Secret />);
    view.rerender(<Secret active={false} />);
    expect(calls()).toEqual([true, false]);
  });

  it('a lock clears every hold, and the old ones cannot lift a later one', () => {
    const old = render(<Secret />);
    clearSecureScreen();
    expect(calls()).toEqual([true, false]);
    render(<Secret />);
    old.unmount();
    expect(calls()).toEqual([true, false, true]);
  });

  it('never calls the shell on the web, and survives a shell that cannot', async () => {
    native.on = false;
    render(<Secret />).unmount();
    expect(calls()).toEqual([]);
    native.on = true;
    native.setSecureScreen.mockRejectedValueOnce(new Error('not implemented'));
    render(<Secret />);
    await Promise.resolve();
  });

  it('covers the recovery words wherever they are shown', () => {
    render(<RecoveryWordsGrid words={['one', 'two']} bare />).unmount();
    expect(calls()).toEqual([true, false]);
  });
});
