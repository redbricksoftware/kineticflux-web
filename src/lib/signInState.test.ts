import { expect, it } from 'vitest';
import { signInStateOf } from './signInState';

const now = Date.parse('2026-12-23T00:00:00Z');

it.each([
  ['nothing is known', undefined, undefined],
  ['nothing is known of the sign-in', { oauthAccountId: 'a' }, undefined],
  ['the vendor refused to renew it', { signInRefusedAt: '2026-12-22T00:00:00Z' }, 'over'],
  ['it ended', { signInEndsAt: '2026-12-22T00:00:00Z' }, 'over'],
  ['it ends in two weeks', { signInEndsAt: '2027-01-06T00:00:00Z' }, 'endsSoon'],
  ['it ends later', { signInEndsAt: '2027-01-07T00:00:00Z' }, undefined],
  ['the time is no time', { signInEndsAt: 'soon' }, undefined],
])('%s', (_what, metadata, kind) => {
  expect(signInStateOf(metadata, now)?.kind).toBe(kind);
});
