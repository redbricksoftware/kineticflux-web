import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FormPromptBlock } from '../FormPromptBlock';
import * as api from '../../../../api/assist';

vi.mock('../../../../api/assist', async () => {
  const real =
    await vi.importActual<typeof import('../../../../api/assist')>(
      '../../../../api/assist',
    );
  return { ...real, postSecretFromForm: vi.fn() };
});

const submitFormMock = vi.fn();
vi.mock('../../hooks/useAssistStream', () => ({
  useAssistStream: () => ({ submitForm: submitFormMock, sendUserText: vi.fn() }),
}));

describe('FormPromptBlock', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders a text input + secret input + submit button', () => {
    render(
      <FormPromptBlock
        messageId="00000000-0000-0000-0000-000000000001"
        callId="c-1"
        orgId="org-1"
        flowId="flow-1"
        form={{
          title: 'Slack',
          fields: [
            { name: 'channel', label: 'Channel', kind: 'text', required: true },
            { name: 'apiKey', label: 'API Key', kind: 'secret', required: true },
          ],
        }}
      />,
    );
    expect(screen.getByLabelText(/channel/i)).toHaveAttribute('type', 'text');
    expect(screen.getByLabelText(/api key/i)).toHaveAttribute('type', 'password');
  });

  it('on submit, POSTs secret to /secrets/from-form, replaces with variableName, calls submitForm', async () => {
    (
      api.postSecretFromForm as unknown as {
        mockResolvedValueOnce: (v: unknown) => void;
      }
    ).mockResolvedValueOnce({ variableName: 'KF_VAR_apiKey_xyz' });
    render(
      <FormPromptBlock
        messageId="00000000-0000-0000-0000-000000000001"
        callId="c-1"
        orgId="org-1"
        flowId="flow-1"
        form={{
          fields: [
            { name: 'channel', label: 'Channel', kind: 'text', required: true },
            { name: 'apiKey', label: 'API Key', kind: 'secret', required: true },
          ],
        }}
      />,
    );
    await userEvent.type(screen.getByLabelText(/channel/i), '#general');
    await userEvent.type(
      screen.getByLabelText(/api key/i),
      'plaintext-secret-xyz',
    );
    await userEvent.click(screen.getByRole('button', { name: /submit/i }));
    await waitFor(() =>
      expect(api.postSecretFromForm).toHaveBeenCalledWith(
        'org-1',
        'flow-1',
        expect.objectContaining({ secretValue: 'plaintext-secret-xyz' }),
      ),
    );
    await waitFor(() =>
      expect(submitFormMock).toHaveBeenCalledWith('c-1', {
        channel: '#general',
        apiKey: { variableName: 'KF_VAR_apiKey_xyz' },
      }),
    );
  });
});
