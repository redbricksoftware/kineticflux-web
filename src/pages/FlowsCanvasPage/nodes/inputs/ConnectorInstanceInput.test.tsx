import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CanvasRunControlsProvider, NO_RUN_CONTROLS } from '../CanvasRunControlsContext';
import { ConnectorInstanceInput } from './ConnectorInstanceInput';

const mockUseConnectorInstances = vi.fn();

vi.mock('@/api/connectors/useConnectorInstances', () => ({
  useConnectorInstances: (...args: unknown[]) => mockUseConnectorInstances(...args),
}));

describe('ConnectorInstanceInput', () => {
  beforeEach(() => {
    mockUseConnectorInstances.mockReturnValue({ data: [], isLoading: false });
  });

  it('renders an interactive button that opens the Authentication panel when callback is provided', () => {
    const onOpenAuthPanel = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <CanvasRunControlsProvider value={{ ...NO_RUN_CONTROLS, onOpenAuthPanel }}>
          <ConnectorInstanceInput orgId="org-1" vendor="http" value="" />
        </CanvasRunControlsProvider>
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: /via Authentication panel/i }));
    expect(onOpenAuthPanel).toHaveBeenCalledTimes(1);
  });

  it('renders passive text when no callback is provided', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <CanvasRunControlsProvider value={{ ...NO_RUN_CONTROLS }}>
          <ConnectorInstanceInput orgId="org-1" vendor="http" value="" />
        </CanvasRunControlsProvider>
      </QueryClientProvider>,
    );
    expect(screen.getByText(/via Authentication panel/i)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('makes the whole card clickable to open the step panel connection picker when onOpenNodeConnection is provided', () => {
    const onOpenNodeConnection = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <CanvasRunControlsProvider value={{ ...NO_RUN_CONTROLS, onOpenNodeConnection }}>
          <ConnectorInstanceInput
            orgId="org-1"
            vendor="generic_http"
            value=""
            nodeId="n1"
            inputName="connectorInstanceId"
            optional
          />
        </CanvasRunControlsProvider>
      </QueryClientProvider>,
    );
    const badge = screen.getByRole('button', { name: 'No connection (public address)' });
    expect(screen.queryByText(/via Authentication panel/i)).not.toBeInTheDocument();
    fireEvent.click(badge);
    expect(onOpenNodeConnection).toHaveBeenCalledWith('n1', 'connectorInstanceId');
  });

  it('uses plain "No connection" for optional non-HTTP vendors', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <CanvasRunControlsProvider value={{ ...NO_RUN_CONTROLS, onOpenNodeConnection: vi.fn() }}>
          <ConnectorInstanceInput
            orgId="org-1"
            vendor="s3"
            value=""
            nodeId="n1"
            inputName="connectorInstanceId"
            optional
          />
        </CanvasRunControlsProvider>
      </QueryClientProvider>,
    );
    expect(screen.getByRole('button', { name: 'No connection' })).toBeInTheDocument();
    expect(screen.queryByText(/public address/i)).not.toBeInTheDocument();
  });

  it('shows warning "Connection not found" for a deleted optional connection instead of "No connection"', () => {
    mockUseConnectorInstances.mockReturnValue({ data: [], isLoading: false });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <CanvasRunControlsProvider value={{ ...NO_RUN_CONTROLS, onOpenNodeConnection: vi.fn() }}>
          <ConnectorInstanceInput
            orgId="org-1"
            vendor="generic_http"
            value="gone-id"
            nodeId="n1"
            inputName="connectorInstanceId"
            optional
          />
        </CanvasRunControlsProvider>
      </QueryClientProvider>,
    );
    const badge = screen.getByRole('button', { name: 'Connection not found' });
    expect(badge).toHaveAttribute('data-status', 'missing');
    expect(badge.className).toContain('amber');
    expect(screen.queryByText(/no connection/i)).not.toBeInTheDocument();
  });

  it('shows warning with switched-off label when the bound connection is disabled', () => {
    mockUseConnectorInstances.mockReturnValue({
      data: [{ connectorInstanceId: 'ci-off', connectorVendor: 'generic_http', name: 'Old HTTP', enabled: false }],
      isLoading: false,
    });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <CanvasRunControlsProvider value={{ ...NO_RUN_CONTROLS, onOpenNodeConnection: vi.fn() }}>
          <ConnectorInstanceInput
            orgId="org-1"
            vendor="generic_http"
            value="ci-off"
            nodeId="n1"
            inputName="connectorInstanceId"
            optional
          />
        </CanvasRunControlsProvider>
      </QueryClientProvider>,
    );
    const badge = screen.getByRole('button', { name: 'Old HTTP (switched off)' });
    expect(badge).toHaveAttribute('data-status', 'disabled');
    expect(badge.className).toContain('amber');
    expect(screen.queryByText(/no connection/i)).not.toBeInTheDocument();
  });

  it('shows loading state and neither "No connection" nor "Connection not found" while connections load', () => {
    mockUseConnectorInstances.mockReturnValue({ data: undefined, isLoading: true });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <CanvasRunControlsProvider value={{ ...NO_RUN_CONTROLS, onOpenNodeConnection: vi.fn() }}>
          <ConnectorInstanceInput
            orgId="org-1"
            vendor="generic_http"
            value="ci-1"
            nodeId="n1"
            inputName="connectorInstanceId"
            optional
          />
        </CanvasRunControlsProvider>
      </QueryClientProvider>,
    );
    const badge = screen.getByRole('button', { name: /loading connections/i });
    expect(badge).toHaveAttribute('data-status', 'loading');
    expect(screen.queryByText(/no connection/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/not found/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/switched off/i)).not.toBeInTheDocument();
  });
});
