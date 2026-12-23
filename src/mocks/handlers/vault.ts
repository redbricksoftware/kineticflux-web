// web/src/mocks/handlers/vault.ts
import { http, HttpResponse } from 'msw';
import { OrgVaultStatusENUM } from '@kineticflux/shared-dto/enums/index';
import { mockVaultByOrg, mockVaultOperationByOrg, defaultVaultView } from '../fixtures/vault';

export const vaultHandlers = [
  http.get('/organizations/:orgId/vault/status', ({ params }) => {
    const view = mockVaultByOrg[params.orgId as string] ?? defaultVaultView();
    return HttpResponse.json(view);
  }),

  http.get('/organizations/:orgId/vault/operations/latest', ({ params }) => {
    const operation = mockVaultOperationByOrg[params.orgId as string];
    return operation === undefined ? new HttpResponse(null, { status: 404 }) : HttpResponse.json({ operation });
  }),

  http.get('/organizations/:orgId/vault/operations/:operationId', ({ params }) => {
    const operation = mockVaultOperationByOrg[params.orgId as string];
    return operation?.operationId === params.operationId ? HttpResponse.json(operation) : new HttpResponse(null, { status: 404 });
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

  http.post('/organizations/:orgId/vault/migrate', () => {
    // Now returns 202 Accepted with operationId; SSE events signal completion.
    return HttpResponse.json({ operationId: 'mock-migrate-op-' + Date.now() }, { status: 202 });
  }),

  // Two-phase rotate: preview returns new token + freshly-split shares from HTTP body;
  // shares are NEVER included in SSE (svc stripShareData). (web-05-F4 / web-35-F2)
  http.post('/organizations/:orgId/vault/rotate/preview', ({ params }) => {
    const orgId = params.orgId as string;
    return HttpResponse.json({
      orgVaultId: 'mock-vault-' + orgId,
      organizationId: orgId,
      pendingKekVersion: 2,
      newToken: 'mock-preview-token-44chars-base58-abcdefghijkl',
      generatedToken: true,
      newShares: ['s1', 's2', 's3', 's4', 's5'],
      totalShares: 5,
      threshold: 3,
      holderHints: ['alice', 'bob', 'carol', 'dave', 'eve'],
      warning: '',
    });
  }),

  http.post('/organizations/:orgId/vault/rotate/cancel', ({ params }) => {
    const orgId = params.orgId as string;
    const cur = mockVaultByOrg[orgId] ?? defaultVaultView();
    mockVaultByOrg[orgId] = { ...cur, pendingKekVersion: null };
    return HttpResponse.json({ status: cur.status, kekVersion: cur.kekVersion });
  }),

  http.post('/organizations/:orgId/vault/rotate/commit', ({ params }) => {
    const orgId = params.orgId as string;
    const cur = mockVaultByOrg[orgId] ?? defaultVaultView();
    mockVaultByOrg[orgId] = { ...cur, kekVersion: (cur.pendingKekVersion ?? (cur.kekVersion ?? 0) + 1), pendingKekVersion: null };
    return HttpResponse.json({ operationId: 'mock-commit-op-' + Date.now() });
  }),

  http.post('/organizations/:orgId/vault/recovery-shares', ({ params }) => {
    const orgId = params.orgId as string;
    return HttpResponse.json({
      shares: ['r1', 'r2', 'r3', 'r4', 'r5'],
      threshold: 3,
      totalShares: 5,
      orgVaultId: 'mock-vault-' + orgId,
    });
  }),

  http.post('/admin/organizations/:orgId/vault/lock', ({ params }) => {
    const orgId = params.orgId as string;
    const cur = mockVaultByOrg[orgId] ?? defaultVaultView();
    mockVaultByOrg[orgId] = { ...cur, cacheState: 'locked' };
    return HttpResponse.json({ status: 'LOCKED' });
  }),
];
