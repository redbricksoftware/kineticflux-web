import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RouterProvider } from 'react-router';
import { setupI18nForTests } from '@/i18n/testUtils';

const mockReportError = vi.fn();
vi.mock('@/lib/reportError', () => ({
  reportError: (input: unknown) => mockReportError(input),
}));

// LoginPage is eagerly imported by routes.tsx, so throwing from it exercises the
// exact region no descendant boundary covers: a pre-auth render throw, outside
// the AppShell branch that carries RouteErrorPage.
vi.mock('@/pages/LoginPage/LoginPage', () => ({
  LoginPage: (): never => {
    throw new Error('boom-in-login');
  },
}));

// Silence the expected React error-boundary console noise so test output stays
// readable.
beforeAll(() => {
  setupI18nForTests();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

beforeEach(() => {
  mockReportError.mockClear();
});

// createBrowserRouter reads window.location when routes.tsx is evaluated, so the
// URL has to be in place before the module is imported.
window.history.pushState({}, '', '/login');
const { router } = await import('@/app/routes');

describe('RootErrorPage (root-level route error boundary)', () => {
  it('catches a pre-auth render throw and shows the localized boundary', () => {
    render(<RouterProvider router={router} />);

    // The localized root-boundary copy, NOT React Router's built-in error page
    // (which renders "Unexpected Application Error!" and no reload action).
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('The app hit an error')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload page' })).toBeInTheDocument();
  });

  it('reports the crash once, under its own id and with no toast', () => {
    render(<RouterProvider router={router} />);

    expect(mockReportError).toHaveBeenCalledTimes(1);
    expect(mockReportError.mock.calls[0]![0]).toMatchObject({
      // Distinct from RouteErrorPage's 'route.render': a root-boundary hit means
      // the app shell never came up.
      id: 'route.render.root',
      boundary: 'render',
      toast: false,
    });
    expect((mockReportError.mock.calls[0]![0] as { error: Error }).error).toBeInstanceOf(Error);
  });
});
