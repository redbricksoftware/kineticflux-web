import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { server } from '@/mocks/server';
import { renderWithProviders } from '@/test/renderWithProviders';
// The manifests of runner 0.0.1011 that have an input with `loadOptions`, taken from its ALL_MANIFESTS.
import loaded from '@/test/fixtures/manifestsWithLoadedOptions.json';
import { AdvancedPanel } from './AdvancedPanel';
import { NodeInputForm } from './NodeInputForm';

type LoadedInput = { name: string; activeWhen?: Record<string, unknown>; loadOptions?: { activeWhen?: Record<string, unknown> } };
const manifests = loaded as unknown as ComponentManifestDTO[];
const inputs = manifests.flatMap((manifest) => (manifest.inputs as unknown as LoadedInput[]).filter((i) => i.loadOptions).map((input) => ({ id: manifest.componentId, field: input.name, manifest, input })));

/** As svc does it: only the id of a component is known (loadOptions.service.ts). */
const asSvc = http.post('*/organizations/:orgId/components/:component/inputs/:input/options', ({ params }) => {
  const known = inputs.some(({ id, field }) => id === params.component && field === params.input);
  return known ? HttpResponse.json({ options: [{ value: 'from-svc' }] }) : HttpResponse.json({ message: `Unknown component: ${String(params.component)}` }, { status: 404 });
});

describe('options that svc loads (web-924-03)', () => {
  it.each(inputs)('$id: $field shows them in the form', async ({ manifest, input }) => {
    server.use(asSvc);
    const data = { ...input.activeWhen, ...input.loadOptions?.activeWhen };
    renderWithProviders(<NodeInputForm manifest={manifest} data={data} organizationId="o" onChange={vi.fn()} />);
    expect(await screen.findByRole('option', { name: 'from-svc' })).toBeInTheDocument();
  });

  it.each(inputs)('$id: $field shows them among the advanced settings too', async ({ manifest, input }) => {
    server.use(asSvc);
    const advanced = { ...manifest, inputs: manifest.inputs.map((i) => (i.name === input.name ? { ...i, advanced: true } : i)) } as ComponentManifestDTO;
    renderWithProviders(<AdvancedPanel manifest={advanced} data={{ ...input.activeWhen, ...input.loadOptions?.activeWhen }} organizationId="o" onClose={vi.fn()} onChange={vi.fn()} />);
    expect(await screen.findByRole('option', { name: 'from-svc' })).toBeInTheDocument();
  });
});
