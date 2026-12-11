/** Requested NIP-46 permissions constrain a connection; they are never consent
 * to sign a particular statement. An absent list preserves legacy behaviour.
 *
 * Apps ask for methods this signer does not serve (`get_relays`, say). A token
 * whose method is not one we know is ignored, whatever follows its name, so
 * such an app is not refused. A KNOWN method that is malformed (extra
 * segments, a kind on a method that takes none, a bad kind) still rejects the
 * whole list. A list with nothing left to grant returns null: it must never
 * collapse to "no list", because an absent list means unrestricted.
 *
 * Only known names survive, so a stored list parses back to itself. */
export function parseNip46Permissions(raw: string): string[] | null {
  if (!raw || raw.length > 1024) return null;
  const tokens = raw.split(',');
  if (tokens.length > 32) return null;
  const methods = ['get_public_key', 'sign_event', 'nip04_encrypt', 'nip04_decrypt', 'nip44_encrypt', 'nip44_decrypt'];
  const kept: string[] = [];
  for (const t of tokens) {
    const [method, kind, ...extra] = t.split(':');
    if (!methods.includes(method)) continue;
    if (extra.length) return null;
    if (kind !== undefined && (method !== 'sign_event' || !/^(0|[1-9]\d{0,4})$/.test(kind) || Number(kind) > 65535)) return null;
    kept.push(t);
  }
  return kept.length ? [...new Set(kept)] : null;
}

export function nip46PermissionAllows(permissions: string[] | undefined, method: string, kind?: number): boolean {
  if (permissions === undefined) return true;
  // Corrupted persisted scopes fail closed.
  // A stored list only ever holds known names; one that re-parses to less than it holds (an unknown name crept in) is corrupt.
  if (!Array.isArray(permissions) || !permissions.length || permissions.some(p => typeof p !== 'string')) return false;
  const parsed = parseNip46Permissions(permissions.join(','));
  if (!parsed || permissions.some(p => !parsed.includes(p))) return false;
  if (['connect', 'ping', 'logout', 'switch_relays', 'get_public_key'].includes(method)) return true;
  if (method === 'sign_event' && (!Number.isInteger(kind) || kind! < 0 || kind! > 65535)) return false;
  return permissions.includes(method) || (method === 'sign_event' && permissions.includes(`sign_event:${kind}`));
}
