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
  useUpdateFlowTodo: () => ({ mutate: mockUpdateMutate, mutateAsync: async (vars: unknown) => { mockUpdateMutate(vars); }, isPending: false }),
}));
vi.mock('@/api/flow-todos/useDeleteFlowTodo', () => ({
  useDeleteFlowTodo: () => ({ mutate: mockDeleteMutate, isPending: false }),
}));
const mockSendToAssist = vi.fn();
vi.mock('../useAssistHandoff', () => ({
  useAssistHandoff: () => ({ assistEnabled: true, sendToAssist: mockSendToAssist }),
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
    mockSendToAssist.mockReset();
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
    // No second (options) arg: the 422/error handling now lives inside useCreateFlowTodo's
    // own onError, not a per-call-site handler (see useCreateFlowTodo.ts).
    expect(mockCreateMutate).toHaveBeenCalledWith({ text: 'new idea', kind: 'IDEA' });
  });

  it('toggles completion from the row checkbox', () => {
    renderModal();
    const row = screen.getByTestId('todo-row-i1');
    fireEvent.click(within(row).getByRole('checkbox'));
    expect(mockUpdateMutate).toHaveBeenCalledWith({ flowTodoItemId: 'i1', body: { completed: true } });
  });

  it('un-completing re-appends the item to the end of the open list (not its old sortOrder slot)', () => {
    // i3 is completed with sortOrder 500 — lower than both open items (i1: 1000,
    // i2: 2000). Naively clearing completedAt without a new sortOrder would pop it
    // in ABOVE i1 once the open list re-sorts. The fix must send a sortOrder past
    // the last open item (i2 at 2000) in the SAME PATCH as completed:false.
    renderModal();
    fireEvent.click(screen.getByTestId('todos-completed-toggle'));
    const row = screen.getByTestId('todo-row-i3');
    fireEvent.click(within(row).getByRole('checkbox'));
    expect(mockUpdateMutate).toHaveBeenCalledWith({ flowTodoItemId: 'i3', body: { completed: false, sortOrder: 3000 } });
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

  it('shows the empty state when a kind filter yields zero items (open and completed)', () => {
    // Only a TODO item — no IDEA items at all (open or completed) — so filtering to
    // "Ideas" must fall back to the empty-state copy instead of a blank dead-end list.
    mockList.mockReturnValue({ data: [item()], isLoading: false });
    renderModal();
    fireEvent.click(screen.getByTestId('todos-filter-ideas'));
    expect(screen.getByTestId('todos-empty-state')).toBeInTheDocument();
  });

  it('filter chip counts reflect open items only (completed items excluded)', () => {
    // items: i1 TODO open, i2 IDEA open, i3 TODO completed — counts must NOT include i3.
    renderModal();
    expect(screen.getByTestId('todos-filter-all')).toHaveTextContent('All · 2');
    expect(screen.getByTestId('todos-filter-todos')).toHaveTextContent('Todos · 1');
    expect(screen.getByTestId('todos-filter-ideas')).toHaveTextContent('Ideas · 1');
  });

  it('shows drag handles on open rows only when editable and unfiltered', () => {
    renderModal();
    expect(within(screen.getByTestId('todo-row-i1')).getByTestId('todo-row-drag')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('todos-filter-ideas'));
    expect(within(screen.getByTestId('todo-row-i2')).queryByTestId('todo-row-drag')).toBeNull();
  });

  it('first Esc closes the pane without closing the modal', () => {
    const onClose = vi.fn();
    renderModal({ onClose });
    fireEvent.click(within(screen.getByTestId('todo-row-i1')).getByText('wire the trigger'));
    expect(screen.getByTestId('todos-editor-pane')).toBeInTheDocument();
    fireEvent.keyDown(screen.getByTestId('todos-editor-pane'), { key: 'Escape' });
    expect(screen.queryByTestId('todos-editor-pane')).toBeNull();
    // the regression this guards: a first Esc that forgot stopPropagation() would
    // also trip Headless UI's own window-level Escape handler and close the modal
    expect(onClose).not.toHaveBeenCalled();
  });

  it('second Esc, with no pane open, closes the modal', () => {
    const onClose = vi.fn();
    renderModal({ onClose });
    fireEvent.click(within(screen.getByTestId('todo-row-i1')).getByText('wire the trigger'));
    fireEvent.keyDown(screen.getByTestId('todos-editor-pane'), { key: 'Escape' }); // rung 1: pane closes
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByTestId('todos-filter-all'), { key: 'Escape' }); // rung 2: reaches Headless UI's handler
    expect(onClose).toHaveBeenCalled();
  });

  it('implicitly saves a dirty draft when switching rows', () => {
    renderModal();
    fireEvent.click(within(screen.getByTestId('todo-row-i1')).getByText('wire the trigger'));
    fireEvent.change(screen.getByTestId('todos-editor-text'), { target: { value: 'dirty edit' } });
    fireEvent.click(within(screen.getByTestId('todo-row-i2')).getByText('branch on deal size'));
    expect(mockUpdateMutate).toHaveBeenCalledWith({ flowTodoItemId: 'i1', body: { text: 'dirty edit' } });
  });

  it('re-selecting the already-selected row is a no-op: dirty draft survives, no implicit-save fires', () => {
    renderModal();
    fireEvent.click(within(screen.getByTestId('todo-row-i1')).getByText('wire the trigger'));
    fireEvent.change(screen.getByTestId('todos-editor-text'), { target: { value: 'dirty edit' } });
    fireEvent.click(within(screen.getByTestId('todo-row-i1')).getByText('wire the trigger'));
    expect(mockUpdateMutate).not.toHaveBeenCalled();
    expect(screen.getByTestId('todos-editor-text')).toHaveValue('dirty edit');
  });

  it('switching rows without edits fires no implicit-save PATCH', () => {
    renderModal();
    fireEvent.click(within(screen.getByTestId('todo-row-i1')).getByText('wire the trigger'));
    fireEvent.click(within(screen.getByTestId('todo-row-i2')).getByText('branch on deal size'));
    expect(mockUpdateMutate).not.toHaveBeenCalled();
  });

  it('deleting the selected item does not race an implicit-save PATCH', () => {
    renderModal();
    fireEvent.click(within(screen.getByTestId('todo-row-i1')).getByText('wire the trigger'));
    fireEvent.change(screen.getByTestId('todos-editor-text'), { target: { value: 'dirty edit' } });
    fireEvent.click(screen.getByTestId('todos-editor-delete'));
    expect(mockDeleteMutate).toHaveBeenCalledWith({ flowTodoItemId: 'i1' });
    expect(mockUpdateMutate).not.toHaveBeenCalled();
  });

  it('row Assist button hands the item off', () => {
    renderModal();
    const row = screen.getByTestId('todo-row-i1');
    fireEvent.click(within(row).getByTestId('todo-row-assist'));
    expect(mockSendToAssist).toHaveBeenCalledWith(expect.objectContaining({ flowTodoItemId: 'i1' }));
  });
});
