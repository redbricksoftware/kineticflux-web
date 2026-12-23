/**
 * Page-level rendering tests for the Cross-Org Dashboard (dashboardpag-1-1).
 *
 * `useCrossOrgDashboard` is mocked so each test drives the exact hook state it
 * needs. The keepPreviousData behaviour that backs the window-switch fix
 * (dashboardpag-1-3) is verified at the hook level in
 * src/api/platform/__tests__/useCrossOrgDashboard.test.ts; here we assert the
 * PAGE's half — it blanks only on `isLoading`, never on `isFetching`.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { setupI18nForTests } from '@/i18n/testUtils';

setupI18nForTests();

import type { CrossOrgDashboard, DashboardWindow } from '@/api/platform/useCrossOrgDashboard';

interface HookState {
  data: CrossOrgDashboard | undefined;
  isLoading: boolean;
  isError: boolean;
  isFetching: boolean;
}

let mockState: HookState;
// vi.fn wrapper (not a bare closure) so tests can assert the window the page
// actually passed through when the selector changes.
const mockUseCrossOrgDashboard = vi.fn((_window: DashboardWindow) => mockState);

vi.mock('@/api/platform/useCrossOrgDashboard', () => ({
  useCrossOrgDashboard: (window: DashboardWindow) => mockUseCrossOrgDashboard(window),
}));

import { DashboardPage } from './DashboardPage';

const FIXTURE: CrossOrgDashboard = {
  kpis: { runsTotal: 12345, runsFailed: 678, activeOrgs: 9, totalOrgs: 42, runP95Ms: 4500 },
  runsOverTime: [
    { at: '2026-08-15T00:00:00.000Z', success: 8, failure: 2 }, // total 10
    { at: '2026-08-15T01:00:00.000Z', success: 0, failure: 0 }, // total 0  (all-zero edge)
    { at: '2026-08-15T02:00:00.000Z', success: 15, failure: 5 }, // total 20 (the max)
  ],
  topOrgs: [
    {
      organizationId: 'org-1',
      name: 'Acme Corp',
      externalOrgId: 'ext-acme',
      runsTotal: 500,
      runsFailed: 12,
      runP95Ms: 3000,
    },
    {
      organizationId: 'org-2',
      name: 'Globex',
      externalOrgId: null,
      runsTotal: 300,
      runsFailed: 4,
      runP95Ms: 90000,
    },
  ],
};

function state(overrides: Partial<HookState> = {}): HookState {
  return { data: FIXTURE, isLoading: false, isError: false, isFetching: false, ...overrides };
}

describe('DashboardPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState = state();
  });

  it('renders each KPI tile from the hook values (dashboardpag-1-1)', () => {
    render(<DashboardPage />);
    expect(screen.getByText('12,345')).toBeInTheDocument(); // runsTotal (locale-grouped)
    expect(screen.getByText('678')).toBeInTheDocument(); // runsFailed
    expect(screen.getByText('9 / 42')).toBeInTheDocument(); // activeOrgs / totalOrgs
    expect(screen.getByText('4.5s')).toBeInTheDocument(); // p95 4500ms → 4.5s
  });

  it('labels the KPI region generically ("Key metrics"), not "Runs" (dashboardpag-1-2)', () => {
    render(<DashboardPage />);
    // The region must announce the whole metrics grid, not just the first tile.
    expect(screen.getByRole('region', { name: 'Key metrics' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Runs' })).not.toBeInTheDocument();
  });

  it('scales bars against the max total across every row (maxBarTotal reduce) (dashboardpag-1-1)', () => {
    const { container } = render(<DashboardPage />);
    const successBars = container.querySelectorAll<HTMLElement>('.bg-green-500');
    const failureBars = container.querySelectorAll<HTMLElement>('.bg-red-500');
    expect(successBars).toHaveLength(3);
    expect(failureBars).toHaveLength(3);
    // maxBarTotal = max(1, 10, 0, 20) = 20 — the third row dominates. If the
    // reduce anchored on the first row (10) these widths would double.
    expect(successBars[0]!.style.width).toBe('40%'); // 8/20
    expect(failureBars[0]!.style.width).toBe('10%'); // 2/20
    expect(successBars[2]!.style.width).toBe('75%'); // 15/20
    expect(failureBars[2]!.style.width).toBe('25%'); // 5/20
  });

  it('renders 0%-width bars for an all-zero row (total>0 guard, all-zero edge) (dashboardpag-1-1)', () => {
    const { container } = render(<DashboardPage />);
    const successBars = container.querySelectorAll<HTMLElement>('.bg-green-500');
    const failureBars = container.querySelectorAll<HTMLElement>('.bg-red-500');
    expect(successBars[1]!.style.width).toBe('0%');
    expect(failureBars[1]!.style.width).toBe('0%');
  });

  it('omits the runs-over-time chart when there are no time buckets (empty runsOverTime edge)', () => {
    mockState = state({ data: { ...FIXTURE, runsOverTime: [] } });
    render(<DashboardPage />);
    expect(screen.queryByText('Runs over time')).not.toBeInTheDocument();
    // The rest of the page still renders.
    expect(screen.getByText('12,345')).toBeInTheDocument();
  });

  it('renders every top-org row with its formatted values (dashboardpag-1-1)', () => {
    render(<DashboardPage />);
    const table = within(screen.getByRole('table'));
    expect(table.getByText('Acme Corp')).toBeInTheDocument();
    expect(table.getByText('ext-acme')).toBeInTheDocument();
    expect(table.getByText('Globex')).toBeInTheDocument();
    expect(table.getByText('—')).toBeInTheDocument(); // null externalOrgId → em dash
    expect(table.getByText('500')).toBeInTheDocument();
    expect(table.getByText('1m 30s')).toBeInTheDocument(); // 90000ms p95
  });

  it('shows an empty-state message and no table when there are no top orgs (dashboardpag-1-4)', () => {
    mockState = state({ data: { ...FIXTURE, topOrgs: [] } });
    render(<DashboardPage />);
    expect(screen.getByText('No organizations with runs in this window.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('renders zeros without crashing when every total is zero (all-zero totals edge)', () => {
    mockState = state({
      data: {
        kpis: { runsTotal: 0, runsFailed: 0, activeOrgs: 0, totalOrgs: 0, runP95Ms: 0 },
        runsOverTime: [],
        topOrgs: [],
      },
    });
    render(<DashboardPage />);
    expect(screen.getByText('0 / 0')).toBeInTheDocument(); // activeOrgs / totalOrgs
    expect(screen.getByText('0ms')).toBeInTheDocument(); // formatDuration(0)
    expect(screen.getByText('No organizations with runs in this window.')).toBeInTheDocument();
  });

  it('passes the newly-selected window to the hook and keeps its value (window selector state)', () => {
    render(<DashboardPage />);
    const select = screen.getByRole('combobox');
    expect(select).toHaveValue('24h');
    fireEvent.change(select, { target: { value: '7d' } });
    expect(select).toHaveValue('7d');
    expect(mockUseCrossOrgDashboard).toHaveBeenLastCalledWith('7d');
  });

  it('keeps the Select and data on screen during a window switch — blanks on isLoading, not isFetching (dashboardpag-1-3)', () => {
    // keepPreviousData means the prior window's data stays mounted while the
    // next loads: isLoading is false, only isFetching is true. The page must
    // NOT unmount to a spinner (which would drop focus off the Select).
    mockState = state({ isFetching: true });
    const { container } = render(<DashboardPage />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument(); // no LoadingState
    expect(screen.getByRole('combobox')).toBeInTheDocument(); // Select still mounted
    expect(screen.getByText('12,345')).toBeInTheDocument(); // data still shown
    expect(container.firstChild).toHaveAttribute('aria-busy', 'true'); // subtle affordance
  });

  it('marks the region idle (aria-busy=false) when not fetching', () => {
    const { container } = render(<DashboardPage />);
    expect(container.firstChild).toHaveAttribute('aria-busy', 'false');
  });

  it('shows the loading state on the initial load (isLoading)', () => {
    mockState = state({ data: undefined, isLoading: true });
    render(<DashboardPage />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    // The period stays, so that another one can be chosen when this one does not come.
    expect(screen.getByRole('combobox')).toBeInTheDocument();
  });

  it('shows the error state when the query errors', () => {
    mockState = state({ data: undefined, isError: true });
    render(<DashboardPage />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('shows the error state when data is missing even without the error flag', () => {
    mockState = state({ data: undefined, isError: false, isLoading: false });
    render(<DashboardPage />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('renders no "View all" control in the top-orgs header (dashboardpag-1-5)', () => {
    render(<DashboardPage />);
    // The old button navigated to /platform/flows — a flows inventory, not an
    // orgs listing — a confusing mis-navigation with no honest orgs destination.
    // It was removed, so the section carries no cross-link at all.
    expect(screen.queryByRole('button', { name: /view all/i })).not.toBeInTheDocument();
    expect(screen.queryByText('View all')).not.toBeInTheDocument();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });
});
