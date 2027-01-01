import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { renderInput } from './inputRenderer';

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;
}

vi.mock('@/components/SecretPicker/SecretPicker', () => ({
  SecretPicker: () => <div data-testid="secret-picker" />,
}));

vi.mock('@/api/secret-refs/useSecretRefs', () => ({
  useCreateSecretRef: () => ({ mutateAsync: vi.fn(), isPending: false, isError: false }),
  useSecretRefs: () => ({ data: [], isLoading: false }),
}));

describe('renderInput dispatcher', () => {
  it('STRING -> textbox', () => {
    render(<>{renderInput(
      { type: InputTypeENUM.STRING, name: 's', displayName: 'S' },
      undefined, vi.fn(), 'org-1',
    )}</>);
    expect(screen.getByRole('textbox')).toBeInTheDocument();
  });
  it('BOOLEAN -> checkbox', () => {
    render(<>{renderInput(
      { type: InputTypeENUM.BOOLEAN, name: 'b', displayName: 'B' },
      undefined, vi.fn(), 'org-1',
    )}</>);
    expect(screen.getByRole('checkbox')).toBeInTheDocument();
  });
  it('DROPDOWN -> combobox', () => {
    render(<>{renderInput(
      { type: InputTypeENUM.DROPDOWN, name: 'd', displayName: 'D', options: ['a', 'b'] },
      undefined, vi.fn(), 'org-1',
    )}</>, { wrapper });
    expect(screen.getByRole('combobox')).toBeInTheDocument();
  });
  it('TAB -> falls back to manifest default when stored value is undefined', () => {
    render(<>{renderInput(
      { type: InputTypeENUM.TAB, name: 'result_mode', displayName: 'Result Mode', options: ['Top 20', 'All'], value: 'Top 20' },
      undefined, vi.fn(), 'org-1',
    )}</>);
    expect(screen.getByRole('button', { name: 'Top 20' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'false');
  });
  it('HANDLE -> null (no form rendering)', () => {
    const out = renderInput(
      { type: InputTypeENUM.HANDLE, name: 'h', displayName: 'H', accepts: 'X' },
      undefined, vi.fn(), 'org-1',
    );
    expect(out).toBeNull();
  });

  describe('webhook_trigger curlExample swap', () => {
    const apiKeyDefault = "curl --location -X POST 'http://api/webhooks/F/T' \\\n  --header 'X-Api-Key: $API_KEY' \\\n  --data 'YOUR_PAYLOAD'";
    const def = {
      type: InputTypeENUM.MULTILINE_STRING,
      name: 'curlExample',
      displayName: 'cURL',
      value: apiKeyDefault,
      readOnly: true,
      copyButton: true,
    } as const;

    it('renders the API_KEY curl when requireSignature is falsy', () => {
      render(
        <>{renderInput(def, undefined, vi.fn(), 'org-1', {
          componentName: 'webhook_trigger', componentId: 'webhook_trigger',
          nodeData: { requireSignature: false },
          placeholders: { backendUrl: 'http://api', flowId: 'F', triggerId: 'T' },
        })}</>,
      );
      const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;
      expect(textarea.value).toContain('X-Api-Key');
      expect(textarea.value).not.toContain('X-Kf-Signature');
    });

    it('renders the HMAC curl when requireSignature is true', () => {
      render(
        <>{renderInput(def, undefined, vi.fn(), 'org-1', {
          componentName: 'webhook_trigger', componentId: 'webhook_trigger',
          nodeData: { requireSignature: true },
          placeholders: { backendUrl: 'http://api', flowId: 'F', triggerId: 'T' },
        })}</>,
      );
      const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;
      expect(textarea.value).toContain('X-Kf-Signature');
      expect(textarea.value).toContain('openssl dgst -sha256 -hmac');
      expect(textarea.value).not.toContain('X-Api-Key');
      // Mandatory replay-window header + canonical `<timestamp>.<payload>` signing
      // (svc HmacSha256Strategy rejects HMAC webhooks without it). Keep in sync
      // with runner WEBHOOK_CURL_EXAMPLE_HMAC.
      expect(textarea.value).toContain('X-Kf-Timestamp: $TS');
      expect(textarea.value).toContain('$TS.YOUR_PAYLOAD');
    });
  });

  describe('webhook_trigger pollingCurlExample placeholder substitution', () => {
    const pollingDefault =
      "curl --location '{{backendUrl}}/webhooks/{{flowId}}/{{triggerId}}/runs/{flowRunId}' \\\n  --header 'X-Api-Key: $POLLING_KEY'";
    const def = {
      type: InputTypeENUM.MULTILINE_STRING,
      name: 'pollingCurlExample',
      displayName: 'Polling cURL',
      value: pollingDefault,
      readOnly: true,
      copyButton: true,
    } as const;

    it('renders the polling cURL with backendUrl/flowId/triggerId substituted', () => {
      render(
        <>{renderInput(def, undefined, vi.fn(), 'org-1', {
          componentName: 'webhook_trigger', componentId: 'webhook_trigger',
          nodeData: {},
          placeholders: { backendUrl: 'http://api', flowId: 'F', triggerId: 'T' },
        })}</>,
      );
      const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;
      expect(textarea.value).toContain('http://api/webhooks/F/T/runs/{flowRunId}');
      expect(textarea.value).toContain('X-Api-Key: $POLLING_KEY');
      // Negative: template tokens fully resolved.
      expect(textarea.value).not.toContain('{{backendUrl}}');
      expect(textarea.value).not.toContain('{{flowId}}');
      expect(textarea.value).not.toContain('{{triggerId}}');
    });

    it('does NOT toggle on requireSignature (polling is identical for both inbound strategies)', () => {
      // Render once with requireSignature=true, once with false. Both must
      // produce the same polling cURL — there is no HMAC variant for polling.
      const { rerender } = render(
        <>{renderInput(def, undefined, vi.fn(), 'org-1', {
          componentName: 'webhook_trigger', componentId: 'webhook_trigger',
          nodeData: { requireSignature: false },
          placeholders: { backendUrl: 'http://api', flowId: 'F', triggerId: 'T' },
        })}</>,
      );
      const v1 = (screen.getByRole('textbox') as HTMLTextAreaElement).value;

      rerender(
        <>{renderInput(def, undefined, vi.fn(), 'org-1', {
          componentName: 'webhook_trigger', componentId: 'webhook_trigger',
          nodeData: { requireSignature: true },
          placeholders: { backendUrl: 'http://api', flowId: 'F', triggerId: 'T' },
        })}</>,
      );
      const v2 = (screen.getByRole('textbox') as HTMLTextAreaElement).value;

      expect(v1).toBe(v2);
      // Negative: no HMAC-specific tokens anywhere.
      expect(v1).not.toContain('X-Kf-Signature');
      expect(v1).not.toContain('openssl dgst');
    });

    it('shows a friendly placeholder instead of literal {{triggerId}} when unsaved', () => {
      render(
        <>{renderInput(
          { type: InputTypeENUM.STRING, name: 'webhookUrl', displayName: 'Webhook URL', value: '{{backendUrl}}/webhooks/{{flowId}}/{{triggerId}}', readOnly: true, copyButton: true },
          undefined, vi.fn(), 'org-1',
          {
            componentName: 'webhook_trigger',
            componentId: 'generic.webhook_trigger',
            nodeData: {},
            placeholders: { backendUrl: 'http://api', flowId: 'F', triggerId: undefined },
            unsavedTriggerPlaceholder: 'Save flow to generate URL',
            unsavedTriggerIdToken: '<trigger-id-after-save>',
          },
        )}</>,
      );
      const input = screen.getByRole('textbox') as HTMLInputElement;
      expect(input.value).toBe('');
      expect(input).toHaveAttribute('placeholder', 'Save flow to generate URL');
      expect(screen.queryByRole('button')).not.toBeInTheDocument();

      const { container } = render(
        <>{renderInput(def, undefined, vi.fn(), 'org-1', {
          componentName: 'webhook_trigger',
          componentId: 'generic.webhook_trigger',
          nodeData: {},
          placeholders: { backendUrl: 'http://api', flowId: 'F', triggerId: undefined },
          unsavedTriggerIdToken: '<trigger-id-after-save>',
        })}</>,
      );
      const textarea = container.querySelector('textarea') as HTMLTextAreaElement;
      expect(textarea.value).toContain('/webhooks/F/<trigger-id-after-save>/runs/{flowRunId}');
      expect(textarea.value).not.toContain('{{triggerId}}');
    });
  });

  describe('read-only', () => {
    const show = (input: object, value: unknown, onChange = vi.fn()) => {
      render(<>{renderInput({ name: 'x', displayName: 'X', ...input } as never, value, onChange, 'org-1', { nodeData: {}, componentName: 'c', componentId: 'c', readOnly: true })}</>, { wrapper });
      return onChange;
    };
    it('corrects no stored choice', () => {
      const onChange = show({ type: InputTypeENUM.DROPDOWN, options: ['a'], required: true }, 'gone');
      expect(screen.getByRole('combobox')).toBeDisabled();
      expect(onChange).not.toHaveBeenCalled();
    });
    it('says that a credential is hidden, instead of showing the mark of svc as the value', () => {
      show({ type: InputTypeENUM.STRING, readOnly: true, copyButton: true }, '[REDACTED]');
      expect(screen.getByText('Hidden. Only people who may edit this flow can see it.')).toBeInTheDocument();
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });

    it('explains the mark in a value of which only a part is hidden', () => {
      show({ type: InputTypeENUM.STRING }, 'https://x.example/?key=[REDACTED]');
      expect(screen.getByRole('textbox')).toHaveValue('https://x.example/?key=[REDACTED]');
      expect(screen.getByText(/^\[REDACTED\] stands for/)).toBeInTheDocument();
    });

    it('still lets a generated text be copied', () => {
      show({ type: InputTypeENUM.STRING, readOnly: true, copyButton: true }, 'https://x');
      expect(screen.getByRole('button')).toBeEnabled();
    });
  });

  it('says at a field that can be changed what the mark of svc does there, and keeps the focus (svc-941-03, web-916-06)', () => {
    const field = (value: string) => <>{renderInput({ name: 'x', displayName: 'X', type: InputTypeENUM.STRING } as never, value, vi.fn(), 'org-1')}</>;
    const { rerender } = render(field('[REDACTED]'), { wrapper });
    expect(screen.getByRole('alert')).toHaveTextContent('[REDACTED] stands for a hidden value. Where it was hidden, the value is kept when you save.');
    screen.getByRole('textbox').focus();
    rerender(field('mine'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveFocus();
  });

  describe('an input that nobody set shows what the run will use (web-043-04)', () => {
    const show = (input: object, value?: unknown) => render(<>{renderInput(input as never, value, vi.fn(), 'org-1')}</>);
    const base = { name: 'x', displayName: 'X' };

    it('BOOLEAN', () => {
      show({ ...base, type: InputTypeENUM.BOOLEAN, value: true });
      expect(screen.getByRole('checkbox')).toBeChecked();
    });
    it('BOOLEAN that was turned off', () => {
      show({ ...base, type: InputTypeENUM.BOOLEAN, value: true }, false);
      expect(screen.getByRole('checkbox')).not.toBeChecked();
    });
    it('MULTISELECT', () => {
      show({ ...base, type: InputTypeENUM.MULTISELECT, options: ['a', 'b'], value: ['b'] });
      expect(screen.getByRole('checkbox', { name: 'b' })).toBeChecked();
      expect(screen.getByRole('checkbox', { name: 'a' })).not.toBeChecked();
    });
    it('INTEGER as a hint, so that the field can be emptied and typed into', () => {
      show({ ...base, type: InputTypeENUM.INTEGER, value: 30 });
      expect(screen.getByRole('spinbutton')).toHaveValue('');
      expect(screen.getByRole('spinbutton')).toHaveAttribute('placeholder', '30');
    });
  });
});
