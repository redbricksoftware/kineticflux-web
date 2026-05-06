import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useComponentAssistStore } from '../componentAssistStore';

function reset() {
  useComponentAssistStore.setState({
    openVertexId: null,
    anchorPos: null,
    userPrompt: '',
    streaming: false,
    proposal: null,
    error: null,
    userEditedFields: new Set<string>(),
    abortController: null,
  });
}

describe('componentAssistStore', () => {
  beforeEach(reset);

  it('close() aborts the in-flight stream and clears the controller', () => {
    const controller = new AbortController();
    const abortSpy = vi.spyOn(controller, 'abort');
    useComponentAssistStore.setState({
      openVertexId: 'v-1',
      streaming: true,
      abortController: controller,
    });

    useComponentAssistStore.getState().close();

    expect(abortSpy).toHaveBeenCalledTimes(1);
    expect(useComponentAssistStore.getState().abortController).toBeNull();
    expect(useComponentAssistStore.getState().openVertexId).toBeNull();
    expect(useComponentAssistStore.getState().streaming).toBe(false);
  });

  it('open() aborts a prior stream and resets per-popover state', () => {
    const controller = new AbortController();
    const abortSpy = vi.spyOn(controller, 'abort');
    useComponentAssistStore.setState({
      openVertexId: 'v-1',
      streaming: true,
      abortController: controller,
      userEditedFields: new Set<string>(['method']),
      proposal: { callId: 'c', patch: {}, rationale: '' },
    });

    useComponentAssistStore.getState().open('v-2');

    expect(abortSpy).toHaveBeenCalledTimes(1);
    expect(useComponentAssistStore.getState().openVertexId).toBe('v-2');
    expect(useComponentAssistStore.getState().proposal).toBeNull();
    expect(useComponentAssistStore.getState().userEditedFields.size).toBe(0);
    expect(useComponentAssistStore.getState().abortController).toBeNull();
  });

  it('noteUserEdit allocates a new Set so subscribers re-render', () => {
    const before = useComponentAssistStore.getState().userEditedFields;
    useComponentAssistStore.getState().noteUserEdit('method');
    const after = useComponentAssistStore.getState().userEditedFields;
    expect(after).not.toBe(before);
    expect(after.has('method')).toBe(true);
  });

  it('open() with anchor stores computed DOM position', () => {
    useComponentAssistStore.getState().open('v-1', { x: 450, y: 120 });

    expect(useComponentAssistStore.getState().openVertexId).toBe('v-1');
    expect(useComponentAssistStore.getState().anchorPos).toEqual({ x: 450, y: 120 });
  });

  it('open() without anchor stores null anchorPos', () => {
    useComponentAssistStore.getState().open('v-2');

    expect(useComponentAssistStore.getState().anchorPos).toBeNull();
  });
});
