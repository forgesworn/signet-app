import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// A page that asks for the PIN but never draws the prompt waits for ever. The
// prompt is drawn by each page branch of App.tsx, so check them all here.
const app = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');
const branches = app
  .split(/\n(?= {2}if \(page === '.*\{\n)/)
  .slice(1)
  // A branch ends at its own closing brace.
  .map(text => text.slice(0, text.indexOf('\n  }\n')))
  .map(text => ({ page: /page === '([^']+)'/.exec(text)![1], text }));

const drawsPrompt = (text: string) => /\{authOverlay\}|renderSettingsPage\(/.test(text);

describe('App.tsx: pages that ask for the PIN draw the prompt', () => {
  it.each(branches.filter(b => /\brequest(Fresh)?Auth\b/.test(b.text)))('$page', ({ text }) => {
    expect(drawsPrompt(text)).toBe(true);
  });

  it.each([
    'settings-professional', 'sub-role-pro-dashboard', 'self-cert-issue', 'pro-attest', 'pro-onboarding',
    'pro-dashboard', 'lead-add-staff', 'lead-manage-delegates',
  ])('professional page %s draws it', page => {
    const own = branches.filter(b => b.page === page);
    expect(own.length).toBeGreaterThan(0);
    for (const { text } of own) expect(drawsPrompt(text)).toBe(true);
    for (const { text } of own) {
      expect(text.match(/<Layout /g)?.length ?? 0).toBeLessThanOrEqual(text.match(/\{authOverlay\}/g)?.length ?? 0);
    }
  });
});

// The prompt sits at Z.overlay, under the Bunker panel's Z.panel.
it('the Bunker panel steps aside while the PIN prompt is up', () => {
  const open = app.lastIndexOf('{bunkerPanelOpen &&', app.indexOf('<BunkerPanel\n'));
  expect(app.slice(open, app.indexOf('<BunkerPanel\n'))).toContain('!showAuthPrompt');
});
