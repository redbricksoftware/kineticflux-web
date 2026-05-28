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

    await userEvent.click(screen.getByRole('checkbox'));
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
    const created: string[] = [];
    const realCreateObjectURL = URL.createObjectURL;
    URL.createObjectURL = vi.fn((b: Blob) => { created.push((b as Blob).type); return 'blob:mock'; });
    URL.revokeObjectURL = vi.fn();
    renderWithRouter(
      <OneTimeSecretsDisplay token="TOK" shares={['S1', 'S2']} threshold={2} totalShares={2} holderHints={['', '']} onDone={() => {}} />,
    );
    await userEvent.click(screen.getByRole('button', { name: /oneTime\.download|download as \.txt/i }));
    expect(created[0]).toBe('text/plain');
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
