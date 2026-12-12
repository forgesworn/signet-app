// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { Connections } from './Connections';
import type { ConnectedClient } from '../types';

afterEach(cleanup);
const client = { clientPubkey: 'a'.repeat(64), appName: 'Chat', connectedAt: 1, lastSeenAt: 1, allowAlways: true } as ConnectedClient;

describe('Connections badge', () => {
  it('an app allowed for everything is "always allowed"', () => {
    render(<Connections connectedClients={[client]} onBack={vi.fn()} />);
    expect(screen.getByText('ALWAYS ALLOWED')).toBeTruthy();
    expect(screen.queryByText('ASKS BEFORE SIGNING')).toBeNull();
  });
  it('an app that asks each time it signs is not', () => {
    render(<Connections connectedClients={[{ ...client, askToSign: true }]} onBack={vi.fn()} />);
    expect(screen.getByText('ASKS BEFORE SIGNING')).toBeTruthy();
    expect(screen.queryByText('ALWAYS ALLOWED')).toBeNull();
  });
});
