import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// WCAG AA for normal text. The themes are parsed from the stylesheet, so a
// token change that makes any of these pairs hard to read fails here.
const css = readFileSync(resolve(__dirname, 'global.css'), 'utf8');

function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  expect(start, selector).toBeGreaterThan(-1);
  const body = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]{6});/g)].map(m => [m[1], m[2].toUpperCase()]));
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const light = tokens(':root');
const dark = { ...light, ...tokens('[data-theme="dark"]') };
const systemDark = { ...light, ...tokens(':root:not([data-theme="light"])') };

const SURFACES = ['--bg-primary', '--bg-secondary', '--bg-card', '--bg-card-alt', '--bg-input'];
const PAIRS: [text: string, background: string][] = [
  ...['--text-primary', '--text-secondary', '--text-muted', '--danger', '--success', '--warning']
    .flatMap(text => SURFACES.map((bg): [string, string] => [text, bg])),
  ['--danger', '--danger-light'], ['--success', '--success-light'], ['--warning', '--warning-light'],
  ['--text-primary', '--danger-light'], ['--text-secondary', '--danger-light'], ['--text-secondary', '--warning-light'],
  ['--on-success', '--success'], ['--on-accent', '--accent'], ['--brand-navy', '--guardian'],
];

describe.each([['light', light], ['dark', dark], ['dark from the system setting', systemDark]])('%s theme', (_name, theme) => {
  it.each(PAIRS)('%s on %s is readable', (text, background) => {
    expect(contrast(theme[text], theme[background])).toBeGreaterThanOrEqual(4.5);
  });
  it('white on a danger button is readable', () => {
    expect(contrast('#FFFFFF', theme['--danger-fill'])).toBeGreaterThanOrEqual(4.5);
  });
});

it('the two dark themes are the same', () => {
  expect(systemDark).toEqual(dark);
});

// In the dark theme these two are light, so white on them cannot be read.
it('nothing puts white text on the status text colours', () => {
  const src = resolve(__dirname, '..');
  const files = (readdirSync(src, { recursive: true }) as string[]).filter(f => /\.(tsx|css)$/.test(f) && !f.includes('.test.'));
  const bad = files.filter(f => {
    const text = readFileSync(join(src, f), 'utf8');
    return [...text.matchAll(/background(?:Color)?:\s*'?var\(--(?:danger|success|warning)\)/g)]
      .some(m => /color:\s*'?(?:#fff\b|#ffffff|white)/i.test(text.slice(Math.max(0, m.index - 60), m.index + 100)));
  });
  expect(bad).toEqual([]);
});
