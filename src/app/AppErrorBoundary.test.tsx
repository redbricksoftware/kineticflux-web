import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import i18n from '@/i18n';
import { setupI18nForTests } from '@/i18n/testUtils';
import { AppErrorBoundary } from './AppErrorBoundary';

const mockReportError = vi.fn();
vi.mock('@/lib/reportError', () => ({
  reportError: (input: unknown) => mockReportError(input),
}));

function Boom(): never {
  throw new Error('boom-outside-router');
}

// Silence the expected React error-boundary console noise so test output
// stays readable (same pattern as RootErrorPage.test.tsx).
beforeAll(() => {
  setupI18nForTests();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

beforeEach(() => {
  mockReportError.mockClear();
});

describe('AppErrorBoundary', () => {
  it('renders children normally when nothing throws', () => {
    render(
      <AppErrorBoundary>
        <div data-testid="ok">fine</div>
      </AppErrorBoundary>,
    );

    expect(screen.getByTestId('ok')).toBeInTheDocument();
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it('catches a render throw and shows the localized fallback with a reload action', () => {
    render(
      <AppErrorBoundary>
        <Boom />
      </AppErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('The app hit an error')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload page' })).toBeInTheDocument();
    expect(screen.queryByTestId('ok')).toBeNull();
  });

  it('reports the crash once via reportError, under its own id, with no toast', () => {
    render(
      <AppErrorBoundary>
        <Boom />
      </AppErrorBoundary>,
    );

    expect(mockReportError).toHaveBeenCalledTimes(1);
    expect(mockReportError.mock.calls[0]![0]).toMatchObject({
      id: 'app.boundary.crash',
      boundary: 'render',
      toast: false,
    });
    expect((mockReportError.mock.calls[0]![0] as { error: Error }).error).toBeInstanceOf(Error);
    expect((mockReportError.mock.calls[0]![0] as { error: Error }).error.message).toBe(
      'boom-outside-router',
    );
  });

  describe('when i18n itself is broken (worst case)', () => {
    let tSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      tSpy = vi.spyOn(i18n, 't').mockImplementation(() => {
        throw new Error('i18n is broken too');
      });
    });

    afterEach(() => {
      tSpy.mockRestore();
    });

    it('falls back to hardcoded English instead of crashing the boundary itself', () => {
      render(
        <AppErrorBoundary>
          <Boom />
        </AppErrorBoundary>,
      );

      expect(screen.getByRole('alert')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /reload/i })).toBeInTheDocument();
    });
  });
});
