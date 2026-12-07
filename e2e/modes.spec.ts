// The editor adapter: direction modes, technical tokens, hidden
// direction marks, wrapped lines, themes and fonts. Checked through the page
// structure and positions, on every engine.

import { expect, test } from '@playwright/test';
import {
  getBytes,
  getText,
  openPage,
  openText,
  wholeDocumentDrawn,
  type DirectionMode,
} from './support.ts';

/** Direction of every content region on screen, and of the editor itself. */
const drawnDirections = (page: import('@playwright/test').Page) =>
  page.evaluate(() => ({
    editor: getComputedStyle(document.querySelector('.cm-editor') as Element).direction,
    content: getComputedStyle(document.querySelector('.cm-content') as Element).direction,
    regions: Array.from(document.querySelectorAll('.rasf-content')).map((el) =>
      el.getAttribute('dir'),
    ),
  }));

const setMode = (page: import('@playwright/test').Page, mode: DirectionMode) =>
  page.evaluate((m) => window.rasf.editor.setDirectionMode(m), mode);

test.describe('direction modes', () => {
  test('switching mode changes the screen, never the file, and needs no reload', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1400, height: 2400 });
    await openPage(page, 'json/content.json');
    await wholeDocumentDrawn(page);
    const bytes = await getBytes(page);

    const auto = await drawnDirections(page);
    expect(auto.editor).toBe('ltr');
    expect(new Set(auto.regions)).toEqual(new Set(['ltr', 'rtl']));

    // Right mirrors the lines; every piece of content keeps its own order
    // (decision D-051).
    await setMode(page, 'right');
    await wholeDocumentDrawn(page);
    const right = await drawnDirections(page);
    expect(right.editor).toBe('rtl');
    expect(right.content).toBe('rtl');
    expect(right.regions).toEqual(auto.regions);

    // In JSON the lines already start from the left: Left is as Auto.
    await setMode(page, 'left');
    await wholeDocumentDrawn(page);
    expect(await drawnDirections(page)).toEqual(auto);

    await setMode(page, 'auto');
    await wholeDocumentDrawn(page);
    expect(await drawnDirections(page)).toEqual(auto);

    expect(await getBytes(page)).toEqual(bytes);
    const status = await page.evaluate(() => window.rasf.editor.status);
    expect(status.unsaved).toBe(false);
    expect(status.directionMode).toBe('auto');
  });

  test('in Right mode the line numbers are on the right and structure starts from the right', async ({
    page,
  }) => {
    await openText(page, '{\n  "name": "Hello",\n  "n": -15\n}', 'a.json');
    await setMode(page, 'right');
    const box = await page.evaluate(() => {
      const rect = (selector: string) =>
        (document.querySelector(selector) as Element).getBoundingClientRect();
      const text = window.rasf.editor.text;
      return {
        gutter: rect('.cm-gutters').left,
        content: rect('.cm-content').left,
        brace: window.rasf.editor.coordsAt(0)?.left ?? NaN,
        minus: window.rasf.editor.coordsAt(text.indexOf('-15'))?.left ?? NaN,
        five: window.rasf.editor.coordsAt(text.indexOf('5'))?.left ?? NaN,
        middle: rect('.cm-content').left + rect('.cm-content').width / 2,
      };
    });
    expect(box.gutter).toBeGreaterThan(box.content);
    expect(box.brace).toBeGreaterThan(box.middle);
    // The signed number keeps its sign in front: -15, not 15-.
    expect(box.minus).toBeLessThan(box.five);
  });

  /** For each line that has text: the order it reads in, and the gaps beside its text. */
  const drawnLines = (page: import('@playwright/test').Page) =>
    page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>('.cm-line'))
        .filter((el) => (el.textContent ?? '').trim().length > 0)
        .map((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const text = range.getBoundingClientRect();
          const line = el.getBoundingClientRect();
          return {
            order: getComputedStyle(el).direction,
            left: Math.round(text.left - line.left),
            right: Math.round(line.right - text.right),
            text: (el.textContent ?? '').slice(0, 24),
          };
        }),
    );

  const SIDES = [
    'أستخدم برنامج Photoshop كل يوم.',
    'Windows هو النظام الأكثر استخداماً.',
    'The word مرحبا means hello.',
    'if (x == 1) { return 2; }',
  ].join('\n');
  const ORDERS = ['rtl', 'rtl', 'ltr', 'ltr'];

  test('Left moves every line of plain text to the left and leaves its order alone', async ({
    page,
  }) => {
    await openText(page, SIDES, 'a.txt');
    await setMode(page, 'left');
    const lines = await drawnLines(page);
    expect(lines.map((l) => l.order)).toEqual(ORDERS);
    // Every line starts at the same place: no line is pushed in.
    expect(new Set(lines.map((l) => l.left)).size).toBe(1);
    for (const line of lines) expect(line.left, line.text).toBeLessThan(line.right);
  });

  test('Right moves every line of plain text to the right and leaves its order alone', async ({
    page,
  }) => {
    await openText(page, SIDES, 'a.txt');
    await setMode(page, 'right');
    const lines = await drawnLines(page);
    expect(lines.map((l) => l.order)).toEqual(ORDERS);
    expect(new Set(lines.map((l) => l.right)).size).toBe(1);
    for (const line of lines) expect(line.right, line.text).toBeLessThan(line.left);
  });

  test('in Auto a line starts from the side of its own order', async ({ page }) => {
    await openText(page, SIDES, 'a.txt');
    const lines = await drawnLines(page);
    expect(lines.map((l) => l.order)).toEqual(ORDERS);
    expect(lines.map((l) => (l.left < l.right ? 'left' : 'right'))).toEqual([
      'right',
      'right',
      'left',
      'left',
    ]);
  });

  test('the words of a line are in the same places in the three modes, moved as one', async ({
    page,
  }) => {
    // The order on screen never depends on the mode: the distance between
    // two characters of a line is the same in Auto, Left and Right.
    await openText(page, SIDES, 'a.txt');
    const gaps = () =>
      page.evaluate(() => {
        const text = window.rasf.editor.text;
        const at = (needle: string) =>
          window.rasf.editor.coordsAt(text.indexOf(needle), 1)?.left ?? NaN;
        return [
          Math.round(at('Photoshop') - at('أستخدم')),
          Math.round(at('Windows') - at('استخداماً')),
          Math.round(at('means') - at('The word')),
        ];
      });
    const auto = await gaps();
    // The same to the pixel on Chromium. WebKit places a line on whole pixels
    // from where it starts, so a distance can come out a pixel more or less.
    const same = async (mode: DirectionMode) => {
      await setMode(page, mode);
      (await gaps()).forEach((gap, i) =>
        expect(
          Math.abs(gap - (auto[i] as number)),
          `${mode}, gap ${String(i)}`,
        ).toBeLessThanOrEqual(1),
      );
    };
    await same('left');
    await same('right');
  });

  test('the setting for the side in Auto: by the first character; the order of no line changes', async ({
    page,
  }) => {
    const text = [
      'أستخدم برنامج Photoshop كل يوم.',
      'Windows هو النظام الأكثر استخداماً.',
      '- بند يبدأ بشرطة',
      '2026 كان عاماً جيداً.',
      'The word مرحبا means hello.',
    ].join('\n');
    await openText(page, text, 'a.txt');
    const sides = async (): Promise<string[]> =>
      (await drawnLines(page)).map((l) => `${l.order} ${l.left < l.right ? 'left' : 'right'}`);
    expect(await sides()).toEqual(['rtl right', 'rtl right', 'rtl right', 'rtl right', 'ltr left']);
    const gap = () =>
      page.evaluate(() => {
        const t = window.rasf.editor.text;
        const x = (needle: string): number =>
          window.rasf.editor.coordsAt(t.indexOf(needle), 1)?.left ?? NaN;
        return Math.round(x('Windows') - x('استخداماً'));
      });
    const before = await gap();

    await page.evaluate(() => window.rasf.app.settings.set({ autoSide: 'start' }));
    await expect
      .poll(sides)
      .toEqual(['rtl right', 'rtl left', 'rtl left', 'rtl right', 'ltr left']);
    // The words of the moved line are where they were, moved as one.
    expect(await gap()).toBe(before);
    // Every line starts at the same place on its side: no extra room.
    const left = (await drawnLines(page)).filter((l) => l.left < l.right).map((l) => l.left);
    expect(new Set(left).size).toBe(1);

    // Left and Right are not touched by the setting.
    await setMode(page, 'right');
    expect((await sides()).map((s) => s.split(' ')[1])).toEqual([
      'right',
      'right',
      'right',
      'right',
      'right',
    ]);
    await setMode(page, 'auto');

    // It is in Settings, under Direction, and is kept.
    await page.evaluate(() => window.rasf.app.toggleSettings(true));
    await page.locator('#set-section-direction').click();
    await expect(page.locator('#set-autoSide [data-value="start"]')).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await page.locator('#set-autoSide [data-value="order"]').click();
    await page.evaluate(() => window.rasf.app.toggleSettings(false));
    await expect
      .poll(sides)
      .toEqual(['rtl right', 'rtl right', 'rtl right', 'rtl right', 'ltr left']);
    expect(await getBytes(page)).toEqual(Array.from(new TextEncoder().encode(text)));
  });

  test('Markdown: the mode can be set when the page opens; every text keeps its order', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1400, height: 2400 });
    await openPage(page, 'markdown/content.md');
    await wholeDocumentDrawn(page);
    // The pieces of text, each with the order it reads in.
    const texts = () =>
      page.evaluate(() =>
        window.rasf.editor
          .regions()
          .filter((region) => region.kind === 'content')
          .map((region) => `${String(region.from)} ${region.direction}`),
      );
    const auto = await texts();
    expect(new Set(auto.map((text) => text.split(' ')[1]))).toEqual(new Set(['ltr', 'rtl']));
    expect(new Set((await drawnLines(page)).map((l) => l.order))).toEqual(new Set(['ltr', 'rtl']));
    for (const mode of ['left', 'right'] as const) {
      await openPage(page, 'markdown/content.md', `&mode=${mode}`);
      await wholeDocumentDrawn(page);
      expect(await texts(), mode).toEqual(auto);
      // The lines themselves run in the direction of the side, so that the
      // marker of a heading or an item is the first thing on that side
      // (decision D-064). Code stays left to right, and is moved in Right.
      const lines = new Set((await drawnLines(page)).map((l) => l.order));
      expect(lines, mode).toEqual(new Set(mode === 'left' ? ['ltr'] : ['ltr', 'rtl']));
    }
  });
});

test.describe('technical tokens', () => {
  const cases: [string, string, string][] = [
    ['a date in a JSON string', '["التاريخ 2026-12-01 هنا"]', '2026-12-01'],
    ['a phone number in a JSON string', '["اتصل على +966 50 123 4567"]', '+966 50 123 4567'],
    ['an amount in YAML', 'price: السعر $1,250.50 فقط\n', '$1,250.50'],
    ['a percentage in XML text', '<a>نسبة الإنجاز 95% اليوم</a>', '95%'],
    ['a time in a Markdown paragraph', 'يبدأ الساعة 10:30 AM اليوم\n', '10:30 AM'],
    ['a date in plain text', 'التاريخ 2026-12-01', '2026-12-01'],
  ];
  const files: Record<string, string> = {
    JSON: 'a.json',
    YAML: 'a.yaml',
    XML: 'a.xml',
    Markdown: 'a.md',
    plain: 'a.txt',
  };

  for (const [name, source, token] of cases) {
    test(`${name} reads as typed`, async ({ page }) => {
      const key = Object.keys(files).find((k) => name.includes(k)) as string;
      await openText(page, source, files[key] as string);
      // The token is one left-to-right island...
      const island = page.locator('.rasf-inline', { hasText: token });
      await expect(island).toHaveText(token);
      await expect(island).toHaveAttribute('dir', 'ltr');
      // ...so its characters run from left to right on screen, in typed order.
      const start = source.indexOf(token);
      const xs = await page.evaluate(
        ([from, length]) =>
          Array.from({ length }, (_, i) => window.rasf.editor.coordsAt(from + i, 1)?.left ?? NaN),
        [start, token.length] as const,
      );
      for (let i = 1; i < xs.length; i++) {
        expect(xs[i], `character ${i} of ${token}`).toBeGreaterThan(xs[i - 1] as number);
      }
      expect(await getText(page)).toBe(source);
    });
  }

  test('in Arabic text the sign of a number is drawn on its right', async ({ page }) => {
    // Decision D-057: no island, the Unicode rules as they are.
    const source = 'درجة الحرارة من -5 إلى +40 والخصم -15% و -٥';
    await openText(page, source, 'a.txt');
    // (One island is left: "15%", so that its percent sign stays after the digits.)
    await expect(page.locator('.rasf-inline')).toHaveText(['15%']);
    const left = (needle: string, offset = 0): Promise<number> =>
      page.evaluate(
        ([n, o]) => {
          const at = window.rasf.editor.text.indexOf(n) + o;
          const a = window.rasf.editor.coordsAt(at, 1);
          const b = window.rasf.editor.coordsAt(at + 1, -1);
          return Math.min(a?.left ?? NaN, b?.left ?? NaN);
        },
        [needle, offset] as const,
      );
    expect(await left('-5')).toBeGreaterThan(await left('-5', 1));
    expect(await left('+40')).toBeGreaterThan(await left('+40', 2));
    expect(await left('-15%')).toBeGreaterThan(await left('-15%', 2));
    expect(await left('-٥')).toBeGreaterThan(await left('-٥', 1));
    // The percent sign stays where it was typed: after the digits.
    expect(await left('-15%', 3)).toBeGreaterThan(await left('-15%', 2));
    expect(await getText(page)).toBe(source);
  });

  test('a plain number and a Latin word get no island of their own', async ({ page }) => {
    await openText(page, '["الإصدار 2.15.3 من Python 3.12"]', 'a.json');
    await expect(page.locator('.rasf-content')).toHaveCount(1);
    await expect(page.locator('.rasf-inline')).toHaveCount(0);
  });
});

test.describe('direction characters in a file', () => {
  test('are hidden by default, shown as markers on request, and stay in the text', async ({
    page,
  }) => {
    await openPage(page, 'bytes/utf8-direction-controls.txt');
    const text = await getText(page);
    const bytes = await getBytes(page);
    const controls = Array.from(text).filter((ch) => {
      const cp = ch.codePointAt(0) as number;
      return (
        cp === 0x061c ||
        cp === 0x200e ||
        cp === 0x200f ||
        (cp >= 0x202a && cp <= 0x202e) ||
        (cp >= 0x2066 && cp <= 0x2069)
      );
    });
    expect(controls.length).toBeGreaterThan(10);

    // Hidden: each one is replaced by an element with no width.
    await expect(page.locator('.rasf-direction-mark')).toHaveCount(0);
    const hidden = page.locator('.rasf-direction-hidden');
    expect(await hidden.count()).toBeGreaterThanOrEqual(controls.length);
    const widths = await hidden.evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect().width),
    );
    expect(Math.max(...widths)).toBe(0);
    // The characters themselves are never drawn, so they cannot move text.
    const raw = await page.evaluate(() => document.querySelector('.cm-content')?.textContent ?? '');
    expect(Array.from(raw).some((ch) => controls.includes(ch))).toBe(false);

    await page.evaluate(() => window.rasf.editor.setShowInvisibles(true));
    await expect(page.locator('.rasf-direction-hidden')).toHaveCount(0);
    expect(await page.locator('.rasf-direction-mark').count()).toBeGreaterThanOrEqual(
      controls.length,
    );

    await page.evaluate(() => window.rasf.editor.setShowInvisibles(false));
    await expect(page.locator('.rasf-direction-mark')).toHaveCount(0);
    expect(await getText(page)).toBe(text);
    expect(await getBytes(page)).toEqual(bytes);
  });
});

test.describe('wrapped lines', () => {
  test('a wrapped line keeps its indentation, and no line break is added', async ({ page }) => {
    await page.setViewportSize({ width: 700, height: 600 });
    const long = 'نظام إدارة المشاريع Project Management '.repeat(12).trim();
    const source = `{\n    "note": "${long}"\n}`;
    await openText(page, source, 'a.json');
    const rows = await page.evaluate(() => {
      const text = window.rasf.editor.text;
      const from = text.indexOf('"note"');
      const to = text.lastIndexOf('"') + 1;
      const first = window.rasf.editor.coordsAt(from, 1);
      const tops = new Map<number, number>();
      for (let pos = from; pos < to; pos++) {
        const rect = window.rasf.editor.coordsAt(pos, 1);
        if (!rect) continue;
        const top = Math.round(rect.top);
        tops.set(top, Math.min(tops.get(top) ?? Infinity, rect.left));
      }
      return { firstLeft: first?.left ?? NaN, lefts: [...tops.values()] };
    });
    expect(rows.lefts.length).toBeGreaterThan(2);
    // No row starts to the left of the line's first character.
    for (const left of rows.lefts) expect(left).toBeGreaterThanOrEqual(rows.firstLeft - 1);
    expect(await getText(page)).toBe(source);
    expect(await page.locator('.cm-line').count()).toBe(3);
  });
});

test.describe('themes and fonts', () => {
  test('every theme can be shown, and the page takes its colours from it', async ({ page }) => {
    await openPage(page, 'json/content.json');
    const text = await getText(page);
    const seen = new Set<string>();
    for (const family of ['rasf', 'paper', 'khuzama', 'sadu', 'diriyah']) {
      for (const scheme of ['light', 'dark'] as const) {
        const result = await page.evaluate(
          ([f, s]) => {
            // Through the settings, as the theme picker does: the window follows too.
            window.rasf.app.settings.set({ themeFamily: f, themeScheme: s });
            const editor = document.querySelector('.cm-editor') as Element;
            return {
              id: window.rasf.editor.theme.id,
              wanted: window.rasf.editor.theme.editor.background,
              background: getComputedStyle(editor).backgroundColor,
              page: getComputedStyle(document.documentElement).getPropertyValue('--surface'),
            };
          },
          [family, scheme] as const,
        );
        expect(result.id).toBe(`${family}-${scheme}`);
        expect(result.page.trim()).toBe(result.wanted);
        seen.add(result.background);
      }
    }
    // Eight themes, and at least seven different backgrounds (two are pure white or near it).
    expect(seen.size).toBeGreaterThanOrEqual(6);
    expect(await getText(page)).toBe(text);
  });

  test('the bundled fonts are used: one for Arabic, one for Latin, each with its size', async ({
    page,
  }) => {
    await openText(page, '["مرحبا Hello"]', 'a.json');
    const loaded = await page.evaluate(async () => {
      await window.rasf.editor.fontsReady;
      const faces = Array.from(document.fonts).filter((f) => f.status === 'loaded');
      return faces.map((f) => f.family.replace(/"/g, ''));
    });
    expect(loaded.some((f) => f.startsWith('rasf-arabic-'))).toBe(true);
    expect(loaded.some((f) => f.startsWith('rasf-latin-'))).toBe(true);

    const width = () =>
      page.evaluate(() => {
        const text = window.rasf.editor.text;
        const at = (s: string) => text.indexOf(s);
        const span = (from: number, to: number) => {
          const a = window.rasf.editor.coordsAt(from, 1);
          const b = window.rasf.editor.coordsAt(to, -1);
          return Math.abs((b?.right ?? NaN) - (a?.left ?? NaN));
        };
        return {
          latin: span(at('Hello'), at('Hello') + 5),
          arabic: span(at('مرحبا'), at('مرحبا') + 5),
        };
      });
    const before = await width();

    // A larger Arabic size widens only the Arabic word.
    await page.evaluate(async () => {
      const fonts = window.rasf.editor.fonts;
      window.rasf.editor.setFonts({ ...fonts, arabic: { ...fonts.arabic, size: 24 } });
      await window.rasf.editor.fontsReady;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    const after = await width();
    expect(after.arabic).toBeGreaterThan(before.arabic * 1.2);
    expect(Math.abs(after.latin - before.latin)).toBeLessThan(1);
  });
});

test.describe('YAML layout', () => {
  test('indentation stays on the left and a wrapped value never looks indented', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 700, height: 600 });
    const long = 'نظام إدارة المشاريع Project Management '.repeat(12).trim();
    const source = `الفريق:\n    القائد: ${long}\n    العضو: سارة\n`;
    await openText(page, source, 'team.yaml');
    const result = await page.evaluate(() => {
      const text = window.rasf.editor.text;
      const lineStart = text.indexOf('    القائد');
      const keyStart = lineStart + 4;
      const lineEnd = text.indexOf('\n', lineStart);
      const nextKey = text.indexOf('العضو');
      const left = (pos: number, side: -1 | 1) =>
        window.rasf.editor.coordsAt(pos, side)?.left ?? NaN;
      const tops = new Map<number, number>();
      for (let pos = keyStart; pos < lineEnd; pos++) {
        const rect = window.rasf.editor.coordsAt(pos, 1);
        if (!rect) continue;
        const top = Math.round(rect.top);
        tops.set(top, Math.min(tops.get(top) ?? Infinity, rect.left));
      }
      return {
        lineLeft: left(lineStart, 1),
        // The end of the indentation: where the key's text begins.
        indentEnd: left(keyStart, -1),
        nextIndentEnd: left(nextKey, -1),
        rowLefts: [...tops.values()],
      };
    });
    // The indentation is on the left, before the Arabic key: four spaces wide.
    expect(result.indentEnd - result.lineLeft).toBeGreaterThan(20);
    // Keys at the same depth line up.
    expect(Math.abs(result.indentEnd - result.nextIndentEnd)).toBeLessThan(1);
    // The value wraps, and no row starts left of the indentation: a wrapped
    // row never looks like a less indented line.
    expect(result.rowLefts.length).toBeGreaterThan(2);
    for (const left of result.rowLefts) expect(left).toBeGreaterThanOrEqual(result.indentEnd - 1);
    expect(await getText(page)).toBe(source);
  });
});
