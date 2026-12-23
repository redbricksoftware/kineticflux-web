import { describe, expect, it, vi } from 'vitest';
import { memo } from 'react';
import { render } from '@testing-library/react';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { IncomingByInputProvider, useIncomingByInput } from './IncomingByInputContext';

const seen = vi.fn();
const Card = memo(function Card() {
  seen(useIncomingByInput('b').get('url')?.upstreamLabel);
  return null;
});
const card = <Card />;
const manifests = new Map([['x.a', { displayName: 'A step' }], ['x.c', { displayName: 'C step' }]]) as unknown as Map<string, ComponentManifestDTO>;
const edges = [{ source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'url' }];
const a = { id: 'a', data: { componentId: 'x.a' }, position: { x: 0, y: 0 } };
const b = { id: 'b', data: { componentId: 'x.b' }, position: { x: 0, y: 0 } };
const at = (nodes: { id: string; data: unknown }[]) => <IncomingByInputProvider nodes={nodes} edges={edges} manifests={manifests}>{card}</IncomingByInputProvider>;

describe('IncomingByInputProvider', () => {
  it('leaves the node cards alone while a node is dragged, and tells them of a change in a node (web-043-08)', () => {
    const { rerender } = render(at([a, b]));
    expect(seen.mock.calls).toEqual([['A step']]);
    for (let x = 1; x <= 5; x++) rerender(at([{ ...a, position: { x, y: 0 } } as typeof a, b]));
    expect(seen).toHaveBeenCalledTimes(1);
    rerender(at([{ ...a, data: { componentId: 'x.c' } }, b]));
    expect(seen).toHaveBeenLastCalledWith('C step');
    rerender(at([b]));
    expect(seen).toHaveBeenLastCalledWith('a');
  });
});
