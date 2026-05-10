import type { Page } from '@playwright/test';

export interface PageDiagnostics {
  consoleErrors: string[];
  networkErrors: string[];
}

/**
 * Attach console-error and 5xx-response listeners to `page`.
 * Call `expect(diag.consoleErrors).toHaveLength(0)` and
 * `expect(diag.networkErrors).toHaveLength(0)` at the end of each test.
 *
 * Mirrors the pattern in 00-smoke.spec.ts so every spec stays consistent.
 */
export function attachDiagnostics(page: Page): PageDiagnostics {
  const diag: PageDiagnostics = { consoleErrors: [], networkErrors: [] };

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      diag.consoleErrors.push(msg.text());
    }
  });

  page.on('response', (resp) => {
    if (resp.status() >= 500) {
      diag.networkErrors.push(`${resp.status()} ${resp.url()}`);
    }
  });

  return diag;
}
