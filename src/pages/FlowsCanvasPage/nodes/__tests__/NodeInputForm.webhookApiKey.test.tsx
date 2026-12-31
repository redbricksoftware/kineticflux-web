import { describe, expect, it } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { NodeInputForm } from '../NodeInputForm';
import { WebhookSecretCacheProvider } from '@/canvas/WebhookSecretCacheProvider';
import { useWebhookSecretCache } from '@/canvas/WebhookSecretCacheContext';
import { useFlow } from '@/api/flows/useFlow';
import { vi } from 'vitest';

// RotateApiKeyButton (rendered for webhook triggers) calls useFlow, which would
// otherwise issue a real GET /organizations/:orgId/flows/:flowId (unhandled in
// MSW). The button renders disabled without flow data — fine for these tests.
vi.mock('@/api/flows/useFlow', () => ({
  useFlow: vi.fn(() => ({ data: undefined })),
}));

// Vertex present in the saved graph — isolates the WEB-SEC-003 readOnly gate
// from the unrelated "vertex not saved yet" disabled state the default mock
// above produces. The webhook-trigger form renders TWO rotate buttons
// (signing + polling), each calling useFlow once, so queue two responses —
// mockReturnValueOnce keeps this scoped to a single test instead of leaking
// the override into the other tests in this file (none of which reset mocks
// in a beforeEach).
function mockFlowWithVertex(vertexId: string) {
  const flowData = {
    data: { draftVersion: { data: { nodes: [{ id: vertexId, type: 'component', position: { x: 0, y: 0 }, data: {} }], edges: [], viewport: { x: 0, y: 0, zoom: 1 } } } },
  };
  (useFlow as ReturnType<typeof vi.fn>).mockReturnValueOnce(flowData).mockReturnValueOnce(flowData);
}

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

  it('masks cached secrets behind bullets with Show and Copy, clearing the leave warning once shown or copied', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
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
    act(() => {
      cacheApi!.setSigning('wh1', 'plaintext-abc');
      cacheApi!.setPolling('wh1', 'polling-xyz');
    });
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
    expect(screen.queryByDisplayValue('plaintext-abc')).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue('polling-xyz')).not.toBeInTheDocument();
    expect(cacheApi!.hasAny).toBe(true);

    // Copy copies plaintext without showing it, and marks signing key seen.
    const copyButtons = screen.getAllByRole('button', { name: /copy to clipboard/i });
    await act(async () => { copyButtons[0]!.click(); });
    expect(writeText).toHaveBeenCalledWith('plaintext-abc');
    expect(screen.queryByDisplayValue('plaintext-abc')).not.toBeInTheDocument();
    expect(cacheApi!.hasAny).toBe(true); // polling key still unseen

    // Show reveals polling key and clears the leave warning once both are handled.
    const showButtons = screen.getAllByRole('button', { name: /show secret/i });
    await act(async () => { showButtons[1]!.click(); });
    expect(screen.getByDisplayValue('polling-xyz')).toBeInTheDocument();
    expect(cacheApi!.hasAny).toBe(false);

    // Rotating restores the leave warning until the new key is shown or copied.
    act(() => { cacheApi!.setSigning('wh1', 'plaintext-rotated'); });
    expect(cacheApi!.hasAny).toBe(true);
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

  // WEB-SEC-003: NodeInputForm threads `readOnly` into the template picker
  // (NodeInputForm.tsx templatePickerButton gate) but previously dropped it
  // for both webhook-trigger rotate buttons — a view-only user could still
  // fire the rotate confirm dialog from a saved vertex.
  it('disables both rotate buttons when the form is readOnly (WEB-SEC-003)', () => {
    mockFlowWithVertex('wh1');
    render(wrap(
      <NodeInputForm
        manifest={webhookManifest}
        data={{}}
        organizationId="org1"
        nodeId="wh1"
        flowId="f1"
        readOnly
        onChange={() => {}}
      />,
    ));
    const rotateButtons = screen.getAllByRole('button', { name: /rotate/i });
    expect(rotateButtons.length).toBeGreaterThanOrEqual(2);
    for (const btn of rotateButtons) {
      expect(btn).toBeDisabled();
    }
  });
});
