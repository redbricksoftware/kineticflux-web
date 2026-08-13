import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Outlet, RouterProvider, createMemoryRouter } from 'react-router';
import { setupI18nForTests } from '@/i18n/testUtils';
import { RouteErrorPage } from './RouteErrorPage';

const mockReportError = vi.fn();
vi.mock('@/lib/reportError', () => ({
  reportError: (input: unknown) => mockReportError(input),
}));

// Silence the expected React error-boundary console noise from the throwing
// child so the test output stays readable.
beforeAll(() => {
  setupI18nForTests();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

beforeEach(() => {
  mockReportError.mockClear();
});

// A minimal stand-in for AppShell: renders persistent chrome plus an Outlet.
// react-router renders the matched route's errorElement INSIDE the nearest
// layout's Outlet, so the chrome must survive a child throw.
function ShellLayout() {
  return (
    <div>
      <nav data-testid="app-shell-chrome">shell-nav</nav>
      <main>
        <Outlet />
      </main>
    </div>
  );
}

function ThrowingPage(): React.ReactElement {
  throw new Error('boom-in-render');
}

function renderWithThrow() {
  const router = createMemoryRouter(
    [
      {
        element: <ShellLayout />,
        children: [
          {
            path: '/',
            element: <ThrowingPage />,
            errorElement: <RouteErrorPage />,
          },
        ],
      },
    ],
    { initialEntries: ['/'] },
  );
  return render(<RouterProvider router={router} />);
}

/**
 * The real routes.tsx shape: the errorElement sits on a PATHLESS wrapper route
 * between the shell layout and the page, and the page carries none of its own.
 * Pins the premise that let the duplicate per-route errorElement on /flows/:id
 * be deleted — a pathless ancestor covers its children with an identical render
 * position, because it contributes no UI of its own.
 */
function renderWithThrowUnderPathlessBoundary() {
  const router = createMemoryRouter(
    [
      {
        element: <ShellLayout />,
        children: [
          {
            errorElement: <RouteErrorPage />,
            children: [{ path: '/flows/:id', element: <ThrowingPage /> }],
          },
        ],
      },
    ],
    { initialEntries: ['/flows/abc'] },
  );
  return render(<RouterProvider router={router} />);
}

describe('RouteErrorPage', () => {
  it('renders in place of a throwing child while the app shell chrome survives', () => {
    renderWithThrow();
    // The shell chrome (layout) is still mounted.
    expect(screen.getByTestId('app-shell-chrome')).toBeInTheDocument();
    // The localized error title is shown.
    expect(screen.getByText('This page hit an error')).toBeInTheDocument();
    // A reload action is offered.
    expect(screen.getByRole('button', { name: 'Reload page' })).toBeInTheDocument();
  });

  it('covers a child route with no errorElement of its own via the pathless ancestor', () => {
    renderWithThrowUnderPathlessBoundary();
    // Same render position as an errorElement declared on the page route itself:
    // inside the shell's Outlet, chrome intact.
    expect(screen.getByTestId('app-shell-chrome')).toBeInTheDocument();
    expect(screen.getByText('This page hit an error')).toBeInTheDocument();
    expect(mockReportError).toHaveBeenCalledTimes(1);
  });

  it('reports the route error once (no toast)', () => {
    renderWithThrow();
    expect(mockReportError).toHaveBeenCalledTimes(1);
    expect(mockReportError.mock.calls[0]![0]).toMatchObject({
      id: 'route.render',
      boundary: 'render',
      toast: false,
    });
    expect((mockReportError.mock.calls[0]![0] as { error: Error }).error).toBeInstanceOf(Error);
  });
});
