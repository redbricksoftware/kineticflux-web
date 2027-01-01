import type { ReactElement } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProServiceQuoteSubmitModal } from '../../components/proServiceQuote/ProServiceQuoteSubmitModal';
import { proServiceQuotesApi } from '../../api/proServiceQuotes';

vi.mock('../../api/proServiceQuotes', () => ({
  proServiceQuotesApi: {
    preview: vi.fn(),
    submit: vi.fn(),
  },
}));

const flow = vi.hoisted(() => ({ data: { publishedVersionId: null as string | null, draftVersionId: 'v1' } }));
vi.mock('@/api/flows/useFlow', () => ({ useFlow: () => ({ ...flow, isError: false }) }));

function renderWithQuery(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('ProServiceQuoteSubmitModal', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    flow.data = { publishedVersionId: null, draftVersionId: 'v1' };
  });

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

    // And the user can dismiss it (footer Close button alongside the top-right X button).
    const closeBtns = screen.getAllByRole('button', { name: /^close$/i });
    await userEvent.click(closeBtns.at(-1)!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  const preview = (headlineSummary: string) => ({ minutesLow: 1, minutesHigh: 2, costLow: null, costHigh: null, headlineSummary, narrative: 'n', conversationSummary: null, componentBreakdown: [] });
  const api = vi.mocked(proServiceQuotesApi);
  const alreadyPending = { response: { status: 409, data: { code: 'ps_request_active' } } };
  function mount(onSubmitted: () => void = () => {}): { show: (open: boolean) => void } {
    const qc = new QueryClient(); // with the retries of react-query
    const ui = (open: boolean) => (
      <QueryClientProvider client={qc}>
        <ProServiceQuoteSubmitModal open={open} orgId="o" flowId="f" onClose={() => {}} onSubmitted={onSubmitted} />
      </QueryClientProvider>
    );
    const { rerender } = render(ui(true));
    return { show: (open: boolean) => rerender(ui(open)) };
  }

  it('says that there is a request already when the estimate is refused for it (web-010-03), and asks once (web-007-03)', async () => {
    api.preview.mockRejectedValue(alreadyPending);
    mount();
    expect(await screen.findByText(/already have a pending request/i)).toBeInTheDocument();
    expect(api.preview).toHaveBeenCalledTimes(1);
  });

  it('makes a new estimate for a new version, and only then (web-010-04)', async () => {
    api.preview.mockResolvedValueOnce(preview('one') as never).mockResolvedValueOnce(preview('two') as never);
    const { show } = mount();
    expect(await screen.findByDisplayValue('one')).toBeInTheDocument();
    show(false);
    show(true);
    expect(await screen.findByDisplayValue('one')).toBeInTheDocument();
    show(false);
    flow.data = { publishedVersionId: null, draftVersionId: 'v2' };
    show(true);
    expect(await screen.findByDisplayValue('two')).toBeInTheDocument();
    expect(api.preview).toHaveBeenCalledTimes(2);
  });

  it('does not show the form of a submitted request again (web-010-04)', async () => {
    api.preview.mockResolvedValueOnce(preview('one') as never).mockRejectedValueOnce(alreadyPending);
    api.submit.mockResolvedValue({ id: 'q' } as never);
    const { show } = mount(() => show(false)); // as its parents do
    await userEvent.click(await screen.findByRole('button', { name: /submit request/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    show(true);
    expect(await screen.findByText(/already have a pending request/i)).toBeInTheDocument();
  });
});
