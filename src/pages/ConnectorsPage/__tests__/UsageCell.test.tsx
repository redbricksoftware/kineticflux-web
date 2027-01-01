import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { ConnectorInstanceUsageDTO } from '@kineticflux/shared-dto/connectors/connectorInstanceUsage.dto';
import { UsageCell } from '../UsageCell';

function renderCell(usage: ConnectorInstanceUsageDTO | undefined, opts: { isLoading?: boolean } = {}) {
  return render(
    <MemoryRouter>
      <table>
        <tbody>
          <tr>
            <UsageCell usage={usage} isLoading={opts.isLoading ?? false} />
          </tr>
        </tbody>
      </table>
    </MemoryRouter>,
  );
}

describe('UsageCell', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders a dash when there is no usage data', () => {
    renderCell(undefined);
    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('renders a dash when flowCount is zero', () => {
    renderCell({ connectorInstanceId: 'ci-1', flowCount: 0, flows: [] });
    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('renders "1 flow" when flowCount is 1', () => {
    renderCell({
      connectorInstanceId: 'ci-1',
      flowCount: 1,
      flows: [{ flowId: 'f1', flowName: 'Daily exports', vertexNames: ['Upload'] }],
    });
    expect(screen.getByText(/1 flow\b/i)).toBeInTheDocument();
  });

  it('renders "3 flows" when flowCount is 3', () => {
    renderCell({
      connectorInstanceId: 'ci-1',
      flowCount: 3,
      flows: [
        { flowId: 'f1', flowName: 'A', vertexNames: ['v1'] },
        { flowId: 'f2', flowName: 'B', vertexNames: ['v2'] },
        { flowId: 'f3', flowName: 'C', vertexNames: ['v3'] },
      ],
    });
    expect(screen.getByText(/3 flows/i)).toBeInTheDocument();
  });

  it('shows flow names and vertex names when expanded', () => {
    renderCell({
      connectorInstanceId: 'ci-1',
      flowCount: 2,
      flows: [
        { flowId: 'f1', flowName: 'Daily exports', vertexNames: ['Upload', 'Sign URL'] },
        { flowId: 'f2', flowName: 'Backup', vertexNames: ['List snapshots'] },
      ],
    });
    fireEvent.click(screen.getByText(/2 flows/i));
    expect(screen.getByText('Daily exports')).toBeInTheDocument();
    expect(screen.getByText('Backup')).toBeInTheDocument();
    expect(screen.getByText(/Upload/)).toBeInTheDocument();
    expect(screen.getByText(/Sign URL/)).toBeInTheDocument();
  });

  it('renders each flow name as a link to /flows/:flowId', () => {
    renderCell({
      connectorInstanceId: 'ci-1',
      flowCount: 1,
      flows: [{ flowId: 'flow-abc', flowName: 'Daily exports', vertexNames: ['Upload'] }],
    });
    fireEvent.click(screen.getByText(/1 flow\b/i));
    const link = screen.getByRole('link', { name: /daily exports/i });
    expect(link).toHaveAttribute('href', '/flows/flow-abc');
  });

  it('shows a loading placeholder when isLoading is true', () => {
    renderCell(undefined, { isLoading: true });
    expect(screen.getByText('…')).toBeInTheDocument();
  });

  it('replaces raw UUID vertex names with a friendly step count', () => {
    renderCell({
      connectorInstanceId: 'ci-1',
      flowCount: 1,
      flows: [
        {
          flowId: 'f1',
          flowName: 'Sync job',
          vertexNames: ['HTTP Request', '01a2cd72-2676-720d-a541-cd1f291c9786', '01a2cd72-2676-720d-a541-cd1f291c9787'],
        },
      ],
    });
    fireEvent.click(screen.getByText(/1 flow\b/i));
    expect(screen.queryByText(/01a2cd72-2676-720d-a541-cd1f291c9786/)).not.toBeInTheDocument();
    expect(screen.getByText('HTTP Request (+2 steps)')).toBeInTheDocument();
  });
});
