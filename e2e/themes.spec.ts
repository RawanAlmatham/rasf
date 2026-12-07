// The five theme families and the colours of tokens (decision
// D-045): every kind of token has its own clear colour, text values are in
// the text colour, a user's own colours belong to one theme, and the whole
// window follows the theme. Chromium only (decision D-028).

import { expect, test, type Page } from '@playwright/test';
import { getBytes, openPage, setText } from './support.ts';

const FAMILIES = ['rasf', 'paper', 'khuzama', 'sadu', 'diriyah'];

const JSON_SAMPLE = '{\n  "name": "أحمد",\n  "n": 12,\n  "ok": true,\n  "x": null\n}\n';
const XML_SAMPLE = '<!-- ملاحظة -->\n<items lang="ar">\n  <name>قهوة</name>\n</items>\n';

const setTheme = (page: Page, family: string, scheme: string) =>
  page.evaluate(([f, s]) => window.rasf.app.settings.set({ themeFamily: f, themeScheme: s }), [
    family,
    scheme,
  ] as const);

/** The colour each kind of token is drawn in, as `rgb(...)`, and the plain text colour. */
const drawn = (page: Page, selectors: Record<string, string>) =>
  page.evaluate((list) => {
    const out: Record<string, string> = {};
    for (const [name, selector] of Object.entries(list)) {
      const element = document.querySelector(`.cm-content ${selector}`);
      out[name] = element ? getComputedStyle(element).color : 'missing';
    }
    out['text'] = getComputedStyle(document.querySelector('.cm-content') as Element).color;
    out['background'] = getComputedStyle(
      document.querySelector('.cm-editor') as Element,
    ).backgroundColor;
    return out;
  }, selectors);

/** WCAG contrast of two `rgb(...)` colours. */
function contrast(a: string, b: string): number {
  const luminance = (colour: string): number => {
    const [r, g, bl] = (colour.match(/[\d.]+/g) ?? []).slice(0, 3).map((part) => {
      const v = Number(part) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

test('the default is Rasf, in its code font', async ({ page }) => {
  await openPage(page, 'json/content.json');
  expect(await page.evaluate(() => window.rasf.editor.theme.id)).toBe('rasf-light');
  await expect(page.locator('html')).toHaveAttribute('data-family', 'rasf');
  expect(await page.evaluate(() => window.rasf.editor.fonts.latin.family)).toBe('Geist Mono');
});

test('in every theme, each kind of token has its own colour and none is dim', async ({ page }) => {
  await openPage(page);
  for (const family of FAMILIES) {
    for (const scheme of ['light', 'dark']) {
      await setTheme(page, family, scheme);
      await setText(page, JSON_SAMPLE, 'a.json');
      const json = await drawn(page, {
        key: '.jt-key',
        value: '.rasf-content .jt-string',
        number: '.jt-number',
        literal: '.jt-literal',
        punctuation: '.jt-punct',
      });
      const where = `${family} ${scheme}`;
      // Text values are in the plain text colour; keys, numbers and the words differ from it and from each other.
      expect(json['value'], where).toBe(json['text']);
      expect(
        new Set([json['key'], json['number'], json['literal'], json['text']]).size,
        where,
      ).toBe(4);
      for (const kind of ['key', 'value', 'number', 'literal', 'punctuation']) {
        expect(
          contrast(json[kind] ?? '', json['background'] ?? ''),
          `${where} ${kind}`,
        ).toBeGreaterThanOrEqual(4.5);
      }

      await setText(page, XML_SAMPLE, 'a.xml');
      const xml = await drawn(page, {
        tag: '.jt-tag',
        attribute: '.jt-attr',
        comment: '.jt-comment',
        punctuation: '.jt-punct',
      });
      expect(xml['tag'], where).not.toBe(xml['attribute']);
      expect(xml['tag'], where).not.toBe(xml['text']);
      for (const kind of ['tag', 'attribute', 'comment', 'punctuation']) {
        expect(
          contrast(xml[kind] ?? '', xml['background'] ?? ''),
          `${where} ${kind}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  }
});

test("a user's own colour belongs to one theme, and never changes the file", async ({ page }) => {
  await openPage(page);
  await setTheme(page, 'rasf', 'light');
  await setText(page, JSON_SAMPLE, 'a.json');
  const before = await getBytes(page);
  const designed = (await drawn(page, { key: '.jt-key', value: '.rasf-content .jt-string' }))[
    'key'
  ];

  await page.evaluate(() =>
    window.rasf.app.settings.set({
      tokenColours: { 'rasf-light': { key: '#aa0000', string: '#0a7d4f' } },
    } as never),
  );
  let now = await drawn(page, { key: '.jt-key', value: '.rasf-content .jt-string' });
  expect(now['key']).toBe('rgb(170, 0, 0)');
  expect(now['value']).toBe('rgb(10, 125, 79)');

  // The dark version of the same family keeps its own colours.
  await setTheme(page, 'rasf', 'dark');
  now = await drawn(page, { key: '.jt-key', value: '.rasf-content .jt-string' });
  expect(now['key']).not.toBe('rgb(170, 0, 0)');
  expect(now['value']).toBe(now['text']);

  // Back on the light one they are there again; taking them away gives the theme's colours.
  await setTheme(page, 'rasf', 'light');
  expect((await drawn(page, { key: '.jt-key' }))['key']).toBe('rgb(170, 0, 0)');
  await page.evaluate(() => window.rasf.app.settings.set({ tokenColours: {} } as never));
  expect((await drawn(page, { key: '.jt-key' }))['key']).toBe(designed);
  expect(await getBytes(page)).toEqual(before);
  expect(await page.evaluate(() => window.rasf.editor.status.unsaved)).toBe(false);
});

test('the whole window follows the theme', async ({ page }) => {
  await openPage(page, 'json/content.json');
  const parts = () =>
    page.evaluate(() => {
      const colour = (selector: string, property: 'backgroundColor' | 'color'): string => {
        let element = document.querySelector(selector);
        if (!element) return 'missing';
        if (property === 'color') return getComputedStyle(element).color;
        // What is seen behind a part: its own background, or that of what holds it.
        for (; element; element = element.parentElement) {
          const background = getComputedStyle(element).backgroundColor;
          if (background !== 'rgba(0, 0, 0, 0)') return background;
        }
        return 'missing';
      };
      return {
        strip: colour('#strip', 'backgroundColor'),
        status: colour('#status', 'backgroundColor'),
        file: colour('.cm-editor', 'backgroundColor'),
        tab: colour('#tabs .tab.active', 'color'),
        menu: colour('#overlay .menu', 'backgroundColor'),
        menuText: colour('#overlay .menu', 'color'),
        find: colour('#findbar', 'backgroundColor'),
      };
    });
  const seen = new Set<string>();
  for (const family of FAMILIES) {
    for (const scheme of ['light', 'dark']) {
      await setTheme(page, family, scheme);
      await page.keyboard.press('Control+f');
      await page.locator('#more').click();
      await expect(page.locator('#overlay .menu')).toBeVisible();
      const now = await parts();
      const theme = await page.evaluate(() => {
        const probe = document.createElement('span');
        const asRgb = (value: string): string => {
          probe.style.color = value;
          document.body.append(probe);
          const out = getComputedStyle(probe).color;
          probe.remove();
          return out;
        };
        const t = window.rasf.editor.theme as unknown as {
          window: { background: string; text: string };
          editor: { background: string; text: string };
        };
        return {
          window: asRgb(t.window.background),
          windowText: asRgb(t.window.text),
          editor: asRgb(t.editor.background),
          text: asRgb(t.editor.text),
        };
      });
      const where = `${family} ${scheme}`;
      expect(now.strip, where).toBe(theme.window);
      expect(now.status, where).toBe(theme.window);
      expect(now.tab, where).toBe(theme.windowText);
      expect(now.file, where).toBe(theme.editor);
      expect(now.menu, where).toBe(theme.editor);
      expect(now.menuText, where).toBe(theme.text);
      seen.add(`${now.strip}|${now.file}`);
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
    }
  }
  // Ten themes, ten different windows.
  expect(seen.size).toBe(10);
});

test('Sadu has its woven band under the strip and Diriyah its white crowns; the others have none', async ({
  page,
}) => {
  await openPage(page, 'json/content.json');
  const band = page.locator('.band');
  for (const family of FAMILIES) {
    await setTheme(page, family, 'light');
    if (family === 'sadu' || family === 'diriyah') {
      await expect(band).toBeVisible();
      const strip = await page.locator('#strip').boundingBox();
      const box = await band.boundingBox();
      if (!strip || !box) throw new Error('not drawn');
      expect(box.y).toBeGreaterThanOrEqual(strip.y + strip.height - 1);
      expect(box.width).toBe(strip.width);
      expect(await band.evaluate((el) => getComputedStyle(el).backgroundImage)).toContain(
        'data:image/svg+xml',
      );
    } else {
      await expect(band).toBeHidden();
    }
  }
});

test('Diriyah has the texture of mud plaster on its frame, and never on the file', async ({
  page,
}) => {
  await openPage(page, 'json/content.json');
  const picture = (selector: string): Promise<string> =>
    page.locator(selector).evaluate((el) => getComputedStyle(el).backgroundImage);
  for (const family of FAMILIES) {
    for (const scheme of ['light', 'dark']) {
      await setTheme(page, family, scheme);
      if (family === 'diriyah') {
        expect(await picture('#app'), scheme).toContain('data:image/svg+xml');
        // The crowns are twice the size they began with.
        const band = await page.locator('.band').boundingBox();
        expect(band?.height).toBe(18 + 5);
      } else {
        expect(await picture('#app'), `${family} ${scheme}`).toBe('none');
      }
      // The strip, the tabs and the status bar let the frame show; the file has its own ground.
      for (const part of ['#strip', '#tabrow', '#status', '.band']) {
        expect(
          await page.locator(part).evaluate((el) => getComputedStyle(el).backgroundColor),
          part,
        ).toBe('rgba(0, 0, 0, 0)');
      }
      expect(await picture('.cm-editor')).toBe('none');
      expect(
        await page.locator('.cm-editor').evaluate((el) => getComputedStyle(el).backgroundColor),
      ).not.toBe('rgba(0, 0, 0, 0)');
    }
  }
});

test('the icon: the arrows alone on dark frames, on their own ground on light ones', async ({
  page,
}) => {
  await openPage(page, 'json/content.json');
  const shown = page.locator('.brand img.appicon:visible');
  const which = async (): Promise<string> =>
    (await shown.getAttribute('class'))?.includes('appicon-ground') ? 'ground' : 'symbol';
  // One of the two drawings is shown, never both; large enough to be seen clearly.
  await expect(shown).toHaveCount(1);
  const box = await shown.boundingBox();
  expect(box?.width).toBe(30);
  expect(box?.height).toBe(30);
  expect(
    await shown.evaluate((image) => {
      const picture = image as HTMLImageElement;
      return picture.complete && picture.naturalWidth > 0 && picture.alt === '';
    }),
  ).toBe(true);

  const seen: Record<string, string> = {};
  for (const family of FAMILIES) {
    for (const scheme of ['light', 'dark']) {
      await setTheme(page, family, scheme);
      await expect(shown).toHaveCount(1);
      seen[`${family}-${scheme}`] = await which();
    }
  }
  // The three light frames give the icon its own dark ground; every dark frame is its ground.
  expect(seen).toEqual({
    'rasf-light': 'symbol',
    'rasf-dark': 'symbol',
    'paper-light': 'ground',
    'paper-dark': 'symbol',
    'khuzama-light': 'ground',
    'khuzama-dark': 'symbol',
    'sadu-light': 'symbol',
    'sadu-dark': 'symbol',
    'diriyah-light': 'ground',
    'diriyah-dark': 'symbol',
  });

  // The browser tab has the icon on its ground.
  const tab = await page.locator('link[rel="icon"]').getAttribute('href');
  expect(tab).toMatch(/icon.*.png$/);
  expect((await page.request.get(new URL(tab ?? '', page.url()).href)).ok()).toBe(true);

  // The empty window shows it as the app's sign, on its ground, in every theme.
  await page.keyboard.press('Control+KeyW');
  await expect(page.locator('#empty .empty-icon img.appicon-ground')).toBeVisible();
  await expect(page.locator('#empty .empty-icon img.appicon')).toHaveCount(1);
});
