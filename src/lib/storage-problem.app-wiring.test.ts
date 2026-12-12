import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** App.tsx is too large to render in a unit test, so this pins the order of its early returns. */
const app = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'App.tsx'), 'utf8');
const at = (needle: string) => {
  expect(app.split(needle)).toHaveLength(2);
  return app.indexOf(needle);
};

describe('storage problems in App.tsx', () => {
  const failed = 'if (identityLoadError) return <StorageProblem problem="failed"';
  const setup = 'return <SetupAuth encryptionKey={pendingEncryptionKey}';
  const outdated = `if (storageState === 'outdated') return <StorageProblem problem="outdated"`;
  const onboarding = 'return <OnboardingApp ';

  it('shows the failure before anything that offers a new identity', () => {
    expect(at(failed)).toBeLessThan(at(setup));
    expect(at(failed)).toBeLessThan(at(onboarding));
  });

  it('asks for the reload only once the new key is safely stored, and before onboarding', () => {
    expect(at(setup)).toBeLessThan(at(outdated));
    expect(at(outdated)).toBeLessThan(at(onboarding));
  });
});
