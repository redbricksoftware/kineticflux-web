import type { ComponentProps } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAlertStore } from '@/stores/alertStore';
import { VertexResultStatusENUM } from '@kineticflux/shared-dto/enums/flowRunVertexResult.enum';
import { RunSnapshotInspectorPanel as Panel } from '../RunSnapshotInspectorPanel';
import type { FlowRunVertexResultDTO } from '@kineticflux/shared-dto/runs/flowRunVertexResult.dto';
import type { DroppedLlmUsageRecordDTO } from '@kineticflux/shared-dto/runs/droppedLlmUsage.dto';
import type { VertexPayloadResponse } from '@/api/runs/useVertexPayload';
import { makeAxiosError } from '@/test/makeAxiosError';

// Allow per-test override of the three I/O queries via module-level state.
interface PayloadQueryStub {
  data: VertexPayloadResponse | undefined;
  isFetching: boolean;
  // Optional so the many happy-path assignments below stay terse; absent reads
  // as "not errored", which is the state they mean.
  isError?: boolean;
  error?: unknown;
}
interface LegacyQueryStub<T> {
  data: T | undefined;
  isLoading: boolean;
  isError: boolean;
}

const LEGACY_INPUT = { input: { hello: 'in' } };
const LEGACY_OUTPUT = { output: { hello: 'out' } };

let vertexPayloadOverride: PayloadQueryStub = {
  data: undefined,
  isFetching: false,
  isError: false,
  error: null,
};
let vertexInputOverride: LegacyQueryStub<typeof LEGACY_INPUT> = {
  data: LEGACY_INPUT,
  isLoading: false,
  isError: false,
};
let vertexOutputOverride: LegacyQueryStub<typeof LEGACY_OUTPUT> = {
  data: LEGACY_OUTPUT,
  isLoading: false,
  isError: false,
};

// All three vi.fn()-wrapped so tests can assert on the params the panel passes
// in — iteration addressing (VERTEXFIX Task 6 / R2 path) and the status cache
// key — not just on the data they return. Dropping a param is otherwise
// invisible to every rendering assertion.
const useVertexInputMock = vi.fn((_params: unknown) => vertexInputOverride);
const useVertexOutputMock = vi.fn((_params: unknown) => vertexOutputOverride);
const useVertexPayloadMock = vi.fn((_params: unknown) => vertexPayloadOverride);

vi.mock('@/api/runs/useVertexInput', () => ({
  useVertexInput: (params: unknown) => useVertexInputMock(params),
}));
vi.mock('@/api/runs/useVertexOutput', () => ({
  useVertexOutput: (params: unknown) => useVertexOutputMock(params),
}));
vi.mock('@/api/runs/useVertexPayload', () => ({
  useVertexPayload: (params: unknown) => useVertexPayloadMock(params),
}));

/** Reset every query stub to its default (payload absent, legacy hooks OK). */
function resetQueryStubs(): void {
  vertexPayloadOverride = { data: undefined, isFetching: false, isError: false, error: null };
  vertexInputOverride = { data: LEGACY_INPUT, isLoading: false, isError: false };
  vertexOutputOverride = { data: LEGACY_OUTPUT, isLoading: false, isError: false };
  useVertexPayloadMock.mockClear().mockImplementation(() => vertexPayloadOverride);
  useVertexInputMock.mockClear().mockImplementation(() => vertexInputOverride);
  useVertexOutputMock.mockClear().mockImplementation(() => vertexOutputOverride);
}

/** The params of the most recent useVertexPayload call. */
function lastPayloadParams(): Record<string, unknown> {
  const calls = useVertexPayloadMock.mock.calls;
  return calls[calls.length - 1]?.[0] as Record<string, unknown>;
}

// Allow per-test override of useDroppedUsage via module-level state.
let droppedUsageOverride: { data: DroppedLlmUsageRecordDTO[] | undefined } = { data: [] };
vi.mock('@/api/runs/useDroppedUsage', () => ({
  useDroppedUsage: () => droppedUsageOverride,
}));

// The non-details tabs are exercised by their own suites; stubbing them keeps
// the keyboard-navigation tests here from firing their unrelated queries.
vi.mock('../StepsTab', () => ({ StepsTab: () => <div data-testid="steps-tab-stub" /> }));
vi.mock('../ArtifactsTab', () => ({ ArtifactsTab: () => <div data-testid="artifacts-tab-stub" /> }));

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

/** The only row of its step, unless a test gives more. */
const RunSnapshotInspectorPanel = (props: Omit<ComponentProps<typeof Panel>, 'vertexResults'> & { vertexResults?: FlowRunVertexResultDTO[] }) => (
  <Panel vertexResults={[props.vertexResult]} {...props} />
);

describe('RunSnapshotInspectorPanel', () => {
  // Reset query overrides before each test so the defaults apply.
  beforeEach(() => {
    resetQueryStubs();
    droppedUsageOverride = { data: [] };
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

  it.each([[true, 'Yes'], [false, 'No'], [undefined, null]])('says whether an error can be retried only when it is known: %s (web-916-06)', (retryable, shown) => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult({ status: VertexResultStatusENUM.FAILED, error: { errorType: 'E', code: null, message: 'boom', retryable, userMessage: null } as never })}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(screen.queryByText('Retryable:')?.parentElement?.textContent ?? null).toBe(shown && `Retryable: ${shown}`);
  });

  it.each([
    ['shows what the step says to the user', 'Not repeated automatically: the step may already have changed something.', 'Not repeated automatically: the step may already have changed something.'],
    ['redacts a secret in it', 'Not repeated automatically: the step may already have changed something. key=sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789', '[redacted]'],
  ])('userMessage of a FAILED vertex: %s', (_name, userMessage, shown) => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult({
          status: VertexResultStatusENUM.FAILED,
          error: { errorType: 'HttpError', code: null, message: 'boom', retryable: false, userMessage },
        })}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(screen.getByText(/^Not repeated automatically/)).toHaveTextContent(shown);
    expect(screen.queryByText(/sk-ant-api03/)).toBeNull();
    expect(screen.getByText('Note:')).toBeInTheDocument();
  });

  // W4.4 review #35 — the client-side redaction pass wired every JSON.stringify
  // site but left error.message raw. A failing HTTP connector's message is
  // exactly where a URL with an embedded key, or an upstream provider's echoed
  // Authorization value, lands; the error message is NOT redacted server-side.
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

  // web-33-F5: the slug is a wire value, not user-facing copy — it renders
  // through an i18n key now, so the raw 'upstream-failed' must NOT appear.
  it('renders a translated skipReason for a SKIPPED vertex, without Input/Output sections (web-33-F5)', () => {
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
    expect(screen.getByText(/an upstream step failed/i)).toBeInTheDocument();
    expect(screen.queryByText('upstream-failed')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /^input$/i })).toBeNull();
    expect(screen.queryByRole('region', { name: /^output$/i })).toBeNull();
  });

  it.each([
    ['upstream-cancelled', /an upstream step was cancelled/i],
    ['reused-from-prior-run', /reused from a prior run/i],
    ['conditional-branch-not-taken', /conditional branch not taken/i],
  ] as const)('translates the %s skip reason (web-33-F5)', (slug, expected) => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult({ status: VertexResultStatusENUM.SKIPPED, skipReason: slug })}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(screen.getByText(expected)).toBeInTheDocument();
    expect(screen.queryByText(slug)).not.toBeInTheDocument();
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

  // web-29-F5 + web-33-F4: payloadPurgedAt banner renders, and the empty-state
  // paragraphs are not rendered AT ALL. The original assertion here only
  // checked that the "No input recorded" TEXT was absent, which passed even
  // while the panel emitted an empty styled `<p>{null}</p>` in each section —
  // the bug F4 fixes. Asserting on the element (not its text) is what makes
  // the test fail if the empty shell comes back.
  it('renders the purge banner and no empty-state element at all when payloadPurgedAt is set (web-33-F4)', () => {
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
    expect(screen.getByTestId('payload-purged-banner')).toBeInTheDocument();
    expect(screen.queryByTestId('vertex-input-empty')).not.toBeInTheDocument();
    expect(screen.queryByTestId('vertex-output-empty')).not.toBeInTheDocument();
    expect(screen.queryByText(/no input/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/no output/i)).not.toBeInTheDocument();
  });

  // The other half of F4: with no purge, the empty state IS an element with
  // real text — so the assertion above is not vacuously true.
  it('renders the empty-state element with its text when the payload is simply absent', () => {
    vertexPayloadOverride = {
      data: { inputPayload: null, outputPayload: null, payloadPurgedAt: null },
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
    expect(screen.getByTestId('vertex-input-empty')).toHaveTextContent(/no input recorded/i);
    expect(screen.getByTestId('vertex-output-empty')).toHaveTextContent(/no output recorded/i);
    expect(screen.queryByTestId('payload-purged-banner')).not.toBeInTheDocument();
  });
});

// ── web-33: iteration addressing, payload-failure honesty, tab a11y, copy ────
//
// These cover the four places the panel could silently show the WRONG thing:
// a dropped iteration-addressing param, a swallowed payload error, a tab bar
// that claims ARIA roles it doesn't implement, and a copy button that throws
// into the void.
describe('RunSnapshotInspectorPanel — iteration addressing + payload failures (web-33)', () => {
  beforeEach(() => {
    resetQueryStubs();
    droppedUsageOverride = { data: [] };
    useTranslatedManifestMock.mockReset().mockReturnValue({ name: 'logger' });
    useTierOrgConfigMock.mockReset().mockReturnValue({ data: undefined, isPending: false });
    useServedModelsMock.mockReset().mockReturnValue({ data: undefined, isLoading: false });
    useAuthStoreMock.mockReset().mockImplementation(
      (selector: (s: { hasPermission: () => boolean }) => unknown) => selector({ hasPermission: () => false }),
    );
  });

  const loopRow = (overrides: Partial<FlowRunVertexResultDTO> = {}) =>
    makeResult({
      loopVertexId: 'loop-1',
      iterationIndex: 1,
      iterationTotal: 3,
      loopIterationPath: '2.0.1',
      ...overrides,
    });

  // ── R2 sibling-path forwarding (F8) ───────────────────────────────────────

  it('forwards the row-derived sibling iteration path to useVertexPayload', () => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={loopRow()}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(lastPayloadParams()).toMatchObject({
      iterationIndex: 1,
      loopIterationPath: '2.0.1',
    });
  });

  it('recomputes the sibling iteration path when a different pill is clicked', () => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={loopRow()}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '3' }));
    // Only the path's LAST segment moves — the outer loop's coordinates
    // ('2.0') identify which loop this is and must survive the click.
    expect(lastPayloadParams()).toMatchObject({
      iterationIndex: 2,
      loopIterationPath: '2.0.2',
    });
  });

  describe('another iteration', () => {
    const rows = [
      loopRow({ iterationIndex: 0, loopIterationPath: '2.0.0' }),
      loopRow({ durationMs: 77, status: VertexResultStatusENUM.FAILED, error: { errorType: 'TypeError', message: 'no such field', retryable: false } as never }),
      loopRow({ iterationIndex: 1, loopIterationPath: '1.0.1', durationMs: 5 }), // another pass of the outer loop
    ];
    const open = (row: FlowRunVertexResultDTO, vertexResults: FlowRunVertexResultDTO[]) =>
      renderWithClient(<RunSnapshotInspectorPanel orgId="o" flowRunId="r" vertexResult={row} vertexResults={vertexResults} displayName="Logger" onClose={() => {}} />);

    it('shows its own status, time and error, not those of the one that was opened (web-055-01)', () => {
      open(rows[0]!, rows);
      expect(screen.queryByText('no such field')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: '2' }));
      expect(screen.getByText(/v1 · FAILED · 77ms/)).toBeInTheDocument();
      expect(screen.getByText('no such field')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: '1' }));
      expect(screen.getByText(/v1 · BUILT · 124ms/)).toBeInTheDocument();
      expect(screen.queryByText('no such field')).not.toBeInTheDocument();
    });

    it('can be chosen from one that was skipped, and the other way round (web-055-01)', () => {
      const skipped = loopRow({ status: VertexResultStatusENUM.SKIPPED, skipReason: 'upstream-failed' });
      open(skipped, [rows[0]!, skipped]);
      fireEvent.click(screen.getByRole('button', { name: '1' }));
      expect(screen.getByRole('region', { name: 'Output' })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: '2' }));
      expect(screen.queryByRole('region', { name: 'Output' })).not.toBeInTheDocument();
      expect(screen.getByRole('region', { name: /skip/i })).toBeInTheDocument();
    });

    it('that svc sent no row of has no status, but its input and output', () => {
      open(rows[0]!, rows);
      fireEvent.click(screen.getByRole('button', { name: '3' }));
      expect(screen.getByRole('status')).toHaveTextContent('There is no result for this iteration here.');
      expect(screen.queryByText(/BUILT/)).not.toBeInTheDocument();
      expect(lastPayloadParams()).toMatchObject({ loopIterationPath: '2.0.2', enabled: true });
    });
  });

  it('passes loopIterationPath: null for a loop row that predates the R2 path field', () => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={loopRow({ loopIterationPath: null })}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(lastPayloadParams()).toMatchObject({ iterationIndex: 1, loopIterationPath: null });
  });

  // ── F1: payload errors must never fall through to another iteration ───────

  it('surfaces a load failure instead of the legacy iteration-agnostic payload when the payload query errors for a selected iteration (web-33-F1)', () => {
    vertexPayloadOverride = {
      data: undefined,
      isFetching: false,
      isError: true,
      error: makeAxiosError(500),
    };
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={loopRow()}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(screen.getAllByText(/failed to load/i).length).toBe(2);
    // The legacy endpoints answer for the vertex as a whole, so their payload
    // belongs to SOME iteration — showing it under the selected pill would be
    // a confident lie.
    expect(screen.queryByText(/"hello": "in"/)).not.toBeInTheDocument();
    expect(screen.queryByText(/"hello": "out"/)).not.toBeInTheDocument();
  });

  it('shows the empty state (not another iteration, not an error) when the selected iteration has no payload row (404) (web-33-F1)', () => {
    vertexPayloadOverride = {
      data: undefined,
      isFetching: false,
      isError: true,
      error: makeAxiosError(404),
    };
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={loopRow()}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(screen.getByTestId('vertex-input-empty')).toBeInTheDocument();
    expect(screen.queryByText(/failed to load/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/"hello": "in"/)).not.toBeInTheDocument();
  });

  it('still falls back to the legacy endpoints for a NON-loop vertex when the payload row is absent (old-server compat)', () => {
    vertexPayloadOverride = {
      data: undefined,
      isFetching: false,
      isError: true,
      error: makeAxiosError(404),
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
    // Both endpoints describe the same single execution here, so the fallback
    // is graceful degradation rather than a substitution.
    expect(screen.getByText(/"hello": "in"/)).toBeInTheDocument();
    expect(screen.getByText(/"hello": "out"/)).toBeInTheDocument();
    expect(screen.queryByText(/failed to load/i)).not.toBeInTheDocument();
  });

  it('surfaces a load failure for a non-loop vertex when BOTH the payload and the legacy queries fail', () => {
    vertexPayloadOverride = {
      data: undefined,
      isFetching: false,
      isError: true,
      error: makeAxiosError(404),
    };
    vertexInputOverride = { data: undefined, isLoading: false, isError: true };
    vertexOutputOverride = { data: undefined, isLoading: false, isError: true };
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult()}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(screen.getAllByText(/failed to load/i).length).toBe(2);
  });

  // ── loading states ────────────────────────────────────────────────────────

  it('shows the loading state while the payload query is in flight', () => {
    vertexPayloadOverride = { data: undefined, isFetching: true };
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={loopRow()}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(screen.getAllByText(/loading/i).length).toBeGreaterThanOrEqual(2);
  });

  it('does not show a loading state for a loop iteration whose payload has arrived, even while the unused legacy queries are still pending', () => {
    vertexPayloadOverride = {
      data: { inputPayload: { iter: 1 }, outputPayload: { iter: 1 }, payloadPurgedAt: null },
      isFetching: false,
    };
    vertexInputOverride = { data: undefined, isLoading: true, isError: false };
    vertexOutputOverride = { data: undefined, isLoading: true, isError: false };
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={loopRow()}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(screen.queryByText(/loading…/i)).not.toBeInTheDocument();
    expect(screen.getAllByText(/"iter": 1/).length).toBe(2);
  });

  // runsnapshoti-1-3: react-query sets isFetching=true on a BACKGROUND refetch
  // (refocus/reconnect after staleTime), so gating the spinner on isFetching
  // alone flips already-rendered payload back to the "Loading…" placeholder on
  // every quiet revalidation. The spinner must only show on the INITIAL load.
  it('keeps the rendered payload during a background refetch instead of showing the spinner (runsnapshoti-1-3)', () => {
    vertexPayloadOverride = {
      data: { inputPayload: { hello: 'in' }, outputPayload: { hello: 'out' }, payloadPurgedAt: null },
      // Data already present AND fetching === background revalidation.
      isFetching: true,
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
    expect(screen.getByText(/"hello": "in"/)).toBeInTheDocument();
    expect(screen.getByText(/"hello": "out"/)).toBeInTheDocument();
    expect(screen.queryByText(/loading/i)).not.toBeInTheDocument();
  });

  // ── F6: honest status → cache-key mapping ────────────────────────────────

  it('maps FAILED_HANDLED to the browser-side "failed-handled" status key (web-33-F6)', () => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult({ status: VertexResultStatusENUM.FAILED_HANDLED })}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    // A bare toLowerCase() produced 'failed_handled', a value the VertexStatus
    // union does not contain — the cast that claimed otherwise was the bug.
    expect(useVertexInputMock).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'failed-handled' }),
    );
    expect(useVertexOutputMock).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'failed-handled' }),
    );
  });

  it('maps BUILT to "built"', () => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult()}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(useVertexInputMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'built' }));
  });

  // ── F2: the pill selector is bounded ─────────────────────────────────────

  it('names the loop beside the iteration when it is told one, and stays in that loop', () => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={loopRow({ iterationTotal: 3, iterationIndex: 0, loopIterationPath: 'Laaaaaaaaaaaa.2.0' })}
        displayName="Logger"
        loopName="Orders"
        onClose={() => {}}
      />,
    );
    const selector = screen.getByRole('group', { name: 'Iteration in loop Orders' });
    fireEvent.click(within(selector).getByRole('button', { name: '2' }));
    expect(useVertexPayloadMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ iterationIndex: 1, loopIterationPath: 'Laaaaaaaaaaaa.2.1' }),
    );
  });

  it('names the loop also when it had a single item', () => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={loopRow({ iterationTotal: 1, iterationIndex: 0, loopIterationPath: 'Laaaaaaaaaaaa.0' })}
        displayName="Logger"
        loopName="Orders"
        onClose={() => {}}
      />,
    );
    expect(screen.getByRole('group', { name: 'Iteration in loop Orders' })).toBeInTheDocument();
  });

  it('renders one pill per iteration for a small loop', () => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={loopRow({ iterationTotal: 4, iterationIndex: 0, loopIterationPath: '0' })}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(screen.getAllByRole('button', { name: /^\d+$/ })).toHaveLength(4);
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
  });

  it('switches to a bounded numeric selector instead of thousands of pills (web-33-F2)', () => {
    // RUNNER_MAX_LOOP_ITEMS is 10_000 — one <button> each is a real DOM the
    // engine can produce, not a hypothetical.
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={loopRow({ iterationTotal: 10_000, iterationIndex: 0, loopIterationPath: '0' })}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    expect(screen.queryAllByRole('button', { name: /^\d+$/ })).toHaveLength(0);
    expect(screen.getByRole('spinbutton')).toHaveValue(1);
  });

  it('jumping to an iteration by number re-addresses the payload query', () => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={loopRow({ iterationTotal: 10_000, iterationIndex: 0, loopIterationPath: '0' })}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '4200' } });
    fireEvent.blur(screen.getByRole('spinbutton'));
    // 1-based in the UI, 0-based on the wire.
    expect(lastPayloadParams()).toMatchObject({ iterationIndex: 4199, loopIterationPath: '4199' });
  });

  it('clamps an out-of-range jump to the last iteration', () => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={loopRow({ iterationTotal: 10_000, iterationIndex: 0, loopIterationPath: '0' })}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '99999' } });
    fireEvent.blur(screen.getByRole('spinbutton'));
    expect(lastPayloadParams()).toMatchObject({ iterationIndex: 9999 });
  });

  // runsnapshoti-1-2: the jump box holds its own draft string and commits only
  // on blur/Enter — typing an out-of-range value must NOT snap the box or fire a
  // payload fetch on every keystroke.
  it('holds the free-typed draft while editing and commits the clamped value once on blur (runsnapshoti-1-2)', () => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={loopRow({ iterationTotal: 100, iterationIndex: 0, loopIterationPath: '0' })}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    const box = screen.getByRole('spinbutton');
    // Typing an out-of-range value does NOT snap the box mid-edit …
    fireEvent.change(box, { target: { value: '999' } });
    expect(box).toHaveValue(999);
    // … and does NOT re-address the payload query (still iteration 0).
    expect(lastPayloadParams()).toMatchObject({ iterationIndex: 0 });
    // Commit on blur: clamps once to the last iteration, box shows the clamp.
    fireEvent.blur(box);
    expect(box).toHaveValue(100);
    expect(lastPayloadParams()).toMatchObject({ iterationIndex: 99 });
  });

  it('commits the jump box on Enter as well as blur (runsnapshoti-1-2)', () => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={loopRow({ iterationTotal: 100, iterationIndex: 0, loopIterationPath: '0' })}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    const box = screen.getByRole('spinbutton');
    fireEvent.change(box, { target: { value: '5' } });
    // Not committed yet — still on iteration 0.
    expect(lastPayloadParams()).toMatchObject({ iterationIndex: 0 });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(lastPayloadParams()).toMatchObject({ iterationIndex: 4 });
    expect(box).toHaveValue(5);
  });

  it('jumps to the iteration that was typed, in any spelling', () => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={loopRow({ iterationTotal: 100, iterationIndex: 0, loopIterationPath: '0' })}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    const box = screen.getByRole('spinbutton');
    fireEvent.change(box, { target: { value: '1e1' } });
    fireEvent.blur(box);
    expect(box).toHaveValue(10);
    expect(lastPayloadParams()).toMatchObject({ iterationIndex: 9 });
  });

  it('steps to the next iteration with the next button', () => {
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={loopRow({ iterationTotal: 10_000, iterationIndex: 0, loopIterationPath: '0' })}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /next iteration/i }));
    expect(lastPayloadParams()).toMatchObject({ iterationIndex: 1 });
  });
});

// ── F3: ARIA tabs ───────────────────────────────────────────────────────────
describe('RunSnapshotInspectorPanel — tab a11y (web-33-F3)', () => {
  beforeEach(() => {
    resetQueryStubs();
    droppedUsageOverride = { data: [] };
    useTranslatedManifestMock.mockReset().mockReturnValue({ name: 'logger' });
    useTierOrgConfigMock.mockReset().mockReturnValue({ data: undefined, isPending: false });
    useServedModelsMock.mockReset().mockReturnValue({ data: undefined, isLoading: false });
    useAuthStoreMock.mockReset().mockImplementation(
      (selector: (s: { hasPermission: () => boolean }) => unknown) => selector({ hasPermission: () => false }),
    );
  });

  function renderPanel() {
    return renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult()}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
  }

  it('wires each tab to the tabpanel it controls', () => {
    renderPanel();
    // getAllByRole('tab') only finds them when a role="tablist" ancestor exists.
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(3);
    const panel = screen.getByRole('tabpanel');
    for (const tab of tabs) {
      expect(tab).toHaveAttribute('aria-controls', panel.id);
    }
    expect(panel).toHaveAttribute('aria-labelledby', tabs[0]!.id);
  });

  it('gives only the selected tab a reachable tab stop (roving tabindex)', () => {
    renderPanel();
    const [details, steps, artifacts] = screen.getAllByRole('tab');
    expect(details).toHaveAttribute('tabindex', '0');
    expect(steps).toHaveAttribute('tabindex', '-1');
    expect(artifacts).toHaveAttribute('tabindex', '-1');
  });

  it('moves the selection with ArrowRight/ArrowLeft and wraps at the ends', () => {
    renderPanel();
    const tabs = screen.getAllByRole('tab');
    fireEvent.keyDown(tabs[0]!, { key: 'ArrowRight' });
    expect(screen.getAllByRole('tab')[1]).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(screen.getAllByRole('tab')[1]!, { key: 'ArrowLeft' });
    expect(screen.getAllByRole('tab')[0]).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(screen.getAllByRole('tab')[0]!, { key: 'ArrowLeft' });
    expect(screen.getAllByRole('tab')[2]).toHaveAttribute('aria-selected', 'true');
  });

  it('jumps to the first/last tab with Home/End', () => {
    renderPanel();
    fireEvent.keyDown(screen.getAllByRole('tab')[0]!, { key: 'End' });
    expect(screen.getAllByRole('tab')[2]).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(screen.getAllByRole('tab')[2]!, { key: 'Home' });
    expect(screen.getAllByRole('tab')[0]).toHaveAttribute('aria-selected', 'true');
  });
});

// ── F7: copy feedback ───────────────────────────────────────────────────────
describe('RunSnapshotInspectorPanel — copy feedback (web-33-F7)', () => {
  beforeEach(() => {
    resetQueryStubs();
    droppedUsageOverride = { data: [] };
    useTranslatedManifestMock.mockReset().mockReturnValue({ name: 'logger' });
    useTierOrgConfigMock.mockReset().mockReturnValue({ data: undefined, isPending: false });
    useServedModelsMock.mockReset().mockReturnValue({ data: undefined, isLoading: false });
    useAuthStoreMock.mockReset().mockImplementation(
      (selector: (s: { hasPermission: () => boolean }) => unknown) => selector({ hasPermission: () => false }),
    );
    useAlertStore.setState({ alerts: [] });
  });

  function renderPanel() {
    vertexPayloadOverride = {
      data: { inputPayload: { hello: 'in' }, outputPayload: { hello: 'out' }, payloadPurgedAt: null },
      isFetching: false,
    };
    return renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult()}
        displayName="Logger"
        onClose={() => {}}
      />,
    );
  }

  it('confirms a successful copy with a transient indicator', async () => {
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    renderPanel();
    fireEvent.click(screen.getAllByLabelText(/copy/i)[0]!);
    expect(await screen.findByText(/copied/i)).toBeInTheDocument();
    expect(useAlertStore.getState().alerts).toHaveLength(0);
  });

  it('reports a failure instead of throwing when the clipboard API is unavailable (insecure context)', () => {
    // navigator.clipboard is undefined over plain HTTP and in restricted
    // webviews; the old `void navigator.clipboard.writeText(...)` threw a
    // synchronous TypeError into the click handler and told the user nothing.
    Object.assign(navigator, { clipboard: undefined });
    renderPanel();
    expect(() => fireEvent.click(screen.getAllByLabelText(/copy/i)[0]!)).not.toThrow();
    expect(useAlertStore.getState().alerts).toHaveLength(1);
    expect(useAlertStore.getState().alerts[0]?.variant).toBe('error');
    expect(screen.queryByText(/copied/i)).not.toBeInTheDocument();
  });

  it('reports a failure when the clipboard write is rejected', async () => {
    Object.assign(navigator, {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    });
    renderPanel();
    fireEvent.click(screen.getAllByLabelText(/copy/i)[0]!);
    await waitFor(() => expect(useAlertStore.getState().alerts).toHaveLength(1));
    expect(screen.queryByText(/copied/i)).not.toBeInTheDocument();
  });
});

describe('RunSnapshotInspectorPanel — opaque tier badge + disclosure reveal', () => {
  beforeEach(() => {
    resetQueryStubs();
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

  it('shows human-readable mapper JS failure and preserves raw text inside Raw error details', () => {
    const raw =
      "runMapping: $.dueDate → $.dueDate: runPipeline: step 1 (JS) failed: cannot read property 'slice' of undefined";
    renderWithClient(
      <RunSnapshotInspectorPanel
        orgId="o"
        flowRunId="r"
        vertexResult={makeResult({
          componentId: 'core.data-mapper',
          status: VertexResultStatusENUM.FAILED,
          error: { errorType: 'Error', code: null, message: raw, userMessage: null, retryable: false },
        })}
        displayName="Data Mapper"
        onClose={() => {}}
      />,
    );

    expect(
      screen.getByText("Data Mapper, field dueDate: cannot read property 'slice' of undefined. The value was empty."),
    ).toBeInTheDocument();
    expect(screen.getByText('Raw error details')).toBeInTheDocument();
    expect(screen.getByText(raw)).toBeInTheDocument();
  });
});
