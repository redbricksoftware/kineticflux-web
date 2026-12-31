import '@testing-library/jest-dom/vitest';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { setupI18nForTests } from '@/i18n/testUtils';

setupI18nForTests();
import { cleanup } from '@testing-library/react';
import { dropAllAfterRefusal } from '@/lib/unsavedWork';
import { server } from '@/mocks/server';

// Node 25 ships an experimental native `localStorage` that conflicts with
// jsdom's. Even when jsdom puts a `window.localStorage` on the global, it
// isn't a real Storage instance (no get/set/remove methods) on this Node.
// Polyfill a Map-backed Storage so tests using localStorage work.
function createLocalStoragePolyfill(): Storage {
  const store = new Map<string, string>();
  return {
    get length() { return store.size; },
    clear: () => store.clear(),
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
    key: (i: number) => Array.from(store.keys())[i] ?? null,
  };
}

const localStoragePolyfill = createLocalStoragePolyfill();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  writable: true,
  value: localStoragePolyfill,
});
if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    writable: true,
    value: localStoragePolyfill,
  });
}

// jsdom does not ship ResizeObserver. Polyfill with a no-op implementation so
// components using ResizeObserver (e.g., ComponentNode handle anchoring) don't
// throw in tests. The observer fires measure() on construction via observe(),
// which is sufficient because jsdom layout measurements return 0 anyway.
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    constructor(_callback: ResizeObserverCallback) {}
    observe(_target: Element) {
      // No-op: jsdom has no layout engine, so measurements are always 0.
      // The component still renders without crashing.
    }
    unobserve(_target: Element) {}
    disconnect() {}
  };
}

// jsdom does not ship DOMMatrixReadOnly either. React Flow reads the zoom of the
// canvas from it in an animation frame, which on a slow machine comes after the
// test that drew the canvas, as an error that belongs to no test.
if (typeof window !== 'undefined' && typeof window.DOMMatrixReadOnly === 'undefined') {
  class DOMMatrixReadOnlyStub {
    readonly m22: number;
    constructor(transform?: string) {
      const scale = /scale\(([\d.]+)\)/.exec(transform ?? '')?.[1];
      this.m22 = scale === undefined ? 1 : Number(scale);
    }
  }
  Object.defineProperty(window, 'DOMMatrixReadOnly', { configurable: true, writable: true, value: DOMMatrixReadOnlyStub });
}

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  cleanup();
  // It looks at the page once a second while something is kept, also when the test's page is gone.
  dropAllAfterRefusal();
  server.resetHandlers();
  // web-36-F1: clear localStorage after every test so persisted UI state
  // (e.g. zustand persist stores like themeStore) cannot bleed between tests
  // and cause order-dependent flakiness.
  localStorage.clear();
});
afterAll(() => server.close());
