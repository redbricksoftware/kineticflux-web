// web/src/mocks/fixtures/vault.ts
import { OrgVaultStatusENUM } from '@kineticflux/shared-dto/enums/index';
import type { VaultStatusView } from '@/api/orgVault';
import type { VaultOperation } from '@/api/vaultOperations';

export const mockVaultByOrg: Record<string, VaultStatusView> = {};

export function setMockVault(orgId: string, view: VaultStatusView): void {
  mockVaultByOrg[orgId] = view;
}

/** What svc says of the operations: null is one without any, undefined an older svc. */
export const mockVaultOperationByOrg: Record<string, VaultOperation | null> = {};

export function setMockVaultOperation(orgId: string, operation: VaultOperation | null): void {
  mockVaultOperationByOrg[orgId] = operation;
}

export function mockVaultOperation(over: Partial<VaultOperation> = {}): VaultOperation {
  return { operationId: 'op-1', kind: 'rotation', status: 'running', startedAt: '2026-12-22T10:00:00Z', endedAt: null, done: 0, failed: 0, total: 0, error: null, ...over };
}

export function resetMockVaults(): void {
  for (const k of Object.keys(mockVaultOperationByOrg)) delete mockVaultOperationByOrg[k];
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
