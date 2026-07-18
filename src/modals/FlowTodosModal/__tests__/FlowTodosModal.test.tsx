import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/renderWithProviders';
import type { FlowTodoItemRead } from '@/api/flow-todos';
import { FlowTodosModal } from '../index';

const mockList = vi.fn();
const mockCreateMutate = vi.fn();
const mockUpdateMutate = vi.fn();
const mockDeleteMutate = vi.fn();

vi.mock('@/api/flow-todos/useFlowTodos', () => ({
  useFlowTodos: () => mockList(),
  flowTodosQueryKey: (orgId: string, flowId: string) => ['flow-todos', orgId, flowId],
}));
vi.mock('@/api/flow-todos/useCreateFlowTodo', () => ({
  useCreateFlowTodo: () => ({ mutate: mockCreateMutate, isPending: false }),
}));
vi.mock('@/api/flow-todos/useUpdateFlowTodo', () => ({
  useUpdateFlowTodo: () => ({ mutate: mockUpdateMutate, isPending: false }),
}));
vi.mock('@/api/flow-todos/useDeleteFlowTodo', () => ({
  useDeleteFlowTodo: () => ({ mutate: mockDeleteMutate, isPending: false }),
}));
vi.mock('@/hooks/useAssistAvailability', () => ({
  useAssistAvailability: () => ({ available: true, reason: null }),
}));

function item(over: Partial<FlowTodoItemRead> = {}): FlowTodoItemRead {
  return {
    flowTodoItemId: 'i1', flowId: 'f1', text: 'wire the trigger', kind: 'TODO' as FlowTodoItemRead['kind'],
    sortOrder: 1000, completedAt: null, completedByUserId: null, completedByName: null,
    createdByUserId: 'u1', createdByName: 'Bryce',
    createdAt: '2026-07-16T10:00:00.000Z', updatedAt: '2026-07-16T10:00:00.000Z',
    ...over,
  };
}

const items = [
  item(),
  item({ flowTodoItemId: 'i2', text: 'branch on deal size', kind: 'IDEA' as FlowTodoItemRead['kind'], sortOrder: 2000 }),
  item({ flowTodoItemId: 'i3', text: 'rename the flow', completedAt: '2026-07-15T10:00:00.000Z', completedByUserId: 'u2', completedByName: 'Jordan', sortOrder: 500 }),
];

function renderModal(props: Partial<Parameters<typeof FlowTodosModal>[0]> = {}) {
  return renderWithProviders(
    <FlowTodosModal open onClose={vi.fn()} orgId="o1" flowId="f1" canEdit {...props} />,
  );
}

describe('FlowTodosModal', () => {
  beforeEach(() => {
    mockList.mockReturnValue({ data: items, isLoading: false });
    mockCreateMutate.mockReset(); mockUpdateMutate.mockReset(); mockDeleteMutate.mockReset();
  });

  it('renders open items in the list and completed items behind a collapsed group', () => {
    renderModal();
    expect(screen.getByText('wire the trigger')).toBeInTheDocument();
    expect(screen.getByText('branch on deal size')).toBeInTheDocument();
    // completed row hidden until the group is expanded
    expect(screen.queryByText('rename the flow')).toBeNull();
    fireEvent.click(screen.getByTestId('todos-completed-toggle'));
    expect(screen.getByText('rename the flow')).toBeInTheDocument();
    // completed rows show completer attribution, not the original author
    const completedRow = screen.getByTestId('todo-row-i3');
    expect(within(completedRow).getByText('Jordan')).toBeInTheDocument();
    expect(within(completedRow).queryByText('Bryce')).toBeNull();
  });

  it('filters by kind via chips', () => {
    renderModal();
    fireEvent.click(screen.getByTestId('todos-filter-ideas'));
    expect(screen.queryByText('wire the trigger')).toBeNull();
    expect(screen.getByText('branch on deal size')).toBeInTheDocument();
  });

  it('adds an item with the selected kind', () => {
    renderModal();
    fireEvent.change(screen.getByTestId('todos-add-input'), { target: { value: 'new idea' } });
    fireEvent.click(screen.getByTestId('todos-add-kind-idea'));
    fireEvent.click(screen.getByTestId('todos-add-submit'));
    expect(mockCreateMutate).toHaveBeenCalledWith({ text: 'new idea', kind: 'IDEA' }, expect.anything());
  });

  it('toggles completion from the row checkbox', () => {
    renderModal();
    const row = screen.getByTestId('todo-row-i1');
    fireEvent.click(within(row).getByRole('checkbox'));
    expect(mockUpdateMutate).toHaveBeenCalledWith({ flowTodoItemId: 'i1', body: { completed: true } });
  });

  it('deletes from the row', () => {
    renderModal();
    const row = screen.getByTestId('todo-row-i1');
    fireEvent.click(within(row).getByTestId('todo-row-delete'));
    expect(mockDeleteMutate).toHaveBeenCalledWith({ flowTodoItemId: 'i1' });
  });

  it('read-only mode: no add bar, disabled checkboxes, no delete', () => {
    renderModal({ canEdit: false });
    expect(screen.queryByTestId('todos-add-input')).toBeNull();
    const row = screen.getByTestId('todo-row-i1');
    expect(within(row).getByRole('checkbox')).toBeDisabled();
    expect(within(row).queryByTestId('todo-row-delete')).toBeNull();
  });

  it('read-only mode: no drag handles either', () => {
    renderModal({ canEdit: false });
    expect(within(screen.getByTestId('todo-row-i1')).queryByTestId('todo-row-drag')).toBeNull();
  });

  it('shows the empty state when there are no items', () => {
    mockList.mockReturnValue({ data: [], isLoading: false });
    renderModal();
    expect(screen.getByTestId('todos-empty-state')).toBeInTheDocument();
  });

  it('shows drag handles on open rows only when editable and unfiltered', () => {
    renderModal();
    expect(within(screen.getByTestId('todo-row-i1')).getByTestId('todo-row-drag')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('todos-filter-ideas'));
    expect(within(screen.getByTestId('todo-row-i2')).queryByTestId('todo-row-drag')).toBeNull();
  });

  it('opens the editor pane on row text click and closes it on first Esc', () => {
    renderModal();
    fireEvent.click(within(screen.getByTestId('todo-row-i1')).getByText('wire the trigger'));
    expect(screen.getByTestId('todos-editor-pane')).toBeInTheDocument();
    fireEvent.keyDown(screen.getByTestId('todos-editor-pane'), { key: 'Escape' });
    expect(screen.queryByTestId('todos-editor-pane')).toBeNull();
  });

  it('implicitly saves a dirty draft when switching rows', () => {
    renderModal();
    fireEvent.click(within(screen.getByTestId('todo-row-i1')).getByText('wire the trigger'));
    fireEvent.change(screen.getByTestId('todos-editor-text'), { target: { value: 'dirty edit' } });
    fireEvent.click(within(screen.getByTestId('todo-row-i2')).getByText('branch on deal size'));
    expect(mockUpdateMutate).toHaveBeenCalledWith({ flowTodoItemId: 'i1', body: { text: 'dirty edit' } });
  });
});
