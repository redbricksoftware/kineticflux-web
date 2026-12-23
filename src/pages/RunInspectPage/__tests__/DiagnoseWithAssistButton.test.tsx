import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type * as ReactRouter from 'react-router';
import { RunStatusENUM, FlowRunKindENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import type { FlowRun } from '@kineticflux/shared-dto/runs/flowRun.entity';
import { renderWithProviders } from '@/test/renderWithProviders';
import { useAssistantStore } from '@/stores/assistantStore';
import { Composer } from '@/modals/AssistantPanel/composer';
import { DiagnoseWithAssistButton } from '../DiagnoseWithAssistButton';

const mockNavigate = vi.fn();
vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof ReactRouter>('react-router');
  return { ...actual, useNavigate: () => mockNavigate };
});

// The cross-page-trip test mounts the REAL Composer — mock its SSE hook the
// same way Composer.test.tsx does, since the real hook calls
// fetchEventSource() which would error in jsdom.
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

let queryResult: MockDiagnosisResult = { data: null, isLoading: false };
const useRunDiagnosisMock = vi.fn((_orgId: string, _flowRunId: string): MockDiagnosisResult => queryResult);
vi.mock('@/api/runs/useRunDiagnosis', () => ({
  useRunDiagnosis: (orgId: string, flowRunId: string) => useRunDiagnosisMock(orgId, flowRunId),
}));

function makeRun(overrides: Partial<FlowRun> = {}): FlowRun {
  return {
    flowRunId: 'run-1',
    flowId: 'flow-1',
    organizationId: 'org1',
    status: RunStatusENUM.FAILED,
    kind: FlowRunKindENUM.FULL,
    error: { type: 'HTTPError', message: 'connect ECONNREFUSED' },
    ...overrides,
  } as FlowRun;
}

beforeEach(() => {
  vi.clearAllMocks();
  queryResult = { data: null, isLoading: false };
  useAssistantStore.setState({
    flowId: null,
    layoutMode: 'closed',
    composerDraft: '',
    composerAutoSend: false,
    pendingComposerDraft: null,
    streaming: null,
  });
});

describe('DiagnoseWithAssistButton', () => {
  it('renders for a FAILED, FULL run with no diagnosis data', () => {
    renderWithProviders(<DiagnoseWithAssistButton run={makeRun()} orgId="org1" />);
    expect(screen.getByRole('button', { name: /diagnose with assist/i })).toBeInTheDocument();
  });

  it('renders for a TIMED_OUT, FULL run with no diagnosis data', () => {
    renderWithProviders(
      <DiagnoseWithAssistButton run={makeRun({ status: RunStatusENUM.TIMED_OUT })} orgId="org1" />,
    );
    expect(screen.getByRole('button', { name: /diagnose with assist/i })).toBeInTheDocument();
  });

  it('does not render for a SUCCEEDED run', () => {
    renderWithProviders(
      <DiagnoseWithAssistButton run={makeRun({ status: RunStatusENUM.SUCCEEDED })} orgId="org1" />,
    );
    expect(screen.queryByRole('button', { name: /diagnose with assist/i })).not.toBeInTheDocument();
  });

  it('does not render for a PARTIAL-kind run even if FAILED', () => {
    renderWithProviders(
      <DiagnoseWithAssistButton run={makeRun({ kind: FlowRunKindENUM.PARTIAL })} orgId="org1" />,
    );
    expect(screen.queryByRole('button', { name: /diagnose with assist/i })).not.toBeInTheDocument();
  });

  it('does not render when diagnosis data already exists', () => {
    queryResult = { data: { relation: 'OWN', diagnosis: { status: 'COMPLETED' } }, isLoading: false };
    renderWithProviders(<DiagnoseWithAssistButton run={makeRun()} orgId="org1" />);
    expect(screen.queryByRole('button', { name: /diagnose with assist/i })).not.toBeInTheDocument();
  });

  it.each([[true, 0], [false, 1]])('goes by whether the diagnosis of another run is about the same error: %s (web-010-01)', (isSameError, buttons) => {
    queryResult = { data: { relation: 'LATEST_FOR_FLOW', diagnosis: { status: 'COMPLETED' }, isSameError }, isLoading: false };
    renderWithProviders(<DiagnoseWithAssistButton run={makeRun()} orgId="org1" />);
    expect(screen.queryAllByRole('button', { name: /diagnose with assist/i })).toHaveLength(buttons);
  });

  it('does not render while the diagnosis query is still loading', () => {
    queryResult = { data: undefined, isLoading: true };
    renderWithProviders(<DiagnoseWithAssistButton run={makeRun()} orgId="org1" />);
    expect(screen.queryByRole('button', { name: /diagnose with assist/i })).not.toBeInTheDocument();
  });

  it('clicking prefills the failure context (run id + error message) into a target-scoped pendingComposerDraft, opens the panel, and never touches composerAutoSend', async () => {
    renderWithProviders(<DiagnoseWithAssistButton run={makeRun()} orgId="org1" />);

    await userEvent.click(screen.getByRole('button', { name: /diagnose with assist/i }));

    await waitFor(() => {
      const state = useAssistantStore.getState();
      expect(state.layoutMode).toBe('panel');
      expect(state.pendingComposerDraft?.flowId).toBe('flow-1'); // makeRun()'s flowId
      expect(state.pendingComposerDraft?.text).toContain('run-1');
      expect(state.pendingComposerDraft?.text).toContain('connect ECONNREFUSED');
      expect(state.composerAutoSend).toBe(false);
    });
    // NOT set directly — see the cross-page-trip test below for why.
    expect(useAssistantStore.getState().composerDraft).toBe('');
  });

  it('takes no secret of the error along, for the draft goes to a model vendor', async () => {
    const error = { message: 'GET /v1?api_key=sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789 failed' };
    renderWithProviders(<DiagnoseWithAssistButton run={{ ...makeRun(), error } as never} orgId="org1" />);
    await userEvent.click(screen.getByRole('button', { name: /diagnose with assist/i }));
    await waitFor(() => expect(useAssistantStore.getState().pendingComposerDraft?.text).toContain('GET /v1?api_key=[redacted] failed'));
    expect(useAssistantStore.getState().pendingComposerDraft?.text).not.toContain('sk-ant-api03');
  });

  // AUTODIAG Task 7 review (round 1 Finding 1, round 2 refinement, round 3
  // final fix) — same mechanism as DiagnosisPanel's equivalent test:
  // setActiveFlow performs ONLY the original, pre-campaign reset
  // (composerDraft: '') and never drains pendingComposerDraft itself as of
  // round 3 (that proved racy twice). Only Composer's convergent drain
  // effect ever populates composerDraft from the pending handoff. Covers the
  // cold-cache path (setActiveFlow's effect and Composer's mount staged into
  // separate act()/render calls); the warm-cache co-mount case (plus its
  // React StrictMode variant) is covered by Composer.test.tsx.
  it('survives the cross-page trip to the canvas: composerDraft is reset (not drained) by setActiveFlow, then converges once Composer mounts', async () => {
    const { unmount } = renderWithProviders(<DiagnoseWithAssistButton run={makeRun()} orgId="org1" />);

    await userEvent.click(screen.getByRole('button', { name: /diagnose with assist/i }));
    await waitFor(() => expect(useAssistantStore.getState().pendingComposerDraft?.text).toContain('run-1'));

    unmount(); // leaving RunInspectPage

    // FlowsCanvasPage's own mount effect: performs ONLY the original reset.
    act(() => {
      useAssistantStore.getState().setActiveFlow('flow-1');
    });
    expect(useAssistantStore.getState().composerDraft).toBe('');
    expect(useAssistantStore.getState().pendingComposerDraft?.text).toContain('run-1');
    expect(useAssistantStore.getState().composerAutoSend).toBe(false);

    // Composer, mounted afterward, is what actually converges composerDraft.
    renderWithProviders(<Composer orgId="org1" flowId="flow-1" />);
    await waitFor(() =>
      expect(
        (screen.getByRole('textbox', { name: 'Message Assist' }) as HTMLTextAreaElement).value,
      ).toContain('run-1'),
    );
    expect(sendUserTextMock).not.toHaveBeenCalled();
  });
});
