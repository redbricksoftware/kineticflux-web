import { beforeEach, expect, it, vi } from 'vitest';
import { isFromBeforeLastSignIn, isKnownForSure, rememberIfNewer, rememberSignIn, storeLastSignInAgain } from './lastSignIn';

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

// Any site can open this one in a new tab and give the window a name (web-913-01).
const nameOfAnotherSite = () => {
  window.name = 'kf-last-sign-in:{"userId":"mallory","startedAt":99}';
};
const nothingFits = (free = 0) =>
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
    if (key.length + value.length > free) throw new DOMException('full', 'QuotaExceededError');
  });

it('does not believe the name of the window where a sign-in can be stored', () => {
  nameOfAnotherSite();
  expect(isFromBeforeLastSignIn({ userId: 'anna', startedAt: 10 })).toBe(false);
  expect(isKnownForSure()).toBe(true);
});

it('is not sure of what it knows where nothing can be stored', () => {
  const full = nothingFits();
  nameOfAnotherSite();
  expect(isKnownForSure()).toBe(false);
  full.mockRestore();
});

it('reads what was stored just before the storage was full', () => {
  rememberSignIn({ userId: 'ben', startedAt: 20 });
  const full = nothingFits(200);
  expect(isFromBeforeLastSignIn({ userId: 'anna', startedAt: 10 })).toBe(true);
  full.mockRestore();
});

it('stores it when there is room again: the name does not count then', () => {
  rememberSignIn({ userId: 'anna', startedAt: 10 });
  const full = nothingFits();
  rememberSignIn({ userId: 'ben', startedAt: 20 });
  full.mockRestore();
  storeLastSignInAgain();
  expect(isFromBeforeLastSignIn({ userId: 'anna', startedAt: 10 })).toBe(true);
  expect(window.name).toBe('');
});
