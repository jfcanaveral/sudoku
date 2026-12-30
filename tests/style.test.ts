import { describe, expect, it, vi } from 'vitest';

// Read from disk: Vitest replaces imported CSS with an empty string, also with ?raw.
const fs = await vi.importActual<{ readFileSync(path: URL, encoding: 'utf8'): string }>('node:fs');
const css = fs.readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');

const TOKEN = /--([a-z-]+):\s*light-dark\((#[0-9a-f]{6}),\s*(#[0-9a-f]{6})\);/gi;
const tokens = new Map([...css.matchAll(TOKEN)].map(([, name = '', light = '', dark = '']) => [name, { light, dark }]));

/** Contrast ratio by the WCAG 2.2 relative luminance formula. */
function contrast(a: string, b: string): number {
  const luminance = (hex: string): number => {
    const [r = 0, g = 0, b = 0] = [1, 3, 5].map((start) => {
      const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [dark = 0, light = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

// Every pair of colours that meet on the page: foreground, background, minimum contrast.
const PAIRS: readonly [string, string, number][] = [
  ['text', 'bg', 4.5],
  ['text', 'surface', 4.5],
  ['text', 'peer', 4.5],
  ['text', 'selected', 4.5],
  ['muted', 'bg', 4.5],
  ['muted', 'surface', 4.5],
  ['muted', 'peer', 4.5],
  ['accent', 'surface', 4.5],
  ['accent', 'peer', 4.5],
  ['accent', 'selected', 4.5],
  ['accent', 'error-bg', 3],
  ['accent', 'bg', 3],
  ['on-accent', 'accent', 4.5],
  ['on-accent', 'text', 4.5],
  ['error', 'error-bg', 4.5],
  ['line', 'surface', 3],
  ['line', 'bg', 3],
  ['line', 'peer', 3],
  ['line', 'selected', 3],
  ['line', 'error-bg', 3],
];

// The approved palette: light, dark.
const PALETTE = {
  bg: ['#F6F7FB', '#0F1117'],
  surface: ['#FFFFFF', '#191C26'],
  text: ['#171923', '#ECEEF6'],
  muted: ['#555B6E', '#A3A9BD'],
  line: ['#6B7186', '#8289A0'],
  accent: ['#4338CA', '#A5B4FC'],
  'on-accent': ['#FFFFFF', '#171923'],
  peer: ['#EEF0FB', '#232838'],
  selected: ['#C7D2FE', '#333A63'],
  error: ['#B42318', '#FFA198'],
  'error-bg': ['#FEE4E2', '#4A1F24'],
};

describe('colour tokens (AC27)', () => {
  it('have the specified values in both themes', () => {
    const actual = [...tokens].map(([name, { light, dark }]) => [name, [light.toUpperCase(), dark.toUpperCase()]]);
    expect(Object.fromEntries(actual)).toEqual(PALETTE);
  });

  it('computes contrast as WCAG does', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21);
    expect(contrast('#777777', '#FFFFFF')).toBeCloseTo(4.48, 2);
  });

  it.each(PAIRS)('%s on %s is at least %d:1 in both themes', (foreground, background, minimum) => {
    const [front, back] = [tokens.get(foreground), tokens.get(background)];
    if (!front || !back) throw new Error(`No token for ${foreground} or ${background}`);
    expect(contrast(front.light, back.light), 'light').toBeGreaterThanOrEqual(minimum);
    expect(contrast(front.dark, back.dark), 'dark').toBeGreaterThanOrEqual(minimum);
  });

  it('defines the 11 tokens once and uses no other colour', () => {
    expect([...css.matchAll(TOKEN)]).toHaveLength(11);
    expect(tokens.size).toBe(11);
    const rest = css.replace(TOKEN, '').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(rest).not.toMatch(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark)\(/i);
    expect(rest).not.toMatch(/:[^;{]*\b(?:white|black|gr[ae]y|red|green|blue|indigo|canvas)\b[^;{]*;/i);
  });
});

describe('font (AC26)', () => {
  it('bundles only the Latin Inter file', () => {
    expect(css).not.toContain('@import');
    expect([...css.matchAll(/url\(([^)]*)\)/g)].map((match) => match[1])).toEqual([
      "'@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'",
    ]);
  });
});
