import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ErrorDetailsModal } from '../ErrorDetailsModal';
import { useErrorModalStore } from '@/stores/errorModalStore';
import { useAuthStore } from '@/auth/authStore';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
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
});
