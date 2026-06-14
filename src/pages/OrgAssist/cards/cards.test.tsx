import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { I18nextProvider } from 'react-i18next';
import i18n from '@/i18n';
import { FlowsCard } from './FlowsCard';
import { RunsCard } from './RunsCard';
import { StartBuildCard } from './StartBuildCard';

// ---------------------------------------------------------------------------
// Mock react-router's useNavigate
// ---------------------------------------------------------------------------
const navigateMock = vi.fn();
vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal() as object;
  return {
    ...actual,
    useNavigate: () => navigateMock,
  };
});

function wrap(ui: React.ReactNode) {
  return (
    <I18nextProvider i18n={i18n}>
      <MemoryRouter>
        {ui}
      </MemoryRouter>
    </I18nextProvider>
  );
}

// ---------------------------------------------------------------------------
// FlowsCard
// ---------------------------------------------------------------------------
describe('FlowsCard', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders a list of flows with names and active badges', () => {
    const result = {
      flows: [
        { flowId: 'flow-abc', name: 'My Flow', isActive: true },
        { flowId: 'flow-xyz', name: 'Old Flow', isActive: false },
      ],
      nextCursor: null,
    };
    render(wrap(<FlowsCard result={result} />));

    expect(screen.getByText('My Flow')).toBeInTheDocument();
    expect(screen.getByText('Old Flow')).toBeInTheDocument();
    // Active badge
    expect(screen.getAllByText(/active/i).length).toBeGreaterThan(0);
  });

  it('renders links to /flows/:id', () => {
    const result = {
      flows: [{ flowId: 'flow-123', name: 'Linked Flow', isActive: true }],
      nextCursor: null,
    };
    render(wrap(<FlowsCard result={result} />));
    const link = screen.getByRole('link', { name: /Linked Flow/i });
    expect(link).toHaveAttribute('href', '/flows/flow-123');
  });

  it('shows "more available" when nextCursor is non-null', () => {
    const result = {
      flows: [{ flowId: 'flow-1', name: 'Flow 1' }],
      nextCursor: 'cursor-abc',
    };
    render(wrap(<FlowsCard result={result} />));
    expect(screen.getByText(/more/i)).toBeInTheDocument();
  });

  it('shows empty state when flows array is empty', () => {
    render(wrap(<FlowsCard result={{ flows: [], nextCursor: null }} />));
    expect(screen.getByText(/no flows found/i)).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// RunsCard
// ---------------------------------------------------------------------------
describe('RunsCard', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders run rows with status badges and timing', () => {
    const result = [
      {
        flowRunId: 'run-aaa',
        flowId: 'flow-bbb',
        status: 'SUCCEEDED',
        enqueuedAt: '2026-06-14T10:00:00.000Z',
        finishedAt: '2026-06-14T10:01:00.000Z',
      },
      {
        flowRunId: 'run-bbb',
        flowId: 'flow-ccc',
        status: 'FAILED',
        enqueuedAt: '2026-06-14T09:00:00.000Z',
        finishedAt: null,
      },
    ];
    render(wrap(<RunsCard result={result} />));

    expect(screen.getByText('SUCCEEDED')).toBeInTheDocument();
    expect(screen.getByText('FAILED')).toBeInTheDocument();
  });

  it('links flow IDs to /flows/:id', () => {
    const result = [
      {
        flowRunId: 'run-xxx',
        flowId: 'flow-linkme',
        status: 'RUNNING',
        enqueuedAt: null,
        finishedAt: null,
      },
    ];
    render(wrap(<RunsCard result={result} />));
    // Short form of the id is shown — link href should be /flows/flow-linkme
    const links = screen.getAllByRole('link');
    const flowLink = links.find((l) => l.getAttribute('href') === '/flows/flow-linkme');
    expect(flowLink).toBeTruthy();
  });

  it('shows empty state for empty runs array', () => {
    render(wrap(<RunsCard result={[]} />));
    expect(screen.getByText(/no runs found/i)).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// StartBuildCard
// ---------------------------------------------------------------------------
describe('StartBuildCard', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders the flow name and an "Open & Build" button', () => {
    const result = {
      flowId: 'flow-new',
      name: 'My New Integration',
      seedPrompt: 'Build a flow that syncs Salesforce to Slack',
    };
    render(wrap(<StartBuildCard result={result} />));

    expect(screen.getByText(/My New Integration/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /open/i })).toBeInTheDocument();
  });

  it('calls navigate with /flows/:flowId and assistSeedPrompt state on button click', async () => {
    const user = userEvent.setup();
    const result = {
      flowId: 'flow-seed',
      name: 'Seed Flow',
      seedPrompt: 'Connect Stripe to HubSpot',
    };
    render(wrap(<StartBuildCard result={result} />));

    const btn = screen.getByRole('button', { name: /open/i });
    await user.click(btn);

    expect(navigateMock).toHaveBeenCalledWith('/flows/flow-seed', {
      state: { assistSeedPrompt: 'Connect Stripe to HubSpot' },
    });
  });
});
