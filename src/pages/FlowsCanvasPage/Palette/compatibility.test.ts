import { describe, it, expect } from 'vitest';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { ComponentCategoryENUM, InputTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { computeCompatibleComponentIds } from './compatibility';

function manifest(
  componentId: string,
  inputs: Array<{ name: string; type: InputTypeENUM | 'DATA'; accepts?: string | string[] }>,
  outputs: Array<{ name: string; type: 'HANDLE' | 'DATA'; handleType?: string }>,
): ComponentManifestDTO {
  return {
    componentId,
    name: componentId,
    displayName: componentId,
    description: '',
    category: ComponentCategoryENUM.LOGIC,
    icon: 'box',
    vendor: 'core',
    version: 1,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    inputs: inputs.map((i) => ({ ...i, displayName: i.name })) as any,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    outputs: outputs.map((o) => ({ ...o, displayName: o.name })) as any,
  } as ComponentManifestDTO;
}

function nodeOf(manifestId: string): { data: { componentId: string } } {
  return { data: { componentId: manifestId } };
}

describe('computeCompatibleComponentIds', () => {
  const apiOut = manifest('api',
    [{ name: 'connection', type: InputTypeENUM.HANDLE, accepts: 'ADPConnection' }],
    [{ name: 'result', type: 'HANDLE', handleType: 'json' }],
  );
  const dataMapper = manifest('data-mapper',
    [{ name: 'source', type: InputTypeENUM.HANDLE, accepts: 'json' }],
    [{ name: 'result', type: 'HANDLE', handleType: 'json' }],
  );
  const adpConnector = manifest('adp-api-request',
    [{ name: 'creds', type: InputTypeENUM.HANDLE, accepts: 'AdpCreds' }],
    [{ name: 'connection', type: 'HANDLE', handleType: 'ADPConnection' }],
  );
  const dataOnlyOut = manifest('data-only',
    [{ name: 'x', type: InputTypeENUM.HANDLE, accepts: 'json' }],
    [{ name: 'r', type: 'DATA' }],
  );

  const allManifests = new Map([
    [apiOut.componentId, apiOut],
    [dataMapper.componentId, dataMapper],
    [adpConnector.componentId, adpConnector],
    [dataOnlyOut.componentId, dataOnlyOut],
  ]);

  it('returns null when no nodes are selected', () => {
    expect(computeCompatibleComponentIds([], allManifests)).toBeNull();
  });

  it('single-node downstream match: api -> data-mapper', () => {
    const got = computeCompatibleComponentIds([nodeOf('api')], allManifests);
    expect(got).not.toBeNull();
    expect(got!.has('data-mapper')).toBe(true);
  });

  it('single-node upstream match: adp-api-request feeds api', () => {
    const got = computeCompatibleComponentIds([nodeOf('api')], allManifests);
    expect(got).not.toBeNull();
    // api's `connection` input accepts ADPConnection, which adp-api-request outputs.
    expect(got!.has('adp-api-request')).toBe(true);
  });

  it('candidate with HANDLE input accepting an upstream output is compatible', () => {
    const upstreamOnly = manifest('up',
      [],
      [{ name: 'r', type: 'HANDLE', handleType: 'foo' }],
    );
    const candidate = manifest('cand',
      [{ name: 'in', type: InputTypeENUM.HANDLE, accepts: 'foo' }],
      [{ name: 'out', type: 'DATA' }],
    );
    const m = new Map([[upstreamOnly.componentId, upstreamOnly], [candidate.componentId, candidate]]);
    const got = computeCompatibleComponentIds([nodeOf('up')], m);
    expect(got!.has('cand')).toBe(true);
  });

  it('DATA outputs are wirable downstream (Output.data defaults to json handleType)', () => {
    // Reproduces the Agent (DATA `response` output) -> Data Mapper (HANDLE `source`
    // accepts json) case. Prior to the handle-compat refactor the palette filter
    // ignored DATA outputs entirely; the canvas connection validator did not, so
    // the palette and canvas disagreed.
    const selected = manifest('selected',
      [{ name: 'x', type: InputTypeENUM.HANDLE, accepts: 'json' }],
      [{ name: 'r', type: 'DATA' }],
    );
    const downstream = manifest('downstream',
      [{ name: 'in', type: InputTypeENUM.HANDLE, accepts: 'json' }],
      [{ name: 'out', type: 'HANDLE', handleType: 'json' }],
    );
    const m = new Map([[selected.componentId, selected], [downstream.componentId, downstream]]);
    const got = computeCompatibleComponentIds([nodeOf('selected')], m);
    expect(got!.has('downstream')).toBe(true);
  });

  it('Agent.response (DATA) is compatible with Data Mapper.source (HANDLE accepts json)', () => {
    const agent = manifest('kineticflux.agent',
      [{ name: 'input', type: InputTypeENUM.MULTILINE_STRING }],
      [{ name: 'response', type: 'DATA' }],
    );
    const dm = manifest('core.data-mapper',
      [{ name: 'source', type: InputTypeENUM.HANDLE, accepts: 'json' }],
      [{ name: 'result', type: 'HANDLE', handleType: 'json' }],
    );
    const m = new Map([[agent.componentId, agent], [dm.componentId, dm]]);
    const got = computeCompatibleComponentIds([nodeOf('kineticflux.agent')], m);
    expect(got!.has('core.data-mapper')).toBe(true);
  });

  it('non-HANDLE inputs (per-input-handle-override) accept via effectiveAcceptsForInput table', () => {
    // Webhook.body (json) -> Agent.input (MULTILINE_STRING). The per-input
    // override table says MULTILINE_STRING accepts json, so the palette filter
    // must consider Agent a compatible downstream of Webhook.
    const webhook = manifest('webhook',
      [],
      [{ name: 'body', type: 'HANDLE', handleType: 'json' }],
    );
    const agent = manifest('agent',
      [{ name: 'input', type: InputTypeENUM.MULTILINE_STRING }],
      [{ name: 'response', type: 'DATA' }],
    );
    const m = new Map([[webhook.componentId, webhook], [agent.componentId, agent]]);
    const got = computeCompatibleComponentIds([nodeOf('webhook')], m);
    expect(got!.has('agent')).toBe(true);
  });

  it('multi-element accepts array matches when ANY element matches', () => {
    const flexible = manifest('flexible',
      [{ name: 'in', type: InputTypeENUM.HANDLE, accepts: ['Tool[]', 'json'] }],
      [{ name: 'out', type: 'HANDLE', handleType: 'json' }],
    );
    const m = new Map([[apiOut.componentId, apiOut], [flexible.componentId, flexible]]);
    const got = computeCompatibleComponentIds([nodeOf('api')], m);
    expect(got!.has('flexible')).toBe(true);
  });

  it('multi-select intersects: candidate compatible with both selected', () => {
    const got = computeCompatibleComponentIds(
      [nodeOf('api'), nodeOf('data-mapper')],
      allManifests,
    );
    expect(got!.has('data-mapper')).toBe(true);
  });

  it('multi-select intersects: candidate compatible with one only is excluded', () => {
    // api outputs json; adp-api-request outputs ADPConnection.
    // data-mapper accepts json (compatible with api downstream) but has no
    // ADPConnection-accepting input nor any output adp-api-request's input accepts.
    const got = computeCompatibleComponentIds(
      [nodeOf('api'), nodeOf('adp-api-request')],
      allManifests,
    );
    expect(got!.has('data-mapper')).toBe(false);
  });

  it('returns empty set (not null) when intersection is empty', () => {
    const a = manifest('a', [], [{ name: 'o', type: 'HANDLE', handleType: 'X' }]);
    const b = manifest('b', [], [{ name: 'o', type: 'HANDLE', handleType: 'Y' }]);
    const c = manifest('c',
      [{ name: 'in', type: InputTypeENUM.HANDLE, accepts: 'X' }],
      [],
    );
    const m = new Map([[a.componentId, a], [b.componentId, b], [c.componentId, c]]);
    const got = computeCompatibleComponentIds([nodeOf('a'), nodeOf('b')], m);
    expect(got).not.toBeNull();
    expect(got!.size).toBe(0);
  });
});
