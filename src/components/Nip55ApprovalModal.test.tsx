// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { generateSecretKey, getPublicKey } from 'nostr-tools/pure';
import { Nip55ApprovalModal } from './Nip55ApprovalModal';
import type { PendingNip55 } from '../hooks/useNip55Server';

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);
const C = 'c'.repeat(64);

function approval(over: Partial<PendingNip55> = {}): PendingNip55 {
  return {
    handle: 1, id: 'r1', callerPackage: 'dev.forgesworn.kithmoot', callerLabel: 'Kithmoot', method: 'get_public_key',
    description: 'know which key you are', permissions: [], existing: false, pubkey: A, named: false, unavailable: false, ...over,
  };
}

function setup(a: PendingNip55, identities: Array<{ pubkey: string; label: string }>) {
  const onApproveOnce = vi.fn();
  const onApproveAlways = vi.fn();
  const onDeny = vi.fn();
  const props = { approval: a, identities, onApproveOnce, onApproveAlways, onDeny, onDenyAlways: vi.fn() };
  const view = render(<Nip55ApprovalModal {...props} />);
  return { ...view, props, onApproveOnce, onApproveAlways, onDeny };
}

describe('Nip55ApprovalModal', () => {
  it('a default key outside the list yields to the first listed key, never "your key"', () => {
    const { onApproveOnce } = setup(approval({ pubkey: C }), [{ pubkey: A, label: 'Persona' }]);
    expect(screen.queryByText('your key')).toBeNull();
    expect(screen.getByText('Persona')).toBeTruthy();
    fireEvent.click(screen.getByText('Allow once'));
    expect(onApproveOnce).toHaveBeenCalledWith(1, A);
  });

  it('no identities: no "As:" line, Allow is disabled, Deny still works', () => {
    const { onDeny } = setup(approval({ pubkey: C }), []);
    expect(screen.queryByText('As:', { exact: false })).toBeNull();
    expect((screen.getByText('Allow once') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByText(/Allow always/) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByText('Deny'));
    expect(onDeny).toHaveBeenCalledWith(1);
  });

  it('a phone that can never sign says why and offers only a way back', () => {
    const { onDeny } = setup(approval({ pubkey: null, unavailable: true }), []);
    expect(screen.getByRole('heading').textContent).toBe("This phone can't sign in to other apps");
    expect(screen.getByText(/Kithmoot asked My Signet to sign in/)).toBeTruthy();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    fireEvent.click(screen.getByText('Close'));
    expect(onDeny).toHaveBeenCalledWith(1);
  });

  it('a list that grows from one key to two keeps the default selected and shows the picker', () => {
    const one = [{ pubkey: B, label: 'Extra' }];
    const { rerender, props, onApproveOnce } = setup(approval({ pubkey: null }), one);
    expect(screen.queryByRole('radio')).toBeNull();
    rerender(<Nip55ApprovalModal {...props} approval={approval({ pubkey: B })} identities={[...one, { pubkey: A, label: 'Persona' }]} />);
    const radios = screen.getAllByRole('radio') as HTMLInputElement[];
    expect(radios).toHaveLength(2);
    expect(radios.find(r => r.value === B)!.checked).toBe(true);
    fireEvent.click(screen.getByText('Allow once'));
    expect(onApproveOnce).toHaveBeenCalledWith(1, B);
  });

  it('an explicit choice sticks when the list later grows', () => {
    const two = [{ pubkey: A, label: 'Persona' }, { pubkey: B, label: 'Extra' }];
    const { rerender, props, onApproveOnce } = setup(approval({ pubkey: A }), two);
    fireEvent.click((screen.getAllByRole('radio') as HTMLInputElement[]).find(r => r.value === B)!);
    rerender(<Nip55ApprovalModal {...props} identities={[...two, { pubkey: C, label: 'Pro' }]} />);
    expect((screen.getAllByRole('radio') as HTMLInputElement[]).find(r => r.value === B)!.checked).toBe(true);
    fireEvent.click(screen.getByText('Allow once'));
    expect(onApproveOnce).toHaveBeenCalledWith(1, B);
  });

  it('an older-format decrypt says so, names who gets the text, and shows who it is from', () => {
    const { onApproveOnce } = setup(
      approval({ method: 'nip04_decrypt', description: 'read an older-format message sent to you', peer: B, pubkey: A }),
      [{ pubkey: A, label: 'Persona' }],
    );
    expect(screen.getByRole('heading').textContent).toBe('Kithmoot wants to read an older-format message sent to you.');
    expect(screen.getByText(/Kithmoot receives the decrypted text of this message\. It was sent in the older NIP-04 format\./)).toBeTruthy();
    expect(screen.getByText('With:')).toBeTruthy();
    expect(screen.getByText('Persona')).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
    fireEvent.click(screen.getByText('Allow once'));
    expect(onApproveOnce).toHaveBeenCalledWith(1, A);
  });

  it('the older-format line is only for the older format', () => {
    for (const method of ['get_public_key', 'sign_event', 'nip44_encrypt', 'nip44_decrypt'] as const) {
      const { unmount } = setup(approval({ method, peer: B }), [{ pubkey: A, label: 'Persona' }]);
      expect(screen.queryByText(/NIP-04/)).toBeNull();
      unmount();
    }
  });

  it('a named key that is listed: no picker even for get_public_key, and exactly that key is approved', () => {
    const two = [{ pubkey: A, label: 'Persona' }, { pubkey: B, label: 'Extra' }];
    const { onApproveOnce } = setup(approval({ pubkey: B, named: true }), two);
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.getByText('Extra')).toBeTruthy();
    fireEvent.click(screen.getByText('Allow once'));
    expect(onApproveOnce).toHaveBeenCalledWith(1, B);
  });

  it('a named key with no route here is never substituted: Allow is off and the screen says why', () => {
    const { onApproveOnce, onApproveAlways, onDeny } = setup(approval({ method: 'sign_event', pubkey: C, named: true }), [{ pubkey: A, label: 'Persona' }]);
    expect(screen.queryByText('Persona')).toBeNull();
    expect(screen.getByText(/can't answer on this phone/)).toBeTruthy();
    expect((screen.getByText('Allow once') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByText(/Allow always/) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByText('Allow once'));
    expect(onApproveOnce).not.toHaveBeenCalled();
    expect(onApproveAlways).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Deny'));
    expect(onDeny).toHaveBeenCalledWith(1);
  });

  it('no personas yet: says it is connecting, then offers them all once they arrive', () => {
    const { rerender, props, onApproveOnce } = setup(approval({ pubkey: null }), []);
    rerender(<Nip55ApprovalModal {...props} signerNotice="connecting" signerDevice="heartwood" />);
    expect(screen.getByRole('status').textContent).toBe('Connecting to your Heartwood. Your personas will appear here.');
    expect(screen.queryByText('Retry')).toBeNull();
    rerender(<Nip55ApprovalModal {...props} identities={[{ pubkey: A, label: 'Persona' }, { pubkey: B, label: 'Extra' }]} />);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    fireEvent.click(screen.getByRole('radio', { name: /Extra/ }));
    fireEvent.click(screen.getByText('Allow once'));
    expect(onApproveOnce).toHaveBeenCalledWith(1, B);
  });

  it('an unreachable signer is named, with a way to retry', () => {
    const onRetrySigner = vi.fn();
    const { rerender, props } = setup(approval({ pubkey: null }), []);
    rerender(<Nip55ApprovalModal {...props} signerNotice="unavailable" signerDevice="heartwood" onRetrySigner={onRetrySigner} />);
    expect(screen.getByText("Can't reach your Heartwood, so your personas can't be shown.")).toBeTruthy();
    fireEvent.click(screen.getByText('Retry'));
    expect(onRetrySigner).toHaveBeenCalledTimes(1);
    rerender(<Nip55ApprovalModal {...props} signerNotice="unavailable" signerRefusalText="Pair this phone with it again." />);
    expect(screen.getByRole('status').textContent).toContain('Pair this phone with it again.');
  });

  it('an incomplete list says more are coming, but a signature with its key listed says nothing', () => {
    const one = [{ pubkey: A, label: 'Persona' }];
    const { rerender, props } = setup(approval(), one);
    rerender(<Nip55ApprovalModal {...props} signerNotice="connecting" />);
    expect(screen.getByRole('status').textContent).toBe('Connecting to your signer. More of your personas will appear here.');
    rerender(<Nip55ApprovalModal {...props} approval={approval({ method: 'sign_event', named: true })} signerNotice="connecting" />);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('shows what is being signed', () => {
    setup(approval({ method: 'sign_event', named: true, existing: true, template: { kind: 1, created_at: 1, tags: [['p', B]], content: `Hello ${'x'.repeat(2000)}`, pubkey: A } }), [{ pubkey: A, label: 'Persona' }]);
    expect(screen.getByText(/^Hello x+…$/)).toBeTruthy();
    expect(screen.getByText(/of 2006 characters/)).toBeTruthy();
  });

  it('"Allow once" comes first for a returning app too, and "always" says what it covers', () => {
    setup(approval({ existing: true }), [{ pubkey: A, label: 'Persona' }]);
    const names = screen.getAllByRole('button').map(b => b.textContent);
    expect(names.slice(0, 2)).toEqual(['Allow once', 'Allow always for Kithmoot']);
    expect(screen.getByText(/can sign and read messages as this persona without asking again/)).toBeTruthy();
  });

  it('an online-play permission is explained and never offered as always', () => {
    const until = 1_900_086_400;
    const template = { kind: 30420, created_at: 1, content: '', pubkey: A, tags: [
      ['d', 'twang'], ['p', getPublicKey(generateSecretKey())], ['valid_from', '1900000000'], ['valid_until', String(until)], ['v', '1'], ['role', 'player'], ['expiration', String(until)],
    ] };
    setup(approval({ method: 'sign_event', named: true, existing: true, template }), [{ pubkey: A, label: 'Persona' }]);
    expect(screen.getByTestId('nip55-permission-explained').textContent).toMatch(/can prove to the other players in a game that it is Persona/);
    expect(screen.queryByText(/Allow always/)).toBeNull();
    expect(screen.getByText('Allow once')).toBeTruthy();
  });
});
