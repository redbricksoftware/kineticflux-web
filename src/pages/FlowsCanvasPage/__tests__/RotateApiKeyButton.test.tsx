import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { RotateApiKeyButton } from '../RotateApiKeyButton';
import { WebhookSecretCacheProvider } from '@/canvas/WebhookSecretCacheProvider';
import { client } from '@/api/client';
import { useFlow } from '@/api/flows/useFlow';

vi.mock('@/api/client', () => ({
  client: { patch: vi.fn() },
}));
vi.mock('@/api/flows/useFlow', () => ({
  useFlow: vi.fn(),
}));

const wrap = (ui: ReactNode) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <WebhookSecretCacheProvider>{ui}</WebhookSecretCacheProvider>
  </QueryClientProvider>
);

function mockFlowWithVertex(vertexId: string) {
  (useFlow as ReturnType<typeof vi.fn>).mockReturnValue({
    data: { draftVersion: { data: { nodes: [{ id: vertexId, type: 'component', position: { x: 0, y: 0 }, data: {} }], edges: [], viewport: { x: 0, y: 0, zoom: 1 } } } },
  });
}

function mockFlowWithoutVertex() {
  (useFlow as ReturnType<typeof vi.fn>).mockReturnValue({
    data: { draftVersion: { data: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } } } },
  });
}

describe('RotateApiKeyButton', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('shows confirm dialog on click, calls rotate on confirm', async () => {
    mockFlowWithVertex('wh1');
    (client.patch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      data: { triggerId: 't1', vertexId: 'wh1', signingSecret: 'new-secret' },
    });
    render(wrap(<RotateApiKeyButton orgId="org1" flowId="f1" vertexId="wh1" />));
    fireEvent.click(screen.getByRole('button', { name: /rotate/i }));
    expect(await screen.findByText(/old key stops working/i)).toBeInTheDocument();
    // After opening, there are two buttons matching /rotate/i — the trigger and the confirm.
    // Use the dialog's confirm button (exact label "Rotate"). The dialog confirm
    // is the last one rendered (inside the portaled DialogFooter).
    const confirmButtons = screen.getAllByRole('button', { name: /^rotate$/i });
    const lastConfirm = confirmButtons[confirmButtons.length - 1];
    expect(lastConfirm).toBeDefined();
    fireEvent.click(lastConfirm!);
    await waitFor(() =>
      expect(client.patch).toHaveBeenCalledWith('/organizations/org1/flows/f1/triggers/by-vertex/wh1/rotate'),
    );
  });

  it('cancel closes dialog without firing mutation', async () => {
    mockFlowWithVertex('wh1');
    render(wrap(<RotateApiKeyButton orgId="org1" flowId="f1" vertexId="wh1" />));
    fireEvent.click(screen.getByRole('button', { name: /rotate/i }));
    fireEvent.click(await screen.findByRole('button', { name: /cancel/i }));
    expect(client.patch).not.toHaveBeenCalled();
  });

  it('disables button + sets save-first tooltip when vertex is not in the saved graph', () => {
    mockFlowWithoutVertex();
    render(wrap(<RotateApiKeyButton orgId="org1" flowId="f1" vertexId="wh-unsaved" />));
    const btn = screen.getByRole('button', { name: /rotate/i });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('title', expect.stringMatching(/save the flow/i));
    fireEvent.click(btn);
    expect(screen.queryByText(/old key stops working/i)).not.toBeInTheDocument();
    expect(client.patch).not.toHaveBeenCalled();
  });

  // WEB-SEC-003: a view-only user (no FLOW_EDIT) could previously fire the
  // confirm dialog + rotate mutation from a saved vertex — the server would
  // 403, but the destructive affordance was offered regardless. Uses
  // mockFlowWithVertex (vertexSaved=true) to isolate readOnly from the
  // pre-existing save-state gate above.
  it('disables button + sets no-permission tooltip when readOnly (WEB-SEC-003)', () => {
    mockFlowWithVertex('wh1');
    render(wrap(<RotateApiKeyButton orgId="org1" flowId="f1" vertexId="wh1" readOnly />));
    const btn = screen.getByRole('button', { name: /rotate/i });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('title', expect.stringMatching(/permission/i));
    fireEvent.click(btn);
    expect(screen.queryByText(/old key stops working/i)).not.toBeInTheDocument();
    expect(client.patch).not.toHaveBeenCalled();
  });

  it('stays enabled when readOnly is explicitly false and vertex is saved', () => {
    mockFlowWithVertex('wh1');
    render(wrap(<RotateApiKeyButton orgId="org1" flowId="f1" vertexId="wh1" readOnly={false} />));
    expect(screen.getByRole('button', { name: /rotate/i })).toBeEnabled();
  });
});
