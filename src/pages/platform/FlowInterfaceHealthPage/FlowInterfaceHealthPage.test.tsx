import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { setupI18nForTests } from '@/i18n/testUtils';

setupI18nForTests();

import type { PlatformFlowInterfaceHealthRow } from '@/api/platform/useFlowInterfaceHealth';

interface QueryState {
  data: { pages: Array<{ items: PlatformFlowInterfaceHealthRow[]; nextCursor: string | null }> } | undefined;
  isLoading: boolean;
  isError: boolean;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
}

let state: QueryState;
const fetchNextPage = vi.fn();

vi.mock('@/api/platform/useFlowInterfaceHealth', () => ({
  useFlowInterfaceHealth: () => ({ ...state, fetchNextPage }),
}));

import { FlowInterfaceHealthPage } from './FlowInterfaceHealthPage';

function makeRow(overrides: Partial<PlatformFlowInterfaceHealthRow> = {}): PlatformFlowInterfaceHealthRow {
  return {
    organizationId: 'org-1',
    organizationName: 'Acme Corp',
    externalOrgId: 'acme',
    flowId: 'flow-1',
    flowName: 'Onboard Worker',
    publishedVersionId: 'v-1',
    reason: 'SCHEMA_UNDERIVABLE',
    detail: "Unknown flow I/O type 'banana' on field 'associateOid'",
    hasEnabledSchedule: false,
    affectedMcpServerCount: 0,
    ...overrides,
  };
}

function page(items: PlatformFlowInterfaceHealthRow[], nextCursor: string | null = null) {
  return { pages: [{ items, nextCursor }] };
}

describe('FlowInterfaceHealthPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state = { data: page([]), isLoading: false, isError: false, hasNextPage: false, isFetchingNextPage: false };
  });

  it('renders the affected flow, its org, and the derivation detail', () => {
    state.data = page([makeRow()]);

    render(<FlowInterfaceHealthPage />);

    expect(screen.getByText('Onboard Worker')).toBeInTheDocument();
    expect(screen.getByText('Acme Corp')).toBeInTheDocument();
    // The detail names the offending field — without it an admin cannot tell the
    // owning org what to fix.
    expect(screen.getByText(/associateOid/)).toBeInTheDocument();
  });

  it('groups flows under their organization', () => {
    state.data = page([
      makeRow({ flowId: 'f-1', flowName: 'Flow One' }),
      makeRow({ flowId: 'f-2', flowName: 'Flow Two' }),
      makeRow({ organizationId: 'org-2', organizationName: 'Globex', externalOrgId: null, flowId: 'f-3', flowName: 'Flow Three' }),
    ]);

    render(<FlowInterfaceHealthPage />);

    const acme = screen.getByText('Acme Corp').closest('details')!;
    expect(within(acme).getByText('Flow One')).toBeInTheDocument();
    expect(within(acme).getByText('Flow Two')).toBeInTheDocument();
    expect(within(acme).queryByText('Flow Three')).not.toBeInTheDocument();
  });

  it('flags a blocked schedule and the MCP servers the tool vanished from', () => {
    state.data = page([makeRow({ hasEnabledSchedule: true, affectedMcpServerCount: 2 })]);

    render(<FlowInterfaceHealthPage />);

    expect(screen.getByText('Schedule not firing')).toBeInTheDocument();
    expect(screen.getByText('Missing from 2 MCP servers')).toBeInTheDocument();
  });

  it('uses the singular form for a single affected MCP server', () => {
    state.data = page([makeRow({ affectedMcpServerCount: 1 })]);

    render(<FlowInterfaceHealthPage />);

    expect(screen.getByText('Missing from 1 MCP server')).toBeInTheDocument();
  });

  it('shows no impact badges for a latent break — nothing depends on the flow yet', () => {
    state.data = page([makeRow()]);

    render(<FlowInterfaceHealthPage />);

    expect(screen.queryByText('Schedule not firing')).not.toBeInTheDocument();
    expect(screen.queryByText(/Missing from/)).not.toBeInTheDocument();
  });

  it('shows the empty state when every interface derives', () => {
    render(<FlowInterfaceHealthPage />);

    expect(screen.getByText('Every published flow interface derives cleanly.')).toBeInTheDocument();
  });

  it('renders loading and error states', () => {
    state = { ...state, data: undefined, isLoading: true };
    const { unmount } = render(<FlowInterfaceHealthPage />);
    expect(screen.queryByText('Every published flow interface derives cleanly.')).not.toBeInTheDocument();
    unmount();

    state = { ...state, isLoading: false, isError: true };
    render(<FlowInterfaceHealthPage />);
    expect(screen.queryByText('Every published flow interface derives cleanly.')).not.toBeInTheDocument();
  });

  it('pages through the cursor', () => {
    state.data = page([makeRow()], 'org-1|flow-1');
    state.hasNextPage = true;

    render(<FlowInterfaceHealthPage />);
    fireEvent.click(screen.getByRole('button', { name: /load more/i }));

    expect(fetchNextPage).toHaveBeenCalledTimes(1);
  });
});
