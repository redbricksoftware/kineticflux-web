import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { setupI18nForTests } from '@/i18n/testUtils';
import { TransitionList } from './TransitionList';
import type { HealthTransitionDTO } from '@/api/platform/platformHealth.types';

setupI18nForTests();

/**
 * web-33-F2: Inject SENTINEL platform translations for health.status.
 * The EN values 'up'/'down'/'unknown' are identical to the raw enum keys so
 * a test that asserts on "up" → "down" would pass even without a t() call.
 * Sentinel values detect the t() path is actually exercised.
 */
beforeAll(() => {
  const platformResources = i18n.getResourceBundle('en', 'platform') as Record<string, unknown>;
  i18n.addResourceBundle(
    'en',
    'platform',
    {
      ...platformResources,
      health: {
        ...((platformResources.health as Record<string, unknown>) ?? {}),
        status: {
          up: 'SENTINEL_UP',
          down: 'SENTINEL_DOWN',
          unknown: 'SENTINEL_UNKNOWN',
        },
      },
    },
    true,
    true,
  );
});

type HealthStatus = 'up' | 'down' | 'unknown';

const makeTransition = (from: HealthStatus, to: 'up' | 'down'): HealthTransitionDTO => ({
  id: `tr-${from}-${to}`,
  entityId: 'svc-db',
  atTs: new Date().toISOString(),
  fromStatus: from,
  toStatus: to,
  errorSummary: null,
});

describe('TransitionList enum label localization (PATTERN-ENUMLABEL, web-33-F2)', () => {
  it('renders sentinel localized labels — NOT the raw enum keys (proves t() path is used)', () => {
    render(<TransitionList transitions={[makeTransition('up', 'down')]} />);
    // Sentinel labels must appear, not the raw 'up'/'down' enum values.
    expect(screen.getByText(/SENTINEL_UP.*→.*SENTINEL_DOWN/)).toBeInTheDocument();
    // Raw enum values must NOT appear in the status text.
    // Note: 'up' may appear in the entityId 'svc-db' or timestamps but NOT as the
    // standalone status label — verify by checking the rendered text fragment only.
    expect(screen.queryByText(/^up\s*→\s*down$/)).toBeNull();
  });

  it('fromStatus sentinel differs from raw enum key "up"', () => {
    render(<TransitionList transitions={[makeTransition('up', 'down')]} />);
    // If t() were removed and tr.fromStatus used directly, this would find 'up', not 'SENTINEL_UP'.
    const content = document.body.textContent ?? '';
    expect(content).toContain('SENTINEL_UP');
    expect(content).not.toMatch(/\bup\s*→/);
  });

  it('renders empty state when no transitions', () => {
    render(<TransitionList transitions={[]} />);
    expect(screen.getByText('No transitions in the last 24h — all clear.')).toBeInTheDocument();
  });
});
