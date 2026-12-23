import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { axiosResponse } from '@/test/axiosResponse';
import type { RunStatus } from '@/lib/runStatus';
import { RunNodeStatusContext } from '../runs/RunEventsContext';
import { OutputPreviewModal } from './OutputPreviewModal';

vi.mock('@/api/client', () => ({
  client: { get: vi.fn() },
}));
import { client } from '@/api/client';

function renderWith(ui: React.ReactElement, runStatus: RunStatus = 'succeeded') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <RunNodeStatusContext.Provider value={{ runStatus, vertexStatus: new Map(), vertexErrors: new Map(), vertexOutputSummaries: new Map(), loopProgress: new Map() } as unknown as React.ContextType<typeof RunNodeStatusContext>}>
        {ui}
      </RunNodeStatusContext.Provider>
    </QueryClientProvider>,
  );
}

describe('OutputPreviewModal', () => {
  beforeEach(() => {
    vi.mocked(client.get).mockReset();
  });

  it('says that input and output come with the end of the run, instead of "no data" (web-046-03)', () => {
    renderWith(<OutputPreviewModal orgId="org-1" flowRunId="fr-1" vertexId="v-1" displayName="HTTP Request" status="built" onClose={() => {}} />, 'running');
    expect(screen.getByText('Available when the run finishes.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'input' }));
    expect(screen.getByText('Available when the run finishes.')).toBeInTheDocument();
    expect(client.get).not.toHaveBeenCalled();
  });

  it('renders via portal to document.body (escapes any transformed ancestor)', async () => {
    vi.mocked(client.get).mockResolvedValue(axiosResponse({ output: { hello: 'world' } }));
    // Wrap in a transformed ancestor to simulate the xyflow-node DOM environment.
    // If the modal renders inline (not portalled), it would be a child of this wrapper.
    const { container } = renderWith(
      <div style={{ transform: 'translate(100px, 100px)' }} data-testid="xyflow-wrapper">
        <OutputPreviewModal
          orgId="org-1"
          flowRunId="fr-1"
          vertexId="v-1"
          displayName="HTTP Request"
          status="built"
          onClose={() => {}}
        />
      </div>,
    );

    // The modal is portalled to document.body, NOT inside the transformed wrapper.
    const modal = screen.getByTestId('output-preview-modal');
    expect(modal).toBeInTheDocument();
    expect(container.querySelector('[data-testid="output-preview-modal"]')).toBeNull();
    expect(document.body.contains(modal)).toBe(true);
  });

  it('stops wheel propagation so xyflow doesnt pan/zoom underneath', () => {
    renderWith(
      <OutputPreviewModal
        orgId="org-1"
        flowRunId="fr-1"
        vertexId="v-1"
        displayName="HTTP Request"
        status="built"
        onClose={() => {}}
      />,
    );
    const modal = screen.getByTestId('output-preview-modal');
    const wheelEvent = new WheelEvent('wheel', { bubbles: true, cancelable: true });
    const stopProp = vi.spyOn(wheelEvent, 'stopPropagation');
    modal.dispatchEvent(wheelEvent);
    expect(stopProp).toHaveBeenCalled();
  });

  it('renders the body content with select-text so users can copy JSON out', async () => {
    vi.mocked(client.get).mockResolvedValue(axiosResponse({ output: { hello: 'world' } }));
    renderWith(
      <OutputPreviewModal
        orgId="org-1"
        flowRunId="fr-1"
        vertexId="v-1"
        displayName="HTTP Request"
        status="built"
        onClose={() => {}}
      />,
    );
    await act(async () => { await Promise.resolve(); });
    const modal = screen.getByTestId('output-preview-modal');
    const card = modal.firstElementChild as HTMLElement;
    expect(card.className).toMatch(/select-text/);
  });

  it('scopes output to portKey when provided, using the port name as root label', async () => {
    vi.mocked(client.get).mockResolvedValue(
      axiosResponse({ output: { body: { hello: 'world' }, headers: { 'x-trace': '42' } } }),
    );
    renderWith(
      <OutputPreviewModal
        orgId="org-1"
        flowRunId="fr-1"
        vertexId="webhook-1"
        displayName="Webhook"
        status="built"
        portKey="body"
        onClose={() => {}}
      />,
    );
    // JsonTree root label is the portKey.
    expect(await screen.findByText('body')).toBeInTheDocument();
    expect(screen.getByText('"world"')).toBeInTheDocument();
    // The other port should NOT be included in the slice.
    expect(screen.queryByText('"42"')).toBeNull();
  });

  it('falls back to the whole output when no portKey is provided', async () => {
    vi.mocked(client.get).mockResolvedValue(
      axiosResponse({ output: { body: { hello: 'world' } } }),
    );
    renderWith(
      <OutputPreviewModal
        orgId="org-1"
        flowRunId="fr-1"
        vertexId="webhook-1"
        displayName="Webhook"
        status="built"
        onClose={() => {}}
      />,
    );
    // Wait for the (unique) resolved value first — 'output' itself matches
    // both the JsonTree root label AND the always-rendered 'Output' tab
    // button, and findAllByText resolves on the FIRST match it sees (the tab
    // button, present from the initial render), not once every match exists.
    await screen.findByText('"world"');
    const outputMatches = screen.getAllByText('output');
    expect(outputMatches.some((el) => el.tagName !== 'BUTTON')).toBe(true);
  });

  it('Input tab fetches /input and renders the reconstructed input (bug #6)', async () => {
    // First call: GET /output. Second: GET /input (only fires when Input tab opens).
    vi.mocked(client.get)
      .mockResolvedValueOnce(axiosResponse({ output: { body: 'hi' } }))
      .mockResolvedValueOnce(axiosResponse({ input: { url: 'https://api.example.com', body: 'hi' } }));
    renderWith(
      <OutputPreviewModal
        orgId="org-1"
        flowRunId="fr-1"
        vertexId="v-1"
        displayName="HTTP Request"
        status="built"
        onClose={() => {}}
      />,
    );
    // Open the Input tab.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /input/i }));
    });
    // Wait for the (unique) resolved value first — see the note in the
    // 'falls back to the whole output' test above for why 'input' alone
    // can't be waited on directly.
    await screen.findByText('"https://api.example.com"');
    const inputMatches = screen.getAllByText('input');
    expect(inputMatches.some((el) => el.tagName !== 'BUTTON')).toBe(true);
    // Confirm the URL was the second call (Input tab triggered the fetch).
    expect(vi.mocked(client.get)).toHaveBeenLastCalledWith(
      '/organizations/org-1/runs/fr-1/vertices/v-1/input',
    );
  });

  it('Input tab shows the noData message when reconstruction yields an empty object', async () => {
    vi.mocked(client.get)
      .mockResolvedValueOnce(axiosResponse({ output: null }))
      .mockResolvedValueOnce(axiosResponse({ input: {} }));
    renderWith(
      <OutputPreviewModal
        orgId="org-1"
        flowRunId="fr-1"
        vertexId="v-1"
        displayName="HTTP Request"
        status="built"
        onClose={() => {}}
      />,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /input/i }));
    });
    expect(await screen.findByText('No output data.')).toBeInTheDocument();
  });

  it('calls onClose when the overlay backdrop is clicked', () => {
    const onClose = vi.fn();
    renderWith(
      <OutputPreviewModal
        orgId="org-1"
        flowRunId="fr-1"
        vertexId="v-1"
        displayName="HTTP Request"
        status="built"
        onClose={onClose}
      />,
    );
    fireEvent.click(screen.getByTestId('output-preview-modal'));
    expect(onClose).toHaveBeenCalledOnce();
  });

  // WEB-XUX-007: this was a hand-rolled <div> with no dialog role, aria-modal,
  // Escape-to-close, or focus management. Now backed by headlessui's Dialog.
  describe('accessibility (WEB-XUX-007)', () => {
    it('exposes role="dialog", aria-modal, and an accessible name', () => {
      renderWith(
        <OutputPreviewModal
          orgId="org-1"
          flowRunId="fr-1"
          vertexId="v-1"
          displayName="HTTP Request"
          status="built"
          onClose={() => {}}
        />,
      );
      const modal = screen.getByRole('dialog', { name: 'HTTP Request' });
      expect(modal).toHaveAttribute('aria-modal', 'true');
      expect(modal).toBe(screen.getByTestId('output-preview-modal'));
    });

    it('calls onClose on Escape', () => {
      const onClose = vi.fn();
      renderWith(
        <OutputPreviewModal
          orgId="org-1"
          flowRunId="fr-1"
          vertexId="v-1"
          displayName="HTTP Request"
          status="built"
          onClose={onClose}
        />,
      );
      fireEvent.keyDown(screen.getByTestId('output-preview-modal'), { key: 'Escape' });
      expect(onClose).toHaveBeenCalled();
    });
  });
});
