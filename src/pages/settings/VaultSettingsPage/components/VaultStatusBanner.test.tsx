import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { OrgVaultStatusENUM } from '@kineticflux/shared-dto/dist/shared/enums';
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
});
