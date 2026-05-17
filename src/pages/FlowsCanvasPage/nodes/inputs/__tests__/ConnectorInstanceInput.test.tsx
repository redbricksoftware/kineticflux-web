import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { ConnectorInstanceInput } from '../ConnectorInstanceInput';

vi.mock('@/api/connectors/useConnectorInstances', () => ({
  useConnectorInstances: () => ({ data: [], isLoading: false }),
}));

function renderInput(value: string = '') {
  return render(
    <MemoryRouter>
      <ConnectorInstanceInput orgId="org-1" vendor="s3" value={value} />
    </MemoryRouter>,
  );
}

describe('ConnectorInstanceInput (node-card badge)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders a "bound via Authentication panel" badge when no instance is selected', () => {
    renderInput('');
    expect(screen.getByText(/authentication panel/i)).toBeInTheDocument();
  });

  it('does not render an editable input (single source of truth is the slide-out)', () => {
    renderInput('');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('shows an unset indicator when value is empty', () => {
    renderInput('');
    expect(screen.getByText(/not set/i)).toBeInTheDocument();
  });
});

describe('ConnectorInstanceInput — with selected instance', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it('shows the selected instance name when an id is bound', async () => {
    vi.doMock('@/api/connectors/useConnectorInstances', () => ({
      useConnectorInstances: () => ({
        data: [
          {
            connectorInstanceId: 'ci-1',
            organizationId: 'org-1',
            connectorId: 'conn-s3',
            connectorVendor: 's3',
            connectorDisplayName: 'AWS S3',
            connectorIcon: null,
            connectorStatus: 'GA',
            name: 'Production S3',
            secretRefId: null,
            enabled: true,
            lastUsedAt: null,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
            createdBy: null,
          },
        ],
        isLoading: false,
      }),
    }));
    const { ConnectorInstanceInput: ReloadedComponent } = await import('../ConnectorInstanceInput');
    render(
      <MemoryRouter>
        <ReloadedComponent orgId="org-1" vendor="s3" value="ci-1" />
      </MemoryRouter>,
    );
    expect(screen.getByText('Production S3')).toBeInTheDocument();
  });
});
