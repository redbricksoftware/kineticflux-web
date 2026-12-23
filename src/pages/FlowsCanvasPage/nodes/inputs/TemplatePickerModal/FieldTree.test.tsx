import { beforeEach, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/renderWithProviders';
import { client } from '@/api/client';
import { FieldTree } from './FieldTree';

vi.mock('@/api/client', () => ({ client: { get: vi.fn() } }));
const get = vi.mocked(client.get);
beforeEach(() => get.mockReset());

const refresh = () => userEvent.click(screen.getByRole('button', { name: /fields from last run/i }));
const show = () =>
  renderWithProviders(<FieldTree selectedNodeId="n1" manifestOutputs={[]} selectedPath={[]} onSelectPath={vi.fn()} orgId="o" flowId="f" />);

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
