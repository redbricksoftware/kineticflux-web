import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import {
  ConnectorCategoryENUM,
  ConnectorEnvironmentENUM,
  ConnectorStatusENUM,
} from '@kineticflux/shared-dto/enums/index';
import type { ConnectorInstanceRowDTO } from '@/api/connectors';
import { ConnectorInstanceSelectionSection } from '../ConnectorInstanceSelectionSection';

// useActiveOrgId reads from authStore + react-router; stub so the section can
// mount the modal in tests without bootstrapping auth.
vi.mock('@/auth/useActiveOrgId', () => ({
  useActiveOrgId: vi.fn().mockReturnValue('org-1'),
}));

// Replace CredentialModal with a stub so we can assert wiring in isolation
// without booting react-query / catalog fetches.
vi.mock('../CredentialModal', () => ({
  CredentialModal: ({
    vendor,
    mode,
    existingInstance,
    onSaved,
    onClose,
  }: {
    vendor: string;
    mode: 'create' | 'edit';
    existingInstance?: { name: string; connectorInstanceId: string };
    onSaved: (i: { connectorInstanceId: string; name: string }) => void;
    onClose: () => void;
  }) => (
    <div data-testid="cred-modal-mock">
      <div data-testid="cred-modal-title">
        {mode === 'edit'
          ? `Edit ${vendor} connection: ${existingInstance?.name ?? ''}`
          : `New ${vendor} connection`}
      </div>
      <button
        type="button"
        onClick={() => onSaved({ connectorInstanceId: 'new-id', name: 'X' })}
      >
        save
      </button>
      <button type="button" onClick={onClose}>
        close
      </button>
    </div>
  ),
}));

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
    environment: ConnectorEnvironmentENUM.PRODUCTION,
    lastTestStatus: null,
    lastTestedAt: null,
    metadata: null,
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

  it('shows a "Manage in Settings" link in the empty state for vendors outside the in-canvas-create allowlist', () => {
    renderSection({ vendor: '__out_of_allowlist__', availableInstances: [] });
    const link = screen.getByRole('link', { name: /manage in settings/i });
    expect(link).toHaveAttribute('href', expect.stringMatching(/settings\/connectors/));
  });

  // WEB-QUAL-004: supportsInCanvasCreate from the catalog fetch takes priority
  // over the legacy hardcoded allowlist in both directions.
  it('shows the in-canvas Create button for a vendor outside the legacy allowlist when the catalog says supportsInCanvasCreate=true', () => {
    renderSection({
      vendor: '__out_of_allowlist__',
      availableInstances: [],
      supportsInCanvasCreate: true,
    });
    expect(screen.getByRole('button', { name: /create/i })).toBeInTheDocument();
  });

  it('shows the "Manage in Settings" link for an allowlisted vendor when the catalog says supportsInCanvasCreate=false', () => {
    renderSection({
      vendor: 's3',
      availableInstances: [],
      supportsInCanvasCreate: false,
    });
    expect(screen.queryByRole('button', { name: /create/i })).not.toBeInTheDocument();
    const link = screen.getByRole('link', { name: /manage in settings/i });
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

  it('renders per-vertex assignment dropdowns when there are 2+ vertices and split is toggled on', () => {
    renderSection({
      vertices: [
        { nodeId: 'n1', label: 'Upload PDF', currentInstanceId: 'ci-1' },
        { nodeId: 'n2', label: 'Sign URL', currentInstanceId: 'ci-1' },
      ],
      availableInstances: [makeInstance({ connectorInstanceId: 'ci-1', name: 'Prod S3' })],
    });
    fireEvent.click(screen.getByTestId('connector-instance-split-toggle'));
    expect(screen.getByText('Upload PDF')).toBeInTheDocument();
    expect(screen.getByText('Sign URL')).toBeInTheDocument();
  });

  it('calls onAssignVertex when a per-vertex combobox picks an instance (split mode)', () => {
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
    fireEvent.click(screen.getByTestId('connector-instance-split-toggle'));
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

  describe('in-canvas create (ADP)', () => {
    it('empty state for ADP shows the Create button as primary CTA + demoted Settings link', () => {
      renderSection({
        vendor: 'adp',
        availableInstances: [],
        vertices: [{ nodeId: 'n1', label: 'Sync employees', currentInstanceId: '' }],
      });
      expect(
        screen.getByRole('button', { name: /create new adp/i }),
      ).toBeInTheDocument();
      // Settings link still present but demoted.
      const link = screen.getByRole('link', { name: /manage in settings/i });
      expect(link).toHaveAttribute('href', expect.stringMatching(/settings\/connectors/));
    });

    it('empty state for a vendor outside the in-canvas-create allowlist shows ONLY the Settings link (no Create button)', () => {
      renderSection({
        vendor: '__out_of_allowlist__',
        availableInstances: [],
      });
      expect(
        screen.queryByRole('button', { name: /create new gmail/i }),
      ).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: /manage in settings/i })).toBeInTheDocument();
    });

    it('empty state for S3 shows the in-canvas Create button as primary CTA + demoted Settings link', () => {
      renderSection({
        vendor: 's3',
        availableInstances: [],
        vertices: [{ nodeId: 'n1', label: 'Upload', currentInstanceId: '' }],
      });
      expect(
        screen.getByRole('button', { name: /create new s3/i }),
      ).toBeInTheDocument();
      const link = screen.getByRole('link', { name: /manage in settings/i });
      expect(link).toHaveAttribute('href', expect.stringMatching(/settings\/connectors/));
    });

    it('empty state for SFTP shows the in-canvas Create button as primary CTA + demoted Settings link', () => {
      renderSection({
        vendor: 'sftp',
        availableInstances: [],
        vertices: [{ nodeId: 'n1', label: 'Upload', currentInstanceId: '' }],
      });
      expect(
        screen.getByRole('button', { name: /create new sftp/i }),
      ).toBeInTheDocument();
      const link = screen.getByRole('link', { name: /manage in settings/i });
      expect(link).toHaveAttribute('href', expect.stringMatching(/settings\/connectors/));
    });

    it('empty state for OpenAI shows the in-canvas Create button (allowlist + brand-correct label)', () => {
      renderSection({
        vendor: 'openai',
        availableInstances: [],
        vertices: [{ nodeId: 'n1', label: 'Summarize', currentInstanceId: '' }],
      });
      // Brand-correct casing — VENDOR_LABEL_OVERRIDES maps 'openai' → 'OpenAI'
      // (not 'Openai' from the generic title-case fallback).
      expect(
        screen.getByRole('button', { name: /create new openai/i }),
      ).toBeInTheDocument();
    });

    it('empty state for Ollama shows the in-canvas Create button (allowlist)', () => {
      renderSection({
        vendor: 'ollama',
        availableInstances: [],
        vertices: [{ nodeId: 'n1', label: 'Summarize', currentInstanceId: '' }],
      });
      expect(
        screen.getByRole('button', { name: /create new ollama/i }),
      ).toBeInTheDocument();
    });

    it('empty state for Anthropic shows the in-canvas Create button (allowlist)', () => {
      renderSection({
        vendor: 'anthropic',
        availableInstances: [],
        vertices: [{ nodeId: 'n1', label: 'Summarize', currentInstanceId: '' }],
      });
      expect(
        screen.getByRole('button', { name: /create new anthropic/i }),
      ).toBeInTheDocument();
    });

    it('empty state for Postgres shows the in-canvas Create button (allowlist + brand-correct label)', () => {
      renderSection({
        vendor: 'postgres',
        availableInstances: [],
        vertices: [{ nodeId: 'n1', label: 'Query', currentInstanceId: '' }],
      });
      // VENDOR_LABEL_OVERRIDES maps 'postgres' → 'PostgreSQL'.
      expect(
        screen.getByRole('button', { name: /create new postgresql/i }),
      ).toBeInTheDocument();
    });

    it('empty state for MySQL shows the in-canvas Create button (allowlist + brand-correct label)', () => {
      renderSection({
        vendor: 'mysql',
        availableInstances: [],
        vertices: [{ nodeId: 'n1', label: 'Query', currentInstanceId: '' }],
      });
      // VENDOR_LABEL_OVERRIDES maps 'mysql' → 'MySQL' (not 'Mysql' from the fallback).
      expect(
        screen.getByRole('button', { name: /create new mysql/i }),
      ).toBeInTheDocument();
    });

    it('empty state for MSSQL shows the in-canvas Create button (allowlist + brand-correct label)', () => {
      renderSection({
        vendor: 'mssql',
        availableInstances: [],
        vertices: [{ nodeId: 'n1', label: 'Query', currentInstanceId: '' }],
      });
      // VENDOR_LABEL_OVERRIDES maps 'mssql' → 'Microsoft SQL Server'.
      expect(
        screen.getByRole('button', { name: /create new microsoft sql server/i }),
      ).toBeInTheDocument();
    });

    it('clicking Create on empty ADP opens the CredentialModal in create mode', () => {
      renderSection({
        vendor: 'adp',
        availableInstances: [],
        vertices: [{ nodeId: 'n1', label: 'Sync employees', currentInstanceId: '' }],
      });
      fireEvent.click(screen.getByRole('button', { name: /create new adp/i }));
      expect(screen.getByTestId('cred-modal-mock')).toBeInTheDocument();
      expect(screen.getByTestId('cred-modal-title')).toHaveTextContent(
        /new adp connection/i,
      );
    });

    it('clicking the row pencil on a populated ADP combobox opens the modal in edit mode', () => {
      renderSection({
        vendor: 'adp',
        vertices: [{ nodeId: 'n1', label: 'Sync employees', currentInstanceId: 'ci-1' }],
        availableInstances: [
          makeInstance({
            connectorInstanceId: 'ci-1',
            name: 'Prod ADP',
            connectorVendor: 'adp',
            connectorDisplayName: 'ADP',
          }),
        ],
      });
      fireEvent.focus(screen.getByRole('combobox', { name: /connection/i }));
      fireEvent.mouseDown(screen.getByTestId('connector-instance-combobox-edit-ci-1'));
      expect(screen.getByTestId('cred-modal-mock')).toBeInTheDocument();
      expect(screen.getByTestId('cred-modal-title')).toHaveTextContent(/edit adp connection: prod adp/i);
    });

    it('populated combobox for a vendor outside the in-canvas-create allowlist does NOT render an edit pencil', () => {
      renderSection({
        vendor: '__out_of_allowlist__',
        vertices: [{ nodeId: 'n1', label: 'Notify', currentInstanceId: 'ci-1' }],
        availableInstances: [
          makeInstance({
            connectorInstanceId: 'ci-1',
            name: 'Prod Connection',
            connectorVendor: '__out_of_allowlist__',
            connectorDisplayName: 'Out-of-Allowlist Vendor',
          }),
        ],
      });
      fireEvent.focus(screen.getByRole('combobox', { name: /connection/i }));
      expect(
        screen.queryByTestId('connector-instance-combobox-edit-ci-1'),
      ).not.toBeInTheDocument();
    });

    it('modal onSaved closes the modal and calls onAssignAll with the saved instance id', () => {
      const onAssignAll = vi.fn();
      renderSection({
        vendor: 'adp',
        availableInstances: [],
        vertices: [{ nodeId: 'n1', label: 'Sync employees', currentInstanceId: '' }],
        onAssignAll,
      });
      fireEvent.click(screen.getByRole('button', { name: /create new adp/i }));
      fireEvent.click(screen.getByRole('button', { name: 'save' }));
      expect(onAssignAll).toHaveBeenCalledWith('adp', 'new-id');
      // Modal closes after save.
      expect(screen.queryByTestId('cred-modal-mock')).not.toBeInTheDocument();
    });

    it('modal close button dismisses without calling onAssignAll', () => {
      const onAssignAll = vi.fn();
      renderSection({
        vendor: 'adp',
        availableInstances: [],
        vertices: [{ nodeId: 'n1', label: 'Sync employees', currentInstanceId: '' }],
        onAssignAll,
      });
      fireEvent.click(screen.getByRole('button', { name: /create new adp/i }));
      fireEvent.click(screen.getByRole('button', { name: 'close' }));
      expect(onAssignAll).not.toHaveBeenCalled();
      expect(screen.queryByTestId('cred-modal-mock')).not.toBeInTheDocument();
    });

    it('multi-vertex ADP wires Create on each per-vertex combobox', () => {
      renderSection({
        vendor: 'adp',
        vertices: [
          { nodeId: 'n1', label: 'Sync', currentInstanceId: 'ci-1' },
          { nodeId: 'n2', label: 'Upload', currentInstanceId: 'ci-1' },
        ],
        availableInstances: [
          makeInstance({ connectorInstanceId: 'ci-1', name: 'Prod ADP', connectorVendor: 'adp' }),
        ],
      });
      // Toggle into split mode to expose per-vertex comboboxes.
      fireEvent.click(screen.getByTestId('connector-instance-split-toggle'));
      // Open the second combobox and pick its inline create.
      const combos = screen.getAllByRole('combobox');
      expect(combos).toHaveLength(2);
      fireEvent.focus(combos[1]!);
      fireEvent.mouseDown(screen.getByTestId('connector-instance-combobox-create'));
      expect(screen.getByTestId('cred-modal-mock')).toBeInTheDocument();
      expect(screen.getByTestId('cred-modal-title')).toHaveTextContent(/new adp connection/i);
    });
  });

  describe('what saving the modal assigns (web-037-04)', () => {
    const assigned = (click: () => void, split: boolean) => {
      const onAssignAll = vi.fn();
      const onAssignVertex = vi.fn();
      renderSection({
        vendor: 'adp',
        vertices: [
          { nodeId: 'n1', label: 'Sync', currentInstanceId: 'ci-1' },
          { nodeId: 'n2', label: 'Upload', currentInstanceId: 'ci-2' },
        ],
        availableInstances: ['ci-1', 'ci-2'].map((id) => makeInstance({ connectorInstanceId: id, name: id, connectorVendor: 'adp' })),
        onAssignAll,
        onAssignVertex,
      });
      if (split) fireEvent.click(screen.getByTestId('connector-instance-split-toggle'));
      fireEvent.focus(screen.getAllByRole('combobox').at(-1)!);
      click();
      fireEvent.click(screen.getByRole('button', { name: 'save' }));
      return { all: onAssignAll.mock.calls, vertex: onAssignVertex.mock.calls };
    };
    const create = () => fireEvent.mouseDown(screen.getByTestId('connector-instance-combobox-create'));
    const edit = () => fireEvent.mouseDown(screen.getByTestId('connector-instance-combobox-edit-ci-2'));

    it('a new connection of one step goes to that step only', () => {
      expect(assigned(create, true)).toEqual({ all: [], vertex: [['adp', 'n2', 'new-id']] });
    });

    it('a new connection of all steps goes to all', () => {
      expect(assigned(create, false)).toEqual({ all: [['adp', 'new-id']], vertex: [] });
    });

    it.each([true, false])('an edited connection changes no assignment (split: %s)', (split) => {
      expect(assigned(edit, split)).toEqual({ all: [], vertex: [] });
    });
  });

  describe('split per node toggle (multi-vertex)', () => {
    it('does NOT render the split toggle for single-vertex sections', () => {
      renderSection({
        vertices: [{ nodeId: 'n1', label: 'Upload', currentInstanceId: '' }],
      });
      expect(
        screen.queryByTestId('connector-instance-split-toggle'),
      ).not.toBeInTheDocument();
    });

    it('multi-vertex defaults to ONE combobox (assign-all) with toggle unchecked', () => {
      renderSection({
        vertices: [
          { nodeId: 'n1', label: 'Upload', currentInstanceId: 'ci-1' },
          { nodeId: 'n2', label: 'List', currentInstanceId: 'ci-1' },
        ],
        availableInstances: [makeInstance({ connectorInstanceId: 'ci-1', name: 'Prod S3' })],
      });
      const toggle = screen.getByTestId('connector-instance-split-toggle') as HTMLInputElement;
      expect(toggle.checked).toBe(false);
      const combos = screen.getAllByRole('combobox');
      expect(combos).toHaveLength(1);
    });

    it('toggling on switches to TWO comboboxes (per-vertex rows)', () => {
      renderSection({
        vertices: [
          { nodeId: 'n1', label: 'Upload', currentInstanceId: 'ci-1' },
          { nodeId: 'n2', label: 'List', currentInstanceId: 'ci-1' },
        ],
        availableInstances: [makeInstance({ connectorInstanceId: 'ci-1', name: 'Prod S3' })],
      });
      const toggle = screen.getByTestId('connector-instance-split-toggle') as HTMLInputElement;
      fireEvent.click(toggle);
      expect(toggle.checked).toBe(true);
      expect(screen.getAllByRole('combobox')).toHaveLength(2);
    });

    it('toggling off switches back to ONE combobox', () => {
      renderSection({
        vertices: [
          { nodeId: 'n1', label: 'Upload', currentInstanceId: 'ci-1' },
          { nodeId: 'n2', label: 'List', currentInstanceId: 'ci-1' },
        ],
        availableInstances: [makeInstance({ connectorInstanceId: 'ci-1', name: 'Prod S3' })],
      });
      const toggle = screen.getByTestId('connector-instance-split-toggle') as HTMLInputElement;
      fireEvent.click(toggle);
      expect(screen.getAllByRole('combobox')).toHaveLength(2);
      fireEvent.click(toggle);
      expect(toggle.checked).toBe(false);
      expect(screen.getAllByRole('combobox')).toHaveLength(1);
    });

    it('in split mode, changing a per-vertex combobox calls onAssignVertex with the right nodeId', () => {
      const onAssignVertex = vi.fn();
      const onAssignAll = vi.fn();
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
        onAssignAll,
      });
      fireEvent.click(screen.getByTestId('connector-instance-split-toggle'));
      const uploadCombobox = screen.getByRole('combobox', { name: 'Upload' });
      fireEvent.focus(uploadCombobox);
      fireEvent.mouseDown(screen.getByRole('option', { name: /staging s3/i }));
      expect(onAssignVertex).toHaveBeenCalledWith('s3', 'n1', 'ci-2');
      expect(onAssignAll).not.toHaveBeenCalled();
    });

    it('in default (assign-all) mode, changing the single combobox calls onAssignAll (not onAssignVertex)', () => {
      const onAssignVertex = vi.fn();
      const onAssignAll = vi.fn();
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
        onAssignAll,
      });
      // No toggle click — default is assign-all.
      const input = screen.getByRole('combobox', { name: /connection/i });
      fireEvent.focus(input);
      fireEvent.mouseDown(screen.getByRole('option', { name: /staging s3/i }));
      expect(onAssignAll).toHaveBeenCalledWith('s3', 'ci-2');
      expect(onAssignVertex).not.toHaveBeenCalled();
    });

    it('ADP edit pencil works in default mode (single assign-all combobox)', () => {
      renderSection({
        vendor: 'adp',
        vertices: [
          { nodeId: 'n1', label: 'Sync', currentInstanceId: 'ci-1' },
          { nodeId: 'n2', label: 'Upload', currentInstanceId: 'ci-1' },
        ],
        availableInstances: [
          makeInstance({
            connectorInstanceId: 'ci-1',
            name: 'Prod ADP',
            connectorVendor: 'adp',
            connectorDisplayName: 'ADP',
          }),
        ],
      });
      // Default mode — should be one combobox with edit pencil.
      const combos = screen.getAllByRole('combobox');
      expect(combos).toHaveLength(1);
      fireEvent.focus(combos[0]!);
      fireEvent.mouseDown(screen.getByTestId('connector-instance-combobox-edit-ci-1'));
      expect(screen.getByTestId('cred-modal-mock')).toBeInTheDocument();
      expect(screen.getByTestId('cred-modal-title')).toHaveTextContent(/edit adp connection: prod adp/i);
    });

    it('ADP edit pencil works in split mode (per-vertex comboboxes)', () => {
      renderSection({
        vendor: 'adp',
        vertices: [
          { nodeId: 'n1', label: 'Sync', currentInstanceId: 'ci-1' },
          { nodeId: 'n2', label: 'Upload', currentInstanceId: 'ci-1' },
        ],
        availableInstances: [
          makeInstance({
            connectorInstanceId: 'ci-1',
            name: 'Prod ADP',
            connectorVendor: 'adp',
            connectorDisplayName: 'ADP',
          }),
        ],
      });
      fireEvent.click(screen.getByTestId('connector-instance-split-toggle'));
      const combos = screen.getAllByRole('combobox');
      expect(combos).toHaveLength(2);
      fireEvent.focus(combos[1]!);
      // Both rows render an edit pencil for ci-1; clicking either opens edit.
      const pencils = screen.getAllByTestId('connector-instance-combobox-edit-ci-1');
      expect(pencils.length).toBeGreaterThanOrEqual(1);
      fireEvent.mouseDown(pencils[pencils.length - 1]!);
      expect(screen.getByTestId('cred-modal-mock')).toBeInTheDocument();
      expect(screen.getByTestId('cred-modal-title')).toHaveTextContent(/edit adp connection: prod adp/i);
    });
  });
});
