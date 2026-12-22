import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router';
import { server } from '@/mocks/server';
import { PlatformRunDetailPage } from './PlatformRunDetailPage';

describe('PlatformRunDetailPage', () => {
  it('shows attempts out of maxRetries, which already counts the first one', async () => {
    server.use(
      http.get('/platform/runs/run-1', () =>
        HttpResponse.json({
          flowRunId: 'run-1',
          organizationId: 'org-1',
          organizationName: 'Acme',
          externalOrgId: null,
          flowId: 'flow-1',
          flowName: 'Nightly import',
          flowVersionId: null,
          status: 'FAILED',
          triggeredBy: 'MANUAL',
          enqueuedAt: '2026-12-22T00:00:00.000Z',
          startedAt: null,
          finishedAt: null,
          attempt: 3,
          maxRetries: 3,
          totalCostMicros: '0',
          error: null,
        }),
      ),
    );
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={['/platform/runs/run-1']}>
          <Routes>
            <Route path="/platform/runs/:flowRunId" element={<PlatformRunDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText('3 / 3')).toBeInTheDocument();
  });
});
