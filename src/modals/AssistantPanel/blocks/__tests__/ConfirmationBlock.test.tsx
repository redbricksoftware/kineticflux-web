import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmationBlock } from '../ConfirmationBlock';

const submitFormMock = vi.fn();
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
});
