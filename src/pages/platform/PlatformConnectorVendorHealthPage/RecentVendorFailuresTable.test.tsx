import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { setupI18nForTests } from '@/i18n/testUtils';
import { RecentVendorFailuresTable } from './RecentVendorFailuresTable';
import {
  VertexResultStatusENUM,
  type VendorFailureRowDTO,
} from '@/api/platform/platformConnectorVendorHealth.types';

setupI18nForTests();

const row: VendorFailureRowDTO = {
  flowRunVertexResultId: 'vr-1',
  organizationId: 'org-1',
  organizationName: 'Acme',
  flowId: 'flow-1',
  flowName: 'My Flow',
  flowRunId: 'run-1',
  vendor: 'slack',
  componentId: 'SlackPostMessage',
  status: VertexResultStatusENUM.FAILED,
  errorCode: 'RATE_LIMITED',
  errorType: null,
  errorMessage: null,
  createdAt: '2026-07-01T00:00:00.000Z',
};

function renderInRouter(ui: React.ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe('RecentVendorFailuresTable flow link (WEB-BUG-012)', () => {
  it('links the flow name to the platform cross-org flow route, not the org-scoped canvas path', () => {
    renderInRouter(<RecentVendorFailuresTable rows={[row]} />);

    const link = screen.getByRole('link', { name: row.flowName! });
    expect(link.getAttribute('href')).toBe('/platform/flows/org-1/flow-1');
  });

  it('still links the timestamp to the registered run-inspect route', () => {
    renderInRouter(<RecentVendorFailuresTable rows={[row]} />);

    const link = screen.getByRole('link', { name: /2026/i });
    expect(link.getAttribute('href')).toBe('/organizations/org-1/runs/run-1/inspect');
  });
});
