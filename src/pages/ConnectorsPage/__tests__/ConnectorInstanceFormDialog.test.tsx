import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CatalogConnectorDTO, ConnectorInstanceRowDTO } from '@/api/connectors';
import {
  ConnectorCategoryENUM,
  ConnectorStatusENUM,
  ConnectorAuthTypeENUM,
} from '@kineticflux/shared-dto/dist/shared/enums';

vi.mock('@/api/secret-refs/useSecretRefs', () => ({
  useSecretRefs: () => ({ data: [], isLoading: false }),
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
    isSubmitting: false,
    onClose: vi.fn(),
    onCreate: vi.fn().mockResolvedValue(undefined),
    onUpdate: vi.fn().mockResolvedValue(undefined),
    ...props,
  };
  return render(
    <QueryClientProvider client={qc}>
      <ConnectorInstanceFormDialog {...baseProps} />
    </QueryClientProvider>,
  );
}

describe('ConnectorInstanceFormDialog — stepper structure', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders Step 1 of 3 initially in Create mode', () => {
    renderDialog();
    expect(screen.getByText(/step 1 of 3/i)).toBeInTheDocument();
  });

  it('keeps the footer structurally outside the scrollable body', () => {
    renderDialog();
    const body = screen.getByTestId('dialog-body');
    const footer = screen.getByTestId('dialog-footer');
    // Body scrolls; footer must NOT be inside it (otherwise it scrolls off).
    expect(body.className).toMatch(/overflow-y-auto/);
    expect(body.className).toMatch(/flex-1/);
    expect(footer.className).toMatch(/shrink-0/);
    expect(body.contains(footer)).toBe(false);
  });

  it('renders Cancel and Next buttons on Step 1', () => {
    renderDialog();
    expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /next/i })).toBeInTheDocument();
  });

  it('disables Next on Step 1 until a connector is picked', () => {
    renderDialog();
    expect(screen.getByRole('button', { name: /next/i })).toBeDisabled();
  });

  it('advances to Step 2 when a connector is picked and Next is clicked', () => {
    renderDialog();
    // Step 1 still uses the existing select-as-placeholder until wedge 2 (1.8).
    fireEvent.click(screen.getByRole('button', { name: /^slack$/i }));
    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    expect(screen.getByText(/step 2 of 3/i)).toBeInTheDocument();
  });

  it('advances to Step 3 from Step 2 when Next is clicked', () => {
    renderDialog();
    fireEvent.click(screen.getByRole('button', { name: /^slack$/i }));
    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    // Provide name so Step 2 → Step 3 is valid.
    const nameInput = screen.getByLabelText(/^name$/i);
    fireEvent.change(nameInput, { target: { value: 'Production Slack' } });
    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    expect(screen.getByText(/step 3 of 3/i)).toBeInTheDocument();
  });

  it('Back button on Step 2 returns to Step 1', () => {
    renderDialog();
    fireEvent.click(screen.getByRole('button', { name: /^slack$/i }));
    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    fireEvent.click(screen.getByRole('button', { name: /back/i }));
    expect(screen.getByText(/step 1 of 3/i)).toBeInTheDocument();
  });

  it('shows Create button (not Next) on Step 3', () => {
    renderDialog();
    fireEvent.click(screen.getByRole('button', { name: /^slack$/i }));
    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    fireEvent.change(screen.getByLabelText(/^name$/i), { target: { value: 'Production Slack' } });
    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    expect(screen.getByRole('button', { name: /create connector/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^next$/i })).not.toBeInTheDocument();
  });
});

describe('ConnectorInstanceFormDialog — BOT_TOKEN (Slack)', () => {
  it('renders SlackBotTokenCredentialsForm when connector.authType === BOT_TOKEN on Step 2', () => {
    renderDialog();
    // Step 1: pick Slack (BOT_TOKEN connector)
    fireEvent.click(screen.getByRole('button', { name: /^slack$/i }));
    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    // Now on Step 2 — should render the bot token field, NOT the SecretRef select
    expect(screen.getByLabelText(/bot token/i)).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /secret/i })).not.toBeInTheDocument();
  });
});

describe('ConnectorInstanceFormDialog — Edit mode', () => {
  it('skips Step 1 and opens directly on the configure step', () => {
    renderDialog({ editing: makeInstance() });
    // Edit mode has no stepper indicator (one-step form per spec §2.2 Edit).
    expect(screen.queryByText(/step 1 of 3/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/step 3 of 3/i)).not.toBeInTheDocument();
    // Vendor is locked — display name shown as text, not as a picker.
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^slack$/i })).not.toBeInTheDocument();
    expect(screen.getByText('Slack')).toBeInTheDocument();
  });

  it('shows Save Changes (not Next or Create) in Edit mode', () => {
    renderDialog({ editing: makeInstance() });
    expect(screen.getByRole('button', { name: /save changes/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^next$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /create connector/i })).not.toBeInTheDocument();
  });

  it('keeps footer structurally outside scroll region in Edit mode too', () => {
    renderDialog({ editing: makeInstance() });
    const body = screen.getByTestId('dialog-body');
    const footer = screen.getByTestId('dialog-footer');
    expect(body.className).toMatch(/overflow-y-auto/);
    expect(footer.className).toMatch(/shrink-0/);
    expect(body.contains(footer)).toBe(false);
  });
});
