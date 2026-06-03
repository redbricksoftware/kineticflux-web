import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { setupI18nForTests } from '@/i18n/testUtils';
import { TransitionList } from './TransitionList';
import type { HealthTransitionDTO } from '@/api/platform/platformHealth.types';

setupI18nForTests();

type HealthStatus = 'up' | 'down' | 'unknown';

const makeTransition = (from: HealthStatus, to: 'up' | 'down'): HealthTransitionDTO => ({
  id: `tr-${from}-${to}`,
  entityId: 'svc-db',
  atTs: new Date().toISOString(),
  fromStatus: from,
  toStatus: to,
  errorSummary: null,
});

describe('TransitionList enum label localization (PATTERN-ENUMLABEL)', () => {
  it('renders localized from/to status labels instead of raw enum values', () => {
    render(<TransitionList transitions={[makeTransition('up', 'down')]} />);
    // Localized labels (en: health.status.up = "up", health.status.down = "down")
    expect(screen.getByText(/up.*→.*down/)).toBeInTheDocument();
  });

  it('renders empty state when no transitions', () => {
    render(<TransitionList transitions={[]} />);
    expect(screen.getByText('No transitions in the last 24h — all clear.')).toBeInTheDocument();
  });
});
