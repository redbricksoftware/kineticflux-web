import { describe, it, expect } from 'vitest';
import { deriveDriftSeverity } from './deriveDriftSeverity';

describe('deriveDriftSeverity', () => {
  it('breaking wins, count = publishedCount', () => {
    expect(deriveDriftSeverity({ draftCount: 2, publishedCount: 1, publishedBreaking: true })).toEqual({ severity: 'breaking', count: 1 });
  });
  it('updates when draft has drift and not breaking, count = draftCount', () => {
    expect(deriveDriftSeverity({ draftCount: 2, publishedCount: 0, publishedBreaking: false })).toEqual({ severity: 'updates', count: 2 });
  });
  it('publish-pending when draft clean but published behind (non-breaking)', () => {
    expect(deriveDriftSeverity({ draftCount: 0, publishedCount: 1, publishedBreaking: false })).toEqual({ severity: 'publish-pending', count: 1 });
  });
  it('none when fully clean', () => {
    expect(deriveDriftSeverity({ draftCount: 0, publishedCount: 0, publishedBreaking: false })).toEqual({ severity: 'none', count: 0 });
  });
});
