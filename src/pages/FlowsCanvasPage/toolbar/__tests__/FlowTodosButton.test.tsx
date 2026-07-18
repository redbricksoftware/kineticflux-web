import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { renderWithProviders } from '@/test/renderWithProviders';
import type { FlowTodoItemRead } from '@/api/flow-todos';
import { FlowTodosButton } from '../FlowTodosButton';

const mockUseFlowTodos = vi.fn();
vi.mock('@/api/flow-todos/useFlowTodos', () => ({
  useFlowTodos: () => mockUseFlowTodos(),
  flowTodosQueryKey: (orgId: string, flowId: string) => ['flow-todos', orgId, flowId],
}));
vi.mock('@/modals/FlowTodosModal', () => ({
  FlowTodosModal: ({ open }: { open: boolean }) => (open ? <div data-testid="flow-todos-modal" /> : null),
}));

function item(over: Partial<FlowTodoItemRead>): FlowTodoItemRead {
  return {
    flowTodoItemId: 'i1', flowId: 'f1', text: 't', kind: 'TODO' as FlowTodoItemRead['kind'], sortOrder: 1000,
    completedAt: null, completedByUserId: null, completedByName: null,
    createdByUserId: 'u1', createdByName: 'Bryce',
    createdAt: '2026-07-16T10:00:00.000Z', updatedAt: '2026-07-16T10:00:00.000Z',
    ...over,
  };
}

describe('FlowTodosButton', () => {
  beforeEach(() => mockUseFlowTodos.mockReset());

  it('shows the open count badge and hides it at zero', () => {
    mockUseFlowTodos.mockReturnValue({ data: [item({}), item({ flowTodoItemId: 'i2', completedAt: '2026-07-16T11:00:00.000Z' })] });
    const { unmount } = renderWithProviders(<FlowTodosButton orgId="o1" flowId="f1" canEdit />);
    expect(screen.getByTestId('flow-todos-badge').textContent).toBe('1');
    unmount();

    mockUseFlowTodos.mockReturnValue({ data: [item({ completedAt: '2026-07-16T11:00:00.000Z' })] });
    renderWithProviders(<FlowTodosButton orgId="o1" flowId="f1" canEdit />);
    expect(screen.queryByTestId('flow-todos-badge')).toBeNull();
  });

  it('opens the modal on click', () => {
    mockUseFlowTodos.mockReturnValue({ data: [] });
    renderWithProviders(<FlowTodosButton orgId="o1" flowId="f1" canEdit />);
    fireEvent.click(screen.getByTestId('flow-todos-button'));
    expect(screen.getByTestId('flow-todos-modal')).toBeInTheDocument();
  });
});
