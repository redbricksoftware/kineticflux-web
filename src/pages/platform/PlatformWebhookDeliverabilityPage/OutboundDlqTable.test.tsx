import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { setupI18nForTests } from '@/i18n/testUtils';
import { OutboundDlqTable } from './OutboundDlqTable';
import {
  WebhookDeliveryResultENUM,
  type OutboundDlqRowDTO,
} from '@/api/platform/platformWebhookDeliverability.types';

setupI18nForTests();

const row: OutboundDlqRowDTO = {
  webhookDeliveryId: 'wd-1',
  receivedAt: '2026-07-01T00:00:00.000Z',
  organizationId: 'org-1',
  organizationName: 'Acme',
  flowId: 'flow-1',
  flowName: 'My Flow',
  flowRunId: 'run-1',
  status: 500,
  result: WebhookDeliveryResultENUM.ACCEPTED,
  errorMessage: null,
};

function renderInRouter(ui: React.ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe('OutboundDlqTable drill link (WEB-BUG-011)', () => {
  it('links the timestamp to the registered run-inspect route, not the 404ing /flows/:flowId/runs/:flowRunId path', () => {
    renderInRouter(<OutboundDlqTable rows={[row]} />);

    const link = screen.getByRole('link', { name: /2026/i });
    expect(link.getAttribute('href')).toBe('/organizations/org-1/runs/run-1/inspect');
  });
});
