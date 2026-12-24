/**
 * web-26-F3 — LogPanel test coverage
 *
 * Covers: vertex-id filtering, truncation-marker rendering via i18n key,
 * level-color class selection, and the empty-state path.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { LogPanel } from './LogPanel';
import type { LogEntry } from '@/api/runs/useRunEvents';

// jsdom does not implement scrollIntoView — provide a no-op stub.
beforeEach(() => {
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
  // jsdom has no layout engine, so clientHeight/offsetHeight are always 0. @tanstack/react-virtual
  // reads clientHeight for its viewport and offsetHeight for rows, which would otherwise
  // collapse the visible range to 0 items on the post-mount measurement pass.
  // Stub it to the panel's real max-h-48 (192px) so virtualized rows actually render.
  for (const prop of ['clientHeight', 'offsetHeight']) {
    Object.defineProperty(window.HTMLElement.prototype, prop, {
      configurable: true,
      get() { return 192; },
    });
  }
});

function makeLog(overrides: Partial<LogEntry> = {}): LogEntry {
  return {
    vertexId: 'v1',
    level: 'info',
    kind: 'log',
    message: 'hello world',
    ts: 1000,
    seq: 1,
    ...overrides,
  };
}

describe('LogPanel', () => {
  it('renders nothing when there are no logs and panel is collapsed', () => {
    const { container } = render(<LogPanel logs={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it('shows log entries after expanding', () => {
    const logs = [makeLog({ message: 'first message' })];
    render(<LogPanel logs={logs} />);
    // Expand the panel
    fireEvent.click(screen.getByRole('button', { name: /logs/i }));
    expect(screen.getByText('first message')).toBeInTheDocument();
  });

  it('says of a line that was shortened for the live view how long it was (runner-255-01)', () => {
    render(<LogPanel logs={[
      makeLog({ message: 'the start of it', shortenedFromBytes: 400_000 }),
      makeLog({ message: '[391 KB, too long for the live view]', shortenedFromBytes: 400_100, seq: 2 }),
      makeLog({ message: '[391 KB, too long for the live view]', seq: 3 }),
    ]} />);
    fireEvent.click(screen.getByRole('button', { name: /logs/i }));
    expect(screen.getByText('the start of it (shortened, was 391 KB)')).toBeInTheDocument();
    expect(screen.getByText('This entry is too long to be shown while the run is live (391 KB).')).toBeInTheDocument();
    expect(screen.getByText('[391 KB, too long for the live view]')).toBeInTheDocument();
  });

  it('filters by selectedVertexId', () => {
    const logs = [
      makeLog({ vertexId: 'v1', message: 'from v1', seq: 1 }),
      makeLog({ vertexId: 'v2', message: 'from v2', seq: 2 }),
    ];
    render(<LogPanel logs={logs} selectedVertexId="v1" />);
    fireEvent.click(screen.getByRole('button', { name: /logs/i }));
    expect(screen.getByText('from v1')).toBeInTheDocument();
    expect(screen.queryByText('from v2')).not.toBeInTheDocument();
  });

  it('renders the truncation marker via the i18n key (not a raw English string)', () => {
    const logs = [
      makeLog({ kind: 'truncation', dropped: 42, message: '', seq: 1 }),
    ];
    render(<LogPanel logs={logs} />);
    fireEvent.click(screen.getByRole('button', { name: /logs/i }));
    // The i18n key run.logs.truncated renders something containing the drop count.
    // We assert the text contains '42' so the test fails if the key stops resolving.
    expect(screen.getByText(/42/)).toBeInTheDocument();
  });

  it('applies a level-specific color class to error-level entries', () => {
    const logs = [makeLog({ level: 'error', message: 'bad thing', seq: 1 })];
    render(<LogPanel logs={logs} />);
    fireEvent.click(screen.getByRole('button', { name: /logs/i }));
    // The level label renders in a span; it should carry the red color class.
    const levelSpan = screen.getByText('error');
    expect(levelSpan.className).toMatch(/red/);
  });

  it('shows the empty-state message when the panel is expanded with no logs', () => {
    // Force expansion: pass an empty logs array after a fake expand by rendering
    // a single entry that forces the panel visible, then render with empty.
    // Easier: render with expanded=false but also with no logs — the component
    // returns null for the whole panel when logs are empty. So render with a log,
    // expand, remove the log (re-render with empty), and assert empty-state.
    const { rerender } = render(
      <LogPanel logs={[makeLog({ seq: 1 })]} />,
    );
    fireEvent.click(screen.getByRole('button', { name: /logs/i }));
    rerender(<LogPanel logs={[]} />);
    // The button stays after expand because expanded state is local.
    expect(screen.getByText(/no log/i)).toBeInTheDocument();
  });

  it('WEB-PERF-007: mounts only a virtualized window of rows, not all 2000 entries', () => {
    const logs = Array.from({ length: 2000 }, (_, i) =>
      makeLog({ message: `line ${i}`, seq: i }),
    );
    const { container } = render(<LogPanel logs={logs} />);
    fireEvent.click(screen.getByRole('button', { name: /logs/i }));

    // The count in the toggle button reflects the full buffer...
    expect(screen.getByRole('button', { name: /logs/i })).toHaveTextContent('2000');
    // ...but far fewer than 2000 row elements are actually mounted in the DOM.
    const rows = container.querySelectorAll('[data-index]');
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThan(100);
  });
});
