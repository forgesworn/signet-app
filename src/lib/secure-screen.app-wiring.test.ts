import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const src = (rel: string) => readFileSync(join(import.meta.dirname, '..', rel), 'utf8');

describe('screenshot blocking is wired up', () => {
  it.each([
    ['components/RecoveryWordsGrid.tsx', 'useSecureScreen();'],
    ['pages/ShamirBackup.tsx', 'useSecureScreen(!!shares);'],
    ['pages/SetupAuth.tsx', 'useSecureScreen('],
    ['pages/AuthScreen.tsx', 'useSecureScreen();'],
    ['pages/SecuritySettings.tsx', 'useSecureScreen();'],
    ['pages/OnboardingApp.tsx', 'useSecureScreen('],
  ])('%s holds it', (file, call) => expect(src(file)).toContain(call));

  // A layout effect: it runs before a PIN prompt that mounts with the lock takes its own hold.
  it('a lock and a fresh page clear it', () => {
    expect(src('App.tsx')).toContain('useLayoutEffect(() => { if (!encryptionKey) clearSecureScreen(); }, [encryptionKey]);');
  });
});
