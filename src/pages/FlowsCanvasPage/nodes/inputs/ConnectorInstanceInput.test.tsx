import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CanvasRunControlsProvider, NO_RUN_CONTROLS } from '../CanvasRunControlsContext';
import { ConnectorInstanceInput } from './ConnectorInstanceInput';

vi.mock('@/api/connectors/useConnectorInstances', () => ({
  useConnectorInstances: () => ({ data: [] }),
}));

describe('ConnectorInstanceInput', () => {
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
        <ConnectorInstanceInput orgId="org-1" vendor="http" value="" />
      </QueryClientProvider>,
    );
    expect(screen.getByText(/via Authentication panel/i)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
