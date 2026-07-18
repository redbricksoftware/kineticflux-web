import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { FlowTodoItemRead } from '@/api/flow-todos';
import { useAssistantStore } from '@/stores/assistantStore';
import { useAssistHandoff } from '../useAssistHandoff';

const mockAvailability = vi.fn();
vi.mock('@/hooks/useAssistAvailability', () => ({
  useAssistAvailability: () => mockAvailability(),
}));

const item: FlowTodoItemRead = {
  flowTodoItemId: 'i1', flowId: 'f1', text: 'wire the trigger', kind: 'TODO' as FlowTodoItemRead['kind'],
  sortOrder: 1000, completedAt: null, completedByUserId: null, completedByName: null,
  createdByUserId: 'u1', createdByName: 'Bryce',
  createdAt: '2026-07-16T10:00:00.000Z', updatedAt: '2026-07-16T10:00:00.000Z',
};

describe('useAssistHandoff', () => {
  beforeEach(() => {
    useAssistantStore.setState({ layoutMode: 'closed', composerDraft: '', composerAutoSend: false });
    mockAvailability.mockReturnValue({ available: true, reason: null });
  });

  it('closes the modal, opens the panel, prefills the draft, and never auto-sends', () => {
    const onClose = vi.fn();
    const { result } = renderHook(() => useAssistHandoff('o1', true, onClose));
    expect(result.current.assistEnabled).toBe(true);
    act(() => result.current.sendToAssist(item));
    expect(onClose).toHaveBeenCalled();
    const s = useAssistantStore.getState();
    expect(s.layoutMode).toBe('panel');
    expect(s.composerDraft).toContain('wire the trigger');
    expect(s.composerAutoSend).toBe(false);
  });

  it('is disabled without FLOW_EDIT or without Assist availability', () => {
    mockAvailability.mockReturnValue({ available: false, reason: 'disabled' });
    const { result: r1 } = renderHook(() => useAssistHandoff('o1', true, vi.fn()));
    expect(r1.current.assistEnabled).toBe(false);

    mockAvailability.mockReturnValue({ available: true, reason: null });
    const { result: r2 } = renderHook(() => useAssistHandoff('o1', false, vi.fn()));
    expect(r2.current.assistEnabled).toBe(false);
  });
});
