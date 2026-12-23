import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(path.resolve(__dirname, '../index.css'), 'utf8');
const dark = css.slice(css.indexOf('html.dark {'), css.indexOf('html, body'));

/** Relative luminance, WCAG 2.2. */
function luminance(token: string): number {
  const hex = new RegExp(`${token}: #([0-9A-F]{6});`, 'i').exec(dark)?.[1];
  if (!hex) throw new Error(`${token} has no hex colour in dark mode`);
  const [r, g, b] = [0, 2, 4].map((at) => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe('dark mode (web-022-02)', () => {
  // `text-primary` takes --text-color-primary before --color-primary, which is also the colour of buttons.
  it.each(['--color-bg', '--color-card-bg', '--color-muted'])('text-primary can be read on %s', (surface) => {
    const [light, deep] = [luminance('--text-color-primary'), luminance(surface)].sort((a, b) => b - a) as [number, number];
    expect((light + 0.05) / (deep + 0.05)).toBeGreaterThanOrEqual(4.5);
  });

  it('only a token of the theme makes the utility use it', () => {
    expect(css.slice(css.indexOf('@theme {'), css.indexOf('html.dark {'))).toContain('--text-color-primary: var(--color-primary);');
  });
});
