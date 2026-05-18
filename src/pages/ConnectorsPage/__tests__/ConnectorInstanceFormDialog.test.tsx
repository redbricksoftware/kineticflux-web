import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CatalogConnectorDTO, ConnectorInstanceRowDTO } from '@/api/connectors';
import {
  ConnectorCategoryENUM,
  ConnectorStatusENUM,
  ConnectorAuthTypeENUM,
} from '@kineticflux/shared-dto/dist/shared/enums';

// Mock CredentialModal so we can assert wiring (vendor, mode, existingInstance,
// noDialogShell) without booting react-query catalog fetches or the credential
// schema. The vendor-specific form internals are covered by CredentialModal's
// own tests.
vi.mock('@/pages/FlowsCanvasPage/connectorInstance/CredentialModal', () => ({
  CredentialModal: ({
    vendor,
    mode,
    existingInstance,
    noDialogShell,
    onSaved,
    onClose,
  }: {
    vendor: string;
    mode: 'create' | 'edit';
    existingInstance?: { name: string; connectorInstanceId: string };
    noDialogShell?: boolean;
    onSaved: (i: { connectorInstanceId: string; name: string }) => void;
    onClose: () => void;
  }) => (
    <div data-testid="cred-modal-mock">
      <div data-testid="cred-modal-summary">
        {vendor}:{mode}:{noDialogShell ? 'noShell' : 'shell'}
        {existingInstance ? `:${existingInstance.name}` : ''}
      </div>
      <button
        type="button"
        onClick={() => onSaved({ connectorInstanceId: 'new-id', name: 'New Instance' })}
      >
        modal-save
      </button>
      <button type="button" onClick={onClose}>
        modal-close
      </button>
    </div>
  ),
}));

vi.mock('@/api/client', () => ({
  client: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

import { ConnectorInstanceFormDialog } from '../ConnectorInstanceFormDialog';

function makeCatalog(): CatalogConnectorDTO[] {
  return [
    {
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
    },
    {
      connectorId: 'conn-s3',
      vendor: 's3',
      displayName: 'AWS S3',
      category: ConnectorCategoryENUM.STORAGE,
      icon: 's3',
      authType: ConnectorAuthTypeENUM.S3_ACCESS_KEY,
      allowedAuthTypes: [ConnectorAuthTypeENUM.S3_ACCESS_KEY],
      status: ConnectorStatusENUM.GA,
      docsUrl: null,
      deprecationNote: null,
    },
  ];
}

function makeInstance(overrides: Partial<ConnectorInstanceRowDTO> = {}): ConnectorInstanceRowDTO {
  return {
    connectorInstanceId: 'ci-1',
    organizationId: 'org-1',
    connectorId: 'conn-slack',
    connectorVendor: 'slack',
    connectorDisplayName: 'Slack',
    connectorIcon: null,
    connectorStatus: ConnectorStatusENUM.GA,
    connectorAllowedAuthTypes: [ConnectorAuthTypeENUM.BOT_TOKEN],
    name: 'Production Slack',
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

function renderDialog(props: Partial<React.ComponentProps<typeof ConnectorInstanceFormDialog>> = {}) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const baseProps: React.ComponentProps<typeof ConnectorInstanceFormDialog> = {
    open: true,
    orgId: 'org-1',
    catalog: makeCatalog(),
    editing: null,
    onClose: vi.fn(),
    onSaved: vi.fn(),
    ...props,
  };
  return render(
    <QueryClientProvider client={qc}>
      <ConnectorInstanceFormDialog {...baseProps} />
    </QueryClientProvider>,
  );
}

describe('ConnectorInstanceFormDialog — Create flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the connector picker first (CredentialModal not yet mounted)', () => {
    renderDialog();
    // Picker step is visible — search box is part of ConnectorPickerStep.
    expect(screen.getByRole('searchbox')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^slack$/i })).toBeInTheDocument();
    // Modal mock is NOT yet rendered.
    expect(screen.queryByTestId('cred-modal-mock')).not.toBeInTheDocument();
  });

  it('shows the outer dialog footer (Cancel + Next) on the picker step', () => {
    renderDialog();
    expect(screen.getByTestId('dialog-footer')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /next/i })).toBeInTheDocument();
  });

  it('disables Next until a connector is picked', () => {
    renderDialog();
    expect(screen.getByRole('button', { name: /next/i })).toBeDisabled();
  });

  it('mounts CredentialModal in create mode for the picked vendor after Next', () => {
    renderDialog();
    fireEvent.click(screen.getByRole('button', { name: /^slack$/i }));
    fireEvent.click(screen.getByRole('button', { name: /next/i }));

    expect(screen.getByTestId('cred-modal-mock')).toBeInTheDocument();
    expect(screen.getByTestId('cred-modal-summary')).toHaveTextContent('slack:create:noShell');
    // Outer footer is gone — CredentialModal owns its own footer now.
    expect(screen.queryByTestId('dialog-footer')).not.toBeInTheDocument();
  });

  it('passes the picked S3 vendor through to CredentialModal', () => {
    renderDialog();
    fireEvent.click(screen.getByRole('button', { name: /aws s3/i }));
    fireEvent.click(screen.getByRole('button', { name: /next/i }));

    expect(screen.getByTestId('cred-modal-summary')).toHaveTextContent('s3:create:noShell');
  });

  it('forwards CredentialModal onSaved to the parent onSaved prop', () => {
    const onSaved = vi.fn();
    renderDialog({ onSaved });
    fireEvent.click(screen.getByRole('button', { name: /^slack$/i }));
    fireEvent.click(screen.getByRole('button', { name: /next/i }));

    fireEvent.click(screen.getByRole('button', { name: /modal-save/i }));
    expect(onSaved).toHaveBeenCalledWith({ connectorInstanceId: 'new-id', name: 'New Instance' });
  });

  it('forwards CredentialModal onClose to the parent onClose prop', () => {
    const onClose = vi.fn();
    renderDialog({ onClose });
    fireEvent.click(screen.getByRole('button', { name: /^slack$/i }));
    fireEvent.click(screen.getByRole('button', { name: /next/i }));

    fireEvent.click(screen.getByRole('button', { name: /modal-close/i }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe('ConnectorInstanceFormDialog — Edit flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('skips the picker and mounts CredentialModal in edit mode immediately', () => {
    renderDialog({ editing: makeInstance() });

    // No picker UI.
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^slack$/i })).not.toBeInTheDocument();

    // Modal mounted with edit mode and the existing instance.
    expect(screen.getByTestId('cred-modal-mock')).toBeInTheDocument();
    expect(screen.getByTestId('cred-modal-summary')).toHaveTextContent(
      'slack:edit:noShell:Production Slack',
    );
  });

  it('does not render the outer dialog footer in edit mode (modal owns it)', () => {
    renderDialog({ editing: makeInstance() });
    expect(screen.queryByTestId('dialog-footer')).not.toBeInTheDocument();
  });

  it('uses editing.connectorVendor regardless of the catalog contents', () => {
    renderDialog({
      editing: makeInstance({ connectorVendor: 'adp', connectorDisplayName: 'ADP' }),
    });
    expect(screen.getByTestId('cred-modal-summary')).toHaveTextContent(/^adp:edit:noShell:/);
  });

  it('forwards CredentialModal onSaved to the parent in edit mode', () => {
    const onSaved = vi.fn();
    renderDialog({ editing: makeInstance(), onSaved });
    fireEvent.click(screen.getByRole('button', { name: /modal-save/i }));
    expect(onSaved).toHaveBeenCalledWith({ connectorInstanceId: 'new-id', name: 'New Instance' });
  });
});

describe('ConnectorInstanceFormDialog — structural', () => {
  it('keeps the picker-step footer structurally outside the scrollable body', () => {
    renderDialog();
    const body = screen.getByTestId('dialog-body');
    const footer = screen.getByTestId('dialog-footer');
    expect(body.className).toMatch(/overflow-y-auto/);
    expect(body.className).toMatch(/flex-1/);
    expect(footer.className).toMatch(/shrink-0/);
    expect(body.contains(footer)).toBe(false);
  });
});
