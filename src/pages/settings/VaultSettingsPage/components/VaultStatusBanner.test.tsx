import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { OrgVaultStatusENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { VaultStatusBanner } from './VaultStatusBanner';

// i18n test setup returns keys (e.g. t('card.banner.locked') → 'card.banner.locked').
// Tests assert on i18n keys — copy changes don't break tests.

describe('VaultStatusBanner', () => {
  it('renders the locked banner when ACTIVE+locked', () => {
    render(<VaultStatusBanner view={{
      status: OrgVaultStatusENUM.ACTIVE,
      kekVersion: 1, cacheState: 'locked',
      migrationPending: false, migrationPendingCount: 0, pendingKekVersion: null,
    }} />);
    expect(screen.getByText('card.banner.locked')).toBeInTheDocument();
  });

  it('renders the rotation-interrupted banner when pendingKekVersion is set', () => {
    render(<VaultStatusBanner view={{
      status: OrgVaultStatusENUM.ACTIVE,
      kekVersion: 1, cacheState: 'cached',
      migrationPending: false, migrationPendingCount: 0, pendingKekVersion: 2,
    }} />);
    expect(screen.getByText('card.banner.rotationInterrupted')).toBeInTheDocument();
  });

  it('prefers locked over migration-pending when both are true', () => {
    render(<VaultStatusBanner view={{
      status: OrgVaultStatusENUM.ACTIVE,
      kekVersion: 1, cacheState: 'locked',
      migrationPending: true, migrationPendingCount: 5, pendingKekVersion: null,
    }} />);
    expect(screen.getByText('card.banner.locked')).toBeInTheDocument();
    expect(screen.queryByText('card.banner.migrationPending')).not.toBeInTheDocument();
  });
});
