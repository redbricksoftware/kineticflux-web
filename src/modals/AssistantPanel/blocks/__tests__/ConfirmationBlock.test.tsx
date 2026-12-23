import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmationBlock } from '../ConfirmationBlock';

// Resolves by default — matches the real submitForm, which returns a Promise
// (it REJECTS only on a fatal stream failure; see the reset-on-reject test).
const submitFormMock = vi.fn().mockResolvedValue(undefined);
vi.mock('../../hooks/useAssistStream', () => ({
  useAssistStream: () => ({
    submitForm: submitFormMock,
    sendUserText: vi.fn(),
    abort: vi.fn(),
  }),
}));

const CALL_ID = 'confirm-call-1';
const SUMMARY = {
  title: 'Trigger production run',
  detail: 'This will trigger the production run for flow "my-flow".',
};

describe('ConfirmationBlock', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the summary title and detail', () => {
    render(
      <ConfirmationBlock
        callId={CALL_ID}
        toolName="run_flow"
        summary={SUMMARY}
        orgId="org-1"
        flowId="flow-1"
      />,
    );
    expect(screen.getByText(SUMMARY.title)).toBeInTheDocument();
    expect(screen.getByText(SUMMARY.detail)).toBeInTheDocument();
  });

  it('shows the inputs of a run apart from the sentence, readable, and all of them', () => {
    const inputs = { orderId: 'A 1', address: { city: 'Bern' } };
    const show = (detail: string) => render(<ConfirmationBlock callId={CALL_ID} toolName="run_flow" summary={{ title: 'Run flow', detail }} orgId="org-1" flowId="flow-1" />);
    const { unmount } = show(`Run this flow against production. Inputs: ${JSON.stringify(inputs)}`);
    expect(screen.getByText('Run this flow against production.')).toBeInTheDocument();
    expect(screen.getByLabelText('Inputs of the run').textContent).toBe(JSON.stringify(inputs, null, 2));
    unmount();
    // Cut off by svc: shown as it came.
    show('Run this flow against production. Inputs: {"a":"xx… (3000 more characters)');
    expect(screen.getByLabelText('Inputs of the run').textContent).toBe('{"a":"xx… (3000 more characters)');
  });

  it('renders Confirm and Cancel buttons', () => {
    render(
      <ConfirmationBlock
        callId={CALL_ID}
        toolName="run_flow"
        summary={SUMMARY}
        orgId="org-1"
        flowId="flow-1"
      />,
    );
    expect(screen.getByRole('button', { name: /confirm/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument();
  });

  it('clicking Confirm calls submitForm with confirmed: true', async () => {
    render(
      <ConfirmationBlock
        callId={CALL_ID}
        toolName="run_flow"
        summary={SUMMARY}
        orgId="org-1"
        flowId="flow-1"
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: /confirm/i }));
    expect(submitFormMock).toHaveBeenCalledOnce();
    expect(submitFormMock).toHaveBeenCalledWith(CALL_ID, {
      __confirmation: true,
      confirmed: true,
    });
  });

  it('clicking Cancel calls submitForm with confirmed: false', async () => {
    render(
      <ConfirmationBlock
        callId={CALL_ID}
        toolName="run_flow"
        summary={SUMMARY}
        orgId="org-1"
        flowId="flow-1"
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: /cancel/i }));
    expect(submitFormMock).toHaveBeenCalledOnce();
    expect(submitFormMock).toHaveBeenCalledWith(CALL_ID, {
      __confirmation: true,
      confirmed: false,
    });
  });

  it('disables both buttons after Confirm is clicked (prevents double-submit)', async () => {
    render(
      <ConfirmationBlock
        callId={CALL_ID}
        toolName="run_flow"
        summary={SUMMARY}
        orgId="org-1"
        flowId="flow-1"
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: /confirm/i }));
    expect(screen.getByRole('button', { name: /confirm/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /cancel/i })).toBeDisabled();
    // Should not call again if clicked again
    await userEvent.click(screen.getByRole('button', { name: /confirm/i }));
    expect(submitFormMock).toHaveBeenCalledOnce();
  });

  // 1-3: submitForm now REJECTS on a fatal stream failure. The buttons must
  // re-enable so the user can retry (and the rejection must never be unhandled).
  it('re-enables the buttons when submitForm rejects (fatal stream failure)', async () => {
    submitFormMock.mockRejectedValueOnce(new Error('SSE rejected: 500'));
    render(
      <ConfirmationBlock
        callId={CALL_ID}
        toolName="run_flow"
        summary={SUMMARY}
        orgId="org-1"
        flowId="flow-1"
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: /confirm/i }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /confirm/i })).toBeEnabled(),
    );
    expect(screen.getByRole('button', { name: /cancel/i })).toBeEnabled();
  });
});
