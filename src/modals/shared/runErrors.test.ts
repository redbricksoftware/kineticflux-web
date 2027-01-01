import { beforeAll, describe, expect, it } from 'vitest';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import i18n from '@/i18n';
import runsEs from '@/i18n/resources/es/runs.json';
import runsFr from '@/i18n/resources/fr/runs.json';
import { runFailureOf } from './runErrors';

const t = i18n.getFixedT('en', 'common');

const dataMapperManifest = {
  componentId: 'core.data-mapper',
  displayName: 'Data Mapper',
} as unknown as ComponentManifestDTO;

const httpManifest = {
  componentId: 'generic.http',
  displayName: 'HTTP Request',
} as unknown as ComponentManifestDTO;

describe('runFailureOf (web-914-01)', () => {
  beforeAll(() => {
    i18n.addResourceBundle('es', 'runs', runsEs, true, true);
    i18n.addResourceBundle('fr', 'runs', runsFr, true, true);
  });

  it('has words for a secret that a flow may not use', () => {
    expect(runFailureOf({ type: 'SvcResolveSecretsError', message: 'svc resolve-secrets 403: {"code":"SECRET_RESERVED"}' }, t)).toMatchObject({ text: expect.stringMatching(/belongs to a connection, Assist or billing/) as string, translated: true });
  });

  it.each([
    ['timeout', /time limit/],
    ['worker_lost', /server that ran it stopped/],
    ['svc_restart', /server that ran it stopped/],
    ['enqueue_lost', /could not be started/],
    ['enqueue_failed', /could not be started/],
    ['agent_stale_heartbeat', /connection to the agent was lost/],
    ['agent_offline', /agent was offline/],
    ['AgentExecutionMisroute', /only run in the cloud/],
    ['VaultLockedRunError', /vault is locked/],
    ['VaultUnreachableRunError', /encryption service/],
    ['VaultMigrationInProgressRunError', /being migrated/],
  ])('has words for %s', (type, text) => {
    expect(runFailureOf({ type, message: 'raw' }, t)).toMatchObject({ text: expect.stringMatching(text) as string, details: [], translated: true });
  });

  it('names what is wrong with the flow, and the steps as the canvas does', () => {
    const failure = runFailureOf({ type: 'ValidationError', message: 'raw', details: [{ code: 'MISSING_REQUIRED_INPUT', nodeId: 'n1', inputName: 'url' }] }, t, [{ id: 'n1', data: { label: 'Call' } }]);
    expect(failure).toMatchObject({ text: expect.stringMatching(/something in the flow is not valid/) as string, details: ["node Call: 'url' is required"] });
    expect(runFailureOf({ type: 'ValidationError', message: 'raw', details: [{ code: 'EMPTY_GRAPH', reason: 'SOURCE_EMPTY' }] }, t)?.text).toMatch(/empty published version/);
  });

  it('strips runner prefixes, resolves step names, and explains empty-value JS errors', () => {
    const raw = "Component 'core.data-mapper' at vertex 'efb8dd8e-1234-5678-9abc-def012345678' threw: runMapping: $.dueDate → $.dueDate: runPipeline: step 1 (JS) failed: cannot read property 'slice' of undefined";
    const error = {
      type: 'Error',
      message: raw,
      details: { vertexId: 'efb8dd8e-1234-5678-9abc-def012345678' },
    };

    // Graph label wins when step is present
    expect(
      runFailureOf(error, t, [{ id: 'efb8dd8e-1234-5678-9abc-def012345678', data: { label: 'Format invoice' } }], [dataMapperManifest]),
    ).toEqual({
      text: "Format invoice, field dueDate: cannot read property 'slice' of undefined. The value was empty.",
      details: [],
      translated: true,
      vertexId: 'efb8dd8e-1234-5678-9abc-def012345678',
    });

    // Manifest displayName fallback (LogsPage has no graph)
    expect(runFailureOf(error, t, [], [dataMapperManifest])).toEqual({
      text: "Data Mapper, field dueDate: cannot read property 'slice' of undefined. The value was empty.",
      details: [],
      translated: true,
      vertexId: 'efb8dd8e-1234-5678-9abc-def012345678',
    });

    // No raw UUID leaks when neither graph nor manifest knows the step
    expect(runFailureOf(error, t)?.text).toBe(
      "Field dueDate: cannot read property 'slice' of undefined. The value was empty.",
    );

    // Spanish and French localizations
    const tEs = i18n.getFixedT('es', 'common');
    const tFr = i18n.getFixedT('fr', 'common');
    expect(runFailureOf(error, tEs, [], [dataMapperManifest])?.text).toBe(
      "Data Mapper, campo dueDate: cannot read property 'slice' of undefined. El valor estaba vacío.",
    );
    expect(runFailureOf(error, tFr, [], [dataMapperManifest])?.text).toBe(
      "Data Mapper, champ dueDate : cannot read property 'slice' of undefined. La valeur était vide.",
    );
  });

  it('strips non-mapper runner prefix without adding an empty-value hint', () => {
    const raw = "Component 'generic.http' at vertex 'v1' threw: Connection refused";
    expect(runFailureOf({ type: 'Error', message: raw }, t, [], [httpManifest])).toEqual({
      text: 'HTTP Request: Connection refused',
      details: [],
      translated: true,
      vertexId: 'v1',
    });
  });

  it('formats vertex-level mapper errors without the outer runner prefix', () => {
    const raw = "runMapping: $.customer.dueDate → $.dueDate: runPipeline: step 1 (JS) failed: cannot read properties of undefined (reading 'slice')";
    expect(
      runFailureOf(
        { type: 'Error', message: raw, details: { vertexId: 'v1' } },
        t,
        [{ id: 'v1', data: { label: 'Data Mapper' } }],
      ),
    ).toEqual({
      text: "Data Mapper, field dueDate: cannot read properties of undefined (reading 'slice'). The value was empty.",
      details: [],
      translated: true,
      vertexId: 'v1',
    });
  });

  it('otherwise says what the server says, without what looks like a credential', () => {
    expect(runFailureOf({ type: 'Error', message: 'no route to host' }, t)).toEqual({ text: 'no route to host', details: [], translated: false, vertexId: undefined });
    expect(runFailureOf({ type: 'X', message: 'raw', userMessage: 'Check the URL', details: { vertexId: 'v' } }, t)).toMatchObject({ text: 'Check the URL', vertexId: 'v' });
    expect(runFailureOf({ type: 'Error', message: 'key sk_live_abcdefghijklmnop1234' }, t)?.text).not.toContain('sk_live_');
    expect(runFailureOf({ type: 'timeout', message: 'the vendor did not answer', details: { vertexId: 'v' } }, t)?.text).toBe('the vendor did not answer');
    expect(runFailureOf({ type: 'constructor' }, t)?.text).toBe('constructor');
    expect(runFailureOf({ errorType: 'E', errorMessage: 'from an older run' }, t)?.text).toBe('from an older run');
    for (const none of [null, undefined, {}]) expect(runFailureOf(none, t)).toBeNull();
  });
});
