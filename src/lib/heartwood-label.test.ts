import { describe, it, expect } from 'vitest';
import {
  HEARTWOOD_LABEL_MAX_BYTES,
  LABEL_TOO_LONG_MESSAGE,
  clampLabelToBytes,
  labelFits,
  utf8ByteLength,
} from './heartwood-label';

describe('heartwood label limit', () => {
  it('is 64 UTF-8 bytes, and the refusal text matches the firmware word for word', () => {
    expect(HEARTWOOD_LABEL_MAX_BYTES).toBe(64);
    expect(LABEL_TOO_LONG_MESSAGE).toBe('label too long: at most 64 bytes');
  });

  it('counts bytes, not characters', () => {
    expect(utf8ByteLength('abc')).toBe(3);
    expect(utf8ByteLength('é')).toBe(2);
    expect(utf8ByteLength('日')).toBe(3);
    expect(utf8ByteLength('😀')).toBe(4);
    expect(labelFits('a'.repeat(64))).toBe(true);
    expect(labelFits('a'.repeat(65))).toBe(false);
    expect(labelFits('é'.repeat(32))).toBe(true);
    expect(labelFits('é'.repeat(33))).toBe(false);
  });

  it('leaves a label that fits untouched', () => {
    expect(clampLabelToBytes('mysignet:KithMoot')).toBe('mysignet:KithMoot');
    expect(clampLabelToBytes('a'.repeat(64))).toBe('a'.repeat(64));
  });

  it('cuts ASCII at exactly 64 bytes', () => {
    expect(clampLabelToBytes('a'.repeat(100))).toBe('a'.repeat(64));
  });

  it('never splits a multi-byte character', () => {
    // 63 ASCII bytes then a 2-byte letter: it would end at 65, so the letter goes whole.
    const two = clampLabelToBytes(`${'a'.repeat(63)}é`);
    expect(two).toBe('a'.repeat(63));
    // 62 ASCII bytes then a 3-byte character: 65, dropped whole.
    expect(clampLabelToBytes(`${'a'.repeat(62)}日`)).toBe('a'.repeat(62));
    // Three-byte characters: 21 fit (63 bytes), the 22nd would make 66.
    const cjk = clampLabelToBytes('日'.repeat(40));
    expect(cjk).toBe('日'.repeat(21));
    expect(utf8ByteLength(cjk)).toBe(63);
    // Four-byte characters (a surrogate pair each): 16 fit exactly, none is cut in half.
    const emoji = clampLabelToBytes('😀'.repeat(20));
    expect(emoji).toBe('😀'.repeat(16));
    expect(utf8ByteLength(emoji)).toBe(64);
    expect(clampLabelToBytes(`${'a'.repeat(61)}😀`)).toBe('a'.repeat(61));
    // No lone surrogate or replacement character ever comes out.
    // A lone surrogate would not survive a UTF-8 round trip.
    for (const s of [two, cjk, emoji]) expect(new TextDecoder().decode(new TextEncoder().encode(s))).toBe(s);
  });

  it('honours another limit', () => {
    expect(clampLabelToBytes('ééé', 5)).toBe('éé');
    expect(clampLabelToBytes('abc', 0)).toBe('');
  });
});
