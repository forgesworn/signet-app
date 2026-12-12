import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

// Jsdom has no layout, so this only pins the rule that lets each sheet scroll.
it('every approval sheet can scroll when it is taller than the screen', () => {
  const carousel = readFileSync(resolve(__dirname, 'carousel.css'), 'utf8');
  const card = /\.approval-card \{([^}]*)\}/.exec(carousel)![1];
  expect(card).toContain('overflow-y: auto');
  expect(card).toMatch(/max-height: calc\(var\(--app-vh\)/);
  for (const file of ['Nip55ApprovalModal.tsx', 'BunkerApprovalModal.tsx']) {
    const source = readFileSync(resolve(__dirname, '../components', file), 'utf8');
    const sheets = source.match(/maxWidth: 480/g)!.length;
    expect(source.match(/maxWidth: 480,\s+maxHeight: '100%',\s+overflowY: 'auto'/g) ?? [], file).toHaveLength(sheets);
  }
});
