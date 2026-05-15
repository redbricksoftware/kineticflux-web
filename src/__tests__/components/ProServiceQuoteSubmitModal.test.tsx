import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ProServiceQuoteSubmitModal } from '../../components/proServiceQuote/ProServiceQuoteSubmitModal';
import { proServiceQuotesApi } from '../../api/proServiceQuotes';

vi.mock('../../api/proServiceQuotes', () => ({
  proServiceQuotesApi: {
    preview: vi.fn(),
    submit: vi.fn(),
  },
}));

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
    render(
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
    render(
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
});
