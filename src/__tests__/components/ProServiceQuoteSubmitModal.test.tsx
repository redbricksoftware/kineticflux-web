import type { ReactElement } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { ProServiceQuoteSubmitModal } from '../../components/proServiceQuote/ProServiceQuoteSubmitModal';
import { proServiceQuotesApi } from '../../api/proServiceQuotes';

vi.mock('../../api/proServiceQuotes', () => ({
  proServiceQuotesApi: {
    preview: vi.fn(),
    submit: vi.fn(),
  },
}));

function renderWithQuery(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('ProServiceQuoteSubmitModal', () => {
  it('calls preview on open and pre-fills the form', async () => {
    (proServiceQuotesApi.preview as ReturnType<typeof vi.fn>).mockResolvedValue({
      minutesLow: 30,
      minutesHigh: 60,
      rateLowPerHour: '10.00',
      rateHighPerHour: '20.00',
      costLow: '5.00',
      costHigh: '20.00',
      headlineSummary: 'auto headline',
      narrative: 'auto narrative',
      conversationSummary: null,
      componentBreakdown: [{ type: 'Http', minutesLow: 30, minutesHigh: 60 }],
    });
    renderWithQuery(
      <ProServiceQuoteSubmitModal
        open
        orgId="o"
        flowId="f"
        onClose={() => {}}
        onSubmitted={() => {}}
      />,
    );
    await waitFor(() => expect(proServiceQuotesApi.preview).toHaveBeenCalledWith('o', 'f'));
    expect(await screen.findByDisplayValue('auto headline')).toBeInTheDocument();
    expect(screen.getByText(/30 – 60 min/i)).toBeInTheDocument();
  });

  it('shows the documented error on 409 ps_request_active', async () => {
    (proServiceQuotesApi.preview as ReturnType<typeof vi.fn>).mockResolvedValue({
      minutesLow: 0,
      minutesHigh: 0,
      rateLowPerHour: null,
      rateHighPerHour: null,
      costLow: null,
      costHigh: null,
      headlineSummary: 'h',
      narrative: 'n',
      conversationSummary: null,
      componentBreakdown: [],
    });
    (proServiceQuotesApi.submit as ReturnType<typeof vi.fn>).mockRejectedValue({
      response: { status: 409, data: { code: 'ps_request_active' } },
    });
    renderWithQuery(
      <ProServiceQuoteSubmitModal
        open
        orgId="o"
        flowId="f"
        onClose={() => {}}
        onSubmitted={() => {}}
      />,
    );
    await waitFor(() => screen.getByDisplayValue('h'));
    await userEvent.click(screen.getByRole('button', { name: /submit request/i }));
    expect(await screen.findByText(/already have a pending request/i)).toBeInTheDocument();
  });

  it('renders an error and a dismissable Close button when the preview fetch rejects', async () => {
    (proServiceQuotesApi.preview as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('network down'),
    );
    const onClose = vi.fn();
    renderWithQuery(
      <ProServiceQuoteSubmitModal
        open
        orgId="o"
        flowId="f"
        onClose={onClose}
        onSubmitted={() => {}}
      />,
    );

    // The modal must NOT be stuck on the loading spinner — it surfaces an error.
    const errorText = await screen.findByText(/could not load the estimate/i);
    expect(errorText).toBeInTheDocument();
    expect(screen.queryByText(/^Loading…$/)).not.toBeInTheDocument();

    // And the user can dismiss it.
    const closeBtn = screen.getByRole('button', { name: /^close$/i });
    await userEvent.click(closeBtn);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
