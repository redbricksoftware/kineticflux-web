import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { client } from '@/api/client';
import { NoticeFormDialog } from './NoticeFormDialog';

const show = (ui: React.ReactNode) =>
  render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider></MemoryRouter>);
beforeEach(() => {
  vi.spyOn(client, 'get').mockResolvedValue({ data: { items: [] } });
  vi.spyOn(client, 'post').mockResolvedValue({ data: { id: 'd1' } });
});
afterEach(() => { vi.restoreAllMocks(); });

describe('NoticeFormDialog', () => {
  it('the hours of a notice are what was typed, and it is not saved without', async () => {
    show(<NoticeFormDialog open onClose={() => {}} notice={null} />);
    await userEvent.selectOptions(screen.getByLabelText('Gate type'), 'FEATURE');
    const feature = screen.getByLabelText<HTMLSelectElement>(/feature/i, { selector: '#notice-featureKey' });
    await userEvent.selectOptions(feature, [...feature.options].find((o) => o.value)!.value);
    await userEvent.selectOptions(screen.getByLabelText('Frequency'), 'EVERY_TIME');
    const hours = document.querySelector<HTMLInputElement>('#notice-ttl')!;
    await userEvent.clear(hours);
    await userEvent.type(hours, '1e');
    await userEvent.click(screen.getByRole('button', { name: /^create/i }));
    expect(client.post).not.toHaveBeenCalled();
    expect(screen.getAllByText('Enter a whole number of at least 1.')).toHaveLength(2);
    await userEvent.type(hours, '1');
    await userEvent.click(screen.getByRole('button', { name: /^create/i }));
    await waitFor(() => expect(client.post).toHaveBeenCalledOnce());
    expect(vi.mocked(client.post).mock.calls[0]![1]).toMatchObject({ everyTimeTtlHours: 10 });
  });
});
