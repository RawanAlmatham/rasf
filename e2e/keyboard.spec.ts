// Keyboard and accessibility (decision D-037): every action has a
// keyboard path, shortcuts follow the place of the key, the focus is always
// visible and moves in order, every control has a name and a role, and every
// text can be read.

import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { getSelection, getText, openPage, platformName, select } from './support.ts';

const shots = resolve(process.env['RASF_SCREENSHOT_DIR'] ?? 'test-results/screenshots');

async function shot(page: Page, browserName: string, name: string): Promise<void> {
  const dir = join(shots, platformName(browserName));
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: join(dir, `keyboard-${name}.png`) });
}

const mode = (page: Page) => page.evaluate(() => window.rasf.editor.directionMode);
const sizes = (page: Page) =>
  page.evaluate(() => {
    const { arabic, latin } = window.rasf.editor.fonts;
    return [arabic.size, latin.size];
  });

/**
 * A key pressed while the keyboard is set to Arabic: the same place on the
 * keyboard (code and keyCode), another letter (key).
 */
const arabicKey = (page: Page, code: string, key: string, keyCode: number, shift = false) =>
  page.evaluate(
    ([c, k, n, s]) => {
      const target = document.activeElement ?? document.body;
      target.dispatchEvent(
        new KeyboardEvent('keydown', {
          code: c,
          key: k,
          keyCode: n,
          which: n,
          ctrlKey: true,
          shiftKey: s,
          bubbles: true,
          cancelable: true,
        }),
      );
    },
    [code, key, keyCode, shift] as const,
  );

/** Where the keyboard is: the id of the focused element, or what it is. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const element = document.activeElement as HTMLElement | null;
    if (!element) return '';
    if (element.classList.contains('cm-content')) return 'file';
    return element.id || element.getAttribute('data-mode') || element.className;
  });

test.describe('the list of shortcuts', () => {
  test('F1 shows it in place of the file, in the interface language', async ({
    page,
    browserName,
  }) => {
    await openPage(page, 'json/content.json');
    await page.keyboard.press('F1');
    await expect(page.locator('#shortcuts-page h1')).toHaveText('Keyboard shortcuts');
    await expect(page.locator('.keys-group h2')).toHaveText([
      'File',
      'Tabs',
      'Direction',
      'Find',
      'Editing',
      'Text size',
      'Window',
    ]);
    const row = (id: string) => page.locator(`[data-shortcut="${id}"]`);
    await expect(row('file.saveAs')).toHaveText('Save as…Ctrl+Shift+S');
    await expect(row('direction.right')).toHaveText('Direction: RightCtrl + Right Shift');
    await expect(row('direction.auto')).toHaveText('Direction: AutoCtrl+Shift+A');
    await expect(row('edit.redo')).toHaveText('RedoCtrl+Y · Ctrl+Shift+Z');
    await expect(row('leaveFile')).toHaveText('Leave the file with the keyboardEsc then Tab');
    await expect(row('lineEnds')).toHaveText('First and last character of the lineHome · End');
    await shot(page, browserName, 'shortcuts');

    await page.evaluate(() => window.rasf.setLanguage('ar'));
    await expect(page.locator('#shortcuts-page h1')).toHaveText('اختصارات لوحة المفاتيح');
    // The names are Arabic; the keys keep the names printed on them.
    await expect(row('file.save')).toHaveText('حفظCtrl+S');
    await expect(row('leaveFile')).toHaveText('الخروج من الملف بلوحة المفاتيحEsc ثم Tab');
    await shot(page, browserName, 'shortcuts-arabic');
    await page.keyboard.press('Escape');
    await expect(page.locator('#page')).toBeHidden();
  });

  test('every shortcut it lists is one the window listens to', async ({ page }) => {
    await openPage(page, 'json/content.json');
    const listed = await page.evaluate(() => {
      const app = window.rasf.app as unknown as {
        commands(): { id: string; keys?: string[]; keyLabel?: string }[];
        showPage(page: string): void;
      };
      app.showPage('shortcuts');
      const bound = new Set(
        app
          .commands()
          .filter((c) => c.keys || c.keyLabel)
          .map((c) => c.id),
      );
      const rows = [...document.querySelectorAll('[data-shortcut]')].map(
        (row) => row.getAttribute('data-shortcut') ?? '',
      );
      return {
        rows,
        unbound: rows.filter((id) => id.includes('.') && !bound.has(id)),
        missing: [...bound].filter((id) => !rows.includes(id)),
      };
    });
    expect(listed.rows.length).toBeGreaterThan(25);
    expect(listed.unbound).toEqual([]);
    // Every command with a key of its own is on the page.
    expect(listed.missing).toEqual([]);
  });
});

test.describe('shortcuts', () => {
  test('work the same when the keyboard is set to Arabic', async ({ page }) => {
    await openPage(page, 'json/content.json');
    const text = await getText(page);
    await select(page, 0);
    await page.keyboard.type('x');
    // Undo, select all and redo are the editor's own keys.
    await arabicKey(page, 'KeyZ', 'ئ', 90);
    expect(await getText(page)).toBe(text);
    await arabicKey(page, 'KeyY', 'غ', 89);
    expect(await getText(page)).toBe(`x${text}`);
    await arabicKey(page, 'KeyZ', 'ئ', 90);
    await arabicKey(page, 'KeyA', 'ش', 65);
    expect(await getSelection(page)).toEqual({ anchor: 0, head: text.length });

    // Find, the command box and Settings are the window's.
    await arabicKey(page, 'KeyF', 'ب', 70);
    await expect(page.locator('#findbar')).toBeVisible();
    await page.keyboard.press('Escape');
    await arabicKey(page, 'KeyP', 'ح', 80, true);
    await expect(page.locator('#command-box')).toBeVisible();
    await page.keyboard.press('Escape');
    await arabicKey(page, 'Comma', 'و', 188);
    await expect(page.locator('#settings-page')).toBeVisible();
    await page.keyboard.press('Escape');
    await arabicKey(page, 'KeyN', 'ى', 78);
    expect(await page.evaluate(() => window.rasf.app.docs.length)).toBe(2);
  });

  test('Ctrl+Shift+A is Auto, and does not count as the Windows direction keys', async ({
    page,
  }) => {
    await openPage(page, 'json/content.json');
    await page.evaluate(() => window.rasf.editor.focus());
    await page.keyboard.down('Control');
    await page.keyboard.down('ShiftRight');
    await page.keyboard.up('ShiftRight');
    await page.keyboard.up('Control');
    expect(await mode(page)).toBe('right');
    await page.keyboard.down('Control');
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.press('KeyA');
    await page.keyboard.up('ShiftLeft');
    await page.keyboard.up('Control');
    expect(await mode(page)).toBe('auto');
    await expect(page.locator('#direction [data-mode="auto"]')).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  test('Ctrl + Plus, Minus and 0 change the size of the text', async ({ page }) => {
    await openPage(page, 'json/content.json');
    const ratio = await page.evaluate(() => window.devicePixelRatio);
    await page.evaluate(() => window.rasf.editor.focus());
    expect(await sizes(page)).toEqual([16, 15]);
    await page.keyboard.press('Control+Equal');
    await page.keyboard.press('Control+Equal');
    expect(await sizes(page)).toEqual([18, 17]);
    await page.keyboard.press('Control+Minus');
    expect(await sizes(page)).toEqual([17, 16]);
    await page.keyboard.press('Control+Digit0');
    expect(await sizes(page)).toEqual([16, 15]);
    // The file is not touched, and the page itself is not zoomed (the WebKit
    // profile draws at twice the pixels from the start).
    expect(await page.evaluate(() => window.rasf.editor.status.unsaved)).toBe(false);
    expect(await page.evaluate(() => window.devicePixelRatio)).toBe(ratio);
  });

  test('every action can be reached from the keyboard through the command box', async ({
    page,
  }) => {
    await openPage(page, 'json/content.json');
    await page.evaluate(() => window.rasf.app.loadSample('markdown/content.md', true));
    const expected = await page.evaluate(() => {
      const app = window.rasf.app as unknown as { commands(): { id: string; enabled: boolean }[] };
      return app
        .commands()
        .filter((c) => c.enabled)
        .map((c) => c.id);
    });
    await page.keyboard.press('Control+Shift+KeyP');
    const offered = await page
      .locator('#command-list [role="option"]')
      .evaluateAll((items) => items.map((item) => item.getAttribute('data-command')));
    expect(offered).toEqual(expected);
    expect(offered).toEqual(
      expect.arrayContaining(['file.saveAs', 'tab.next', 'convert.utf-8', 'window.settings']),
    );
  });
});

test.describe('moving with the keyboard', () => {
  test('Tab indents in the file; Escape and then Tab leaves it', async ({ page }) => {
    await openPage(page);
    await page.evaluate(() => {
      window.rasf.editor.load(new TextEncoder().encode('one\ntwo'), 'a.txt');
      window.rasf.editor.focus();
      window.rasf.editor.select(0);
    });
    await page.keyboard.press('Tab');
    expect(await getText(page)).toBe('  one\ntwo');
    await page.keyboard.press('Shift+Tab');
    expect(await getText(page)).toBe('one\ntwo');
    expect(await focused(page)).toBe('file');

    await page.keyboard.press('Escape');
    await page.keyboard.press('Tab');
    expect(await getText(page)).toBe('one\ntwo');
    expect(await focused(page)).not.toBe('file');
  });

  test('F6 goes from the strip to the file to the status bar, and back', async ({ page }) => {
    await openPage(page, 'json/content.json');
    await page.evaluate(() => window.rasf.editor.focus());
    expect(await focused(page)).toBe('file');
    await page.keyboard.press('F6');
    expect(await focused(page)).toBe('status-encoding');
    await page.keyboard.press('F6');
    expect(await focused(page)).toMatch(/^tab-\d+$/);
    await page.keyboard.press('F6');
    expect(await focused(page)).toBe('file');
    await page.keyboard.press('Shift+F6');
    expect(await focused(page)).toMatch(/^tab-\d+$/);
  });

  for (const language of ['en', 'ar'] as const) {
    test(`Tab walks the strip in the order it is read (${language})`, async ({ page }) => {
      await openPage(page, 'json/content.json');
      if (language === 'ar') await page.evaluate(() => window.rasf.setLanguage('ar'));
      await page.locator('#open').focus();
      const stops: { id: string; x: number }[] = [];
      for (let i = 0; i < 9; i++) {
        await page.keyboard.press('Tab');
        stops.push(
          await page.evaluate(() => {
            const element = document.activeElement as HTMLElement;
            const box = element.getBoundingClientRect();
            return {
              id: (
                element.id ||
                element.getAttribute('data-mode') ||
                element.getAttribute('data-typing') ||
                element.getAttribute('data-digits') ||
                'file'
              ).replace(/^tab-\d+$/, 'tab'),
              x: box.left + box.width / 2,
            };
          }),
        );
      }
      // The first row: the tools (with Fields, for a JSON file), then one stop each for the direction switch,
      // the typing-language switch and the digits switch (arrows move inside
      // each). The second row: the tab in front.
      expect(stops.map((stop) => stop.id)).toEqual([
        'save',
        'find',
        'fields-tool',
        'settings',
        'more',
        'auto',
        'caret',
        'keyboard',
        'tab',
      ]);
      const strip = stops.slice(0, 8).map((stop) => stop.x);
      const sorted = [...strip].sort((a, b) => (language === 'ar' ? b - a : a - b));
      expect(strip).toEqual(sorted);
    });
  }

  test('the focus can always be seen', async ({ page, browserName }) => {
    await openPage(page, 'json/content.json');
    await page.locator('#open').focus();
    const ring = async (): Promise<boolean> =>
      page.evaluate(() => {
        const style = getComputedStyle(document.activeElement as Element);
        return style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 1;
      });
    for (const id of ['save', 'find', 'settings', 'more', 'auto', 'caret', 'keyboard', 'tab']) {
      await page.keyboard.press('Tab');
      expect(await ring(), id).toBe(true);
    }
    await shot(page, browserName, 'focus-ring');
    // In the status bar, in Settings and in a question too.
    await page.keyboard.press('F6');
    await page.keyboard.press('F6');
    expect(await focused(page)).toBe('status-encoding');
    expect(await ring()).toBe(true);
    await page.keyboard.press('Control+Comma');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    expect(await ring()).toBe(true);
  });

  test('a question keeps the keyboard inside it until it is answered', async ({ page }) => {
    await openPage(page, 'json/content.json');
    await select(page, 0);
    await page.keyboard.type(' ');
    await page.keyboard.press('Control+w');
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Save', exact: true })).toBeFocused();
    const seen = new Set<string>();
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      seen.add(await page.evaluate(() => document.activeElement?.textContent ?? ''));
    }
    expect([...seen].sort()).toEqual(['Cancel', 'Don’t save', 'Save']);
    // Shortcuts of the window wait while the question is open.
    await page.keyboard.press('Control+n');
    expect(await page.evaluate(() => window.rasf.app.docs.length)).toBe(1);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    expect(await focused(page)).toBe('file');
  });
});

test.describe('names and roles for a screen reader', () => {
  /** Controls on screen that a screen reader could not name. */
  const unnamed = (page: Page) =>
    page.evaluate(() => {
      const nameOf = (element: Element): string => {
        const labelledBy = element.getAttribute('aria-labelledby');
        const byId = labelledBy
          ?.split(' ')
          .map((id) => document.getElementById(id)?.textContent ?? '')
          .join(' ');
        const label =
          element.id && document.querySelector(`label[for="${CSS.escape(element.id)}"]`);
        return (
          byId ||
          element.getAttribute('aria-label') ||
          (label ? (label.textContent ?? '') : '') ||
          (element.textContent ?? '')
        ).trim();
      };
      const selector =
        'button, input, [role="tab"], [role="radio"], [role="switch"], [role="option"], [role="menuitem"], [role="menuitemcheckbox"], [role="textbox"], [role="dialog"], [role="alertdialog"], [role="radiogroup"], [role="toolbar"], [role="tablist"], [role="menu"], [role="search"], nav, table';
      return [...document.querySelectorAll(selector)]
        .filter((element) => {
          const html = element as HTMLElement;
          return html.offsetParent !== null && html.getAttribute('aria-hidden') !== 'true';
        })
        .filter((element) => nameOf(element) === '')
        .map((element) => `${element.tagName.toLowerCase()}#${element.id}.${element.className}`);
    });

  for (const language of ['en', 'ar'] as const) {
    test(`every control has a name, in every part of the window (${language})`, async ({
      page,
    }) => {
      await openPage(page, 'bytes/utf8-direction-controls.txt');
      if (language === 'ar') await page.evaluate(() => window.rasf.setLanguage('ar'));
      await page.keyboard.type('a');
      await expect(page.locator('#status-keyboard')).toBeVisible();
      expect(await unnamed(page)).toEqual([]);

      await page.locator('#more').click();
      expect(await unnamed(page)).toEqual([]);
      await page.keyboard.press('Escape');
      await page.keyboard.press('Control+Shift+KeyP');
      expect(await unnamed(page)).toEqual([]);
      await page.keyboard.press('Escape');
      await page.keyboard.press('Control+KeyF');
      expect(await unnamed(page)).toEqual([]);
      await page.keyboard.press('Escape');
      await page.keyboard.press('Control+w');
      await expect(page.getByRole('alertdialog')).toBeVisible();
      expect(await unnamed(page)).toEqual([]);
      await page.keyboard.press('Escape');
      for (const section of ['look', 'text', 'direction', 'editing', 'language']) {
        await page.evaluate(() => window.rasf.app.showPage('settings'));
        await page.locator(`#set-section-${section}`).click();
        expect(await unnamed(page), section).toEqual([]);
      }
      await page.keyboard.press('F1');
      expect(await unnamed(page)).toEqual([]);
    });
  }

  test('the parts of the window say what they are', async ({ page }) => {
    await openPage(page, 'json/content.json');
    await expect(page.getByRole('tablist', { name: 'Open files' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'content.json (JSON)' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByRole('tabpanel')).toBeVisible();
    await expect(page.getByRole('radiogroup', { name: 'Direction' })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Auto' })).toBeChecked();
    await expect(page.getByRole('toolbar', { name: 'Tools' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'File content' })).toBeVisible();
    await expect(page.getByRole('main')).toBeVisible();
    await expect(page.getByRole('contentinfo', { name: 'Status bar' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Encoding: UTF-8. Change it' })).toBeVisible();
    // An unsaved file says so in words, not only with a dot.
    await select(page, 0);
    await page.keyboard.type(' ');
    await expect(page.getByRole('tab', { name: 'content.json (JSON, unsaved)' })).toBeVisible();
    // The page says its language and direction.
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await page.evaluate(() => window.rasf.setLanguage('ar'));
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.getByRole('textbox', { name: 'محتوى الملف' })).toBeVisible();
  });
});

test.describe('contrast', () => {
  /** The contrast of a text colour on the editor's background, as drawn. */
  const drawn = (page: Page, selector: string) =>
    page.evaluate((sel) => {
      const parse = (colour: string): number[] =>
        (colour.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
      const luminance = (colour: string): number => {
        const [r, g, b] = parse(colour).map((value) => {
          const v = value / 255;
          return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        }) as [number, number, number];
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const text = getComputedStyle(document.querySelector(sel) as Element).color;
      const back = getComputedStyle(
        document.querySelector('#editor .cm-editor') as Element,
      ).backgroundColor;
      const [hi, lo] = [luminance(text), luminance(back)].sort((a, b) => b - a) as [number, number];
      return (hi + 0.05) / (lo + 0.05);
    }, selector);

  test('“More contrast” makes line numbers readable and the text stronger still', async ({
    page,
    browserName,
  }) => {
    await openPage(page, 'json/content.json');
    await expect(page.locator('html')).toHaveAttribute('data-contrast', 'normal');
    // As designed, every kind of token can be read; only line numbers are fainter.
    expect(await drawn(page, '.jt-punct')).toBeGreaterThanOrEqual(4.5);
    expect(await drawn(page, '.cm-lineNumbers .cm-gutterElement')).toBeLessThan(4.5);
    await page.keyboard.press('Control+Comma');
    await page.locator('#set-moreContrast').click();
    await page.keyboard.press('Escape');
    await expect(page.locator('html')).toHaveAttribute('data-contrast', 'more');
    expect(await drawn(page, '.jt-punct')).toBeGreaterThanOrEqual(6.9);
    expect(await drawn(page, '.jt-key')).toBeGreaterThanOrEqual(6.9);
    expect(await drawn(page, '.cm-lineNumbers .cm-gutterElement')).toBeGreaterThanOrEqual(4.5);
    expect(await drawn(page, '.rasf-content')).toBeGreaterThanOrEqual(4.5);
    await shot(page, browserName, 'more-contrast');
  });

  test('it is on by itself when the system asks for more contrast', async ({
    page,
    browserName,
  }) => {
    await page.emulateMedia({ contrast: 'more' });
    await openPage(page, 'json/content.json');
    await expect(page.locator('html')).toHaveAttribute('data-contrast', 'more');
    expect(await page.evaluate(() => window.rasf.editor.theme.id)).toBe('rasf-light-contrast');
    expect(await drawn(page, '.jt-punct')).toBeGreaterThanOrEqual(4.5);
    // Firefox does not tell the page when the emulated setting changes back.
    if (browserName === 'firefox') return;
    await page.emulateMedia({ contrast: 'no-preference' });
    await expect(page.locator('html')).toHaveAttribute('data-contrast', 'normal');
  });

  test('in every theme the words of the window can be read', async ({ page }) => {
    await openPage(page, 'json/content.json');
    for (const family of ['rasf', 'paper', 'khuzama', 'sadu', 'diriyah']) {
      for (const scheme of ['light', 'dark']) {
        const ratios = await page.evaluate(
          ([f, s]) => {
            window.rasf.app.settings.set({ themeFamily: f, themeScheme: s });
            const parse = (colour: string): number[] =>
              (colour.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
            const luminance = (colour: string): number => {
              const [r, g, b] = parse(colour).map((value) => {
                const v = value / 255;
                return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
              }) as [number, number, number];
              return 0.2126 * r + 0.7152 * g + 0.0722 * b;
            };
            const ratio = (selector: string, on: string): number => {
              const text = getComputedStyle(document.querySelector(selector) as Element).color;
              const back = getComputedStyle(document.querySelector(on) as Element).backgroundColor;
              const [hi, lo] = [luminance(text), luminance(back)].sort((a, b) => b - a) as [
                number,
                number,
              ];
              return (hi + 0.05) / (lo + 0.05);
            };
            return {
              status: ratio('#status-format', '#app'),
              tab: ratio('#tabs .tab', '#app'),
              mode: ratio('#direction [data-mode="left"]', '#app'),
              tool: ratio('#open', '#app'),
            };
          },
          [family, scheme] as const,
        );
        for (const [part, value] of Object.entries(ratios)) {
          expect(value, `${family} ${scheme} ${part}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });
});
