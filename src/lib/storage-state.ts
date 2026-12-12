/**
 * What the app's storage is waiting for, so the screen can say it.
 *
 * - `blocked`: this tab needs a newer layout and another tab still holds the
 *   old one. The open neither resolves nor rejects until that tab closes.
 * - `outdated`: another tab moved to a newer layout, so this one let go of its
 *   connection and cannot save until it reloads.
 */
export type StorageState = 'ok' | 'blocked' | 'outdated';

let state: StorageState = 'ok';
const listeners = new Set<() => void>();

export function getStorageState(): StorageState {
  return state;
}

export function setStorageState(next: StorageState): void {
  if (next === state) return;
  state = next;
  listeners.forEach(l => l());
}

export function subscribeStorageState(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
