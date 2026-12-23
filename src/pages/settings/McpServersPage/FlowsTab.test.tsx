import type { ReactElement } from 'react';
import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { McpServerModeENUM, McpServerFlowKindENUM } from '@kineticflux/shared-dto/enums/index';
import type { EligibleFlowDTO, McpServerDetailResponseDTO } from '@/api/mcp-servers';
import { FlowsTab } from './FlowsTab';
import texts from '@/i18n/resources/en/mcp-servers.json';
import { MCP_FLOW_INELIGIBILITY_REASONS } from '@kineticflux/shared-dto/mcp-server/mcpServerFlow.constants';

vi.mock('@/api/mcp-servers/useMcpServers', () => ({
  useEligibleFlows: vi.fn(),
}));

vi.mock('@/api/mcp-servers/useMcpServerMutations', () => ({
  useAssignFlow: vi.fn(),
  useRemoveFlow: vi.fn(),
}));

vi.mock('@/stores/alertStore', () => ({
  useAlertStore: vi.fn(),
}));

const serversApi = await import('@/api/mcp-servers/useMcpServers');
const mutationsApi = await import('@/api/mcp-servers/useMcpServerMutations');
const alertMod = await import('@/stores/alertStore');

const mocks = {
  useEligibleFlows: serversApi.useEligibleFlows as unknown as Mock,
  useAssignFlow: mutationsApi.useAssignFlow as unknown as Mock,
  useRemoveFlow: mutationsApi.useRemoveFlow as unknown as Mock,
  useAlertStore: alertMod.useAlertStore as unknown as Mock,
};

const pushAlert = vi.fn();
const assignMutate = vi.fn();
const removeMutate = vi.fn();

function wrap(ui: ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{ui}</QueryClientProvider>;
}

const makeServer = (overrides: Partial<McpServerDetailResponseDTO> = {}): McpServerDetailResponseDTO => ({
  mcpServerId: 's-1',
  organizationId: 'org-1',
  name: 'Support Tools',
  slug: 'support-tools',
  canonicalUrl: 'https://app.kineticflux.com/organizations/org-1/mcp/support-tools',
  description: null,
  mode: McpServerModeENUM.SELECTED,
  syncTimeoutMs: 30000,
  isEnabled: true,
  toolCount: 0,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
  tools: [],
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.useEligibleFlows.mockReturnValue({ data: [], isLoading: false, isError: false });
  mocks.useAssignFlow.mockReturnValue({ mutate: assignMutate, isPending: false });
  mocks.useRemoveFlow.mockReturnValue({ mutate: removeMutate, isPending: false });
  mocks.useAlertStore.mockImplementation((selector: (s: { push: Mock }) => unknown) =>
    selector({ push: pushAlert }),
  );
});

describe('FlowsTab — current toolset preview', () => {
  it('renders each tool from the detail response (name, description, flow, input fields)', () => {
    const server = makeServer({
      tools: [
        {
          toolName: 'get_worker',
          description: 'Fetch a worker record',
          flowId: 'f-1',
          flowName: 'Get Worker',
          inputFields: ['workerId'],
        },
      ],
    });
    render(wrap(<FlowsTab orgId="org-1" server={server} canManage />));

    expect(screen.getByText('get_worker')).toBeInTheDocument();
    expect(screen.getByText('Fetch a worker record')).toBeInTheDocument();
    expect(screen.getByText(/get worker/i)).toBeInTheDocument();
    expect(screen.getByText(/workerid/i)).toBeInTheDocument();
  });

  it('shows an empty message when no tools are exposed', () => {
    render(wrap(<FlowsTab orgId="org-1" server={makeServer({ tools: [] })} canManage />));
    expect(screen.getByText(/no tools are currently exposed/i)).toBeInTheDocument();
  });
});

describe('FlowsTab — eligible-flow picker', () => {
  const flows: EligibleFlowDTO[] = [
    { flowId: 'f-pub', flowName: 'Not Published Flow', eligible: false, reason: 'NOT_PUBLISHED' },
    { flowId: 'f-call', flowName: 'Not Callable Flow', eligible: false, reason: 'NOT_CALLABLE' },
    { flowId: 'f-ok', flowName: 'Eligible Flow', eligible: true },
  ];

  it('annotates ineligible flows with a human-readable reason and never renders a PRIVATE reason', () => {
    mocks.useEligibleFlows.mockReturnValue({ data: flows, isLoading: false, isError: false });
    render(wrap(<FlowsTab orgId="org-1" server={makeServer()} canManage />));

    expect(
      within(screen.getByRole('group', { name: 'Not Published Flow' })).getByText(/^not published$/i),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('group', { name: 'Not Callable Flow' })).getByText(
        /^not callable \(no input trigger\)$/i,
      ),
    ).toBeInTheDocument();
    // §15: no PRIVATE/PUBLIC affordance.
    expect(screen.queryByText(/private/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/public/i)).not.toBeInTheDocument();
  });

  it.each(MCP_FLOW_INELIGIBILITY_REASONS)('has words for the reason %s', (reason) => {
    expect(Object.keys(texts.detail.flows.reason)).toContain(reason);
  });

  it('lets an attached flow that is not published any more be removed, but not edited (web-058-02)', async () => {
    const attached = { ...flows[0]!, assignment: { kind: McpServerFlowKindENUM.INCLUDE, toolName: null, toolDescription: null, enabled: true } } as EligibleFlowDTO;
    mocks.useEligibleFlows.mockReturnValue({ data: [attached], isLoading: false, isError: false });
    render(wrap(<FlowsTab orgId="org-1" server={makeServer()} canManage />));
    const row = within(screen.getByRole('group', { name: 'Not Published Flow' }));
    expect(row.getByText('Included')).toBeInTheDocument();
    expect(row.getByText('Not published')).toBeInTheDocument();
    expect(row.queryByRole('textbox')).not.toBeInTheDocument();
    await userEvent.setup().click(row.getByRole('button', { name: 'Remove' }));
    expect(removeMutate).toHaveBeenCalledTimes(1);
  });

  it('lets a flow be kept out before it is published, and taken in again (web-058-02)', async () => {
    const user = userEvent.setup();
    const excluded = { ...flows[1]!, assignment: { kind: McpServerFlowKindENUM.EXCLUDE, toolName: null, toolDescription: null, enabled: true } } as EligibleFlowDTO;
    mocks.useEligibleFlows.mockReturnValue({ data: [flows[0]!, excluded], isLoading: false, isError: false });
    render(wrap(<FlowsTab orgId="org-1" server={makeServer({ mode: McpServerModeENUM.ALL_EXCEPT })} canManage />));
    const open = within(screen.getByRole('group', { name: 'Not Published Flow' }));
    expect(open.queryByText('Included by default')).not.toBeInTheDocument();
    await user.click(open.getByRole('button', { name: 'Exclude' }));
    expect(assignMutate.mock.calls[0]![0]).toMatchObject({ flowId: 'f-pub', body: { kind: McpServerFlowKindENUM.EXCLUDE } });
    await user.click(within(screen.getByRole('group', { name: 'Not Callable Flow' })).getByRole('button', { name: 'Include again' }));
    expect(removeMutate).toHaveBeenCalledTimes(1);
  });

  it('does not offer an assign action for an ineligible flow', () => {
    mocks.useEligibleFlows.mockReturnValue({ data: flows, isLoading: false, isError: false });
    render(wrap(<FlowsTab orgId="org-1" server={makeServer()} canManage />));

    const row = within(screen.getByRole('group', { name: 'Not Published Flow' }));
    expect(row.queryByRole('button')).not.toBeInTheDocument();
  });

  it('offers an Add action for an eligible unassigned flow in SELECTED mode, assigning INCLUDE', async () => {
    mocks.useEligibleFlows.mockReturnValue({ data: flows, isLoading: false, isError: false });
    const user = userEvent.setup();
    render(wrap(<FlowsTab orgId="org-1" server={makeServer({ mode: McpServerModeENUM.SELECTED })} canManage />));

    const row = within(screen.getByRole('group', { name: 'Eligible Flow' }));
    await user.click(row.getByRole('button', { name: /add/i }));

    expect(assignMutate).toHaveBeenCalledWith(
      { mcpServerId: 's-1', flowId: 'f-ok', body: { kind: McpServerFlowKindENUM.INCLUDE } },
      expect.anything(),
    );
  });

  it('hides write actions when canManage is false', () => {
    mocks.useEligibleFlows.mockReturnValue({ data: flows, isLoading: false, isError: false });
    render(
      wrap(<FlowsTab orgId="org-1" server={makeServer({ mode: McpServerModeENUM.SELECTED })} canManage={false} />),
    );

    const row = within(screen.getByRole('group', { name: 'Eligible Flow' }));
    expect(row.queryByRole('button', { name: /add/i })).not.toBeInTheDocument();
  });
});

describe('FlowsTab — per-row override editors', () => {
  const assignedFlow: EligibleFlowDTO = {
    flowId: 'f-ok',
    flowName: 'Eligible Flow',
    eligible: true,
    assignment: { kind: McpServerFlowKindENUM.INCLUDE, toolName: null, toolDescription: null, enabled: true },
  };

  it('saves toolName/toolDescription overrides via the assign mutation (full-replace PUT)', async () => {
    mocks.useEligibleFlows.mockReturnValue({ data: [assignedFlow], isLoading: false, isError: false });
    const user = userEvent.setup();
    render(wrap(<FlowsTab orgId="org-1" server={makeServer({ mode: McpServerModeENUM.SELECTED })} canManage />));

    const row = within(screen.getByRole('group', { name: 'Eligible Flow' }));
    await user.type(row.getByLabelText(/tool name override/i), 'get_worker');
    await user.type(row.getByLabelText(/tool description override/i), 'Fetch a worker');
    await user.click(row.getByRole('button', { name: /^save$/i }));

    expect(assignMutate).toHaveBeenCalledWith(
      {
        mcpServerId: 's-1',
        flowId: 'f-ok',
        body: {
          kind: McpServerFlowKindENUM.INCLUDE,
          toolName: 'get_worker',
          toolDescription: 'Fetch a worker',
          enabled: true,
        },
      },
      expect.anything(),
    );
  });

  it('rejects a toolName that fails ^[a-z][a-z0-9_]*$ and disables Save', async () => {
    mocks.useEligibleFlows.mockReturnValue({ data: [assignedFlow], isLoading: false, isError: false });
    const user = userEvent.setup();
    render(wrap(<FlowsTab orgId="org-1" server={makeServer({ mode: McpServerModeENUM.SELECTED })} canManage />));

    const row = within(screen.getByRole('group', { name: 'Eligible Flow' }));
    await user.type(row.getByLabelText(/tool name override/i), '1-bad-name');

    expect(row.getByText(/must start with a letter/i)).toBeInTheDocument();
    expect(row.getByRole('button', { name: /^save$/i })).toBeDisabled();
    expect(assignMutate).not.toHaveBeenCalled();
  });

  it('removes an included flow via the remove mutation (DELETE)', async () => {
    mocks.useEligibleFlows.mockReturnValue({ data: [assignedFlow], isLoading: false, isError: false });
    const user = userEvent.setup();
    render(wrap(<FlowsTab orgId="org-1" server={makeServer({ mode: McpServerModeENUM.SELECTED })} canManage />));

    const row = within(screen.getByRole('group', { name: 'Eligible Flow' }));
    await user.click(row.getByRole('button', { name: /remove/i }));

    expect(removeMutate).toHaveBeenCalledWith({ mcpServerId: 's-1', flowId: 'f-ok' }, expect.anything());
  });
});

describe('FlowsTab — EXCLUDE management (ALL_EXCEPT mode only)', () => {
  const allExceptFlows: EligibleFlowDTO[] = [
    { flowId: 'f-default', flowName: 'Default Included Flow', eligible: true },
    {
      flowId: 'f-excluded',
      flowName: 'Excluded Flow',
      eligible: true,
      assignment: { kind: McpServerFlowKindENUM.EXCLUDE, toolName: null, toolDescription: null, enabled: true },
    },
  ];

  it('shows an Exclude action for a default-included flow and Include-again for an excluded one', () => {
    mocks.useEligibleFlows.mockReturnValue({ data: allExceptFlows, isLoading: false, isError: false });
    render(wrap(<FlowsTab orgId="org-1" server={makeServer({ mode: McpServerModeENUM.ALL_EXCEPT })} canManage />));

    expect(
      within(screen.getByRole('group', { name: 'Default Included Flow' })).getByRole('button', {
        name: /exclude/i,
      }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('group', { name: 'Excluded Flow' })).getByRole('button', {
        name: /include again/i,
      }),
    ).toBeInTheDocument();
  });

  it('does not render EXCLUDE management affordances when the server mode is SELECTED', () => {
    mocks.useEligibleFlows.mockReturnValue({
      data: [{ flowId: 'f-1', flowName: 'Some Flow', eligible: true }],
      isLoading: false,
      isError: false,
    });
    render(wrap(<FlowsTab orgId="org-1" server={makeServer({ mode: McpServerModeENUM.SELECTED })} canManage />));

    expect(screen.queryByRole('button', { name: /exclude/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /include again/i })).not.toBeInTheDocument();
  });

  it('excludes a default-included flow via the assign mutation with kind: EXCLUDE', async () => {
    mocks.useEligibleFlows.mockReturnValue({ data: allExceptFlows, isLoading: false, isError: false });
    const user = userEvent.setup();
    render(wrap(<FlowsTab orgId="org-1" server={makeServer({ mode: McpServerModeENUM.ALL_EXCEPT })} canManage />));

    const row = within(screen.getByRole('group', { name: 'Default Included Flow' }));
    await user.click(row.getByRole('button', { name: /exclude/i }));

    expect(assignMutate).toHaveBeenCalledWith(
      { mcpServerId: 's-1', flowId: 'f-default', body: { kind: McpServerFlowKindENUM.EXCLUDE } },
      expect.anything(),
    );
  });

  it('un-excludes via the remove mutation (DELETE reverts to default-included)', async () => {
    mocks.useEligibleFlows.mockReturnValue({ data: allExceptFlows, isLoading: false, isError: false });
    const user = userEvent.setup();
    render(wrap(<FlowsTab orgId="org-1" server={makeServer({ mode: McpServerModeENUM.ALL_EXCEPT })} canManage />));

    const row = within(screen.getByRole('group', { name: 'Excluded Flow' }));
    await user.click(row.getByRole('button', { name: /include again/i }));

    expect(removeMutate).toHaveBeenCalledWith({ mcpServerId: 's-1', flowId: 'f-excluded' }, expect.anything());
  });

  it('does not show an override editor for an excluded flow', () => {
    mocks.useEligibleFlows.mockReturnValue({ data: allExceptFlows, isLoading: false, isError: false });
    render(wrap(<FlowsTab orgId="org-1" server={makeServer({ mode: McpServerModeENUM.ALL_EXCEPT })} canManage />));

    const row = within(screen.getByRole('group', { name: 'Excluded Flow' }));
    expect(row.queryByLabelText(/tool name override/i)).not.toBeInTheDocument();
  });
});
