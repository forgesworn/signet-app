// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SubRoleProDashboard } from './SubRoleProDashboard';

describe('SubRoleProDashboard', () => {
  it('a confirmed member of staff cannot attest until it is made available, and never falls back to self-certifying', () => {
    const onIssueSelfCert = vi.fn();
    render(<SubRoleProDashboard claimedFirm="100000" claimedFirmKind="URN" claimedRole="form-tutor" professionKind="school"
      pendingCredentialCount={0} proPersonaPubkey={'a'.repeat(64)} isChainConfirmed onIssueSelfCert={onIssueSelfCert} onBack={vi.fn()} />);
    const button = screen.getByTestId('sub-role-scan-to-attest') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    expect(onIssueSelfCert).not.toHaveBeenCalled();
    expect(screen.getByText(/isn't available yet/)).toBeTruthy();
  });
});
