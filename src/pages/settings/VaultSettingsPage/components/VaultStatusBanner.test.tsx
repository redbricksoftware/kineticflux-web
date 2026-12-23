import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { OrgVaultStatusENUM } from '@kineticflux/shared-dto/enums/index';
import { VaultStatusBanner } from './VaultStatusBanner';

describe('VaultStatusBanner', () => {
  it('renders the locked banner when ACTIVE+locked', () => {
    render(<VaultStatusBanner view={{
      status: OrgVaultStatusENUM.ACTIVE,
      kekVersion: 1, cacheState: 'locked',
      migrationPending: false, migrationPendingCount: 0, pendingKekVersion: null,
    }} />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText(/vault is locked/i)).toBeInTheDocument();
  });

  it('renders the rotation-interrupted banner when pendingKekVersion is set', () => {
    render(<VaultStatusBanner view={{
      status: OrgVaultStatusENUM.ACTIVE,
      kekVersion: 1, cacheState: 'cached',
      migrationPending: false, migrationPendingCount: 0, pendingKekVersion: 2,
    }} />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText(/rotation/i)).toBeInTheDocument();
  });

  it('prefers locked over migration-pending when both are true', () => {
    render(<VaultStatusBanner view={{
      status: OrgVaultStatusENUM.ACTIVE,
      kekVersion: 1, cacheState: 'locked',
      migrationPending: true, migrationPendingCount: 5, pendingKekVersion: null,
    }} />);
    expect(screen.getByText(/vault is locked/i)).toBeInTheDocument();
    // migration-pending text should NOT appear
    expect(screen.queryByText(/migration/i)).not.toBeInTheDocument();
  });

  it('says that nobody has shown the new token yet, whatever made it (web-910-02)', () => {
    const view = {
      status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'cached' as const,
      migrationPending: false, migrationPendingCount: 0, pendingKekVersion: null, newTokenUnconfirmedSince: '2026-12-22T10:00:00.000Z',
    };
    const { rerender } = render(<VaultStatusBanner view={view} />);
    expect(screen.getByText(/nobody has entered/i)).toBeInTheDocument();
    expect(screen.queryByText(/rotation/i)).not.toBeInTheDocument();
    rerender(<VaultStatusBanner view={{ ...view, newTokenUnconfirmedSince: null }} />);
    expect(screen.queryByText(/nobody has entered/i)).not.toBeInTheDocument();
  });
});
