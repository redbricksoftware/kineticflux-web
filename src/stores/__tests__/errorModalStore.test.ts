import { describe, it, expect, beforeEach } from 'vitest';
import { useErrorModalStore } from '../errorModalStore';
import type { ErrorConsoleEntry } from '../errorConsoleStore';

const sampleEntry: ErrorConsoleEntry = {
  id: 'canvas.save',
  boundary: 'save',
  summary: 'Save failed',
  error: new Error('boom'),
  at: Date.now(),
  count: 1,
};

describe('errorModalStore', () => {
  beforeEach(() => {
    useErrorModalStore.setState({ entry: null });
  });

  it('show() sets the entry', () => {
    useErrorModalStore.getState().show(sampleEntry);
    expect(useErrorModalStore.getState().entry).toBe(sampleEntry);
  });

  it('close() clears the entry', () => {
    useErrorModalStore.getState().show(sampleEntry);
    useErrorModalStore.getState().close();
    expect(useErrorModalStore.getState().entry).toBeNull();
  });

  it('show() replaces an existing entry', () => {
    useErrorModalStore.getState().show(sampleEntry);
    const second = { ...sampleEntry, id: 'canvas.load' };
    useErrorModalStore.getState().show(second);
    expect(useErrorModalStore.getState().entry?.id).toBe('canvas.load');
  });
});
