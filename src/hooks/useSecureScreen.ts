import { useEffect } from 'react';
import { holdSecureScreen } from '../lib/secure-screen';

/** Block screenshots on Android while this component is mounted and `active`. */
export function useSecureScreen(active = true): void {
  useEffect(() => (active ? holdSecureScreen() : undefined), [active]);
}
