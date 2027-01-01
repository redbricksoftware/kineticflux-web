import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { StrictMode, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-config.dto';
import { DataMapperModal } from './DataMapperModal';

// The upstream-source sync path (useUpstreamSourceSync) needs a resolvable
// orgId + flowId + a stubbable fetch. Mock the orgId hook to a fixed value and
// spy the flows-API fetch so the upstream tests can assert it fired and drive
// the resolved payload. Non-upstream tests never trigger the fetch, so these
// mocks are inert for them.
vi.mock('@/auth/useActiveOrgId', () => ({
  useActiveOrgId: () => 'org-1',
}));

vi.mock('@/api/flows', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, getLatestVertexOutput: vi.fn() };
});

// Spy cryptoRandomId (kept calling through to the real impl) so the dynamic-field
// F3 test can assert the modal generates ids via the helper — not raw
// crypto.randomUUID, which throws in contexts lacking the WebCrypto API.
vi.mock('./dmUtils', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  const realCryptoRandomId = actual.cryptoRandomId as () => string;
  return { ...actual, cryptoRandomId: vi.fn(realCryptoRandomId) };
});

import { getLatestVertexOutput } from '@/api/flows';
import { cryptoRandomId } from './dmUtils';
import { useAlertStore } from '@/stores/alertStore';

const initial: DataMapperConfigDTO = {
  mode: 'manual',
  source: {
    kind: 'sample',
    data: { firstName: 'John' },
    inferred: {
      kind: 'object',
      optional: false,
      fields: { firstName: { kind: 'scalar', scalarType: 'string', optional: false } },
    },
  },
  target: {
    kind: 'manual',
    inferred: {
      kind: 'object',
      optional: false,
      fields: { FirstName: { kind: 'scalar', scalarType: 'string', optional: false } },
    },
  },
  mappings: [],
  dynamicFields: [],
  outputMode: 'single',
  errorMode: 'fail',
  cacheMode: 'always',
};

const initialWithMappings: DataMapperConfigDTO = {
  ...initial,
  mappings: [
    {
      id: 'm1',
      scope: '$',
      sourcePath: '$.firstName',
      targetPath: '$.FirstName',
      transforms: [],
    },
  ],
};

// An initial config whose source is already bound to an upstream vertex, used
// to exercise the on-open fetch → onResolved → onSave side effect.
const initialUpstream: DataMapperConfigDTO = {
  ...initial,
  source: {
    kind: 'upstream',
    vertexId: 'agent-1',
    outputName: 'response',
    inferred: { kind: 'object', optional: false, fields: {} },
    data: null,
    capturedFromRunId: null,
    capturedAt: null,
  },
};

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <MemoryRouter>
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    </MemoryRouter>
  );
}

// Wrapper that mounts the modal under a `/flows/:id` route so useUpstreamSourceSync's
// `useParams().id` resolves to a real flowId (the plain wrapper leaves it empty,
// which short-circuits the fetch).
function routedWrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <MemoryRouter initialEntries={['/flows/flow-1']}>
      <QueryClientProvider client={qc}>
        <Routes>
          <Route path="/flows/:id" element={children} />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>
  );
}

describe('DataMapperModal', () => {
  beforeEach(() => {
    vi.mocked(getLatestVertexOutput).mockReset();
    vi.mocked(cryptoRandomId).mockClear();
  });

  it('renders source + target panes when open', () => {
    render(<DataMapperModal open initial={initial} onOpenChange={() => {}} onSave={() => {}} />, { wrapper });
    expect(screen.getByText('Data Mapper')).toBeInTheDocument();
    // Both panes have a "Schema" tab trigger
    expect(screen.getAllByText('Schema').length).toBeGreaterThanOrEqual(2);
  });

  it('Save button is disabled when nothing changed', () => {
    render(<DataMapperModal open initial={initial} onOpenChange={() => {}} onSave={() => {}} />, { wrapper });
    expect(screen.getByTestId('modal-save')).toBeDisabled();
  });

  it('emits the new config on Save after a target schema edit', () => {
    const onSave = vi.fn();
    const onOpenChange = vi.fn();
    render(<DataMapperModal open initial={initial} onOpenChange={onOpenChange} onSave={onSave} />, { wrapper });
    // Add a target field to make the modal dirty
    fireEvent.click(screen.getByText(/Add field/));
    expect(screen.getByTestId('modal-save')).not.toBeDisabled();
    fireEvent.click(screen.getByTestId('modal-save'));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        target: expect.objectContaining({
          inferred: expect.objectContaining({
            fields: expect.objectContaining({
              FirstName: expect.anything(),
              newField: expect.anything(),
            }),
          }),
        }),
      }),
    );
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('opens TransformEditor when a line is clicked', async () => {
    render(<DataMapperModal open initial={initialWithMappings} onOpenChange={() => {}} onSave={() => {}} />, { wrapper });
    fireEvent.click(screen.getAllByTestId('pillchain-empty')[0]!);
    expect(screen.getByText('Built-in')).toBeInTheDocument();
  });

  it('renders the reset-to-upstream button when wiredUpstream is provided and source is not upstream', () => {
    render(
      <DataMapperModal
        open
        initial={initial}
        onOpenChange={() => {}}
        onSave={() => {}}
        wiredUpstream={{ vertexId: 'agent-1', outputName: 'response' }}
      />,
      { wrapper },
    );
    expect(screen.getByTestId('source-reset-to-upstream')).toBeInTheDocument();
  });

  it('does not render reset-to-upstream when no wiredUpstream is provided', () => {
    render(
      <DataMapperModal
        open
        initial={initial}
        onOpenChange={() => {}}
        onSave={() => {}}
      />,
      { wrapper },
    );
    expect(screen.queryByTestId('source-reset-to-upstream')).not.toBeInTheDocument();
  });

  it('discard button opens DangerConfirmDialog instead of window.confirm', () => {
    // R3 finding #14: window.confirm must not be called; DangerConfirmDialog renders instead
    const confirmSpy = vi.spyOn(window, 'confirm');
    const onOpenChange = vi.fn();
    render(
      <DataMapperModal
        open
        initial={initial}
        onOpenChange={onOpenChange}
        onSave={() => {}}
      />,
      { wrapper },
    );
    // Make the modal dirty first
    fireEvent.click(screen.getByText(/Add field/));
    // Cancel button triggers the discard flow
    fireEvent.click(screen.getAllByText('Cancel')[0]!);
    // window.confirm must NOT be called
    expect(confirmSpy).not.toHaveBeenCalled();
    // The modal should NOT have closed (dialog is waiting for confirmation)
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    confirmSpy.mockRestore();
  });

  it('flips source to upstream when reset-to-upstream is clicked', () => {
    const onSave = vi.fn();
    render(
      <DataMapperModal
        open
        initial={initial}
        onOpenChange={() => {}}
        onSave={onSave}
        wiredUpstream={{ vertexId: 'agent-1', outputName: 'response' }}
      />,
      { wrapper },
    );
    fireEvent.click(screen.getByTestId('source-reset-to-upstream'));
    // After click, the modal becomes dirty so Save activates; clicking Save
    // emits the new config with source.kind === 'upstream'.
    fireEvent.click(screen.getByTestId('modal-save'));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        source: expect.objectContaining({
          kind: 'upstream',
          vertexId: 'agent-1',
          outputName: 'response',
        }),
      }),
    );
  });

  // F4 coverage: mode toggle → AI center pane branch.
  it('shows the AI-mode center pane when the mode toggle switches to AI', () => {
    render(<DataMapperModal open initial={initial} onOpenChange={() => {}} onSave={() => {}} />, { wrapper });
    // Manual mode initially: the AI prompt textarea is not mounted.
    expect(screen.queryByPlaceholderText(/Describe how to map/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'AI' }));
    expect(screen.getByPlaceholderText(/Describe how to map/)).toBeInTheDocument();
  });

  // F4 coverage: previewOpen → PreviewPane toggle.
  it('toggles the preview pane open and closed via the toolbar button', () => {
    render(<DataMapperModal open initial={initial} onOpenChange={() => {}} onSave={() => {}} />, { wrapper });
    const toggle = screen.getByTestId('toolbar-preview-toggle');
    // Closed initially: the PreviewPane "Output preview" label is not shown.
    expect(screen.queryByText('Output preview')).not.toBeInTheDocument();
    fireEvent.click(toggle);
    expect(screen.getByText('Output preview')).toBeInTheDocument();
    fireEvent.click(toggle);
    expect(screen.queryByText('Output preview')).not.toBeInTheDocument();
  });

  // F4 coverage + F3: adding a dynamic field opens the DynamicFieldEditor and
  // the id is generated via the cryptoRandomId helper (not raw crypto.randomUUID).
  it('opens the DynamicFieldEditor when a dynamic field is added, using cryptoRandomId', () => {
    render(<DataMapperModal open initial={initial} onOpenChange={() => {}} onSave={() => {}} />, { wrapper });
    // The "Add field" button in the existing tests is the TARGET-schema add; the
    // dynamic-field add is the "+ Dynamic" button in the Source pane.
    fireEvent.click(screen.getByText('+ Dynamic'));
    // The editor mounts — its name Input carries the literal `fieldName` placeholder.
    expect(screen.getByPlaceholderText('fieldName')).toBeInTheDocument();
    // F3: the dynamic-field id came from the cryptoRandomId helper.
    expect(vi.mocked(cryptoRandomId)).toHaveBeenCalled();
  });

  // F4 coverage: keyboard pip pick-up (source) → map-to (target) creates a mapping.
  it('creates a mapping via the keyboard pip handlers', () => {
    const onSave = vi.fn();
    render(<DataMapperModal open initial={initial} onOpenChange={() => {}} onSave={onSave} />, { wrapper });
    const sourcePip = document.querySelector('[data-mapper-pip][data-side="right"]');
    const targetPip = document.querySelector('[data-mapper-pip][data-side="left"]');
    expect(sourcePip).not.toBeNull();
    expect(targetPip).not.toBeNull();
    // Pick up the source field, then map it onto the target field.
    fireEvent.keyDown(sourcePip!, { key: 'Enter' });
    fireEvent.keyDown(targetPip!, { key: 'Enter' });
    // The new mapping makes the modal dirty; Save emits it.
    fireEvent.click(screen.getByTestId('modal-save'));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        mappings: expect.arrayContaining([
          expect.objectContaining({ sourcePath: '$.firstName', targetPath: '$.FirstName' }),
        ]),
      }),
    );
  });

  // F1: clicking "Use upstream" must trigger the upstream fetch itself (not wait
  // for a manual Refresh) and populate the Source pane.
  it('fetches upstream output and populates the Source pane when "Use upstream" is clicked', async () => {
    vi.mocked(getLatestVertexOutput).mockResolvedValue({
      output: { response: { greeting: 'hi' } },
      flowRunId: 'run-1',
      capturedAt: '2026-08-01T00:00:00.000Z',
    });
    render(
      <DataMapperModal
        open
        initial={initial}
        onOpenChange={() => {}}
        onSave={() => {}}
        wiredUpstream={{ vertexId: 'agent-1', outputName: 'response' }}
      />,
      { wrapper: routedWrapper },
    );
    fireEvent.click(screen.getByTestId('source-reset-to-upstream'));
    // The fetch fires as part of the reset — no manual Refresh click.
    await waitFor(() =>
      expect(vi.mocked(getLatestVertexOutput)).toHaveBeenCalledWith('org-1', 'flow-1', 'agent-1'),
    );
    // The Source pane now renders the inferred field from the fetched payload.
    expect(await screen.findByText('greeting')).toBeInTheDocument();
  });

  it.each([['the output', { everything: false, fields: ['response'] }, { other: 1 }], ['everything', { everything: true, fields: [] }, null]])(
    'says that %s was too large to keep, keeps what was captured before, and stores nothing (svc-1028-04)',
    async (_what, notKept, output) => {
      const onSave = vi.fn();
      vi.mocked(getLatestVertexOutput).mockResolvedValue({ output, flowRunId: 'run-2', capturedAt: '2026-08-02T00:00:00.000Z', notKept });
      render(<DataMapperModal open initial={initialUpstream} onOpenChange={() => {}} onSave={onSave} />, { wrapper: routedWrapper });
      expect(await screen.findByText(/this output was too large to be kept/)).toBeInTheDocument();
      expect(screen.queryByText(/no run yet/)).not.toBeInTheDocument();
      expect(onSave).not.toHaveBeenCalled();

      vi.mocked(getLatestVertexOutput).mockResolvedValue({ output: { response: { greeting: 'hi' } }, flowRunId: 'run-3', capturedAt: '2026-08-03T00:00:00.000Z' });
      fireEvent.click(screen.getByTestId('source-refresh-upstream'));
      expect(await screen.findByText('greeting')).toBeInTheDocument();
      expect(screen.queryByText(/too large to be kept/)).not.toBeInTheDocument();
    },
  );

  // F4 coverage: an upstream-kind source fetches on open and pushes the resolved
  // snapshot back to the node via onSave (the silent cache-persist side effect).
  it('persists the resolved upstream snapshot via onSave when opened on an upstream source', async () => {
    const onSave = vi.fn();
    vi.mocked(getLatestVertexOutput).mockResolvedValue({
      output: { response: { greeting: 'hi' } },
      flowRunId: 'run-1',
      capturedAt: '2026-08-01T00:00:00.000Z',
    });
    render(
      <DataMapperModal open initial={initialUpstream} onOpenChange={() => {}} onSave={onSave} />,
      { wrapper: routedWrapper },
    );
    await waitFor(() => expect(vi.mocked(getLatestVertexOutput)).toHaveBeenCalled());
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          source: expect.objectContaining({
            kind: 'upstream',
            data: { greeting: 'hi' },
            capturedFromRunId: 'run-1',
          }),
        }),
      ),
    );
  });

  it('uses onSilentSync instead of onSave for background upstream resolution when provided', async () => {
    const onSave = vi.fn();
    const onSilentSync = vi.fn();
    vi.mocked(getLatestVertexOutput).mockResolvedValue({
      output: { response: { greeting: 'hi' } },
      flowRunId: 'run-1',
      capturedAt: '2026-08-01T00:00:00.000Z',
    });
    render(
      <DataMapperModal open initial={initialUpstream} onOpenChange={() => {}} onSave={onSave} onSilentSync={onSilentSync} />,
      { wrapper: routedWrapper },
    );
    await waitFor(() => expect(onSilentSync).toHaveBeenCalledWith(
      expect.objectContaining({
        source: expect.objectContaining({
          kind: 'upstream',
          data: { greeting: 'hi' },
          capturedFromRunId: 'run-1',
        }),
      }),
    ));
    expect(onSave).not.toHaveBeenCalled();
  });

  describe('what a mapping starts from and ends in', () => {
    // Not by a selector with the path: jsdom's takes $.firstName for $.FirstName.
    const pip = (path: string) => [...document.querySelectorAll<HTMLElement>('[data-mapper-pip]')].find((el) => el.dataset['fieldPath'] === path);
    const lines = () => document.querySelectorAll('[data-testid^="line-"]').length;
    const opened = (config: DataMapperConfigDTO) => {
      const onSave = vi.fn();
      render(<DataMapperModal open initial={config} onOpenChange={() => {}} onSave={onSave} />, { wrapper });
      return () => {
        fireEvent.click(screen.getByTestId('modal-save'));
        return onSave.mock.lastCall![0] as DataMapperConfigDTO;
      };
    };
    const drag = (from: string, to: string) => {
      fireEvent.mouseDown(pip(from)!);
      fireEvent.mouseUp(pip(to)!);
    };
    const type = (input: HTMLElement, value: string) => {
      fireEvent.change(input, { target: { value } });
      fireEvent.blur(input);
    };
    const field = (over: object) => ({ id: 'd1', name: 'full', scope: '$', outputType: 'string', kind: 'template', template: { tokens: [] }, ...over }) as DataMapperConfigDTO['dynamicFields'][number];

    it('draws the line to a field that was added after it opened (web-039-01)', async () => {
      opened(initial);
      fireEvent.click(screen.getByText('Add field'));
      drag('$.firstName', '$.newField');
      await waitFor(() => expect(lines()).toBe(1));
    });

    it('a renamed target field keeps its mapping (web-039-02)', () => {
      const saved = opened(initialWithMappings);
      type(screen.getByTestId('field-name-FirstName'), 'GivenName');
      expect(saved().mappings).toEqual([{ ...initialWithMappings.mappings[0], targetPath: '$.GivenName' }]);
    });

    it('a removed target field takes its mapping with it (web-039-02)', () => {
      const saved = opened(initialWithMappings);
      fireEvent.click(screen.getByRole('button', { name: 'Remove FirstName' }));
      expect(saved().mappings).toEqual([]);
    });

    it('lists a mapping whose field is gone, so that it can be removed (web-039-02)', () => {
      const lost = { ...initialWithMappings.mappings[0]!, id: 'm2', targetPath: '$.Gone' };
      const saved = opened({ ...initialWithMappings, mappings: [initialWithMappings.mappings[0]!, lost] });
      expect(within(screen.getByRole('list')).getAllByRole('button', { name: /^remove mapping/i })).toHaveLength(1);
      fireEvent.click(screen.getByRole('button', { name: 'Remove mapping $.firstName → $.Gone' }));
      expect(saved().mappings).toEqual(initialWithMappings.mappings);
    });

    it('a new dynamic field gets a name that no other has (web-908-03)', () => {
      const saved = opened({ ...initial, dynamicFields: [field({ name: 'field_2' })] });
      fireEvent.click(screen.getByText('+ Dynamic'));
      expect(saved().dynamicFields.map((f: { name: string }) => f.name)).toEqual(['field_2', 'field_3']);
    });

    it('a dynamic field can be mapped, and keeps its mapping under a new name (web-039-06)', () => {
      const saved = opened({ ...initial, dynamicFields: [field({}), field({ id: 'd2', name: 'other' })] });
      drag('$.$dynamic.full', '$.FirstName');
      fireEvent.click(screen.getByText('full'));
      const name = () => screen.getByPlaceholderText('fieldName');
      fireEvent.change(name(), { target: { value: 'two words' } });
      expect(name()).toHaveAttribute('aria-invalid', 'true');
      for (const refused of ['two words', 'other', '', '__proto__']) {
        type(name(), refused);
        expect(name()).toHaveValue('full');
      }
      type(name(), 'whole');
      expect(saved()).toMatchObject({ dynamicFields: [{ name: 'whole' }, { name: 'other' }], mappings: [{ sourcePath: '$.$dynamic.whole', targetPath: '$.FirstName' }] });
    });

    it('a removed dynamic field takes its mappings with it (web-039-13)', () => {
      const saved = opened({ ...initial, dynamicFields: [field({}), field({ id: 'd2', name: 'fullName' })] });
      drag('$.$dynamic.full', '$.FirstName');
      drag('$.$dynamic.fullName', '$.FirstName');
      fireEvent.click(screen.getByText('full'));
      fireEvent.click(screen.getByRole('button', { name: 'Remove full' }));
      expect(screen.queryByPlaceholderText('fieldName')).toBeNull();
      expect(saved()).toMatchObject({ dynamicFields: [{ name: 'fullName' }], mappings: [{ sourcePath: '$.$dynamic.fullName' }] });
    });

    it('a kind that was only chosen is saved with what its tab shows (web-039-05)', () => {
      const saved = opened({ ...initial, dynamicFields: [field({})] });
      fireEvent.click(screen.getByText('full'));
      fireEvent.click(screen.getByRole('tab', { name: 'JavaScript' }));
      expect(saved().dynamicFields[0]).toMatchObject({ kind: 'js', js: { source: 'return value;' } });
      fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
      expect(saved().dynamicFields[0]).toMatchObject({ kind: 'llm', llm: { prompt: '', bindings: [], model: '' } });
    });

    it('the AI mode is saved with the settings that it shows, and keeps its own (web-039-04)', () => {
      const saved = opened(initial);
      fireEvent.click(screen.getByRole('button', { name: 'AI' }));
      expect(saved()).toMatchObject({ mode: 'ai', ai: { prompt: '', bindings: 'wholePayload', model: '' } });
      fireEvent.change(screen.getByPlaceholderText(/Describe how to map/), { target: { value: 'mine' } });
      fireEvent.click(screen.getByRole('button', { name: 'Manual' }));
      fireEvent.click(screen.getByRole('button', { name: 'AI' }));
      expect(saved().ai).toMatchObject({ prompt: 'mine' });
    });

    it('says what the keyboard did inside the dialog, where a screen reader hears it (web-038-05)', () => {
      opened(initial);
      fireEvent.keyDown(pip('$.firstName')!, { key: 'Enter' });
      const status = within(screen.getByRole('dialog')).getByRole('status');
      expect(status).toHaveTextContent('Pick up field for keyboard mapping');
      expect(status).toHaveAttribute('aria-live', 'polite');
    });
  });

  describe('an answer of the upstream step that comes late (web-039-09, web-040-01)', () => {
    const answer = { output: { response: { greeting: 'hi' } }, flowRunId: 'run-1', capturedAt: '2026-08-01T00:00:00.000Z' };
    const slow = () => {
      let answered!: (v: typeof answer) => void;
      let failed!: (e: unknown) => void;
      vi.mocked(getLatestVertexOutput).mockImplementationOnce(() => new Promise((resolve, reject) => { answered = resolve; failed = reject; }));
      return { answer: () => act(async () => { answered(answer); await Promise.resolve(); }), fail: () => act(async () => { failed(new Error('x')); await Promise.resolve(); }) };
    };
    const wiredUpstream = { vertexId: 'agent-1', outputName: 'response' };
    const show = (config: DataMapperConfigDTO) => {
      const onSave = vi.fn();
      return { onSave, ...render(<StrictMode><DataMapperModal open initial={config} onOpenChange={() => {}} onSave={onSave} wiredUpstream={wiredUpstream} /></StrictMode>, { wrapper: routedWrapper }) };
    };

    it('leaves alone what was saved before the modal closed', async () => {
      const request = slow();
      const { onSave, unmount } = show(initialUpstream);
      fireEvent.click(screen.getByText('Add field'));
      fireEvent.click(screen.getByTestId('modal-save'));
      unmount();
      await request.answer();
      expect(onSave).toHaveBeenCalledTimes(1);
      expect(Object.keys((onSave.mock.lastCall![0] as { target: { inferred: { fields: object } } }).target.inferred.fields)).toContain('newField');
    });

    it('does not replace a sample that was pasted meanwhile, and says nothing of a failure', async () => {
      useAlertStore.setState({ alerts: [] });
      const request = slow();
      const { onSave } = show(initialUpstream);
      fireEvent.click(screen.getByTestId('source-paste-sample'));
      fireEvent.change(screen.getByTestId('paste-sample-textarea'), { target: { value: '{"pasted":1}' } });
      fireEvent.click(screen.getByTestId('paste-sample-accept'));
      await request.fail();
      expect(useAlertStore.getState().alerts).toEqual([]);
      expect(screen.getByText('pasted')).toBeInTheDocument();
      expect(onSave).not.toHaveBeenCalled();
    });

    it('is not saved when the upstream step was only just chosen', async () => {
      const request = slow();
      const { onSave } = show(initial);
      fireEvent.click(screen.getByTestId('source-reset-to-upstream'));
      await request.answer();
      expect(await screen.findByText('greeting')).toBeInTheDocument();
      expect(onSave).not.toHaveBeenCalled();
      expect(screen.getByTestId('modal-save')).toBeEnabled();
    });

    it('is shown when nothing changed meanwhile', async () => {
      const request = slow();
      const { onSave } = show(initialUpstream);
      await request.answer();
      expect(await screen.findByText('greeting')).toBeInTheDocument();
      expect(onSave).toHaveBeenCalledTimes(1);
    });
  });

  it('hides the fields of an object on request, and keeps their line at the object, also after a look at the sample', () => {
    const data = { totals: { subtotal: 880 } };
    const inferred = {
      kind: 'object', optional: false,
      fields: { totals: { kind: 'object', optional: false, fields: { subtotal: { kind: 'scalar', scalarType: 'number', optional: false } } } },
    } as const;
    const config: DataMapperConfigDTO = {
      ...initial,
      source: { kind: 'sample', data, inferred },
      mappings: [{ id: 'm1', scope: '$', sourcePath: '$.totals.subtotal', targetPath: '$.FirstName', transforms: [] }],
    };
    render(<DataMapperModal open onOpenChange={vi.fn()} initial={config} onSave={vi.fn()} />);
    const toggle = () => screen.getByRole('button', { name: 'Fields of totals' });
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('subtotal')).toBeInTheDocument();
    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('subtotal')).not.toBeInTheDocument();
    expect(screen.getByText('{"subtotal":880}')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Sample' }));
    fireEvent.click(screen.getAllByRole('tab', { name: 'Schema' })[0]!);
    expect(screen.queryByText('subtotal')).not.toBeInTheDocument();
    fireEvent.click(toggle());
    expect(screen.getByText('subtotal')).toBeInTheDocument();
  });

  it('makes a target field for a source field that is dropped beside the others, by mouse and by keyboard', () => {
    const onSave = vi.fn();
    render(<DataMapperModal open onOpenChange={vi.fn()} initial={initial} onSave={onSave} />);
    const drop = (to: Element) => {
      fireEvent.mouseDown(screen.getByText('firstName')); // anywhere on the row
      fireEvent.mouseUp(to);
    };
    drop(screen.getByText(/drag a field here/));
    drop(screen.getByTestId('field-name-FirstName')); // the row of a field: that field
    drop(screen.getByTestId('mapping-canvas')); // neither
    fireEvent.keyDown(document.querySelector('[data-side="right"]')!, { key: 'Enter' });
    fireEvent.click(screen.getByText('Add field'));
    fireEvent.click(screen.getByTestId('modal-save'));
    const saved = onSave.mock.calls[0]![0] as DataMapperConfigDTO;
    expect(saved.mappings.map((m) => [m.sourcePath, m.targetPath])).toEqual([
      ['$.firstName', '$.firstName'], ['$.firstName', '$.FirstName'], ['$.firstName', '$.firstName_2'],
    ]);
    expect(Object.keys((saved.target.inferred as { fields: object }).fields)).toEqual(['FirstName', 'firstName', 'firstName_2']);
  });

  it('can say that a target field is an object or a list', () => {
    const onSave = vi.fn();
    render(<DataMapperModal open onOpenChange={vi.fn()} initial={initial} onSave={onSave} />);
    const type = () => screen.getByLabelText('Type of FirstName');
    fireEvent.change(type(), { target: { value: 'object[]' } });
    expect(type()).toHaveValue('object[]');
    fireEvent.change(type(), { target: { value: 'object' } });
    fireEvent.click(screen.getByTestId('modal-save'));
    const saved = onSave.mock.calls[0]![0] as DataMapperConfigDTO;
    expect(saved.target.inferred).toMatchObject({ fields: { FirstName: { kind: 'object', fields: {}, optional: false } } });
  });

  it('saves a renamed target field even when Save is clicked right after typing without Enter or blur', () => {
    const onSave = vi.fn();
    render(<DataMapperModal open onOpenChange={vi.fn()} initial={initial} onSave={onSave} />);
    const input = screen.getByTestId('field-name-FirstName');
    fireEvent.change(input, { target: { value: 'greeting' } });
    fireEvent.click(screen.getByTestId('modal-save'));
    const saved = onSave.mock.calls[0]![0] as DataMapperConfigDTO;
    expect(Object.keys((saved.target.inferred as { fields: object }).fields)).toEqual(['greeting']);
  });

  it('removes a mapping from the target field without deleting the field and supports Undo/Redo', () => {
    const onSave = vi.fn();
    render(<DataMapperModal open onOpenChange={vi.fn()} initial={initialWithMappings} onSave={onSave} />);
    expect(screen.getByTestId('mapper-undo')).toBeDisabled();

    fireEvent.click(screen.getByTestId('disconnect-field-FirstName'));
    expect(screen.getByTestId('field-name-FirstName')).toBeInTheDocument();
    expect(screen.queryByTestId('disconnect-field-FirstName')).not.toBeInTheDocument();
    expect(screen.getByTestId('mapper-undo')).toBeEnabled();

    // Typing inside a text field ignores modal Undo shortcut.
    const nameInput = screen.getByTestId('field-name-FirstName');
    nameInput.focus();
    fireEvent.keyDown(nameInput, { key: 'z', metaKey: true });
    expect(screen.queryByTestId('disconnect-field-FirstName')).not.toBeInTheDocument();

    // Pressing Meta+Z outside inputs restores the mapping.
    fireEvent.keyDown(document, { key: 'z', metaKey: true });
    expect(screen.getByTestId('disconnect-field-FirstName')).toBeInTheDocument();
    expect(screen.getByTestId('mapper-redo')).toBeEnabled();

    // Redo button removes it again.
    fireEvent.click(screen.getByTestId('mapper-redo'));
    expect(screen.queryByTestId('disconnect-field-FirstName')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('modal-save'));
    const saved = onSave.mock.calls[0]![0] as DataMapperConfigDTO;
    expect(saved.mappings).toEqual([]);
    expect(Object.keys((saved.target.inferred as { fields: object }).fields)).toEqual(['FirstName']);
  });

  it('replaces an existing wire when another source is dropped onto an occupied target field', () => {
    const twoSource: DataMapperConfigDTO = {
      ...initialWithMappings,
      source: {
        kind: 'sample',
        data: { firstName: 'John', lastName: 'Doe' },
        inferred: {
          kind: 'object',
          optional: false,
          fields: {
            firstName: { kind: 'scalar', scalarType: 'string', optional: false },
            lastName: { kind: 'scalar', scalarType: 'string', optional: false },
          },
        },
      },
    };
    const onSave = vi.fn();
    render(<DataMapperModal open onOpenChange={vi.fn()} initial={twoSource} onSave={onSave} />);
    const src = document.querySelector('[data-side="right"][data-field-path="$.lastName"]')!;
    const tgt = document.querySelector('[data-side="left"][data-field-path="$.FirstName"]')!;
    fireEvent.mouseDown(src);
    fireEvent.mouseUp(tgt);

    fireEvent.click(screen.getByTestId('modal-save'));
    const saved = onSave.mock.calls[0]![0] as DataMapperConfigDTO;
    expect(saved.mappings).toHaveLength(1);
    expect(saved.mappings[0]).toMatchObject({ sourcePath: '$.lastName', targetPath: '$.FirstName' });
  });
});
