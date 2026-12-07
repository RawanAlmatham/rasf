// The interface in English and Arabic (decision D-038): every
// text comes from the locale files, the Arabic interface is the same window
// mirrored, the file keeps its own direction, and the language follows the
// system until the user chooses.

import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { openPage, platformName, select } from './support.ts';

const shots = resolve(process.env['RASF_SCREENSHOT_DIR'] ?? 'test-results/screenshots');

async function shot(page: Page, browserName: string, name: string): Promise<void> {
  const dir = join(shots, platformName(browserName));
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: join(dir, `language-${name}.png`) });
}

async function openArabic(page: Page, fixture?: string): Promise<void> {
  await openPage(page, fixture);
  await page.evaluate(() => window.rasf.setLanguage('ar'));
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
}

const box = (page: Page, selector: string) =>
  page.locator(selector).evaluate((element) => {
    const r = element.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, width: r.width };
  });

/**
 * Every text of the interface now on screen that still has English words in
 * it. Names that are the same in every language are let through: files, keys,
 * encodings, formats, fonts.
 */
const englishLeft = (page: Page) =>
  page.evaluate(() => {
    const NAMES = [
      'JSON',
      'XML',
      'YAML',
      'Markdown',
      'UTF-8',
      'UTF-16 LE',
      'UTF-16 BE',
      'Windows-1256',
      'BOM',
      'CRLF',
      'LF',
      'CR',
      'English',
      'EN',
      'Tab',
      'IBM Plex Sans Arabic',
      'Noto Naskh Arabic',
      'Readex Pro',
      'Noto Kufi Arabic',
      'Vazirmatn',
      'Noto Sans Arabic',
      'IBM Plex Mono',
      'Geist Mono',
      'JetBrains Mono',
      'Red Hat Mono',
      // The licence, in About.
      'MIT',
      // Names of keys and of a program, in Help.
      'Shift',
      'Home',
      'End',
      'Word',
      // The three words of JSON, in the name of their colour.
      'true',
      'false',
      'null',
      // The sign of the "match case" switch in the find field: two Latin letters, on purpose.
      'Aa',
      // The short names of invisible characters, as specialists write them.
      ...['RLO', 'LRO', 'RLE', 'LRE', 'PDF', 'RLI', 'LRI', 'FSI', 'PDI', 'RLM', 'LRM', 'ALM'],
      ...['ZWNJ', 'ZWJ', 'ZWSP', 'WJ', 'NNBSP', 'NBSP', 'FIGSP', 'SHY'],
    ];
    const clean = (text: string): string => {
      let rest = text
        // A shortcut after a name: "فتح (Ctrl+O)".
        .replace(/\((?:Ctrl|Cmd|Shift|Alt|Esc|F\d)[^)]*\)/g, ' ')
        // A version number, a test version's label included: "1.0.0-beta.1" (D-076).
        .replace(/\b\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?/g, ' ')
        // File names and the paths of sample files.
        .replace(/[\p{L}\p{N}_./-]+\.(?:json|md|xml|ya?ml|txt)\b/gu, ' ');
      for (const name of NAMES) rest = rest.split(name).join(' ');
      return rest;
    };
    const found = new Set<string>();
    const check = (text: string | null | undefined): void => {
      if (text && /[A-Za-z]{2,}/.test(clean(text))) found.add(text.trim().slice(0, 80));
    };
    const visible = (element: Element): boolean => (element as HTMLElement).offsetParent !== null;
    // The examples of Settings are mixed text and code on purpose: the lines
    // that show a side, how a kind of token looks, a font in its own face.
    const skip = (element: Element): boolean =>
      element.closest(
        '.cm-editor, kbd, style, script, .example-line, .colour-sample, .font-card b, .preview-page',
      ) !== null;

    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (parent && visible(parent) && !skip(parent)) check(node.textContent);
    }
    for (const element of document.querySelectorAll('[aria-label], [title], [placeholder]')) {
      if (!visible(element) || skip(element)) continue;
      check(element.getAttribute('aria-label'));
      check(element.getAttribute('title'));
      check(element.getAttribute('placeholder'));
    }
    return [...found];
  });

test.describe('every text comes from the locale files', () => {
  test('nothing in the Arabic interface is left in English', async ({ page, browserName }) => {
    // The empty window.
    await openArabic(page);
    expect(await englishLeft(page)).toEqual([]);

    // A file with a warning, a hidden direction mark and a flag; the status bar; a typed letter.
    // The bytes are Windows-1256: a right-to-left mark (0xFE), then [1، 2] with an Arabic comma (0xA1).
    await page.evaluate(() => {
      const bytes = [0xfe, 0x5b, 0x31, 0xa1, 0x20, 0x32, 0x5d];
      window.rasf.editor.load(new Uint8Array(bytes), 'ملف.json');
      window.rasf.editor.focus();
    });
    await page.keyboard.type('a');
    await page.locator('#status-flags').click();
    await expect(page.locator('#notice')).toBeVisible();
    await expect(page.locator('#status-marks')).toBeVisible();
    expect(await englishLeft(page)).toEqual([]);
    await shot(page, browserName, 'arabic-window');

    // The small menu, the command box, the find row, a question.
    await page.locator('#more').click();
    expect(await englishLeft(page)).toEqual([]);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+Shift+KeyP');
    await expect(page.locator('#command-box')).toBeVisible();
    expect(await englishLeft(page)).toEqual([]);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+KeyF');
    await page.keyboard.type('zz');
    expect(await englishLeft(page)).toEqual([]);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+KeyW');
    await expect(page.getByRole('alertdialog')).toBeVisible();
    expect(await englishLeft(page)).toEqual([]);
    await shot(page, browserName, 'arabic-question');
    await page.keyboard.press('Escape');

    // Settings, section by section, and the list of shortcuts.
    for (const section of ['look', 'text', 'direction', 'editing', 'language', 'help', 'about']) {
      await page.evaluate(() => window.rasf.app.showPage('settings'));
      await page.locator(`#set-section-${section}`).click();
      expect(await englishLeft(page), section).toEqual([]);
    }
    await page.keyboard.press('F1');
    expect(await englishLeft(page)).toEqual([]);
  });

  test('a failure to read or write a file is said in the interface language', async ({ page }) => {
    await openArabic(page, 'json/content.json');
    const text = await page.evaluate(async () => {
      const app = window.rasf.app as unknown as { run(action: () => Promise<void>): void };
      class HostFileError extends Error {
        override name = 'HostFileError';
        reason = 'denied';
        file = { id: '1', name: 'ملف.json' };
      }
      app.run(() => Promise.reject(new HostFileError('EACCES: permission denied, open')));
      await new Promise((done) => setTimeout(done, 50));
      return document.getElementById('notice-text')?.textContent ?? '';
    });
    expect(text).toBe('تعذّرت قراءة «ملف.json» أو كتابته هنا: رُفض الإذن.');
  });

  test('the format of a file is named in the interface language', async ({ page }) => {
    await openArabic(page, 'extra/letters.txt');
    await expect(page.locator('#status-format')).toHaveText('نص عادي');
    await expect(page.getByRole('tab', { name: 'letters.txt (نص عادي)' })).toBeVisible();
    await page.evaluate(() => window.rasf.setLanguage('en'));
    await expect(page.locator('#status-format')).toHaveText('Plain text');
  });
});

test.describe('the Arabic interface is the same window, mirrored', () => {
  test('the strip, the status bar, the find row and the menu', async ({ page }) => {
    await openArabic(page, 'json/content.json');
    const width = page.viewportSize()?.width ?? 0;
    // Reading from the right: the icon, the tools, then the direction switch at the far end.
    const order = ['.brand', '#tools', '#direction'];
    const lefts = await Promise.all(
      order.map(async (selector) => (await box(page, selector)).left),
    );
    expect(lefts).toEqual([...lefts].sort((a, b) => b - a));
    expect((await box(page, '.brand')).right).toBeGreaterThan(width - 4);
    // The tabs are a row of their own under it, starting from the right.
    const tabs = await box(page, '#tabs');
    expect(tabs.top).toBeGreaterThan((await box(page, '#strip')).top + 30);
    expect(tabs.right).toBeGreaterThan(width - 4);
    expect((await box(page, '#new-tab')).right).toBeLessThanOrEqual(tabs.left + 1);
    // The close button of a tab is on its far side: the left.
    const tab = await box(page, '#tabs .tab');
    expect((await box(page, '#tabs .tab .tab-close')).left - tab.left).toBeLessThan(tab.width / 2);

    // The menu opens under its button, which is on the right now, towards the middle.
    await page.locator('#more').click();
    const menu = await box(page, '.menu');
    expect(Math.abs(menu.right - (await box(page, '#more')).right)).toBeLessThan(12);
    expect(
      await page
        .locator('.menu-item')
        .first()
        .evaluate((el) => getComputedStyle(el).direction),
    ).toBe('rtl');
    await page.keyboard.press('Escape');

    // The find row starts from the right.
    await page.keyboard.press('Control+KeyF');
    expect((await box(page, '#find-input')).left).toBeGreaterThan(
      (await box(page, '#find-close')).left,
    );
    await page.keyboard.press('Escape');

    // The status bar: the format first, at the right; the position last, at the left.
    expect((await box(page, '#status-format')).left).toBeGreaterThan(
      (await box(page, '#status-position')).left,
    );
  });

  test('Settings and a question', async ({ page, browserName }) => {
    await openArabic(page, 'json/content.json');
    await page.keyboard.press('Control+Comma');
    // The list of sections is on the leading side of the window: the right.
    expect((await box(page, '#set-section-look')).left).toBeGreaterThanOrEqual(
      (await box(page, '.settings-panes')).right - 1,
    );
    // The live example is at the far side: the left.
    expect((await box(page, '#set-live')).right).toBeLessThanOrEqual(
      (await box(page, '.settings-panes')).left + 1,
    );
    // A switch is at the far end of its row: the left.
    const row = await box(page, '.setting:has(#set-moreContrast)');
    expect((await box(page, '#set-moreContrast')).left - row.left).toBeLessThan(2);
    // The close button of the page is at the far end too.
    expect((await box(page, '#settings-page-close')).left).toBeLessThan(
      (await box(page, '#settings-section-title')).left,
    );
    await shot(page, browserName, 'arabic-settings');
    await page.keyboard.press('Escape');

    await select(page, 0);
    await page.keyboard.type(' ');
    await page.keyboard.press('Control+KeyW');
    const buttons = page.locator('#dialog .dialog-buttons button');
    await expect(buttons).toHaveText(['حفظ', 'عدم الحفظ', 'إلغاء']);
    // The first button, the one that loses nothing, is at the right.
    const xs = await buttons.evaluateAll((all) => all.map((b) => b.getBoundingClientRect().left));
    expect(xs).toEqual([...xs].sort((a, b) => b - a));
  });

  test('the direction switch is not mirrored: left is on the left', async ({ page }) => {
    await openArabic(page, 'json/content.json');
    const xs = await page
      .locator('#direction button')
      .evaluateAll((all) => all.map((b) => [b.textContent, b.getBoundingClientRect().left]));
    expect(xs.map(([name]) => name)).toEqual(['يسار', 'تلقائي', 'يمين']);
    expect(Number(xs[0]?.[1])).toBeLessThan(Number(xs[2]?.[1]));
    // The same in Settings.
    await page.keyboard.press('Control+Comma');
    await page.locator('#set-section-direction').click();
    const chips = await page
      .locator('#set-directionMode [role="radio"]')
      .evaluateAll((all) => all.map((b) => [b.textContent, b.getBoundingClientRect().left]));
    expect(chips.map(([name]) => name)).toEqual(['يسار', 'تلقائي', 'يمين']);
    expect(Number(chips[0]?.[1])).toBeLessThan(Number(chips[2]?.[1]));
  });
});

test.describe('the file keeps its own direction', () => {
  const contentDirection = (page: Page, root = '#editor') =>
    page.evaluate(
      (selector) =>
        getComputedStyle(document.querySelector(`${selector} .cm-content`) as Element).direction,
      root,
    );

  test('whatever the language of the interface', async ({ page }) => {
    await openPage(page, 'json/content.json');
    const regions = await page.evaluate(() => JSON.stringify(window.rasf.editor.regions()));
    const bytes = await page.evaluate(() => Array.from(window.rasf.editor.toBytes()));
    expect(await contentDirection(page)).toBe('ltr');
    await page.evaluate(() => window.rasf.setLanguage('ar'));
    // An Arabic window around it changes nothing in the file: not its direction, not its regions, not a byte.
    expect(await contentDirection(page)).toBe('ltr');
    expect(await page.evaluate(() => JSON.stringify(window.rasf.editor.regions()))).toBe(regions);
    expect(await page.evaluate(() => Array.from(window.rasf.editor.toBytes()))).toEqual(bytes);
    // And Right mode turns the file in an English window.
    await page.evaluate(() => window.rasf.setLanguage('en'));
    await page.locator('#direction [data-mode="right"]').click();
    expect(await contentDirection(page)).toBe('rtl');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  });

  test('the preview in Settings and the find field follow the text, not the interface', async ({
    page,
  }) => {
    await openArabic(page, 'json/content.json');
    await page.keyboard.press('Control+Comma');
    await page.locator('#set-section-text').click();
    expect(await contentDirection(page, '#set-preview')).toBe('ltr');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+KeyF');
    await expect(page.locator('#find-input')).toHaveAttribute('dir', 'auto');
  });
});

test.describe('numbers and keys', () => {
  test('numbers are written 123 in both languages, and keys keep their names', async ({ page }) => {
    await openArabic(page, 'json/content.json');
    await select(page, 0);
    await page.keyboard.press('Control+End');
    const position = await page.locator('#status-position').textContent();
    expect(position).toMatch(/^السطر \d+، العمود \d+$/);
    await page.keyboard.press('Control+KeyF');
    await page.keyboard.type('النظام');
    await expect(page.locator('#find-count')).toHaveText(/^\d+ من \d+$/);
    await page.keyboard.press('Escape');
    // A shortcut is written left to right inside right-to-left text.
    await page.keyboard.press('F1');
    const keys = page.locator('[data-shortcut="file.saveAs"] kbd');
    await expect(keys).toHaveText('Ctrl+Shift+S');
    expect(await keys.evaluate((el) => getComputedStyle(el).direction)).toBe('ltr');
    await expect(page.locator('#open')).toHaveAttribute('title', 'فتح (Ctrl+O)');
  });
});

test.describe('which language', () => {
  const start = async (page: Page): Promise<void> => {
    await page.goto('/');
    await page.waitForFunction(() => 'rasf' in window);
    await page.evaluate(() => window.rasf.ready);
  };

  test('the first start follows the system; a choice in Settings is kept', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'ar-SA' });
    const page = await context.newPage();
    await start(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    // The question about the language has the language of the system in front (D-074).
    await expect(page.locator('#first-run .first-run-choice[data-language="ar"]')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#first-run')).toHaveCount(0);
    await expect(page.locator('#empty h1')).toHaveText('افتح ملفًا لتبدأ');
    await expect(page).toHaveTitle('رصف');

    await page.keyboard.press('Control+Comma');
    await page.locator('#set-section-language').click();
    await page.locator('#set-language').getByRole('radio', { name: 'English' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await page.reload();
    await page.waitForFunction(() => 'rasf' in window);
    await page.evaluate(() => window.rasf.ready);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('#empty h1')).toHaveText('Open a file to begin');

    // Restoring the original settings keeps the language that was chosen (D-073).
    await page.keyboard.press('Control+Comma');
    await page.locator('#set-reset').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await context.close();
  });

  test('a system in another language gets English', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'fr-FR' });
    const page = await context.newPage();
    await start(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await context.close();
  });
});
