import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { setupI18nForTests } from '@/i18n/testUtils';
import { EntityGrid } from './EntityGrid';
import type { HealthEntitySnapshotDTO } from '@/api/platform/platformHealth.types';

setupI18nForTests();

/**
 * web-33-F1: Inject SENTINEL platform translations for health.status so that
 * the test can detect a missing t() call.  The EN locale has:
 *   health.status.up    = "up"
 *   health.status.down  = "down"
 *   health.status.unknown = "unknown"
 *
 * These are byte-identical to the raw enum values, so asserting on "up" would
 * pass even if the component used `e.status` directly (bypassing t()).  The
 * sentinel values differ from the enum keys, making the test fail-fast if the
 * t() path is removed.
 */
beforeAll(() => {
  // Override only the health.status subtree; leave the rest of the 'platform'
  // namespace intact so other keys render normally.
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
    /* deep = */ true,
    /* overwrite = */ true,
  );
});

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

describe('EntityGrid status dot aria-label (PATTERN-ENUMLABEL, web-33-F1)', () => {
  it('uses the localized label for "up" — aria-label matches the sentinel, not the raw enum key', () => {
    render(<EntityGrid entities={[makeEntity('up')]} />);
    // The sentinel differs from the raw enum value 'up' so this assertion can only
    // pass if t(`health.status.up`) is called (i.e. the t() path is intact).
    expect(screen.getByLabelText('SENTINEL_UP')).toBeInTheDocument();
    // Raw enum value must NOT be used as the aria-label.
    expect(screen.queryByLabelText('up')).toBeNull();
  });

  it('uses the localized label for "down"', () => {
    render(<EntityGrid entities={[makeEntity('down')]} />);
    expect(screen.getByLabelText('SENTINEL_DOWN')).toBeInTheDocument();
    expect(screen.queryByLabelText('down')).toBeNull();
  });

  it('uses the localized label for "unknown"', () => {
    render(<EntityGrid entities={[makeEntity('unknown')]} />);
    expect(screen.getByLabelText('SENTINEL_UNKNOWN')).toBeInTheDocument();
    expect(screen.queryByLabelText('unknown')).toBeNull();
  });

  it('aria-label element is a <span> (not a button — status dot is purely decorative with label)', () => {
    render(<EntityGrid entities={[makeEntity('up')]} />);
    const dot = screen.getByLabelText('SENTINEL_UP');
    expect(dot.tagName.toLowerCase()).toBe('span');
  });
});
