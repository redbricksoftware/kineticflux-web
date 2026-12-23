import { describe, expect, it } from 'vitest';

/**
 * The colours of the theme change with the mode, those of the palette do not. Light grey text of the dark
 * mode on `bg-zinc-50` had a contrast of 1.19: nobody could copy the token down (web-910-01, web-910-06).
 */
const sources = import.meta.glob<string>(['./**/*.tsx', '!./**/*.test.tsx'], { query: '?raw', import: 'default', eager: true });

/** The classes of the palette that need a partner for the dark mode. */
const LIGHT_ONLY = [
  { needs: /(?<![\w:-])bg-(?:zinc|red|yellow|amber|blue|green)-(?:50|100|200)(?![\w/])/, partner: /dark:bg-/ },
  { needs: /(?<![\w:-])text-(?:zinc|red|yellow|amber|blue|green)-(?:[5-9]00)(?!\w)/, partner: /dark:text-/ },
];

describe('the colours of the vault settings', () => {
  it.each(Object.entries(sources))('%s can be read in both modes', (_path, source) => {
    const classes = [...source.matchAll(/(["'`])((?:(?!\1)[^\n])*)\1/g)].map((m) => m[2]!);
    const wrong = classes.filter((c) => LIGHT_ONLY.some(({ needs, partner }) => needs.test(c) && !partner.test(c)));
    expect(wrong).toEqual([]);
  });
});
