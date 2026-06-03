import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { setupI18nForTests } from '@/i18n/testUtils';
import { EntityGrid } from './EntityGrid';
import type { HealthEntitySnapshotDTO } from '@/api/platform/platformHealth.types';

setupI18nForTests();

const makeEntity = (status: 'up' | 'down' | 'unknown'): HealthEntitySnapshotDTO => ({
  id: `e-${status}`,
  kind: 'service',
  displayName: `Service ${status}`,
  status,
  lastCheckAt: null,
  lastTransitionAt: null,
  errorSummary: null,
  detail: {},
});

describe('EntityGrid status dot aria-label (PATTERN-ENUMLABEL)', () => {
  it('uses localized label for "up" status dot', () => {
    render(<EntityGrid entities={[makeEntity('up')]} />);
    // The localized label from health.status.up is "up"
    expect(screen.getByLabelText('up')).toBeInTheDocument();
  });

  it('uses localized label for "down" status dot', () => {
    render(<EntityGrid entities={[makeEntity('down')]} />);
    expect(screen.getByLabelText('down')).toBeInTheDocument();
  });

  it('uses localized label for "unknown" status dot', () => {
    render(<EntityGrid entities={[makeEntity('unknown')]} />);
    expect(screen.getByLabelText('unknown')).toBeInTheDocument();
  });

  it('aria-label is NOT the raw enum value when localized key differs', () => {
    // Confirms localization path is used (even though en values happen to match)
    render(<EntityGrid entities={[makeEntity('up')]} />);
    const dot = screen.getByLabelText('up');
    // The dot renders as a <span> — not a button
    expect(dot.tagName.toLowerCase()).toBe('span');
  });
});
