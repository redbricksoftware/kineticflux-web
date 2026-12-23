import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { useAlertStore } from '@/stores/alertStore';
import { OneTimeSecretsDisplay } from './OneTimeSecretsDisplay';

/** Wrap in a data router so useBlocker works in tests. */
function renderWithRouter(ui: React.ReactElement) {
  const router = createMemoryRouter([{ path: '/', element: ui }], { initialEntries: ['/'] });
  return render(<RouterProvider router={router} />);
}

describe('OneTimeSecretsDisplay', () => {
  beforeEach(() => {
    useAlertStore.setState({ alerts: [] });
  });

  it('disables Done until checkbox is checked', async () => {
    const onDone = vi.fn();
    renderWithRouter(
      <OneTimeSecretsDisplay
        token="GENERATED-TOKEN-44chars"
        shares={['SHARE1', 'SHARE2', 'SHARE3']}
        threshold={2}
        totalShares={3}
        holderHints={['CTO', 'Sec', 'Ops']}
        onDone={onDone}
      />,
    );
    const done = screen.getByRole('button', { name: /done/i });
    expect(done).toBeDisabled();

    // By its text: a screen reader names it so, and a click on the words counts (web-910-04).
    expect(screen.getByRole('checkbox', { name: /saved/i })).not.toBeChecked();
    await userEvent.click(screen.getByText(/I.*saved/i));
    expect(done).not.toBeDisabled();

    await userEvent.click(done);
    expect(onDone).toHaveBeenCalledOnce();
  });

  it('writes token to clipboard on per-row Copy', async () => {
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    renderWithRouter(
      <OneTimeSecretsDisplay token="ABC" shares={[]} totalShares={0} threshold={0} holderHints={[]} onDone={() => {}} />,
    );
    const copy = screen.getByRole('button', { name: /copy/i });
    await userEvent.click(copy);
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('ABC');
  });

  it('surfaces an error toast and does not mark the row copied when clipboard write rejects', async () => {
    Object.assign(navigator, {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    });
    renderWithRouter(
      <OneTimeSecretsDisplay token="ABC" shares={[]} totalShares={0} threshold={0} holderHints={[]} onDone={() => {}} />,
    );
    const copy = screen.getByRole('button', { name: /copy/i });
    await userEvent.click(copy);

    await waitFor(() => {
      const alerts = useAlertStore.getState().alerts;
      expect(alerts.some((a) => a.variant === 'error')).toBe(true);
    });
    // The button must NOT flip to "Copied" — the user was not falsely told it worked.
    expect(screen.queryByRole('button', { name: /oneTime\.copied|copied/i })).toBeNull();
  });

  it('renders nothing when neither token nor shares are present', () => {
    const { container } = renderWithRouter(
      <OneTimeSecretsDisplay shares={[]} totalShares={0} threshold={0} holderHints={[]} onDone={() => {}} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('Esc keypress does not unmount or call onDone', async () => {
    const onDone = vi.fn();
    renderWithRouter(
      <OneTimeSecretsDisplay token="T" shares={[]} threshold={0} totalShares={0} holderHints={[]} onDone={onDone} />,
    );
    await userEvent.keyboard('{Escape}');
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByTestId('one-time-secrets-display')).toBeInTheDocument();
  });

  it('downloads a .txt blob with token + shares', async () => {
    // WEB-TEST-013: previously only asserted the blob's MIME type — a
    // regression that emptied the download, dropped shares, or leaked the
    // wrong values would still have passed. Capture the actual Blob and read
    // its text so the download's real content is verified.
    const capturedBlobs: Blob[] = [];
    const realCreateObjectURL = URL.createObjectURL;
    URL.createObjectURL = vi.fn((b: Blob) => { capturedBlobs.push(b); return 'blob:mock'; });
    URL.revokeObjectURL = vi.fn();
    renderWithRouter(
      <OneTimeSecretsDisplay
        token="ORG-VAULT-TOKEN-TOK"
        shares={['SHARE-ONE', 'SHARE-TWO']}
        threshold={2}
        totalShares={2}
        holderHints={['CTO', 'Sec Ops']}
        onDone={() => {}}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: /oneTime\.download|download as \.txt/i }));

    expect(capturedBlobs).toHaveLength(1);
    const blob = capturedBlobs[0]!;
    expect(blob.type).toBe('text/plain');

    const text = await blob.text();
    expect(text).toContain('ORG-VAULT-TOKEN-TOK');
    expect(text).toContain('SHARE-ONE');
    expect(text).toContain('SHARE-TWO');
    expect(text).toContain('CTO');
    expect(text).toContain('Sec Ops');
    expect(text).toContain('2-of-2');
    // The token line must precede the shares section, and each share must
    // appear exactly once (a duplication/omission regression would fail this).
    expect(text.indexOf('ORG-VAULT-TOKEN-TOK')).toBeLessThan(text.indexOf('SHARE-ONE'));
    expect(text.split('SHARE-ONE')).toHaveLength(2);
    expect(text.split('SHARE-TWO')).toHaveLength(2);

    URL.createObjectURL = realCreateObjectURL;
  });

  it('attaches beforeunload while mounted and removes on unmount', () => {
    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');
    const { unmount } = renderWithRouter(
      <OneTimeSecretsDisplay token="T" shares={[]} threshold={0} totalShares={0} holderHints={[]} onDone={() => {}} />,
    );
    const attached = addSpy.mock.calls.some(([ev]) => ev === 'beforeunload');
    expect(attached).toBe(true);
    unmount();
    const removed = removeSpy.mock.calls.some(([ev]) => ev === 'beforeunload');
    expect(removed).toBe(true);
    addSpy.mockRestore();
    removeSpy.mockRestore();
  });
});
