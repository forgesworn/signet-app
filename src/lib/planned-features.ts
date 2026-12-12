/**
 * Features that are written but not offered to people yet.
 *
 * Professional roles and in-person verification only mean something once there
 * are anchors others can rely on (a regulator's register, an organisation's own
 * website). Until then every way into them is hidden. The code, its tests and
 * the design stay: see docs/professional-verification.md.
 *
 * Build or run with `VITE_SHOW_PROFESSIONAL=true` to see the screens.
 */
export function professionalShown(env: Record<string, unknown>): boolean {
  return env.VITE_SHOW_PROFESSIONAL === 'true';
}

export const PROFESSIONAL_SHOWN = professionalShown(import.meta.env);
