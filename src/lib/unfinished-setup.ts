/**
 * What an install with an identity but no PIN or biometric needs.
 *
 * - `new-key`: the stored identity was never encrypted, so a fresh key can wrap it.
 * - `unfinished`: it is encrypted, and the key was lost with the page that made
 *   it. A fresh key can never open it, so none may be generated: the person
 *   would set a PIN around a key that fits nothing.
 */
export function missingLockAction(i: {
  identity: { id: string; encrypted?: boolean } | null;
  authSetUp: boolean;
  /** A key is held, or is being set up right now. */
  hasKey: boolean;
  /** The identity stored when the page opened. One made since is still being set up. */
  storedAtStart: string | null;
}): 'none' | 'new-key' | 'unfinished' {
  if (!i.identity || i.authSetUp || i.hasKey) return 'none';
  if (i.identity.encrypted !== true) return 'new-key';
  return i.identity.id === i.storedAtStart ? 'unfinished' : 'none';
}
