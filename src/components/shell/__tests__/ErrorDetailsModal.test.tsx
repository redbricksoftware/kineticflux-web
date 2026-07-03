import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ErrorDetailsModal } from '../ErrorDetailsModal';
import { useErrorModalStore } from '@/stores/errorModalStore';
import { useAuthStore } from '@/auth/authStore';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import type { ErrorConsoleEntry } from '@/stores/errorConsoleStore';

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

const validationEntry: ErrorConsoleEntry = {
  id: 'canvas.save',
  boundary: 'save',
  summary: 'Save failed — 2 validation errors',
  error: {
    response: {
      data: {
        message: 'Flow graph invalid',
        errors: [
          { code: 'UNKNOWN_INPUT', nodeId: '2d5531fdabcd', inputName: 'componentVersion' },
          { code: 'UNKNOWN_INPUT', nodeId: '8b3e1097abcd', inputName: 'componentVersion' },
        ],
      },
    },
  },
  at: Date.now(),
  count: 1,
};

describe('<ErrorDetailsModal />', () => {
  beforeEach(() => {
    useErrorModalStore.setState({ entry: null });
    setPlatformAdmin(false);
  });

  it('renders nothing when no entry is set', () => {
    const { container } = render(<ErrorDetailsModal />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders the summary and per-issue rows for validation errors', () => {
    useErrorModalStore.getState().show(validationEntry);
    render(<ErrorDetailsModal />);
    expect(screen.getByText('Save failed — 2 validation errors')).toBeInTheDocument();
    expect(screen.getAllByText(/unknown input 'componentVersion'/)).toHaveLength(2);
  });

  it('hides the "Open in error console" affordance for non-admins', () => {
    useErrorModalStore.getState().show(validationEntry);
    render(<ErrorDetailsModal />);
    expect(screen.queryByRole('button', { name: /open in error console/i })).toBeNull();
  });

  it('shows "Open in error console" for PLATFORM_ADMIN', () => {
    setPlatformAdmin(true);
    useErrorModalStore.getState().show(validationEntry);
    render(<ErrorDetailsModal />);
    expect(screen.getByRole('button', { name: /open in error console/i })).toBeInTheDocument();
  });

  // web-11-F3: non-admins must NOT see raw error text (which could contain
  // internal stack detail / identifiers from svc error messages).
  it('does NOT show raw error detail to non-admins (non-validation entry)', () => {
    const internalEntry: ErrorConsoleEntry = {
      id: 'http.500',
      boundary: 'http',
      summary: 'HTTP 500',
      error: new Error('Internal: db-connection-pool-exhausted at svc/src/db/pool.ts:42'),
      at: Date.now(),
      count: 1,
    };
    useErrorModalStore.getState().show(internalEntry);
    render(<ErrorDetailsModal />);
    // Summary is always shown (it is already sanitized by summarizeError)
    expect(screen.getByText('HTTP 500')).toBeInTheDocument();
    // Raw <pre> block must NOT be rendered for non-admins
    expect(screen.queryByText(/db-connection-pool-exhausted/)).toBeNull();
  });

  it('shows raw error detail to PLATFORM_ADMIN (non-validation entry)', () => {
    setPlatformAdmin(true);
    const internalEntry: ErrorConsoleEntry = {
      id: 'http.500',
      boundary: 'http',
      summary: 'HTTP 500',
      error: new Error('Internal: db-connection-pool-exhausted at svc/src/db/pool.ts:42'),
      at: Date.now(),
      count: 1,
    };
    useErrorModalStore.getState().show(internalEntry);
    render(<ErrorDetailsModal />);
    expect(screen.getByText(/db-connection-pool-exhausted/)).toBeInTheDocument();
  });

  // SEV-H: after projectError() flattens an AxiosError, validation errors live
  // at entry.error.data.errors (projected shape), not entry.error.response.data.errors.
  // Verify extractValidationErrors reads the projected shape correctly.
  it('renders validation errors from a projected AxiosError (data.errors shape)', () => {
    const projectedEntry: ErrorConsoleEntry = {
      id: 'canvas.save.projected',
      boundary: 'save',
      summary: 'Save failed — 1 validation error',
      // This simulates the plain shape projectError() produces from an AxiosError:
      // { message, code, status, data: redactCredentials(response.data) }
      error: {
        message: 'Request failed with status code 422',
        code: 'ERR_BAD_RESPONSE',
        status: 422,
        data: {
          errors: [
            { code: 'UNKNOWN_INPUT', nodeId: 'abc123', inputName: 'componentVersion' },
          ],
        },
      },
      at: Date.now(),
      count: 1,
    };
    useErrorModalStore.getState().show(projectedEntry);
    render(<ErrorDetailsModal />);
    expect(screen.getByText('Save failed — 1 validation error')).toBeInTheDocument();
    expect(screen.getAllByText(/unknown input 'componentVersion'/)).toHaveLength(1);
  });

  // WEB-BUG-004: every AxiosError is projected to a PLAIN object
  // ({message,code,status,data}) by errorConsoleStore.projectError() before
  // it's stored, so `entry.error instanceof Error` is false for the dominant
  // 4xx/5xx case. The old `String(entry.error)` fallback rendered the
  // useless literal "[object Object]" instead of the message/status.
  it('renders the projected error message/status (not "[object Object]") for a non-validation projected error', () => {
    setPlatformAdmin(true);
    const projectedNonValidationEntry: ErrorConsoleEntry = {
      id: 'http.503',
      boundary: 'http',
      summary: 'Service unavailable',
      // Projected shape from an AxiosError with no validation `errors` array —
      // falls through to the raw-detail <pre> branch, which used to stringify
      // this plain object as "[object Object]".
      error: {
        message: 'Request failed with status code 503',
        code: 'ERR_BAD_RESPONSE',
        status: 503,
      },
      at: Date.now(),
      count: 1,
    };
    useErrorModalStore.getState().show(projectedNonValidationEntry);
    render(<ErrorDetailsModal />);
    expect(screen.queryByText('[object Object]')).toBeNull();
    expect(screen.getByText(/Request failed with status code 503/)).toBeInTheDocument();
    expect(screen.getByText(/"status": 503/)).toBeInTheDocument();
  });
});
