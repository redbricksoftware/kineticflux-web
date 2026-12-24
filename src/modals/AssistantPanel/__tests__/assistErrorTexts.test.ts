import { expect, it } from 'vitest';
import i18n from '@/i18n';
import en from '@/i18n/resources/en/assist.json';
import es from '@/i18n/resources/es/assist.json';
import fr from '@/i18n/resources/fr/assist.json';
import { humanizeAssistError } from '../humanizeAssistError';

/** The codes that svc sends for a turn that it did not carry out, or not to its end. */
const CODES = [
  'turn_in_progress',
  'turn_taken_over',
  'turn_stopped',
  'assist_access_ended',
  'trigger_secret_not_delivered',
  'BUDGET_EXCEEDED',
  'BUDGET_CHECK_UNAVAILABLE',
  'assist_stream_stalled',
  'flow_persist_failed',
  'stream_error',
  'flow_changed_meanwhile',
  'assist_disabled',
  'assist_org_not_configured',
  'assist_platform_not_configured',
];

it.each(CODES)('%s has a text in every language', (code) => {
  const texts = [en, es, fr].map((language) => (language as Record<string, string>)[`error.${code}`]);
  expect(new Set(texts).size).toBe(3);
  expect(texts).not.toContain(undefined);
});

it('a server without an assistant is a case for support, not for the settings of the organization', () => {
  const t = i18n.getFixedT('en', 'assist');
  expect(humanizeAssistError('assist_platform_not_configured', t)).toMatch(/support/);
  expect(humanizeAssistError('assist_platform_not_configured', t)).not.toMatch(/Settings/);
  expect(humanizeAssistError('BUDGET_EXCEEDED', t)).toMatch(/smaller model.*credits/);
});
