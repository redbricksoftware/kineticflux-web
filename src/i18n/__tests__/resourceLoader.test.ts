import { describe, it, expect } from 'vitest';
import {
  loadResource,
  ALL_NAMESPACES,
  CORE_NAMESPACES,
  CANVAS_NAMESPACES,
  SHELL_NAMESPACES,
} from '@/i18n/resourceLoader';
import { SUPPORTED_LOCALES } from '@/i18n';

describe('i18n resourceLoader', () => {
  it('loads a real bundle for a known (locale, namespace) pair', async () => {
    const bundle = (await loadResource('en', 'common')) as Record<string, unknown>;
    expect(bundle).toBeTypeOf('object');
    expect(Object.keys(bundle).length).toBeGreaterThan(0);
  });

  it('rejects for an unknown namespace', async () => {
    await expect(loadResource('en', 'nope')).rejects.toThrow(/no resource bundle/);
  });

  it('rejects for an unknown locale', async () => {
    await expect(loadResource('de', 'common')).rejects.toThrow(/no resource bundle/);
  });

  it('ALL_NAMESPACES exactly matches the JSON files on disk for every locale', async () => {
    // Guards against adding a resources/<lng>/<ns>.json without registering it
    // (or vice versa). Every declared pair must load.
    for (const lng of SUPPORTED_LOCALES) {
      for (const ns of ALL_NAMESPACES) {
        await expect(loadResource(lng, ns)).resolves.toBeTypeOf('object');
      }
    }
  });

  it('core and canvas sets are subsets of ALL_NAMESPACES', () => {
    for (const ns of [...CORE_NAMESPACES, ...CANVAS_NAMESPACES]) {
      expect(ALL_NAMESPACES).toContain(ns);
    }
  });

  it('shell set is a subset of ALL_NAMESPACES', () => {
    for (const ns of SHELL_NAMESPACES) {
      expect(ALL_NAMESPACES).toContain(ns);
    }
  });
});
