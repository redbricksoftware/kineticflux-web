// web/src/mocks/handlers/vault.ts
import { http, HttpResponse } from 'msw';
import { OrgVaultStatusENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { mockVaultByOrg, defaultVaultView } from '../fixtures/vault';

export const vaultHandlers = [
  http.get('/organizations/:orgId/vault/status', ({ params }) => {
    const view = mockVaultByOrg[params.orgId as string] ?? defaultVaultView();
    return HttpResponse.json(view);
  }),

  http.post('/organizations/:orgId/vault/initialize', ({ params }) => {
    const orgId = params.orgId as string;
    mockVaultByOrg[orgId] = {
      ...defaultVaultView(),
      status: OrgVaultStatusENUM.ACTIVE,
      kekVersion: 1,
      cacheState: 'cached',
    };
    return HttpResponse.json({
      orgVaultId: 'mock-vault-' + orgId,
      status: OrgVaultStatusENUM.ACTIVE,
      kekVersion: 1,
      sharesGenerated: 0,
      generatedToken: 'mock-generated-token-44chars-base58-abcdefghi',
    }, { status: 201 });
  }),

  http.post('/organizations/:orgId/vault/verify-token', () =>
    HttpResponse.json({ valid: true }),
  ),

  http.post('/organizations/:orgId/vault/rotate', ({ params }) => {
    const orgId = params.orgId as string;
    const cur = mockVaultByOrg[orgId] ?? defaultVaultView();
    mockVaultByOrg[orgId] = { ...cur, kekVersion: (cur.kekVersion ?? 0) + 1, pendingKekVersion: null };
    return HttpResponse.json({
      orgVaultId: 'mock-vault-' + orgId,
      kekVersion: mockVaultByOrg[orgId].kekVersion,
      rotatedAt: new Date().toISOString(),
    });
  }),

  http.post('/organizations/:orgId/vault/resume-rotation', ({ params }) => {
    const orgId = params.orgId as string;
    const cur = mockVaultByOrg[orgId] ?? defaultVaultView();
    mockVaultByOrg[orgId] = {
      ...cur,
      kekVersion: cur.pendingKekVersion ?? cur.kekVersion,
      pendingKekVersion: null,
    };
    return HttpResponse.json({
      orgVaultId: 'mock-vault-' + orgId,
      kekVersion: mockVaultByOrg[orgId].kekVersion,
      rotatedAt: new Date().toISOString(),
    });
  }),

  http.post('/organizations/:orgId/vault/lock', ({ params }) => {
    const orgId = params.orgId as string;
    const cur = mockVaultByOrg[orgId] ?? defaultVaultView();
    mockVaultByOrg[orgId] = { ...cur, cacheState: 'locked' };
    return HttpResponse.json({ status: 'LOCKED' });
  }),

  http.post('/organizations/:orgId/vault/recover', ({ params }) => {
    const orgId = params.orgId as string;
    const cur = mockVaultByOrg[orgId] ?? defaultVaultView();
    mockVaultByOrg[orgId] = {
      ...cur,
      status: OrgVaultStatusENUM.ACTIVE,
      kekVersion: (cur.kekVersion ?? 0) + 1,
      cacheState: 'cached',
      pendingKekVersion: null,
    };
    return HttpResponse.json({
      orgVaultId: 'mock-vault-' + orgId,
      status: OrgVaultStatusENUM.ACTIVE,
      kekVersion: mockVaultByOrg[orgId].kekVersion,
      generatedToken: 'mock-recovered-token-44chars-base58-abcdefghi',
    });
  }),

  http.post('/organizations/:orgId/vault/migrate', ({ params }) => {
    const orgId = params.orgId as string;
    const cur = mockVaultByOrg[orgId] ?? defaultVaultView();
    mockVaultByOrg[orgId] = { ...cur, migrationPending: false, migrationPendingCount: 0 };
    return HttpResponse.json({ queued: true });
  }),
];
