import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** App.tsx is too large to render in a unit test, so this pins how serving ends. */
const app = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'App.tsx'), 'utf8');
const between = (from: string, to: string) => {
  const start = app.indexOf(from);
  expect(start).toBeGreaterThan(-1);
  return app.slice(start, app.indexOf(to, start));
};

describe('turning the Bunker off in App.tsx', () => {
  const effect = between('if (childDirect || prefsLoading || bunkerServerEnabled) return;', '}, [');

  it('ends the window and the background service, whichever switch did it', () => {
    expect(effect).toContain('closeStayAwake();');
    expect(effect).toContain('SignetNative.stopBunkerService()');
    expect(effect).toContain('setBackgroundServing(false);');
  });

  it('keeps the always-on preference, and gates arming on the switch', () => {
    expect(effect).not.toContain('setBackgroundBunkerEnabled');
    expect(app.split('bunkerEnabled: bunkerServerEnabled,')).toHaveLength(3);
  });
});

describe('deleting an identity in App.tsx', () => {
  it('raises the flag after the unlock, and lowers it if deletion fails', () => {
    const handler = between('const handleDeleteIdentity = ', '}, [requestFreshAuth, deleteIdentityAndReload]);');
    expect(handler.indexOf('if (!key) return;')).toBeLessThan(handler.indexOf('setDeletingIdentity(true);'));
    expect(handler.indexOf('setDeletingIdentity(true);')).toBeLessThan(handler.indexOf('await deleteIdentityAndReload(opts);'));
    expect(handler).toContain('setDeletingIdentity(false);');
  });

  it('starts no service while the flag is up, and stops it once more before the reload', () => {
    expect(app).toContain('deleting: deletingIdentity,');
    const arm = between('const handleSetBackgroundServing = ', '}, [bunkerServePubkeysCsv');
    expect(arm.indexOf('if (deletingIdentityRef.current) return;')).toBeLessThan(arm.indexOf('SignetNative.startBunkerService('));
    const tail = between('await purgeAllUserData();\n    clearAuthData();\n    setEncryptionKey(null);', 'window.location.reload();');
    expect(tail).toContain('SignetNative.stopBunkerService()');
  });
});
