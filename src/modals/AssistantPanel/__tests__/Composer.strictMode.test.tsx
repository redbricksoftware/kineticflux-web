import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';

vi.hoisted(() => {
  vi.stubEnv('VITE_API_BASE_URL', '');
});
import { StrictMode } from 'react';
import { act, render, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Composer } from '../composer';
import { useAssistantStore } from '@/stores/assistantStore';

/**
 * BUG-QA-1 / A1 regression suite.
 *
 * Unlike `Composer.test.tsx` — which mocks `useAssistStream` wholesale and so
 * could never have caught this — these tests run the REAL hook against a
 * stubbed `@microsoft/fetch-event-source`, under `React.StrictMode` (which
 * `main.tsx` enables, so this is every dev session). The bug: the hook's
 * unmount cleanup aborted the in-flight controller SYNCHRONOUSLY, and
 * StrictMode's setup -> cleanup -> setup cycle therefore killed the turn the
 * FIRST setup had just dispatched. The one-shot seed flag was already drained,
 * so the second setup had nothing to retry and the panel sat blank forever.
 *
 * The assertion that matters is not "was fetchEventSource called" (it always
 * was) but "did the dispatched stream SURVIVE" — i.e. its AbortSignal is still
 * unaborted after the remount and after the deferred-abort macrotask has run.
 */

interface CapturedCall {
  url: string;
  signal: AbortSignal | undefined;
}

const captured: CapturedCall[] = [];

vi.mock('@microsoft/fetch-event-source', () => ({
  fetchEventSource: vi.fn((url: string, init: { signal?: AbortSignal }) => {
    captured.push({ url, signal: init.signal });
    // Never resolves — mirrors a live SSE stream held open by the server.
    return new Promise(() => {});
  }),
}));

function renderComposer(strict: boolean) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (
    <QueryClientProvider client={qc}>
      <Composer orgId="org-1" flowId="flow-1" />
    </QueryClientProvider>
  );
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree);
}

/** Let the deferred-abort macrotask (setTimeout 0) run to completion. */
async function flushDeferredAbort(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function surviving(): CapturedCall[] {
  return captured.filter((c) => c.signal?.aborted !== true);
}

describe('Composer + real useAssistStream under StrictMode (BUG-QA-1 / A1)', () => {
  beforeEach(() => {
    captured.length = 0;
    useAssistantStore.setState({
      flowId: 'flow-1',
      layoutMode: 'panel',
      conversationId: null,
      messages: [],
      streaming: null,
      totalCostUsd: 0,
      composerDraft: '',
      composerAutoSend: false,
      pendingSeedPrompt: null,
      pendingComposerDraft: null,
    });
  });

  it('seed drain: dispatches exactly one stream and it SURVIVES the StrictMode remount', async () => {
    useAssistantStore.setState({ pendingSeedPrompt: { flowId: 'flow-1', text: 'Build a CSV to SFTP flow' } });

    renderComposer(true);

    await waitFor(() => expect(captured.length).toBeGreaterThan(0));
    await flushDeferredAbort();

    expect(captured).toHaveLength(1);
    // The regression: pre-fix this was 0 — the only dispatched stream was
    // aborted by the cleanup between StrictMode's two setups.
    expect(surviving()).toHaveLength(1);
    expect(captured[0]?.url).toBe('/organizations/org-1/flows/flow-1/assist/messages');
    expect(useAssistantStore.getState().pendingSeedPrompt).toBeNull();
    // The user's seed text is in the transcript, not silently swallowed.
    expect(useAssistantStore.getState().messages.map((m) => m.blocks)).toEqual([
      [{ kind: 'text', text: 'Build a CSV to SFTP flow' }],
    ]);
  });

  it('composerAutoSend drain: the auto-sent turn also survives StrictMode', async () => {
    useAssistantStore.setState({ composerDraft: 'Fix this vertex', composerAutoSend: true });

    renderComposer(true);

    await waitFor(() => expect(captured.length).toBeGreaterThan(0));
    await flushDeferredAbort();

    expect(surviving()).toHaveLength(1);
    expect(useAssistantStore.getState().composerAutoSend).toBe(false);
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it('pendingComposerDraft handoff survives StrictMode and is NOT auto-sent', async () => {
    useAssistantStore.setState({
      pendingComposerDraft: { flowId: 'flow-1', text: 'Diagnose run r-1' },
    });

    renderComposer(true);

    await waitFor(() =>
      expect(useAssistantStore.getState().composerDraft).toBe('Diagnose run r-1'),
    );
    await flushDeferredAbort();

    // This handoff prefills only — it must never dispatch a turn on its own.
    expect(captured).toHaveLength(0);
  });

  it('WEB-PERF-003 preserved: a REAL unmount still aborts the in-flight stream', async () => {
    useAssistantStore.setState({ pendingSeedPrompt: { flowId: 'flow-1', text: 'Build a CSV to SFTP flow' } });

    const { unmount } = renderComposer(false);
    await waitFor(() => expect(captured.length).toBe(1));
    expect(captured[0]?.signal?.aborted).toBe(false);

    unmount();
    await flushDeferredAbort();

    expect(captured[0]?.signal?.aborted).toBe(true);
  });
});
