import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RunStatusENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import { FlowDiagnosisStatusENUM } from '@kineticflux/shared-dto/enums/flowDiagnosis.enum';
import { renderWithProviders } from '@/test/renderWithProviders';
import { useAssistantStore } from '@/stores/assistantStore';
import { QueryClient } from '@tanstack/react-query';
import { RunNodeStatusContext } from './runs/RunEventsContext';
import { DiagnosisBanner } from './DiagnosisBanner';

// ------------------------------------------------------------------
// Mocks
// ------------------------------------------------------------------
interface MockQueryResult<T> {
  data: T | undefined;
  isLoading: boolean;
}

let runsResult: MockQueryResult<unknown[]> = { data: undefined, isLoading: true };
const useFlowRunsMock = vi.fn((_args: unknown): MockQueryResult<unknown[]> => runsResult);
vi.mock('@/api/runs/useFlowRuns', () => ({
  useFlowRuns: (args: unknown) => useFlowRunsMock(args),
}));

let diagnosesResult: MockQueryResult<unknown[]> = { data: undefined, isLoading: true };
const useFlowDiagnosesMock = vi.fn(
  (_orgId: string, _flowId: string, _opts?: unknown): MockQueryResult<unknown[]> => diagnosesResult,
);
vi.mock('@/api/flows/useFlowDiagnoses', () => ({
  useFlowDiagnoses: (orgId: string, flowId: string, opts?: unknown) =>
    useFlowDiagnosesMock(orgId, flowId, opts),
}));

function makeRun(overrides: Record<string, unknown> = {}) {
  return {
    flowRunId: 'run-1',
    flowId: 'flow-1',
    organizationId: 'org-1',
    status: RunStatusENUM.FAILED,
    ...overrides,
  };
}

function makeDiagnosis(overrides: Record<string, unknown> = {}) {
  return {
    diagnosisId: 'diag-1',
    organizationId: 'org-1',
    flowId: 'flow-1',
    flowRunId: 'run-1',
    flowVersionId: null,
    errorSignature: 'sig',
    status: FlowDiagnosisStatusENUM.COMPLETED,
    failReason: null,
    summary: 'The HTTP step failed due to a timeout.',
    markdown: '# Diagnosis\n\nThe **HTTP step** failed due to a timeout.',
    model: 'claude-opus-5-6',
    inputTokens: '100',
    outputTokens: '200',
    costUsd: '0.01',
    standardFields: { createdDate: new Date() },
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  useAssistantStore.setState({
    flowId: null,
    layoutMode: 'closed',
    composerDraft: '',
    composerAutoSend: false,
    pendingComposerDraft: null,
    streaming: null,
  });
  runsResult = { data: [makeRun()], isLoading: false };
  diagnosesResult = { data: [makeDiagnosis()], isLoading: false };
});

describe('DiagnosisBanner', () => {
  it('renders the banner with the diagnosis summary when the latest run failed and a recent COMPLETED diagnosis exists', () => {
    renderWithProviders(<DiagnosisBanner orgId="org-1" flowId="flow-1" />);
    expect(screen.getByTestId('diagnosis-banner')).toBeInTheDocument();
    expect(screen.getByText('The HTTP step failed due to a timeout.')).toBeInTheDocument();
  });

  it('renders nothing when the latest run succeeded', () => {
    runsResult = { data: [makeRun({ status: RunStatusENUM.SUCCEEDED })], isLoading: false };
    renderWithProviders(<DiagnosisBanner orgId="org-1" flowId="flow-1" />);
    expect(screen.queryByTestId('diagnosis-banner')).not.toBeInTheDocument();
  });

  it('renders the banner when the latest run timed out (terminal-failure superset)', () => {
    runsResult = { data: [makeRun({ status: RunStatusENUM.TIMED_OUT })], isLoading: false };
    renderWithProviders(<DiagnosisBanner orgId="org-1" flowId="flow-1" />);
    expect(screen.getByTestId('diagnosis-banner')).toBeInTheDocument();
  });

  it('renders nothing when there is no run yet', () => {
    runsResult = { data: [], isLoading: false };
    renderWithProviders(<DiagnosisBanner orgId="org-1" flowId="flow-1" />);
    expect(screen.queryByTestId('diagnosis-banner')).not.toBeInTheDocument();
  });

  it('renders nothing when the latest diagnosis is not COMPLETED', () => {
    diagnosesResult = { data: [makeDiagnosis({ status: FlowDiagnosisStatusENUM.PENDING })], isLoading: false };
    renderWithProviders(<DiagnosisBanner orgId="org-1" flowId="flow-1" />);
    expect(screen.queryByTestId('diagnosis-banner')).not.toBeInTheDocument();
  });

  it('renders nothing when there is no diagnosis for the flow', () => {
    diagnosesResult = { data: [], isLoading: false };
    renderWithProviders(<DiagnosisBanner orgId="org-1" flowId="flow-1" />);
    expect(screen.queryByTestId('diagnosis-banner')).not.toBeInTheDocument();
  });

  it('renders nothing when the latest COMPLETED diagnosis is older than 7 days', () => {
    const old = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    diagnosesResult = { data: [makeDiagnosis({ standardFields: { createdDate: old } })], isLoading: false };
    renderWithProviders(<DiagnosisBanner orgId="org-1" flowId="flow-1" />);
    expect(screen.queryByTestId('diagnosis-banner')).not.toBeInTheDocument();
  });

  it('renders the banner when the diagnosis is within the 7-day window (6 days old)', () => {
    const recent = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);
    diagnosesResult = { data: [makeDiagnosis({ standardFields: { createdDate: recent } })], isLoading: false };
    renderWithProviders(<DiagnosisBanner orgId="org-1" flowId="flow-1" />);
    expect(screen.getByTestId('diagnosis-banner')).toBeInTheDocument();
  });

  describe('View slide-over', () => {
    it('View opens the slide-over with the diagnosis markdown rendered', async () => {
      const user = userEvent.setup();
      renderWithProviders(<DiagnosisBanner orgId="org-1" flowId="flow-1" />);

      await user.click(screen.getByRole('button', { name: /^view$/i }));

      expect(screen.getByRole('dialog')).toBeInTheDocument();
      const strong = screen.getByText('HTTP step');
      expect(strong.tagName).toBe('STRONG');
    });

    it('Open in Assist sets a target-scoped pendingComposerDraft, opens the panel, and never touches composerAutoSend', async () => {
      const user = userEvent.setup();
      renderWithProviders(<DiagnosisBanner orgId="org-1" flowId="flow-1" />);

      await user.click(screen.getByRole('button', { name: /^view$/i }));
      await user.click(screen.getByRole('button', { name: /open in assist/i }));

      await waitFor(() => {
        const state = useAssistantStore.getState();
        expect(state.layoutMode).toBe('panel');
        expect(state.pendingComposerDraft?.flowId).toBe('flow-1');
        expect(state.pendingComposerDraft?.text).toContain('The **HTTP step** failed due to a timeout.');
        expect(state.composerAutoSend).toBe(false);
      });
      // Not set directly on composerDraft — only Composer's convergent drain does that.
      expect(useAssistantStore.getState().composerDraft).toBe('');
    });

    it('Escape closes the slide-over', async () => {
      const user = userEvent.setup();
      renderWithProviders(<DiagnosisBanner orgId="org-1" flowId="flow-1" />);

      await user.click(screen.getByRole('button', { name: /^view$/i }));
      expect(screen.getByRole('dialog')).toBeInTheDocument();

      await user.keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('clicking the backdrop closes the slide-over', async () => {
      const user = userEvent.setup();
      renderWithProviders(<DiagnosisBanner orgId="org-1" flowId="flow-1" />);

      await user.click(screen.getByRole('button', { name: /^view$/i }));
      await user.click(screen.getByTestId('diagnosis-banner-backdrop'));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  describe('Dismiss + localStorage', () => {
    it('Dismiss hides the banner and persists the dismissed diagnosisId in localStorage', async () => {
      const user = userEvent.setup();
      renderWithProviders(<DiagnosisBanner orgId="org-1" flowId="flow-1" />);

      await user.click(screen.getByRole('button', { name: /dismiss/i }));

      expect(screen.queryByTestId('diagnosis-banner')).not.toBeInTheDocument();
      expect(window.localStorage.getItem('kf_diag_dismissed_flow-1')).toBe('diag-1');
    });

    it('a fresh mount honors a previously-dismissed diagnosisId from localStorage', () => {
      window.localStorage.setItem('kf_diag_dismissed_flow-1', 'diag-1');
      renderWithProviders(<DiagnosisBanner orgId="org-1" flowId="flow-1" />);
      expect(screen.queryByTestId('diagnosis-banner')).not.toBeInTheDocument();
    });

    it('a newer diagnosisId reappears even though an older one was dismissed', () => {
      window.localStorage.setItem('kf_diag_dismissed_flow-1', 'diag-1');
      diagnosesResult = { data: [makeDiagnosis({ diagnosisId: 'diag-2' })], isLoading: false };
      renderWithProviders(<DiagnosisBanner orgId="org-1" flowId="flow-1" />);
      expect(screen.getByTestId('diagnosis-banner')).toBeInTheDocument();
    });
  });
});

describe('DiagnosisBanner: a run that fails while the canvas is open (web-040-08)', () => {
  it('asks again for the latest run when a run starts and when it ends', () => {
    const invalidate = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    const at = (runStatus: string) => (
      <RunNodeStatusContext.Provider value={{ runStatus, vertexStatus: new Map() } as unknown as React.ContextType<typeof RunNodeStatusContext>}>
        <DiagnosisBanner orgId="org-1" flowId="flow-1" />
      </RunNodeStatusContext.Provider>
    );
    const { rerender } = renderWithProviders(at('idle'));
    expect(invalidate).not.toHaveBeenCalled();
    rerender(at('running'));
    rerender(at('failed'));
    expect(invalidate.mock.calls.map(([filter]) => filter?.queryKey)).toEqual([['runs', 'org-1', 'flow', 'flow-1'], ['runs', 'org-1', 'flow', 'flow-1']]);
    invalidate.mockRestore();
  });

  it('waits for the diagnosis of the failed run', () => {
    renderWithProviders(<DiagnosisBanner orgId="org-1" flowId="flow-1" />);
    expect(useFlowDiagnosesMock).toHaveBeenCalledWith('org-1', 'flow-1', expect.objectContaining({ awaitedFor: expect.objectContaining({ flowRunId: 'run-1' }) as unknown }));
  });
});
