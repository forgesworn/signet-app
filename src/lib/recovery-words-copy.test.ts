import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { WORDS_LIMIT_COPY, WORDS_RESTORE_COPY } from './recovery-words-copy';
import { resolvePurpose } from './auth-purposes';

const page = (name: string) => readFileSync(join(import.meta.dirname, '..', 'pages', name), 'utf8');

describe('what recovery words promise', () => {
  it('names what they bring back and what they do not', () => {
    expect(WORDS_RESTORE_COPY).toContain('every persona and dependant made in it');
    for (const outside of ['Imported accounts', 'imported dependants', 'bot keys']) expect(WORDS_LIMIT_COPY).toContain(outside);
  });

  it.each(['SecuritySettings.tsx', 'GetVerified.tsx', 'ActivateRealIdentity.tsx'])('%s makes the shared promise, with its limit', name => {
    const source = page(name);
    expect(source).toContain('{WORDS_RESTORE_COPY}');
    expect(source).toContain('{WORDS_LIMIT_COPY}');
    expect(source).not.toContain('every persona and dependant');
  });

  it('the unlock prompt does not promise more than the screens', () => {
    const { description } = resolvePurpose({ purpose: 'reveal-recovery-words' });
    expect(description).toContain('made in it');
    expect(description).not.toContain('whole Signet');
  });
});
