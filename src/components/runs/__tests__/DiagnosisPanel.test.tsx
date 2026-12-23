import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type * as ReactRouter from 'react-router';
import { FlowDiagnosisStatusENUM } from '@kineticflux/shared-dto/enums/flowDiagnosis.enum';
import { renderWithProviders } from '@/test/renderWithProviders';
import { useAssistantStore } from '@/stores/assistantStore';
import { Composer } from '@/modals/AssistantPanel/composer';
import { DiagnosisPanel } from '../DiagnosisPanel';

const mockNavigate = vi.fn();
vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof ReactRouter>('react-router');
  return { ...actual, useNavigate: () => mockNavigate };
});

// The cross-page-trip test mounts the REAL Composer (to prove the full
// pendingComposerDraft handoff, not just that DiagnosisPanel calls the right
// setter) — mock its SSE hook the same way Composer.test.tsx does, since the
// real hook calls fetchEventSource() which would error in jsdom.
const sendUserTextMock = vi.fn();
vi.mock('@/modals/AssistantPanel/hooks/useAssistStream', () => ({
  useAssistStream: () => ({
    sendUserText: sendUserTextMock,
    submitForm: vi.fn(),
    abort: vi.fn(),
  }),
}));

interface MockDiagnosisResult {
  data: unknown;
  isLoading: boolean;
}

let queryResult: MockDiagnosisResult = { data: undefined, isLoading: true };
const useRunDiagnosisMock = vi.fn(
  (_orgId: string, _flowRunId: string, _opts?: unknown): MockDiagnosisResult => queryResult,
);
vi.mock('@/api/runs/useRunDiagnosis', () => ({
  useRunDiagnosis: (orgId: string, flowRunId: string, opts?: unknown) =>
    useRunDiagnosisMock(orgId, flowRunId, opts),
}));

function makeDiagnosis(overrides: Record<string, unknown> = {}) {
  return {
    diagnosisId: 'd1',
    organizationId: 'org1',
    flowId: 'flow1',
    flowRunId: 'run1',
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
    standardFields: { createdDate: new Date('2026-07-24T12:00:00Z') },
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  queryResult = { data: undefined, isLoading: true };
  useAssistantStore.setState({
    flowId: null,
    layoutMode: 'closed',
    composerDraft: '',
    composerAutoSend: false,
    pendingComposerDraft: null,
    streaming: null,
  });
});

describe('DiagnosisPanel', () => {
  it('renders nothing while loading', () => {
    queryResult = { data: undefined, isLoading: true };
    const { container } = renderWithProviders(<DiagnosisPanel orgId="org1" flowRunId="run1" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing when the diagnosis query resolves to null (404)', () => {
    queryResult = { data: null, isLoading: false };
    const { container } = renderWithProviders(<DiagnosisPanel orgId="org1" flowRunId="run1" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders markdown + model/timestamp for an OWN diagnosis', () => {
    queryResult = { data: { relation: 'OWN', diagnosis: makeDiagnosis() }, isLoading: false };
    renderWithProviders(<DiagnosisPanel orgId="org1" flowRunId="run1" />);

    expect(screen.getByText('claude-opus-5-6')).toBeInTheDocument();
    // Markdown was rendered (bold text became a real <strong> element, not literal asterisks).
    const strong = screen.getByText('HTTP step');
    expect(strong.tagName).toBe('STRONG');
    // The "from an earlier failure" note is OWN-only — must NOT appear here.
    expect(screen.queryByRole('link', { name: /view original run/i })).not.toBeInTheDocument();
  });

  describe('a diagnosis of another run (web-010-01)', () => {
    const show = (isSameError: boolean | undefined) => {
      queryResult = { data: { relation: 'LATEST_FOR_FLOW', diagnosis: makeDiagnosis({ flowRunId: 'other-run' }), isSameError }, isLoading: false };
      renderWithProviders(<DiagnosisPanel orgId="org1" flowRunId="run1" />);
    };

    it('is said to be of the same failure only when svc says so', () => {
      show(true);

      expect(screen.getByText(/another run that failed in the same way/i)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /view original run/i })).toHaveAttribute('href', '/organizations/org1/runs/other-run/inspect');
    });

    it.each([false, undefined])('is otherwise the latest of the flow, also for Assist (%s)', async (isSameError) => {
      show(isSameError);

      expect(screen.getByText(/most recent diagnosis of this flow.*may be about another error/i)).toBeInTheDocument();
      expect(screen.queryByText(/in the same way/i)).not.toBeInTheDocument();

      await userEvent.click(screen.getByRole('button', { name: /open in assist/i }));
      const draft = useAssistantStore.getState().pendingComposerDraft?.text;
      expect(draft).toContain('The **HTTP step** failed due to a timeout.');
      expect(draft).toContain('run1');
      expect(draft).not.toContain('diagnosis for this run');
    });
  });

  it.each([
    [FlowDiagnosisStatusENUM.PENDING, /queued/i],
    [FlowDiagnosisStatusENUM.RUNNING, /diagnosing/i],
    [FlowDiagnosisStatusENUM.FAILED, /could not be generated/i],
  ])('renders a muted one-liner for %s status (no markdown, no Open in Assist)', (status, expected) => {
    queryResult = { data: { relation: 'OWN', diagnosis: makeDiagnosis({ status }) }, isLoading: false };
    renderWithProviders(<DiagnosisPanel orgId="org1" flowRunId="run1" />);

    expect(screen.getByText(expected)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /open in assist/i })).not.toBeInTheDocument();
  });

  it('"Open in Assist" sets a target-scoped pendingComposerDraft (flowId + text containing the diagnosis markdown), opens the panel, and never touches composerAutoSend', async () => {
    queryResult = { data: { relation: 'OWN', diagnosis: makeDiagnosis() }, isLoading: false };
    renderWithProviders(<DiagnosisPanel orgId="org1" flowRunId="run1" />);

    await userEvent.click(screen.getByRole('button', { name: /open in assist/i }));

    await waitFor(() => {
      const state = useAssistantStore.getState();
      expect(state.layoutMode).toBe('panel');
      expect(state.pendingComposerDraft?.flowId).toBe('flow1'); // makeDiagnosis()'s flowId
      expect(state.pendingComposerDraft?.text).toContain('The **HTTP step** failed due to a timeout.');
      expect(state.composerAutoSend).toBe(false);
    });
    // NOT set directly on composerDraft — it's only populated once Composer
    // mounts AND its flowId matches (see the cross-page-trip test below).
    // Setting composerDraft here directly is exactly what
    // FlowsCanvasPage's setActiveFlow reset would silently wipe.
    expect(useAssistantStore.getState().composerDraft).toBe('');
  });

  // AUTODIAG Task 7 review (round 1 Finding 1, round 2 refinement, round 3
  // final fix): DiagnosisPanel lives on RunInspectPage, a route entirely
  // outside the canvas. <AssistantPanel> (and its Composer) only mount
  // inside FlowsCanvasPage, whose mount effect calls `setActiveFlow(flowId)`
  // — which performs the ORIGINAL, pre-campaign reset (composerDraft: '')
  // and, as of round 3, NEVER drains pendingComposerDraft itself (that
  // proved racy twice — see assistantStore.ts's field doc comment). Only
  // Composer's own convergent, re-applying drain effect ever populates
  // composerDraft from the pending handoff. This test covers the COLD-cache
  // path: setActiveFlow's reset and Composer's later mount are staged into
  // separate act()/render calls (deliberately NOT co-mounted — that's
  // Composer.test.tsx's job, including its StrictMode reproduction of the
  // round-2 regression).
  it('survives the cross-page trip to the canvas: composerDraft is reset (not drained) by setActiveFlow, then converges once Composer mounts', async () => {
    queryResult = { data: { relation: 'OWN', diagnosis: makeDiagnosis() }, isLoading: false };
    const { unmount } = renderWithProviders(<DiagnosisPanel orgId="org1" flowRunId="run1" />);

    await userEvent.click(screen.getByRole('button', { name: /open in assist/i }));
    await waitFor(() =>
      expect(useAssistantStore.getState().pendingComposerDraft?.text).toContain(
        'The **HTTP step** failed due to a timeout.',
      ),
    );

    // Leaving RunInspectPage (react-router would unmount it on navigation).
    unmount();

    // FlowsCanvasPage's own mount effect: setActiveFlow(newFlowId). This
    // performs ONLY the original reset — composerDraft goes to '' same as
    // every other field, and pendingComposerDraft (its flowId matches) is
    // left completely untouched.
    act(() => {
      useAssistantStore.getState().setActiveFlow('flow1');
    });
    expect(useAssistantStore.getState().composerDraft).toBe('');
    expect(useAssistantStore.getState().pendingComposerDraft?.text).toContain(
      'The **HTTP step** failed due to a timeout.',
    );
    expect(useAssistantStore.getState().composerAutoSend).toBe(false);

    // FlowsCanvasPage rendering <AssistantPanel> -> <Composer> afterward
    // (cold-cache: a later commit) — THIS is what actually converges
    // composerDraft to the pending text, via Composer's own drain effect.
    renderWithProviders(<Composer orgId="org1" flowId="flow1" />);

    await waitFor(() =>
      expect(
        (screen.getByRole('textbox', { name: 'Message Assist' }) as HTMLTextAreaElement).value,
      ).toContain('The **HTTP step** failed due to a timeout.'),
    );
    expect(sendUserTextMock).not.toHaveBeenCalled();
  });

  describe('polling (Finding 2: PENDING/RUNNING must reach COMPLETED without a manual reload)', () => {
    function lastRefetchInterval(): (query: { state: { data: unknown } }) => number | false {
      const opts = useRunDiagnosisMock.mock.calls.at(-1)?.[2] as
        | { refetchInterval?: (query: { state: { data: unknown } }) => number | false }
        | undefined;
      const fn = opts?.refetchInterval;
      if (!fn) throw new Error('DiagnosisPanel did not pass a refetchInterval option to useRunDiagnosis');
      return fn;
    }

    it.each([FlowDiagnosisStatusENUM.PENDING, FlowDiagnosisStatusENUM.RUNNING])(
      'polls every 3s while diagnosis status is %s',
      (status) => {
        queryResult = { data: { relation: 'OWN', diagnosis: makeDiagnosis({ status }) }, isLoading: false };
        renderWithProviders(<DiagnosisPanel orgId="org1" flowRunId="run1" />);

        const refetchInterval = lastRefetchInterval();
        expect(
          refetchInterval({ state: { data: { relation: 'OWN', diagnosis: { status } } } }),
        ).toBe(3000);
      },
    );

    it.each([FlowDiagnosisStatusENUM.COMPLETED, FlowDiagnosisStatusENUM.FAILED])(
      'does not poll once diagnosis status is the terminal %s',
      (status) => {
        queryResult = { data: { relation: 'OWN', diagnosis: makeDiagnosis({ status }) }, isLoading: false };
        renderWithProviders(<DiagnosisPanel orgId="org1" flowRunId="run1" />);

        const refetchInterval = lastRefetchInterval();
        expect(
          refetchInterval({ state: { data: { relation: 'OWN', diagnosis: { status } } } }),
        ).toBe(false);
      },
    );

    it('does not poll when there is no diagnosis data (null/undefined)', () => {
      queryResult = { data: null, isLoading: false };
      renderWithProviders(<DiagnosisPanel orgId="org1" flowRunId="run1" />);

      const refetchInterval = lastRefetchInterval();
      expect(refetchInterval({ state: { data: null } })).toBe(false);
      expect(refetchInterval({ state: { data: undefined } })).toBe(false);
    });
  });
});
