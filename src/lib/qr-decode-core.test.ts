import { describe, expect, it } from 'vitest';
import { encode } from '@forgesworn/qr';
import { decodePhoto } from './qr-decode-core';

describe('picked QR photos', () => {
  it('reads two separate codes and preserves the source pixels', async () => {
    const width = 600, height = 240;
    const data = new Uint8ClampedArray(width * height * 4).fill(255);
    for (const [offset, label] of [[45, 'LEFT'], [370, 'RIGHT']] as const) {
      const qr = encode(label);
      qr.modules.forEach((dark, i) => {
        if (!dark) return;
        const x = offset + (i % qr.size) * 6, y = 50 + Math.floor(i / qr.size) * 6;
        for (let j = 0; j < 6; j++) for (let k = 0; k < 6; k++) {
          const p = ((y + j) * width + x + k) * 4;
          data.fill(0, p, p + 3);
        }
      });
    }
    const original = data.slice();
    const { results } = await decodePhoto({ width, height, data });
    expect(results.map(hit => hit.text).sort()).toEqual(['LEFT', 'RIGHT']);
    expect(data.every((value, i) => original[i] === value)).toBe(true);
  });

  it('returns no hits for a blank photo', async () => {
    expect((await decodePhoto({ width: 80, height: 80, data: new Uint8ClampedArray(80 * 80 * 4) })).results).toEqual([]);
  });
});
