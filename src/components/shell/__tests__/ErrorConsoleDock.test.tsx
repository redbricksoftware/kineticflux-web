import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ErrorConsoleDock } from '../ErrorConsoleDock';
import { useErrorConsoleDockStore } from '../errorConsoleDockStore';
import { useErrorConsoleStore } from '@/stores/errorConsoleStore';
import { useAuthStore } from '@/auth/authStore';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';

function setPlatformAdmin(isAdmin: boolean) {
  useAuthStore.setState({
    user: null,
    accessToken: 'x',
    isAuthenticated: true,
    userPermissions: isAdmin
      ? [{ organizationId: null, permissions: [PermissionENUM.PLATFORM_ADMIN] }]
      : [],
  });
}

function pushSample(id = 'canvas.save') {
  useErrorConsoleStore.getState().push({
    id,
    boundary: 'save',
    summary: `summary ${id}`,
    error: new Error(`boom ${id}`),
    at: Date.now(),
  });
}

describe('<ErrorConsoleDock />', () => {
  beforeEach(() => {
    sessionStorage.clear();
    useErrorConsoleStore.setState({ entries: [], muted: new Set() });
    useErrorConsoleDockStore.setState({ open: false, selectedEntryId: null });
  });

  it('returns null for non-platform-admin users', () => {
    setPlatformAdmin(false);
    pushSample();
    const { container } = render(<ErrorConsoleDock />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders a badge with the entry count for admins', () => {
    setPlatformAdmin(true);
    pushSample('a');
    pushSample('b');
    render(<ErrorConsoleDock />);
    expect(screen.getByRole('button', { name: /open error console \(2\)/i })).toBeInTheDocument();
  });

  it('opens the panel and selects the first entry on badge click', () => {
    setPlatformAdmin(true);
    pushSample('canvas.save');
    render(<ErrorConsoleDock />);
    fireEvent.click(screen.getByRole('button', { name: /open error console/i }));
    expect(screen.getByText('summary canvas.save')).toBeInTheDocument();
  });

  it('mute round-trips through sessionStorage', () => {
    setPlatformAdmin(true);
    pushSample('canvas.save');
    useErrorConsoleDockStore.setState({ open: true, selectedEntryId: 'canvas.save' });
    render(<ErrorConsoleDock />);
    fireEvent.click(screen.getByRole('button', { name: /^mute$/i }));
    expect(useErrorConsoleStore.getState().muted.has('canvas.save')).toBe(true);
    expect(JSON.parse(sessionStorage.getItem('kf_error_console_muted') ?? '[]')).toContain(
      'canvas.save',
    );
  });

  it('clearAll empties entries but preserves mute list', () => {
    setPlatformAdmin(true);
    pushSample('canvas.save');
    useErrorConsoleStore.getState().mute('z');
    useErrorConsoleDockStore.setState({ open: true, selectedEntryId: 'canvas.save' });
    render(<ErrorConsoleDock />);
    fireEvent.click(screen.getByRole('button', { name: /clear all/i }));
    expect(useErrorConsoleStore.getState().entries).toHaveLength(0);
    expect(useErrorConsoleStore.getState().muted.has('z')).toBe(true);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('safely renders circular objects and BigInt values via safeStringify', () => {
    setPlatformAdmin(true);
    const circular: Record<string, unknown> = { count: BigInt('9007199254740993') };
    circular.self = circular;
    useErrorConsoleStore.getState().push({
      id: 'big.circular',
      boundary: 'render',
      summary: 'circular bigint',
      error: circular,
      raw: circular,
      at: Date.now(),
    });
    useErrorConsoleDockStore.setState({ open: true, selectedEntryId: 'big.circular' });
    render(<ErrorConsoleDock />);
    expect(screen.getAllByText(/9007199254740993/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/\[Circular\]/).length).toBeGreaterThan(0);
  });

  it('dismisses the open panel on Escape key', () => {
    setPlatformAdmin(true);
    pushSample('esc.test');
    useErrorConsoleDockStore.setState({ open: true, selectedEntryId: 'esc.test' });
    render(<ErrorConsoleDock />);
    expect(screen.getByText('summary esc.test')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(useErrorConsoleDockStore.getState().open).toBe(false);
  });

  it('cancels previous copy timer on rapid consecutive clicks', async () => {
    const clearSpy = vi.spyOn(window, 'clearTimeout');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
    setPlatformAdmin(true);
    pushSample('copy.test');
    useErrorConsoleDockStore.setState({ open: true, selectedEntryId: 'copy.test' });
    render(<ErrorConsoleDock />);

    const copyBtn = screen.getByRole('button', { name: /^copy$/i });
    fireEvent.click(copyBtn);
    await waitFor(() => expect(screen.getByRole('button', { name: /^copied$/i })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /^copied$/i }));
    await waitFor(() => expect(clearSpy).toHaveBeenCalled());
  });
});
