/**
 * Heartwood stores a client slot's label as UTF-8 and refuses a new or renamed
 * one over 64 bytes (`create_client`, `create_client_v2`, `update_client`) with
 * `label too long: at most 64 bytes`. Bytes, not characters: a label of 40
 * accented letters or emoji is well over the limit.
 */

export const HEARTWOOD_LABEL_MAX_BYTES = 64;

/** The device's own refusal text, also what this phone throws before sending a label it knows is too long. */
export const LABEL_TOO_LONG_MESSAGE = `label too long: at most ${HEARTWOOD_LABEL_MAX_BYTES} bytes`;

const encoder = new TextEncoder();

export function utf8ByteLength(s: string): number {
  return encoder.encode(s).length;
}

export function labelFits(label: string, maxBytes: number = HEARTWOOD_LABEL_MAX_BYTES): boolean {
  return utf8ByteLength(label) <= maxBytes;
}

/** `s` cut to at most `maxBytes` UTF-8 bytes, on a whole character (a code point is never split). */
export function clampLabelToBytes(s: string, maxBytes: number = HEARTWOOD_LABEL_MAX_BYTES): string {
  if (utf8ByteLength(s) <= maxBytes) return s;
  let out = '';
  let used = 0;
  for (const ch of s) {
    const n = utf8ByteLength(ch);
    if (used + n > maxBytes) break;
    out += ch;
    used += n;
  }
  return out;
}
