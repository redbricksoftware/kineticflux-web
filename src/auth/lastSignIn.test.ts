import { beforeEach, expect, it, vi } from 'vitest';
import { isFromBeforeLastSignIn, rememberIfNewer, rememberSignIn } from './lastSignIn';

beforeEach(() => {
  sessionStorage.clear();
  window.name = '';
});

it('a session that began before the last sign-in does not take its place (web-908-06)', () => {
  rememberSignIn({ userId: 'ben', startedAt: 20 });
  rememberIfNewer({ userId: 'anna', startedAt: 10 });
  expect(isFromBeforeLastSignIn({ userId: 'anna', startedAt: 10 })).toBe(true);
  rememberIfNewer({ userId: 'carl', startedAt: 30 });
  expect(isFromBeforeLastSignIn({ userId: 'ben', startedAt: 20 })).toBe(true);
});

it('knows the last sign-in also when this browser stores nothing, or no more (web-910-12)', () => {
  rememberSignIn({ userId: 'anna', startedAt: 10 });
  const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError');
  });
  rememberSignIn({ userId: 'ben', startedAt: 20 });
  expect(isFromBeforeLastSignIn({ userId: 'anna', startedAt: 10 })).toBe(true);
  const off = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new DOMException('off', 'SecurityError');
  });
  expect(isFromBeforeLastSignIn({ userId: 'anna', startedAt: 10 })).toBe(true);
  full.mockRestore();
  off.mockRestore();
  rememberSignIn({ userId: 'carl', startedAt: 30 });
  expect(isFromBeforeLastSignIn({ userId: 'ben', startedAt: 20 })).toBe(true);
});

it('knows it over the loading of the page too, without any storage (web-910-12)', async () => {
  const off = () => {
    throw new DOMException('off', 'SecurityError');
  };
  const spies = [vi.spyOn(Storage.prototype, 'setItem').mockImplementation(off), vi.spyOn(Storage.prototype, 'getItem').mockImplementation(off)];
  rememberSignIn({ userId: 'ben', startedAt: 20 });
  vi.resetModules(); // as a new document
  const anew = await import('./lastSignIn');
  expect(anew.isFromBeforeLastSignIn({ userId: 'anna', startedAt: 10 })).toBe(true);
  spies.forEach((spy) => spy.mockRestore());
});
