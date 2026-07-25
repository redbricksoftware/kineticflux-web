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
    model: 'claude-opus-4-8',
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

    expect(screen.getByText('claude-opus-4-8')).toBeInTheDocument();
    // Markdown was rendered (bold text became a real <strong> element, not literal asterisks).
    const strong = screen.getByText('HTTP step');
    expect(strong.tagName).toBe('STRONG');
    // The "from an earlier failure" note is OWN-only — must NOT appear here.
    expect(screen.queryByRole('link', { name: /view original run/i })).not.toBeInTheDocument();
  });

  it('renders the "from an earlier identical failure" note + link for LATEST_FOR_FLOW', () => {
    queryResult = {
      data: { relation: 'LATEST_FOR_FLOW', diagnosis: makeDiagnosis({ flowRunId: 'earlier-run-1' }) },
      isLoading: false,
    };
    renderWithProviders(<DiagnosisPanel orgId="org1" flowRunId="run1" />);

    expect(screen.getByText(/earlier, identical failure/i)).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /view original run/i });
    expect(link).toHaveAttribute('href', '/organizations/org1/runs/earlier-run-1/inspect');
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

  it('"Open in Assist" sets pendingComposerDraft to a string containing the diagnosis markdown, opens the panel, and never touches composerAutoSend', async () => {
    queryResult = { data: { relation: 'OWN', diagnosis: makeDiagnosis() }, isLoading: false };
    renderWithProviders(<DiagnosisPanel orgId="org1" flowRunId="run1" />);

    await userEvent.click(screen.getByRole('button', { name: /open in assist/i }));

    await waitFor(() => {
      const state = useAssistantStore.getState();
      expect(state.layoutMode).toBe('panel');
      expect(state.pendingComposerDraft).toContain('The **HTTP step** failed due to a timeout.');
      expect(state.composerAutoSend).toBe(false);
    });
    // NOT set directly — composerDraft is only populated once the Composer
    // mounts and drains pendingComposerDraft (see the cross-page-trip test
    // below). Setting it here directly is exactly what FlowsCanvasPage's
    // setActiveFlow reset would silently wipe.
    expect(useAssistantStore.getState().composerDraft).toBe('');
  });

  // AUTODIAG Task 7 review (round 1 Finding 1, round 2 refinement):
  // DiagnosisPanel lives on RunInspectPage, a route entirely outside the
  // canvas. <AssistantPanel> (and its Composer) only mount inside
  // FlowsCanvasPage, whose mount effect calls `setActiveFlow(flowId)`.
  // pendingComposerDraft is now drained ATOMICALLY inside setActiveFlow
  // itself (assistantStore.ts), in the SAME set() call that performs the
  // rest of the flow-change reset — so by the time this act() call returns,
  // composerDraft is already correct; nothing else needs to run. This
  // covers the COLD-cache path (FlowsCanvasPage's own setActiveFlow effect
  // fires in an earlier commit than when Composer eventually mounts, once
  // flow data resolves) — the two are staged into separate act()/render
  // calls below, deliberately NOT co-mounted. The WARM-cache co-mount case
  // (parent's setActiveFlow effect and child Composer's effects firing in
  // the SAME commit) is covered by Composer.test.tsx's dedicated co-mount
  // test, which is what actually proves this is race-free regardless of
  // effect ordering — this test proves the store-level atomicity + that
  // Composer, whenever it does mount, correctly reflects a value already
  // drained into composerDraft (it plays no active role in the drain).
  it('survives the cross-page trip to the canvas: setActiveFlow atomically drains the draft into composerDraft', async () => {
    queryResult = { data: { relation: 'OWN', diagnosis: makeDiagnosis() }, isLoading: false };
    const { unmount } = renderWithProviders(<DiagnosisPanel orgId="org1" flowRunId="run1" />);

    await userEvent.click(screen.getByRole('button', { name: /open in assist/i }));
    await waitFor(() =>
      expect(useAssistantStore.getState().pendingComposerDraft).toContain(
        'The **HTTP step** failed due to a timeout.',
      ),
    );

    // Leaving RunInspectPage (react-router would unmount it on navigation).
    unmount();

    // FlowsCanvasPage's own mount effect: setActiveFlow(newFlowId). This is
    // the ONE atomic operation that both wipes the old state AND drains the
    // pending draft — no further step is required for composerDraft to be
    // correct.
    act(() => {
      useAssistantStore.getState().setActiveFlow('flow1');
    });
    expect(useAssistantStore.getState().composerDraft).toContain(
      'The **HTTP step** failed due to a timeout.',
    );
    expect(useAssistantStore.getState().pendingComposerDraft).toBeNull();
    expect(useAssistantStore.getState().composerAutoSend).toBe(false);

    // FlowsCanvasPage rendering <AssistantPanel> -> <Composer> afterward
    // (cold-cache: a later commit) — Composer just displays the
    // already-correct composerDraft; it does not itself drain anything.
    renderWithProviders(<Composer orgId="org1" flowId="flow1" />);

    expect(
      (screen.getByRole('textbox', { name: 'Message Assist' }) as HTMLTextAreaElement).value,
    ).toContain('The **HTTP step** failed due to a timeout.');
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
