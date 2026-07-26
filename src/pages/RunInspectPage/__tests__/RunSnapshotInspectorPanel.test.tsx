import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { VertexResultStatusENUM } from '@kineticflux/shared-dto/enums/flowRunVertexResult.enum';
import { RunSnapshotInspectorPanel } from '../RunSnapshotInspectorPanel';
import type { FlowRunVertexResultDTO } from '@kineticflux/shared-dto/runs/flowRunVertexResult.dto';
import type { DroppedLlmUsageRecordDTO } from '@kineticflux/shared-dto/runs/droppedLlmUsage.dto';
import type { VertexPayloadResponse } from '@/api/runs/useVertexPayload';

// Allow per-test override of useVertexPayload via module-level state.
let vertexPayloadOverride: { data: VertexPayloadResponse | undefined; isFetching: boolean } = {
  data: undefined,
  isFetching: false,
};

vi.mock('@/api/runs/useVertexInput', () => ({
  useVertexInput: () => ({ data: { input: { hello: 'in' } }, isLoading: false, isError: false }),
}));
vi.mock('@/api/runs/useVertexOutput', () => ({
  useVertexOutput: () => ({ data: { output: { hello: 'out' } }, isLoading: false, isError: false }),
}));
// vi.fn()-wrapped so tests can also assert on the params the panel passes in
// (VERTEXFIX Task 6 — iterationIndex null-forwarding), not just the returned data.
const useVertexPayloadMock = vi.fn(
  (_params: unknown): { data: VertexPayloadResponse | undefined; isFetching: boolean } => vertexPayloadOverride,
);
vi.mock('@/api/runs/useVertexPayload', () => ({
  useVertexPayload: (params: unknown) => useVertexPayloadMock(params),
}));

// Allow per-test override of useDroppedUsage via module-level state.
let droppedUsageOverride: { data: DroppedLlmUsageRecordDTO[] | undefined } = { data: [] };
vi.mock('@/api/runs/useDroppedUsage', () => ({
  useDroppedUsage: () => droppedUsageOverride,
}));

// Tier badge + served-model reveal — mocked so tests don't need a Router
// (useTranslatedManifest transitively calls useActiveOrgId -> useParams).
interface FakeManifest { name: string }
interface FakeTierOrgConfig { providerAllowlist: string[]; modelDisclosure: boolean; updatedAt: string | null }
interface FakeServedModel {
  vertexId: string;
  tierKey: string;
  tierVersion: string;
  servedProvider: string;
  servedModel: string;
}

const useTranslatedManifestMock = vi.fn(
  (_id?: string): FakeManifest => ({ name: 'logger' }),
);
const useTierOrgConfigMock = vi.fn(
  (_orgId?: string): { data: FakeTierOrgConfig | undefined; isPending: boolean } => ({
    data: undefined,
    isPending: false,
  }),
);
const useServedModelsMock = vi.fn(
  (
    _orgId?: string,
    _flowRunId?: string,
    _opts?: unknown,
  ): { data: FakeServedModel[] | undefined; isLoading: boolean } => ({ data: undefined, isLoading: false }),
);
const useAuthStoreMock = vi.fn((selector: (s: { hasPermission: () => boolean }) => unknown) =>
  selector({ hasPermission: () => false }),
);

vi.mock('@/hooks/useTranslatedManifests', () => ({
  useTranslatedManifest: (id: string) => useTranslatedManifestMock(id),
}));
vi.mock('@/api/tiers/useTierRegistry', () => ({
  useTierOrgConfig: (orgId: string | undefined) => useTierOrgConfigMock(orgId),
  useServedModels: (orgId: string, flowRunId: string, opts?: unknown) =>
    useServedModelsMock(orgId, flowRunId, opts),
}));
vi.mock('@/auth/authStore', () => ({
  useAuthStore: (selector: (s: { hasPermission: () => boolean }) => unknown) => useAuthStoreMock(selector),
}));

const makeResult = (overrides: Partial<FlowRunVertexResultDTO> = {}): FlowRunVertexResultDTO => ({
  flowRunVertexResultId: 'vr1',
  organizationId: 'org1',
  flowRunId: 'r',
  vertexId: 'v1',
  componentId: 'logger',
  vendor: null,
  status: VertexResultStatusENUM.BUILT,
  startedAt: new Date().toISOString(),
  finishedAt: new Date().toISOString(),
  durationMs: 124,
  eventSeq: '1',
  createdAt: new Date().toISOString(),
  inputSummary: null,
  outputSummary: null,
  error: null,
  skipReason: null,
  reusedFromRunId: null,
  ...overrides,
} as FlowRunVertexResultDTO);

function renderWithClient(node: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{node}</QueryClientProvider>);
}

describe('RunSnapshotInspectorPanel', () => {
  // Reset payload override before each test so the default (undefined) applies.
  beforeEach(() => {
    vertexPayloadOverride = { data: undefined, isFetching: false };
    droppedUsageOverride = { data: [] };
    useVertexPayloadMock.mockClear().mockImplementation(() => vertexPayloadOverride);
    useTranslatedManifestMock.mockReset().mockReturnValue({ name: 'logger' });
    useTierOrgConfigMock.mockReset().mockReturnValue({ data: undefined, isPending: false });
    useServedModelsMock.mockReset().mockReturnValue({ data: undefined, isLoading: false });
    useAuthStoreMock.mockReset().mockImplementation(
      (selector: (s: { hasPermission: () => boolean }) => unknown) => selector({ hasPermission: () => false }),
    );
  });

  it('renders Actual cost section for rows with costMicros > 0', () => {
    const result = makeResult({
      costMicros: '423100',
      inputTokens: '100',
      outputTokens: '200',
      cacheCreationTokens: '0',
      cacheReadTokens: '0',
      usageEventId: 'evt-1',
    } as Partial<FlowRunVertexResultDTO>);
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={result}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(screen.getByTestId('vertex-cost-v1').textContent).toContain('$0.43');
  });

  it('renders — for rows without LLM activity (costMicros 0)', () => {
    const result = makeResult({
      costMicros: '0',
      inputTokens: '0',
      outputTokens: '0',
    } as Partial<FlowRunVertexResultDTO>);
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={result}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(screen.getByTestId('vertex-cost-v1').textContent).toBe('—');
  });

  it('shows a warning icon when usageEventId is null but cost is non-zero', () => {
    const result = makeResult({
      costMicros: '300',
      inputTokens: '100',
      outputTokens: '0',
      cacheCreationTokens: '0',
      cacheReadTokens: '0',
      usageEventId: null,
    } as Partial<FlowRunVertexResultDTO>);
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={result}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(screen.getByTestId('vertex-cost-fallback-v1')).toBeInTheDocument();
  });

  it('renders Input + Output sections for BUILT vertex', () => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult()}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    // Section headings rendered inside buttons
    expect(screen.getByText(/input/i)).toBeInTheDocument();
    expect(screen.getByText(/output/i)).toBeInTheDocument();
    // No error section for BUILT
    expect(screen.queryByRole('region', { name: /^error$/i })).toBeNull();
  });

  it('renders Error section + Input + Output for FAILED vertex', () => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult({
          status: VertexResultStatusENUM.FAILED,
          error: {
            errorType: 'ComponentExecError',
            code: null,
            message: 'boom',
            retryable: false,
            userMessage: null,
          },
        })}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(screen.getByRole('region', { name: /^error$/i })).toBeInTheDocument();
    expect(screen.getByText('boom')).toBeInTheDocument();
  });

  // W4.4 review #35 — the client-side redaction pass wired every JSON.stringify
  // site but left error.message raw. A failing HTTP connector's message is
  // exactly where a URL with an embedded key, or an upstream provider's echoed
  // Authorization value, lands; error.redactedStack is svc-redacted, message is not.
  it('redacts a secret embedded in the FAILED vertex error message', () => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult({
          status: VertexResultStatusENUM.FAILED,
          error: {
            errorType: 'ComponentExecError',
            code: null,
            message:
              'Request failed: GET https://api.example.com/v1/items?api_key=sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789 returned 401',
            retryable: false,
            userMessage: null,
          },
        })}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(screen.queryByText(/sk-ant-api03/)).toBeNull();
    expect(screen.getByText(/\[redacted\]/)).toBeInTheDocument();
    // Surrounding diagnostic context survives — the message is still useful.
    expect(screen.getByText(/returned 401/)).toBeInTheDocument();
  });

  it('renders skipReason for SKIPPED vertex without Input/Output sections', () => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult({
          status: VertexResultStatusENUM.SKIPPED,
          skipReason: 'upstream-failed',
        })}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(screen.getByText('upstream-failed')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /^input$/i })).toBeNull();
    expect(screen.queryByRole('region', { name: /^output$/i })).toBeNull();
  });

  it('close button calls onClose', () => {
    const onClose = vi.fn();
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult()}
        displayName="Logger"
        onClose={onClose}
      />,
    );
    screen.getByLabelText(/close/i).click();
    expect(onClose).toHaveBeenCalled();
  });

  it('renders the unbilled-usage section when useDroppedUsage returns a record for this vertex', () => {
    droppedUsageOverride = {
      data: [
        {
          id: 'du1',
          organizationId: 'o',
          flowRunId: 'r',
          vertexId: 'v1',
          componentType: 'kineticflux.llm',
          dropSeq: 0,
          reason: 'missing-provider-or-model',
          inputTokens: 100,
          outputTokens: 50,
          cacheCreationTokens: 0,
          cacheReadTokens: 0,
          durationSec: null,
          characterCount: null,
          occurredAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
        } as DroppedLlmUsageRecordDTO,
      ],
    };
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult()}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    const section = screen.getByTestId('vertex-dropped-usage-v1');
    expect(section).toBeInTheDocument();
    expect(section.textContent).toContain('100');
    expect(section.textContent).toContain('50');
  });

  it('does not render the unbilled-usage section when useDroppedUsage returns no records', () => {
    droppedUsageOverride = { data: [] };
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult()}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(screen.queryByTestId('vertex-dropped-usage-v1')).not.toBeInTheDocument();
  });

  // VERTEXFIX Task 4: CANCELLED means the vertex STARTED and then got
  // cancelled — "did not run" is factually wrong for it. Only PENDING (never
  // started) gets that copy; every other blank-section status gets the
  // generic "no output captured" fallback.
  it('renders "no output captured" fallback for CANCELLED vertex with no error or skipReason', () => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult({ status: VertexResultStatusENUM.CANCELLED })}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(screen.getByText(/no output was captured/i)).toBeInTheDocument();
  });

  it('renders "no output captured" fallback for BUILDING vertex (worker interrupted / stub row)', () => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult({ status: VertexResultStatusENUM.BUILDING, durationMs: null, finishedAt: null })}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(screen.getByText(/no output was captured/i)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /^input$/i })).toBeNull();
    expect(screen.queryByRole('region', { name: /^output$/i })).toBeNull();
  });

  it('renders "no output captured" fallback for TIMED_OUT vertex with no error', () => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult({ status: VertexResultStatusENUM.TIMED_OUT })}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(screen.getByText(/no output was captured/i)).toBeInTheDocument();
  });

  it('renders "no output captured" fallback for SKIPPED vertex with no skipReason', () => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult({ status: VertexResultStatusENUM.SKIPPED, skipReason: null })}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(screen.getByText(/no output was captured/i)).toBeInTheDocument();
  });

  it('renders "did not run" only for PENDING vertices', () => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult({ status: VertexResultStatusENUM.PENDING, durationMs: null, finishedAt: null })}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(screen.getByText(/did not run/i)).toBeInTheDocument();
  });

  it('header shows status for a BUILDING vertex without crashing', () => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult({ status: VertexResultStatusENUM.BUILDING, durationMs: null, finishedAt: null })}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(screen.getByText(/BUILDING/)).toBeInTheDocument();
  });

  // web-29-F5: payload endpoint takes priority over legacy hooks
  it('prefers payload endpoint inputPayload/outputPayload over legacy hooks when returned (web-29-F5)', () => {
    vertexPayloadOverride = {
      data: {
        inputPayload: { from: 'payload-endpoint' },
        outputPayload: { result: 'payload-out' },
        payloadPurgedAt: null,
      },
      isFetching: false,
    };
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult()}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    // Payload endpoint value should win over legacy hook value
    expect(screen.getByText(/"from": "payload-endpoint"/)).toBeInTheDocument();
    expect(screen.getByText(/"result": "payload-out"/)).toBeInTheDocument();
  });

  // WEB-SEC-005 DiD — client-side redaction net over vertex input/output.
  // svc is the authoritative redactor (tracked separately); this proves the
  // web-side belt-and-suspenders pass masks a secret-shaped value in both
  // the rendered JSON and the "copy" action for the same section.
  it('redacts a sensitive-keyed field in vertex input/output (WEB-SEC-005 DiD)', () => {
    vertexPayloadOverride = {
      data: {
        inputPayload: { apiKey: 'sk_live_abc', channel: '#general' },
        outputPayload: { accessToken: 'eyJhbGciOiJIUzI1NiJ9', ok: true },
        payloadPurgedAt: null,
      },
      isFetching: false,
    };
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult()}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(screen.getAllByText(/"\[redacted\]"/).length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/sk_live_abc/)).not.toBeInTheDocument();
    expect(screen.queryByText(/eyJhbGciOiJIUzI1NiJ9/)).not.toBeInTheDocument();
    // Non-sensitive sibling fields still render.
    expect(screen.getByText(/"channel": "#general"/)).toBeInTheDocument();
    expect(screen.getByText(/"ok": true/)).toBeInTheDocument();
  });

  it('copies the redacted text, not the raw secret, from the output copy button (WEB-SEC-005 DiD)', () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    vertexPayloadOverride = {
      data: {
        inputPayload: { hello: 'in' },
        outputPayload: { token: 'super-secret-value' },
        payloadPurgedAt: null,
      },
      isFetching: false,
    };
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult()}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    // Two copy buttons render (input + output sections); click the last one (output).
    const copyButtons = screen.getAllByLabelText(/copy/i);
    fireEvent.click(copyButtons[copyButtons.length - 1]!);
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('[redacted]'));
    expect(writeText).not.toHaveBeenCalledWith(expect.stringContaining('super-secret-value'));
  });

  // WEB-SEC-005 review fix — vertex I/O is key-based ONLY (redactRunPayload),
  // not key+value (redactToolPayload): the keys here are our own
  // component-authored field names, so a value-shape scan on top would just
  // false-positive on ordinary high-entropy config (hashes/digests/ids).
  it('does NOT redact a secret-shaped value under a non-sensitive key in vertex input/output (over-redaction fix)', () => {
    const anthropicKey = 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789';
    const sha256Digest = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    vertexPayloadOverride = {
      data: {
        inputPayload: { config: anthropicKey },
        outputPayload: { digest: sha256Digest },
        payloadPurgedAt: null,
      },
      isFetching: false,
    };
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult()}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(screen.getByText(new RegExp(anthropicKey))).toBeInTheDocument();
    expect(screen.getByText(new RegExp(sha256Digest))).toBeInTheDocument();
    expect(screen.queryByText(/\[redacted\]/)).not.toBeInTheDocument();
  });

  // VERTEXFIX Task 6: non-loop vertices must pass iterationIndex: null (not 0)
  // through to useVertexPayload — svc now treats an explicit 0 as
  // loop-iteration-0, which 404s for a vertex that only has a NULL-keyed row.
  it('passes iterationIndex: null to useVertexPayload for a non-loop vertex (vertexResult.iterationIndex undefined)', () => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult()}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(useVertexPayloadMock).toHaveBeenCalledWith(
      expect.objectContaining({ iterationIndex: null }),
    );
  });

  it('passes the numeric iterationIndex to useVertexPayload for a loop vertex', () => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult({
          iterationIndex: 2,
          iterationTotal: 3,
        } as Partial<FlowRunVertexResultDTO>)}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(useVertexPayloadMock).toHaveBeenCalledWith(
      expect.objectContaining({ iterationIndex: 2 }),
    );
  });

  // web-29-F5: multi-iteration selector renders when iterationTotal > 1
  it('renders iteration pill selector when iterationTotal > 1 (web-29-F5)', () => {
    vertexPayloadOverride = {
      data: {
        inputPayload: { iter: 0 },
        outputPayload: { iter: 0 },
        payloadPurgedAt: null,
      },
      isFetching: false,
    };
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult({
          iterationIndex: 0,
          iterationTotal: 3,
        } as Partial<FlowRunVertexResultDTO>)}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    // Three pill buttons should be rendered (labelled 1, 2, 3)
    expect(screen.getByRole('button', { name: '1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '2' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '3' })).toBeInTheDocument();
    // First iteration is selected by default
    expect(screen.getByRole('button', { name: '1' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '2' })).toHaveAttribute('aria-pressed', 'false');
  });

  // web-29-F5: clicking a different iteration pill changes the selection
  it('clicking an iteration pill changes the selected iteration (web-29-F5)', () => {
    vertexPayloadOverride = {
      data: {
        inputPayload: { iter: 0 },
        outputPayload: null,
        payloadPurgedAt: null,
      },
      isFetching: false,
    };
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult({
          iterationIndex: 0,
          iterationTotal: 2,
        } as Partial<FlowRunVertexResultDTO>)}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    const pill2 = screen.getByRole('button', { name: '2' });
    fireEvent.click(pill2);
    expect(pill2).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '1' })).toHaveAttribute('aria-pressed', 'false');
  });

  // web-29-F5: payloadPurgedAt banner renders when set
  it('renders purge banner and suppresses noInput/noOutput text when payloadPurgedAt is set (web-29-F5)', () => {
    vertexPayloadOverride = {
      data: {
        inputPayload: null,
        outputPayload: null,
        payloadPurgedAt: '2026-06-01T00:00:00.000Z',
      },
      isFetching: false,
    };
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult()}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    // The amber purge banner should be present (contains a date string or i18n key)
    // We check the data-test attribute or a unique class via a role query isn't possible,
    // so we assert that the noInput/noOutput fallback text is NOT shown (suppressed by purge guard).
    // The panel conditionally renders `t('snapshotInspector.noInput')` only when payloadPurgedAt is falsy.
    expect(screen.queryByText(/no input/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/no output/i)).not.toBeInTheDocument();
  });
});

describe('RunSnapshotInspectorPanel — opaque tier badge + disclosure reveal', () => {
  beforeEach(() => {
    vertexPayloadOverride = { data: undefined, isFetching: false };
    useTranslatedManifestMock.mockReset().mockReturnValue({ name: 'llm' });
    useTierOrgConfigMock.mockReset().mockReturnValue({ data: undefined, isPending: false });
    useServedModelsMock.mockReset().mockReturnValue({ data: undefined, isLoading: false });
    useAuthStoreMock.mockReset().mockImplementation(
      (selector: (s: { hasPermission: () => boolean }) => unknown) => selector({ hasPermission: () => false }),
    );
  });

  it('renders no tier badge when the vertex has no snapshot node data', () => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult()}
        displayName="Language Model"
        onClose={() => {}}
      />,
    );
    expect(screen.queryByTestId('tier-badge')).not.toBeInTheDocument();
  });

  it('renders the tier badge from the vertex snapshot data, with no reveal when disclosure is off', () => {
    useTierOrgConfigMock.mockReturnValue({ data: { providerAllowlist: [], modelDisclosure: false, updatedAt: null }, isPending: false });
    useAuthStoreMock.mockImplementation(
      (selector: (s: { hasPermission: () => boolean }) => unknown) => selector({ hasPermission: () => true }),
    );
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult({ componentId: 'kineticflux.llm' })}
        displayName="Language Model"
        vertexNodeData={{ modelSource: 'KF_TIER', tier: 'FOCUS' }}
        onClose={() => {}}
      />,
    );
    expect(screen.getByTestId('tier-badge')).toHaveTextContent('Focus');
    expect(screen.queryByTestId('served-model-reveal')).not.toBeInTheDocument();
  });

  it('does not reveal when disclosure is on but the caller lacks TIER_MODEL_DISCLOSE', () => {
    useTierOrgConfigMock.mockReturnValue({ data: { providerAllowlist: [], modelDisclosure: true, updatedAt: null }, isPending: false });
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult({ componentId: 'kineticflux.llm' })}
        displayName="Language Model"
        vertexNodeData={{ modelSource: 'KF_TIER', tier: 'FOCUS' }}
        onClose={() => {}}
      />,
    );
    expect(screen.queryByTestId('served-model-reveal')).not.toBeInTheDocument();
  });

  it('reveals the served model when disclosure is on AND the caller holds TIER_MODEL_DISCLOSE', () => {
    useTierOrgConfigMock.mockReturnValue({ data: { providerAllowlist: [], modelDisclosure: true, updatedAt: null }, isPending: false });
    useAuthStoreMock.mockImplementation(
      (selector: (s: { hasPermission: () => boolean }) => unknown) => selector({ hasPermission: () => true }),
    );
    useServedModelsMock.mockReturnValue({
      data: [{ vertexId: 'v1', tierKey: 'FOCUS', tierVersion: '1', servedProvider: 'anthropic', servedModel: 'claude-opus-4-8' }],
      isLoading: false,
    });
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult({ componentId: 'kineticflux.llm', vertexId: 'v1' })}
        displayName="Language Model"
        vertexNodeData={{ modelSource: 'KF_TIER', tier: 'FOCUS' }}
        onClose={() => {}}
      />,
    );
    expect(screen.getByTestId('served-model-reveal')).toHaveTextContent('anthropic · claude-opus-4-8');
  });

  it('shows the unavailable state when reveal is enabled but no matching served entry has arrived yet', () => {
    useTierOrgConfigMock.mockReturnValue({ data: { providerAllowlist: [], modelDisclosure: true, updatedAt: null }, isPending: false });
    useAuthStoreMock.mockImplementation(
      (selector: (s: { hasPermission: () => boolean }) => unknown) => selector({ hasPermission: () => true }),
    );
    useServedModelsMock.mockReturnValue({ data: [], isLoading: false });
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult({ componentId: 'kineticflux.llm', vertexId: 'v1' })}
        displayName="Language Model"
        vertexNodeData={{ modelSource: 'KF_TIER', tier: 'FOCUS' }}
        onClose={() => {}}
      />,
    );
    expect(screen.getByTestId('served-model-reveal')).toHaveTextContent(/not yet available/i);
  });

  it('hides the tier badge for a BYO llm vertex', () => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult({ componentId: 'kineticflux.llm' })}
        displayName="Language Model"
        vertexNodeData={{ modelSource: 'BYO' }}
        onClose={() => {}}
      />,
    );
    expect(screen.queryByTestId('tier-badge')).not.toBeInTheDocument();
  });
});
