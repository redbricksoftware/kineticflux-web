import { describe, expect, it } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { NodeInputForm } from '../NodeInputForm';
import { WebhookSecretCacheProvider } from '@/canvas/WebhookSecretCacheProvider';
import { useWebhookSecretCache } from '@/canvas/WebhookSecretCacheContext';
import { vi } from 'vitest';

// RotateApiKeyButton (rendered for webhook triggers) calls useFlow, which would
// otherwise issue a real GET /organizations/:orgId/flows/:flowId (unhandled in
// MSW). The button renders disabled without flow data — fine for these tests.
vi.mock('@/api/flows/useFlow', () => ({
  useFlow: vi.fn(() => ({ data: undefined })),
}));

const webhookManifest: ComponentManifestDTO = {
  componentId: 'generic.webhook_trigger',
  vendor: 'generic',
  name: 'webhook_trigger',
  displayName: 'Webhook',
  description: '',
  icon: '',
  category: 'TRIGGER' as ComponentManifestDTO['category'],
  kind: 'TRIGGER' as ComponentManifestDTO['kind'],
  webhookSignature: true,
  version: 1,

  changelog: [],
  inputs: [
    { type: InputTypeENUM.MULTILINE_STRING, name: 'apiKey', displayName: 'API Key', noHandle: true, readOnly: true, copyButton: true } as ComponentManifestDTO['inputs'][number],
  ],
  outputs: [],
};

function Setter({ cb }: { cb: (api: ReturnType<typeof useWebhookSecretCache>) => void }) {
  cb(useWebhookSecretCache());
  return null;
}

const wrap = (ui: ReactNode) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <WebhookSecretCacheProvider>{ui}</WebhookSecretCacheProvider>
  </QueryClientProvider>
);

describe('NodeInputForm — webhook trigger apiKey', () => {
  it('shows masked placeholder when no cached secret', () => {
    render(wrap(
      <NodeInputForm
        manifest={webhookManifest}
        data={{}}
        organizationId="org1"
        nodeId="wh1"
        flowId="f1"
        onChange={() => {}}
      />,
    ));
    const apiKeyEl = screen.getByPlaceholderText(/hidden — click Rotate/i);
    expect(apiKeyEl).toBeInTheDocument();
    expect((apiKeyEl as HTMLTextAreaElement).value).toBe('');
  });

  it('shows plaintext when cache has the value', () => {
    let cacheApi: ReturnType<typeof useWebhookSecretCache> | null = null;
    const { rerender } = render(wrap(
      <>
        <Setter cb={(api) => { cacheApi = api; }} />
        <NodeInputForm
          manifest={webhookManifest}
          data={{}}
          organizationId="org1"
          nodeId="wh1"
          flowId="f1"
          onChange={() => {}}
        />
      </>,
    ));
    act(() => { cacheApi!.setSigning('wh1', 'plaintext-abc'); });
    rerender(wrap(
      <>
        <Setter cb={(api) => { cacheApi = api; }} />
        <NodeInputForm
          manifest={webhookManifest}
          data={{}}
          organizationId="org1"
          nodeId="wh1"
          flowId="f1"
          onChange={() => {}}
        />
      </>,
    ));
    const ta = screen.getByDisplayValue('plaintext-abc') as HTMLTextAreaElement;
    expect(ta).toBeInTheDocument();
  });

  it('renders both signing and polling rotate buttons for webhook trigger', () => {
    render(wrap(
      <NodeInputForm
        manifest={webhookManifest}
        data={{}}
        organizationId="org1"
        nodeId="wh1"
        flowId="f1"
        onChange={() => {}}
      />,
    ));
    // Both signing and polling rotate buttons should be present
    const rotateButtons = screen.getAllByRole('button', { name: /rotate/i });
    expect(rotateButtons.length).toBeGreaterThanOrEqual(2);
  });

  it('shows "Not yet generated" placeholder when no polling key cached', () => {
    render(wrap(
      <NodeInputForm
        manifest={webhookManifest}
        data={{}}
        organizationId="org1"
        nodeId="wh1"
        flowId="f1"
        onChange={() => {}}
      />,
    ));
    expect(screen.getByText(/not yet generated/i)).toBeInTheDocument();
  });
});
