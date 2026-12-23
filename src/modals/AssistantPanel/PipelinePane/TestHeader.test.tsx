import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TestHeader } from './TestHeader';
import { PipelineRunContext, type PipelineRunContextValue } from './PipelineRunContext';

// TestHeader renders the canvas PublishButton; stub it to capture the wired props
// (PublishButton's own behavior is covered by PublishButton.test.tsx).
vi.mock('@/pages/FlowsCanvasPage/PublishButton', () => ({
  PublishButton: (p: Record<string, unknown>) => (
    <div
      data-testid="publish-button-stub"
      data-dirty={String(p.dirty)}
      data-can-publish={String(p.canPublish)}
      data-draft={String(p.draftVersionId)}
      data-published={String(p.publishedVersionId)}
    />
  ),
}));
let mockFlow: { draftVersionId: string | null; publishedVersionId: string | null } | undefined;
vi.mock('@/api/flows/useFlow', () => ({
  useFlow: () => ({ data: mockFlow }),
  flowQueryKey: (o: string, f: string) => ['flow', o, f],
}));
let mockCanPublish = true;
vi.mock('@/auth/authStore', () => ({
  useAuthStore: (sel: (s: { hasPermission: (o: string, p: string) => boolean }) => unknown) =>
    sel({ hasPermission: () => mockCanPublish }),
}));
vi.mock('@tanstack/react-query', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, useQueryClient: () => ({ invalidateQueries: vi.fn() }) };
});

const kickOffMock = vi.fn<(s: string) => Promise<string>>();

function makeCtx(over: Partial<PipelineRunContextValue> = {}): PipelineRunContextValue {
  return {
    testRunId: null,
    runStatus: 'idle',
    isInFlight: false,
    vertexStatus: new Map(),
    vertexError: new Map(),
    vertexDurationMs: new Map(),
    kickOff: kickOffMock,
    ...over,
  };
}

function renderHeader(over?: Partial<PipelineRunContextValue>, canvasDirty = false) {
  return render(
    <PipelineRunContext.Provider value={makeCtx(over)}>
      <TestHeader orgId="org1" flowId="flow1" canvasDirty={canvasDirty} />
    </PipelineRunContext.Provider>,
  );
}

describe('TestHeader', () => {
  beforeEach(() => {
    kickOffMock.mockReset();
    kickOffMock.mockResolvedValue('run-123');
    mockCanPublish = true;
    mockFlow = { draftVersionId: 'd1', publishedVersionId: 'p1' };
  });

  it('renders the Test button enabled when default {} input is valid', () => {
    renderHeader();
    const btn = screen.getByTestId('pipeline-test-button');
    expect(btn).not.toBeDisabled();
  });

  it('clicking Test calls kickOff with the current inputs string', async () => {
    renderHeader();
    await userEvent.click(screen.getByTestId('pipeline-test-button'));
    expect(kickOffMock).toHaveBeenCalledWith('{}');
  });

  it('disables Test when JSON input is invalid (non-object)', async () => {
    renderHeader();
    // Open the inputs accordion
    await userEvent.click(screen.getByRole('button', { name: /inputs/i }));
    const textarea = screen.getByTestId('pipeline-inputs-textarea');
    await userEvent.clear(textarea);
    await userEvent.type(textarea, 'not json');
    expect(screen.getByTestId('pipeline-test-button')).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent(/valid json/i);
  });

  it('disables Test while a run is in flight', () => {
    renderHeader({ isInFlight: true });
    expect(screen.getByTestId('pipeline-test-button')).toBeDisabled();
  });

  it('shows success icon on terminal success', () => {
    renderHeader({ runStatus: 'succeeded' });
    expect(screen.getByLabelText(/run succeeded/i)).toBeInTheDocument();
  });

  it('shows failure icon on terminal failure', () => {
    renderHeader({ runStatus: 'failed' });
    expect(screen.getByLabelText(/run failed/i)).toBeInTheDocument();
  });

  // Publishing takes the saved draft, without the edits on the canvas (web-026-08).
  it('tells PublishButton that the canvas has unsaved edits', () => {
    renderHeader({}, true);
    expect(screen.getByTestId('publish-button-stub')).toHaveAttribute('data-dirty', 'true');
  });

  it('wires PublishButton with version ids and canPublish', () => {
    renderHeader();
    const btn = screen.getByTestId('publish-button-stub');
    expect(btn).toHaveAttribute('data-dirty', 'false');
    expect(btn).toHaveAttribute('data-can-publish', 'true');
    expect(btn).toHaveAttribute('data-draft', 'd1');
    expect(btn).toHaveAttribute('data-published', 'p1');
  });

  it('passes canPublish=false when the user lacks FLOW_PUBLISH', () => {
    mockCanPublish = false;
    renderHeader();
    expect(screen.getByTestId('publish-button-stub')).toHaveAttribute('data-can-publish', 'false');
  });
});
