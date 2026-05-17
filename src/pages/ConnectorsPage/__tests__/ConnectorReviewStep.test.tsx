import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  ConnectorCategoryENUM,
  ConnectorStatusENUM,
  ConnectorAuthTypeENUM,
} from '@kineticflux/shared-dto/dist/shared/enums';
import type { CatalogConnectorDTO } from '@/api/connectors';

vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

import { client } from '@/api/client';
import { ConnectorReviewStep } from '../ConnectorReviewStep';

const slack: CatalogConnectorDTO = {
  connectorId: 'conn-slack',
  vendor: 'slack',
  displayName: 'Slack',
  category: ConnectorCategoryENUM.COMMUNICATIONS,
  icon: 'slack',
  authType: ConnectorAuthTypeENUM.BOT_TOKEN,
  allowedAuthTypes: [ConnectorAuthTypeENUM.BOT_TOKEN],
  status: ConnectorStatusENUM.GA,
  docsUrl: null,
  deprecationNote: null,
};

function makeQC() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function renderStep(props: Partial<React.ComponentProps<typeof ConnectorReviewStep>> = {}) {
  return render(
    <QueryClientProvider client={makeQC()}>
      <ConnectorReviewStep
        orgId="org-1"
        connector={props.connector ?? slack}
        name={props.name ?? 'Production Slack'}
        credsJson={props.credsJson}
        metadata={props.metadata}
      />
    </QueryClientProvider>,
  );
}

describe('ConnectorReviewStep', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the connector display name in the summary', () => {
    renderStep();
    expect(screen.getByText('Slack')).toBeInTheDocument();
  });

  it('renders the instance name in the summary', () => {
    renderStep({ name: 'Production Slack' });
    expect(screen.getByText('Production Slack')).toBeInTheDocument();
  });

  it('renders a Test connection button', () => {
    renderStep();
    expect(screen.getByRole('button', { name: /test connection/i })).toBeInTheDocument();
  });

  it('calls POST /organizations/:orgId/connectors/instances/preview-test when the test button is clicked', async () => {
    (client.post as ReturnType<typeof vi.fn>).mockResolvedValue({ data: { ok: true } });
    renderStep({ credsJson: { botToken: 'xoxb-secret' } });

    fireEvent.click(screen.getByRole('button', { name: /test connection/i }));

    await waitFor(() => {
      expect(client.post).toHaveBeenCalledWith(
        '/organizations/org-1/connectors/instances/preview-test',
        expect.objectContaining({ connectorId: 'conn-slack', credsJson: { botToken: 'xoxb-secret' } }),
      );
    });
  });

  it('shows a success message when the probe returns ok=true', async () => {
    (client.post as ReturnType<typeof vi.fn>).mockResolvedValue({ data: { ok: true } });
    renderStep();

    fireEvent.click(screen.getByRole('button', { name: /test connection/i }));

    await waitFor(() => {
      expect(screen.getByText(/connection successful/i)).toBeInTheDocument();
    });
  });

  it('shows the failure message when the probe returns ok=false', async () => {
    (client.post as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { ok: false, message: 'HeadBucket failed: AccessDenied' },
    });
    renderStep();

    fireEvent.click(screen.getByRole('button', { name: /test connection/i }));

    await waitFor(() => {
      expect(screen.getByText(/HeadBucket failed: AccessDenied/i)).toBeInTheDocument();
    });
  });

  it('falls back to a generic failure message when the probe returns ok=false with no message', async () => {
    (client.post as ReturnType<typeof vi.fn>).mockResolvedValue({ data: { ok: false } });
    renderStep();

    fireEvent.click(screen.getByRole('button', { name: /test connection/i }));

    await waitFor(() => {
      expect(screen.getByText(/connection failed/i)).toBeInTheDocument();
    });
  });

  it('shows a network failure message when the probe call throws', async () => {
    (client.post as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('network down'));
    renderStep();

    fireEvent.click(screen.getByRole('button', { name: /test connection/i }));

    await waitFor(() => {
      expect(screen.getByText(/failed to reach the server/i)).toBeInTheDocument();
    });
  });
});
