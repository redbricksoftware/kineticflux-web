import { describe, it, expect, vi } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { renderWithProviders } from '@/test/renderWithProviders';
import type { FlowTodoItemRead } from '@/api/flow-todos';
import { EditorPane } from '../EditorPane';
import { TodoRow } from '../TodoRow';

const item: FlowTodoItemRead = {
  flowTodoItemId: 'i1', flowId: 'f1', text: 'wire the trigger', kind: 'TODO' as FlowTodoItemRead['kind'],
  sortOrder: 1000, completedAt: null, completedByUserId: null, completedByName: null,
  createdByUserId: 'u1', createdByName: 'Bryce',
  createdAt: '2026-07-16T10:00:00.000Z', updatedAt: '2026-07-16T10:00:00.000Z',
};

describe('EditorPane', () => {
  it('saves edited text and kind via the Save button', () => {
    const onSave = vi.fn();
    renderWithProviders(<EditorPane item={item} canEdit onSave={onSave} onDelete={vi.fn()} onAssist={vi.fn()} assistEnabled onClose={vi.fn()} />);
    fireEvent.change(screen.getByTestId('todos-editor-text'), { target: { value: 'wire the SFDC trigger' } });
    fireEvent.click(screen.getByTestId('todos-editor-kind-idea'));
    fireEvent.click(screen.getByTestId('todos-editor-save'));
    expect(onSave).toHaveBeenCalledWith({ text: 'wire the SFDC trigger', kind: 'IDEA' });
  });

  it('Enter in the text field saves', () => {
    const onSave = vi.fn();
    renderWithProviders(<EditorPane item={item} canEdit onSave={onSave} onDelete={vi.fn()} onAssist={vi.fn()} assistEnabled onClose={vi.fn()} />);
    fireEvent.change(screen.getByTestId('todos-editor-text'), { target: { value: 'edited' } });
    fireEvent.keyDown(screen.getByTestId('todos-editor-text'), { key: 'Enter' });
    expect(onSave).toHaveBeenCalledWith({ text: 'edited' });
  });

  it('shows attribution lines and completed metadata', () => {
    renderWithProviders(
      <EditorPane
        item={{ ...item, completedAt: '2026-07-16T12:00:00.000Z', completedByUserId: 'u2', completedByName: 'Jordan' }}
        canEdit onSave={vi.fn()} onDelete={vi.fn()} onAssist={vi.fn()} assistEnabled onClose={vi.fn()}
      />,
    );
    expect(screen.getByTestId('todos-editor-added-line').textContent).toContain('Bryce');
    expect(screen.getByTestId('todos-editor-completed-line').textContent).toContain('Jordan');
  });

  it('says "someone" for a person svc does not name (svc-937-01)', () => {
    const unnamed = { ...item, createdByName: '', completedAt: '2026-07-16T12:00:00.000Z', completedByUserId: 'u2' };
    renderWithProviders(<EditorPane item={unnamed} canEdit onSave={vi.fn()} onDelete={vi.fn()} onAssist={vi.fn()} assistEnabled onClose={vi.fn()} />);
    expect(screen.getByTestId('todos-editor-added-line')).toHaveTextContent(/^Added by someone · /);
    expect(screen.getByTestId('todos-editor-completed-line')).toHaveTextContent(/^Completed by someone · /);
    renderWithProviders(
      <TodoRow item={unnamed} canEdit selected={false} sortable={false} onSelect={vi.fn()} onToggle={vi.fn()} onDelete={vi.fn()} onAssist={vi.fn()} assistEnabled />,
    );
    expect(screen.getByTitle('Completed by someone')).toHaveTextContent('someone');
  });

  it('read-only: inputs disabled, no save/delete/assist', () => {
    renderWithProviders(<EditorPane item={item} canEdit={false} onSave={vi.fn()} onDelete={vi.fn()} onAssist={vi.fn()} assistEnabled={false} onClose={vi.fn()} />);
    expect(screen.getByTestId('todos-editor-text')).toBeDisabled();
    expect(screen.queryByTestId('todos-editor-save')).toBeNull();
    expect(screen.queryByTestId('todos-editor-delete')).toBeNull();
    expect(screen.queryByTestId('todos-editor-assist')).toBeNull();
  });

  // Closing the pane saves what was typed. What somebody else changed meanwhile was not typed here.
  describe('when somebody else changes the item while it is open (web-029-03)', () => {
    const pane = (over: Partial<FlowTodoItemRead>, onSave: () => void, canEdit = true) => (
      <EditorPane item={{ ...item, ...over }} canEdit={canEdit} onSave={onSave} onDelete={vi.fn()} onAssist={vi.fn()} assistEnabled onClose={vi.fn()} />
    );
    const type = (value: string) => fireEvent.change(screen.getByTestId('todos-editor-text'), { target: { value } });

    it('shows the change and does not undo it', () => {
      const onSave = vi.fn();
      const { rerender, unmount } = renderWithProviders(pane({}, onSave));
      rerender(pane({ text: 'theirs' }, onSave));
      expect(screen.getByTestId('todos-editor-text')).toHaveValue('theirs');
      unmount();
      expect(onSave).not.toHaveBeenCalled();
    });

    it('sends only the field that was changed here', () => {
      const onSave = vi.fn();
      const { rerender, unmount } = renderWithProviders(pane({}, onSave));
      fireEvent.click(screen.getByTestId('todos-editor-kind-idea'));
      rerender(pane({ text: 'theirs' }, onSave));
      unmount();
      expect(onSave.mock.calls).toEqual([[{ kind: 'IDEA' }]]);
    });

    it('does not send again what was saved before their change', () => {
      const onSave = vi.fn();
      const { rerender, unmount } = renderWithProviders(pane({}, onSave));
      type('mine');
      fireEvent.click(screen.getByTestId('todos-editor-save'));
      rerender(pane({ text: 'mine' }, onSave));
      rerender(pane({ text: 'theirs' }, onSave));
      unmount();
      expect(onSave.mock.calls).toEqual([[{ text: 'mine' }]]);
    });

    it('still saves on closing what was typed, unless the person may not edit any more', () => {
      const onSave = vi.fn();
      const first = renderWithProviders(pane({}, onSave));
      type('mine');
      first.unmount();
      expect(onSave.mock.calls).toEqual([[{ text: 'mine' }]]);

      const second = renderWithProviders(pane({}, onSave));
      type('mine');
      second.rerender(pane({}, onSave, false));
      second.unmount();
      expect(onSave).toHaveBeenCalledOnce();
    });
  });
});
