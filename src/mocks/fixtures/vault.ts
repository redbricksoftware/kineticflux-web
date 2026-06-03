// web/src/mocks/fixtures/vault.ts
import { OrgVaultStatusENUM } from '@kineticflux/shared-dto/enums/index';
import type { VaultStatusView } from '@/api/orgVault';

export const mockVaultByOrg: Record<string, VaultStatusView> = {};

export function setMockVault(orgId: string, view: VaultStatusView): void {
  mockVaultByOrg[orgId] = view;
}

export function resetMockVaults(): void {
  for (const k of Object.keys(mockVaultByOrg)) delete mockVaultByOrg[k];
}

export function defaultVaultView(): VaultStatusView {
  return {
    status: OrgVaultStatusENUM.UNINITIALIZED,
    kekVersion: null,
    cacheState: 'locked',
    migrationPending: false,
    migrationPendingCount: 0,
    pendingKekVersion: null,
    recoveryThreshold: null,
    recoveryTotalShares: null,
  };
}
