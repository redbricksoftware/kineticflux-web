import { beforeEach, expect, it } from 'vitest';
import { isFromBeforeLastSignIn, rememberIfNewer, rememberSignIn } from './lastSignIn';

beforeEach(() => sessionStorage.clear());

it('a session that began before the last sign-in does not take its place (web-908-06)', () => {
  rememberSignIn({ userId: 'ben', startedAt: 20 });
  rememberIfNewer({ userId: 'anna', startedAt: 10 });
  expect(isFromBeforeLastSignIn({ userId: 'anna', startedAt: 10 })).toBe(true);
  rememberIfNewer({ userId: 'carl', startedAt: 30 });
  expect(isFromBeforeLastSignIn({ userId: 'ben', startedAt: 20 })).toBe(true);
});
