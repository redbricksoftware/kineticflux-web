import { describe, expect, it } from 'vitest';
import i18n from '@/i18n';
import { runFailureOf } from './runErrors';

const t = i18n.getFixedT('en', 'common');

describe('runFailureOf (web-914-01)', () => {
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
