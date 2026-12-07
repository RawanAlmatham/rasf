// Themes and fonts are data and plain text: tested here with no browser.

import { describe, expect, it } from 'vitest';
import { DEFAULT_FONTS, fontStyle } from '../src/fonts.ts';
import {
  DEFAULT_THEME_CHOICE,
  contrastRatio,
  TOKEN_ROLES,
  resolveTheme,
  themeFamilies,
  themes,
  tokenColours,
  type EditorTheme,
} from '../src/themes.ts';

const COLOUR = /^(#[0-9a-f]{6}|rgba\(\d{1,3}, \d{1,3}, \d{1,3}, 0?\.\d+\))$/;

/** Contrast ratio of two #rrggbb colours (WCAG 2). */
function contrast(a: string, b: string): number {
  const luminance = (hex: string): number => {
    const channel = (i: number): number => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

describe('themes', () => {
  it('there are ten: five families, each light and dark', () => {
    expect(themes).toHaveLength(10);
    expect(themeFamilies).toEqual(['rasf', 'paper', 'khuzama', 'sadu', 'diriyah']);
    for (const family of themeFamilies) {
      for (const scheme of ['light', 'dark'] as const) {
        const theme = themes.find((t) => t.family === family && t.scheme === scheme);
        expect(theme?.id).toBe(`${family}-${scheme}`);
      }
    }
    expect(new Set(themes.map((t) => t.id)).size).toBe(10);
  });

  it('every colour of every theme is written the same way', () => {
    const colours = (theme: EditorTheme): string[] => [
      ...Object.values(theme.window).filter((value) => typeof value === 'string'),
      ...Object.values(theme.editor),
      ...Object.values(theme.syntax),
    ];
    for (const theme of themes) {
      for (const colour of colours(theme)) expect(colour, theme.id).toMatch(COLOUR);
    }
  });

  it.each(themes.map((t) => [t.id, t] as const))(
    '%s: every colour of the file can be read; no kind of token is dim',
    (_id, theme) => {
      const background = theme.editor.background;
      expect(contrast(theme.editor.text, background)).toBeGreaterThanOrEqual(7);
      // Keys, values, numbers, tags, attributes, comments, punctuation: 4.5 to 1 or more.
      for (const [role, colour] of Object.entries(theme.syntax)) {
        expect(contrast(colour, background), `${role} ${colour}`).toBeGreaterThanOrEqual(4.5);
      }
      // Line numbers are marks, not text: fainter, but visible.
      expect(contrast(theme.editor.faint, background)).toBeGreaterThanOrEqual(1.8);
    },
  );

  it.each(themes.map((t) => [t.id, t] as const))(
    '%s: the kinds of token can be told apart',
    (_id, theme) => {
      const s = theme.syntax;
      // Text values are in the text colour (as designed); the others differ from it.
      expect(s.string).toBe(theme.editor.text);
      for (const role of ['key', 'number', 'literal', 'tag', 'attribute'] as const) {
        expect(s[role], role).not.toBe(theme.editor.text);
      }
      expect(new Set([s.key, s.number, s.literal]).size).toBe(3);
      expect(s.tag).not.toBe(s.attribute);
    },
  );

  it('a family may have a band under the strip, written as a small picture', () => {
    for (const theme of themes) {
      const band = theme.window.band;
      expect(band !== undefined, theme.id).toBe(
        theme.family === 'sadu' || theme.family === 'diriyah',
      );
      if (!band) continue;
      expect(band.width).toBeGreaterThan(0);
      expect(band.height).toBeGreaterThan(0);
      expect(band.svg).toMatch(/^<(rect|path)/);
      // Shapes and colours only: nothing that could load or run.
      expect(band.svg).not.toMatch(/href|url\(|script|<image|<use|on\w+=/i);
    }
  });

  it('a family may have a texture on its frame, written as a small picture', () => {
    for (const theme of themes) {
      const texture = theme.window.texture;
      expect(texture !== undefined, theme.id).toBe(theme.family === 'diriyah');
      if (!texture) continue;
      expect(texture.width).toBeGreaterThan(0);
      expect(texture.height).toBeGreaterThan(0);
      // Strokes and grains only: nothing that could load or run.
      expect(texture.svg).toMatch(/^<(path|circle)/);
      expect(texture.svg).not.toMatch(/href|url\(|script|<image|<use|on\w+=/i);
      // Every mark is faint, so the words on the strip stay easy to read.
      const strengths = [...texture.svg.matchAll(/opacity="([\d.]+)"/g)].map((m) => Number(m[1]));
      expect(strengths.length).toBeGreaterThan(100);
      expect(Math.max(...strengths)).toBeLessThanOrEqual(0.36);
    }
    // The same picture every time: it is data, not chance.
    const [first, again] = [themes, themes].map(
      (list) => list.find((t) => t.id === 'diriyah-light')?.window.texture?.svg,
    );
    expect(first).toBe(again);
    // The dark version has the same plaster, fainter.
    const strongest = (id: string): number =>
      Math.max(
        ...[
          ...(themes.find((t) => t.id === id)?.window.texture?.svg ?? '').matchAll(
            /opacity="([\d.]+)"/g,
          ),
        ].map((m) => Number(m[1])),
      );
    expect(strongest('diriyah-dark')).toBeLessThan(strongest('diriyah-light'));
  });

  it('the crowns of Diriyah are large enough to be seen: 18 px high', () => {
    for (const id of ['diriyah-light', 'diriyah-dark']) {
      expect(themes.find((t) => t.id === id)?.window.band).toMatchObject({ width: 36, height: 18 });
    }
  });

  it.each(themes.map((t) => [t.id, t] as const))(
    '%s: the interface can be read (WCAG AA)',
    (_id, theme) => {
      const { window, editor } = theme;
      // Text of the window: tabs, the status bar, tooltips.
      expect(contrast(window.text, window.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(window.muted, window.background)).toBeGreaterThanOrEqual(4.5);
      // Words and icons that are not the active one: quieter than the text, never faint.
      expect(contrast(window.soft, window.background)).toBeGreaterThanOrEqual(5.5);
      expect(contrast(window.soft, window.background)).toBeLessThanOrEqual(
        contrast(window.text, window.background),
      );
      // Text of pages and dialogs, which sit on the editor's background.
      expect(contrast(editor.text, editor.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(editor.muted, editor.background)).toBeGreaterThanOrEqual(4.5);
      // The label of an accent button, and of the chosen option.
      expect(contrast(editor.onAccent, editor.accent)).toBeGreaterThanOrEqual(4.5);
      // The accent as a shape: the caret, the focus ring, the line under the active tab.
      expect(contrast(editor.accent, editor.background)).toBeGreaterThanOrEqual(3);
      expect(contrast(window.accent, window.background)).toBeGreaterThanOrEqual(3);
    },
  );

  it.each(
    themeFamilies.flatMap((family) => [[family, 'light'] as const, [family, 'dark'] as const]),
  )(
    '%s %s with more contrast: line numbers can be read, the text is stronger still',
    (family, scheme) => {
      const theme = resolveTheme({ family, scheme, moreContrast: true }, 'light');
      expect(theme.id).toBe(`${family}-${scheme}-contrast`);
      const background = theme.editor.background;
      for (const [role, colour] of [
        ['muted', theme.editor.muted],
        ['line numbers', theme.editor.faint],
        ['accent', theme.editor.accent],
      ] as [string, string][]) {
        expect(contrast(colour, background), `${role} ${colour}`).toBeGreaterThanOrEqual(4.5);
      }
      for (const [role, colour] of Object.entries(theme.syntax)) {
        expect(contrast(colour, background), `${role} ${colour}`).toBeGreaterThanOrEqual(6.95);
      }
      expect(contrast(theme.editor.onAccent, theme.editor.accent)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(theme.window.accent, theme.window.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(theme.window.muted, theme.window.background)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it('more contrast changes no colour that already has enough, and nothing by default', () => {
    for (const theme of themes) {
      const strong = resolveTheme(
        { family: theme.family, scheme: theme.scheme, moreContrast: true },
        'light',
      );
      expect(resolveTheme({ family: theme.family, scheme: theme.scheme }, 'light')).toBe(theme);
      expect(strong.editor.text).toBe(theme.editor.text);
      expect(strong.editor.background).toBe(theme.editor.background);
      for (const role of Object.keys(theme.syntax) as (keyof EditorTheme['syntax'])[]) {
        if (contrast(theme.syntax[role], theme.editor.background) >= 7) {
          expect(strong.syntax[role]).toBe(theme.syntax[role]);
        }
      }
    }
  });

  it('the contrast helper agrees with the standard', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
    expect(contrastRatio('#ffffff', '#777777')).toBeCloseTo(4.48, 2);
  });

  it('the default is Rasf, following the system', () => {
    expect(DEFAULT_THEME_CHOICE).toEqual({ family: 'rasf', scheme: 'system' });
    expect(resolveTheme(DEFAULT_THEME_CHOICE, 'light').id).toBe('rasf-light');
    expect(resolveTheme(DEFAULT_THEME_CHOICE, 'dark').id).toBe('rasf-dark');
  });

  it('a fixed scheme ignores the system', () => {
    expect(resolveTheme({ family: 'sadu', scheme: 'dark' }, 'light').id).toBe('sadu-dark');
    expect(resolveTheme({ family: 'khuzama', scheme: 'light' }, 'dark').id).toBe('khuzama-light');
  });

  it('a family this version does not know gives the default', () => {
    const old = { family: 'horizon', scheme: 'dark' } as unknown as Parameters<
      typeof resolveTheme
    >[0];
    expect(resolveTheme(old, 'light').id).toBe('rasf-dark');
  });
});

describe("the user's own colours for kinds of token", () => {
  const own = {
    'rasf-light': { key: '#AA0000', string: '#0a7d4f' },
    'rasf-dark': { key: '#ffcc00' },
  };

  it('each theme keeps its own', () => {
    expect(tokenColours({ family: 'rasf', scheme: 'light', colours: own }, 'dark')).toEqual({
      key: '#aa0000',
      string: '#0a7d4f',
    });
    expect(tokenColours({ family: 'rasf', scheme: 'system', colours: own }, 'dark')).toEqual({
      key: '#ffcc00',
    });
    expect(tokenColours({ family: 'paper', scheme: 'light', colours: own }, 'light')).toEqual({});
    expect(tokenColours({ family: 'rasf', scheme: 'light' }, 'light')).toEqual({});
  });

  it('anything that is not a plain colour is left out', () => {
    const odd = {
      'rasf-light': {
        key: 'red',
        number: '#12',
        tag: 'url(x)',
        comment: '#123456',
        other: '#000000',
      },
    } as unknown as NonNullable<Parameters<typeof tokenColours>[0]['colours']>;
    expect(tokenColours({ family: 'rasf', scheme: 'light', colours: odd }, 'light')).toEqual({
      comment: '#123456',
    });
  });

  it('with more contrast, a colour that is hard to read is strengthened', () => {
    const pale = { 'rasf-light': { key: '#b8c8ff' } };
    const drawn = tokenColours(
      { family: 'rasf', scheme: 'light', moreContrast: true, colours: pale },
      'light',
    );
    const theme = resolveTheme({ family: 'rasf', scheme: 'light' }, 'light');
    expect(contrast(drawn.key ?? '#ffffff', theme.editor.background)).toBeGreaterThanOrEqual(6.95);
  });

  it('the kinds offered are colours every theme has', () => {
    for (const theme of themes)
      for (const role of TOKEN_ROLES) expect(theme.syntax[role]).toBeTruthy();
  });
});

describe('fonts', () => {
  it('the defaults are the fonts of the design guide', () => {
    expect(DEFAULT_FONTS.arabic).toEqual({ family: 'IBM Plex Sans Arabic', size: 16 });
    expect(DEFAULT_FONTS.latin).toEqual({ family: 'Geist Mono', size: 15 });
  });

  it('the Arabic font is first in the list, limited to Arabic, and scaled to its own size', () => {
    const style = fontStyle(DEFAULT_FONTS, '7');
    expect(style.size).toBe(15);
    expect(style.family.startsWith('"rasf-arabic-7", "Geist Mono", ')).toBe(true);
    expect(style.family.endsWith('monospace')).toBe(true);
    expect(style.css).toContain('font-family: "rasf-arabic-7"');
    expect(style.css).toContain('unicode-range: U+0600-06FF');
    expect(style.css).toContain('size-adjust: 106.7%');
    // Without font files, the system's own copy, then other Arabic fonts.
    expect(style.css).toContain('local("IBM Plex Sans Arabic"), local("Segoe UI")');
  });

  it('font files handed over by the app are declared one by one and listed for loading', () => {
    const style = fontStyle(
      {
        arabic: {
          family: 'A',
          size: 20,
          sources: [
            { src: 'url("a-400.woff2") format("woff2")', weight: 400 },
            { src: 'url("a-700.woff2") format("woff2")', weight: 700 },
          ],
        },
        latin: {
          family: 'L',
          size: 10,
          sources: [{ src: 'url("l-400-italic.woff2")', weight: 400, style: 'italic' }],
        },
      },
      'x',
    );
    expect(style.css.match(/@font-face/g)).toHaveLength(3);
    expect(style.css).toContain('src: url("a-700.woff2") format("woff2"); font-weight: 700');
    expect(style.css).toContain('size-adjust: 200%');
    expect(style.css).toContain('font-family: "rasf-latin-x"; src: url("l-400-italic.woff2")');
    expect(style.css).toContain('font-style: italic');
    expect(style.family.startsWith('"rasf-arabic-x", "rasf-latin-x", "L", ')).toBe(true);
    expect(style.faces).toEqual([
      { font: 'normal 400 16px "rasf-arabic-x"', text: 'ب' },
      { font: 'normal 700 16px "rasf-arabic-x"', text: 'ب' },
      { font: 'italic 400 16px "rasf-latin-x"', text: 'a' },
    ]);
  });

  it('a family name cannot break out of its quotes', () => {
    const style = fontStyle(
      { arabic: { family: 'A"; } body { x', size: 16 }, latin: { family: 'L\\"', size: 16 } },
      '1',
    );
    expect(style.css).toContain('local("A  body  x")');
    expect(style.family).toContain('"L"');
  });
});
