import { describe, expect, it } from 'vitest';
import { PROFESSIONAL_SHOWN, professionalShown } from './planned-features';
import appSource from '../App.tsx?raw';

describe('planned features', () => {
  it('are hidden unless the build asks for them by name', () => {
    expect(PROFESSIONAL_SHOWN).toBe(false);
    expect(professionalShown({})).toBe(false);
    expect(professionalShown({ VITE_SHOW_PROFESSIONAL: 'false' })).toBe(false);
    expect(professionalShown({ VITE_SHOW_PROFESSIONAL: 'true' })).toBe(true);
  });

  it('gate every way in from the app, keeping the dashboard for someone who already has a role', () => {
    expect(appSource).toMatch(/onGoToProfessional=\{PROFESSIONAL_SHOWN \|\| proAnchor \?/);
    expect(appSource).toMatch(/onNavigateGetVerified=\{PROFESSIONAL_SHOWN \?/);
    expect(appSource).toMatch(/onNavigateRoster=\{PROFESSIONAL_SHOWN \?/);
    expect(appSource.match(/navigateTo\('settings-professional'\)/g)).toHaveLength(1);
    expect(appSource.match(/navigateTo\('roster'\)/g)).toHaveLength(1);
    expect(appSource.match(/navigate(To|Replace)\('get-verified'\)/g)).toHaveLength(1);
    expect(appSource).not.toMatch(/navigate(To|Replace)\('verify-someone'\)/);
  });
});
