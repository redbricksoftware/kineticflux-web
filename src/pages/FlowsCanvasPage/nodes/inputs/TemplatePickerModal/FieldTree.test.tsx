import { beforeEach, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/renderWithProviders';
import { client } from '@/api/client';
import { FieldTree } from './FieldTree';

vi.mock('@/api/client', () => ({ client: { get: vi.fn() } }));
const get = vi.mocked(client.get);
beforeEach(() => get.mockReset());

const refresh = () => userEvent.click(screen.getByRole('button', { name: /fields from last run/i }));
type Props = ComponentProps<typeof FieldTree>;
const show = (props: Partial<Props> = {}) =>
  renderWithProviders(<FieldTree selectedNodeId="n1" manifestOutputs={[]} selectedPath={[]} onSelectPath={vi.fn()} orgId="o" flowId="f" {...props} />);

it('asks svc again at every press, so it shows the run of now (web-003-03)', async () => {
  get.mockResolvedValueOnce({ data: { outputJson: null } }).mockRejectedValueOnce(new Error('503')).mockResolvedValueOnce({ data: { outputJson: { total: 1 } } });
  show();
  expect(get).not.toHaveBeenCalled();
  await refresh();
  expect(await screen.findByText(/no .*run/i)).toBeInTheDocument();
  await refresh();
  expect(await screen.findByText(/failed|could ?n.t/i)).toBeInTheDocument();
  await refresh();
  expect(await screen.findByText('total')).toBeInTheDocument();
  expect(get).toHaveBeenCalledTimes(3);
});

const out = (name: string) => ({ name, displayName: name, type: 'DATA' });
const prop = (name: string) => ({ kind: 'prop' as const, name });

it('a key of the last run is one step, whatever it holds; only an output of the component is split at its dots', async () => {
  get.mockResolvedValue({ data: { outputJson: JSON.parse('{"user.name":1,"content-type":2,"total":3,"__proto__":4,"constructor":5,"prototype":6}') as object } });
  const onSelectPath = vi.fn();
  show({ manifestOutputs: [out('parent.item'), out('total')], onSelectPath });
  await refresh();
  await screen.findByText('user.name');
  const fields = screen.getAllByRole('listitem').map((li) => within(li).getByRole('button'));
  expect(fields.map((f) => f.firstChild!.textContent)).toEqual(['parent.item', 'total', 'user.name', 'content-type']);
  for (const field of fields) await userEvent.click(field);
  expect(onSelectPath.mock.calls.map(([path]) => path as unknown)).toEqual([[prop('parent'), prop('item')], [prop('total')], [prop('user.name')], [prop('content-type')]]);
});

it('marks the field that was chosen, and not another of the same letters', async () => {
  get.mockResolvedValue({ data: { outputJson: { 'user.name': 1 } } });
  show({ manifestOutputs: [out('user.name')], selectedPath: [prop('user.name')] });
  await refresh();
  await waitFor(() => expect(screen.getAllByRole('button', { name: /^user\.name/ })).toHaveLength(2));
  const [ofManifest, ofRun] = screen.getAllByRole('button', { name: /^user\.name/ });
  expect(ofManifest).not.toHaveClass('font-medium');
  expect(ofRun).toHaveClass('font-medium');
});

// svc-1028-04: svc leaves out what was too large to keep, and says so.
it('says that everything was too large to keep, and not that there was no run', async () => {
  get.mockResolvedValue({ data: { outputJson: null, runId: 'r', notKept: { everything: true, fields: [] } } });
  show();
  await refresh();
  expect(await screen.findByText(/output of this step was too large/)).toBeInTheDocument();
  expect(screen.queryByText(/No successful runs yet/)).not.toBeInTheDocument();
});

it('offers a field that was too large to keep, and names it', async () => {
  get.mockResolvedValue({ data: { outputJson: { total: 1 }, notKept: { everything: false, fields: ['rows'] } } });
  const onSelectPath = vi.fn();
  show({ onSelectPath });
  await refresh();
  expect(await screen.findByText(/Too large to be kept in the last run.*: rows/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: /^rows/ }));
  expect(onSelectPath).toHaveBeenCalledWith([prop('rows')]);
});
