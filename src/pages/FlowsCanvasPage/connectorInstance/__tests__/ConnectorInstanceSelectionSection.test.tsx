import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import {
  ConnectorCategoryENUM,
  ConnectorStatusENUM,
} from '@kineticflux/shared-dto/dist/shared/enums';
import type { ConnectorInstanceRowDTO } from '@/api/connectors';
import { ConnectorInstanceSelectionSection } from '../ConnectorInstanceSelectionSection';

function makeInstance(overrides: Partial<ConnectorInstanceRowDTO> = {}): ConnectorInstanceRowDTO {
  return {
    connectorInstanceId: 'ci-1',
    organizationId: 'org-1',
    connectorId: 'conn-s3',
    connectorVendor: 's3',
    connectorDisplayName: 'AWS S3',
    connectorIcon: null,
    connectorStatus: ConnectorStatusENUM.GA,
    connectorAllowedAuthTypes: ['S3_ACCESS_KEY' as ConnectorInstanceRowDTO['connectorAllowedAuthTypes'][0]],
    name: 'Production S3',
    secretRefId: null,
    authType: null,
    enabled: true,
    lastUsedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    createdBy: null,
    ...overrides,
  };
}

const { COMMUNICATIONS, STORAGE } = ConnectorCategoryENUM;
void COMMUNICATIONS;
void STORAGE;

function renderSection(props: Partial<React.ComponentProps<typeof ConnectorInstanceSelectionSection>> = {}) {
  const baseProps: React.ComponentProps<typeof ConnectorInstanceSelectionSection> = {
    vendor: 's3',
    vertices: props.vertices ?? [
      { nodeId: 'n1', label: 'Upload', currentInstanceId: '' },
    ],
    availableInstances: props.availableInstances ?? [makeInstance()],
    instancesLoading: false,
    readOnly: false,
    onAssignVertex: vi.fn(),
    onAssignAll: vi.fn(),
    ...props,
  };
  return render(
    <MemoryRouter>
      <ConnectorInstanceSelectionSection {...baseProps} />
    </MemoryRouter>,
  );
}

describe('ConnectorInstanceSelectionSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the vendor display name', () => {
    renderSection({ vendor: 's3' });
    // Section header — anchored to avoid matching option text like "Production S3".
    expect(screen.getByRole('heading', { name: /^s3$/i })).toBeInTheDocument();
  });

  it('renders one option per available instance once the combobox is open', () => {
    renderSection({
      availableInstances: [
        makeInstance({ connectorInstanceId: 'ci-1', name: 'Prod S3' }),
        makeInstance({ connectorInstanceId: 'ci-2', name: 'Staging S3' }),
      ],
    });
    fireEvent.focus(screen.getByRole('combobox', { name: /connection/i }));
    expect(screen.getByRole('option', { name: /prod s3/i })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /staging s3/i })).toBeInTheDocument();
  });

  it('shows an empty hint when no instances exist for the vendor', () => {
    renderSection({ availableInstances: [] });
    expect(screen.getByText(/no.*connections.*yet/i)).toBeInTheDocument();
  });

  it('shows a "Manage in Settings" link in the empty state', () => {
    renderSection({ availableInstances: [] });
    const link = screen.getByRole('link', { name: /manage in settings|new connection/i });
    expect(link).toHaveAttribute('href', expect.stringMatching(/settings\/connectors/));
  });

  it('calls onAssignAll when a single-vertex section picks an instance', () => {
    const onAssignAll = vi.fn();
    renderSection({
      vertices: [{ nodeId: 'n1', label: 'Upload', currentInstanceId: '' }],
      availableInstances: [makeInstance({ connectorInstanceId: 'ci-1', name: 'Prod S3' })],
      onAssignAll,
    });
    const input = screen.getByRole('combobox', { name: /connection/i });
    fireEvent.focus(input);
    fireEvent.mouseDown(screen.getByRole('option', { name: /prod s3/i }));
    expect(onAssignAll).toHaveBeenCalledWith('s3', 'ci-1');
  });

  it('renders per-vertex assignment dropdowns when there are 2+ vertices', () => {
    renderSection({
      vertices: [
        { nodeId: 'n1', label: 'Upload PDF', currentInstanceId: 'ci-1' },
        { nodeId: 'n2', label: 'Sign URL', currentInstanceId: 'ci-1' },
      ],
      availableInstances: [makeInstance({ connectorInstanceId: 'ci-1', name: 'Prod S3' })],
    });
    expect(screen.getByText('Upload PDF')).toBeInTheDocument();
    expect(screen.getByText('Sign URL')).toBeInTheDocument();
  });

  it('calls onAssignVertex when a per-vertex combobox picks an instance', () => {
    const onAssignVertex = vi.fn();
    renderSection({
      vertices: [
        { nodeId: 'n1', label: 'Upload', currentInstanceId: '' },
        { nodeId: 'n2', label: 'List', currentInstanceId: '' },
      ],
      availableInstances: [
        makeInstance({ connectorInstanceId: 'ci-1', name: 'Prod S3' }),
        makeInstance({ connectorInstanceId: 'ci-2', name: 'Staging S3' }),
      ],
      onAssignVertex,
    });
    const uploadCombobox = screen.getByRole('combobox', { name: 'Upload' });
    fireEvent.focus(uploadCombobox);
    fireEvent.mouseDown(screen.getByRole('option', { name: /staging s3/i }));
    expect(onAssignVertex).toHaveBeenCalledWith('s3', 'n1', 'ci-2');
  });

  it('disables selects when readOnly is true', () => {
    renderSection({ readOnly: true });
    const select = screen.getByRole('combobox', { name: /connection/i });
    expect(select).toBeDisabled();
  });

  it('shows a loading hint while instances are loading', () => {
    renderSection({ availableInstances: [], instancesLoading: true });
    expect(screen.getByText(/loading/i)).toBeInTheDocument();
  });

  it('omits disabled instances from the dropdown', () => {
    renderSection({
      availableInstances: [
        makeInstance({ connectorInstanceId: 'ci-1', name: 'Prod S3', enabled: true }),
        makeInstance({ connectorInstanceId: 'ci-2', name: 'Old S3', enabled: false }),
      ],
    });
    fireEvent.focus(screen.getByRole('combobox', { name: /connection/i }));
    expect(screen.queryByRole('option', { name: /old s3/i })).not.toBeInTheDocument();
  });
});
