// Flags in the page (decision D-029): counted in the
// status bar and, after a click there, listed under the editor with line and
// column; clicking one selects it; the text is never changed.

import { expect, test, type Page } from '@playwright/test';
import { getBytes, getSelection, openPage } from './support.ts';

const utf8 = (text: string): number[] => Array.from(new TextEncoder().encode(text));

const loadBytes = (page: Page, bytes: number[], name: string): Promise<void> =>
  page.evaluate(
    ([b, n]) => {
      window.rasf.editor.load(new Uint8Array(b), n);
      window.rasf.editor.focus();
    },
    [bytes, name] as const,
  );

test('JSON: an Arabic comma and Arabic-Indic digits outside strings are listed', async ({
  page,
}) => {
  await openPage(page);
  const source = '{\n  "المدن": "الرياض، جدة",\n  "العدد": ٣،\n  "ok": true\n}\n';
  await loadBytes(page, utf8(source), 'cities.json');
  await expect(page.locator('#status-flags')).toHaveText('Flags: 2');
  await page.locator('#status-flags').click();
  const items = page.locator('#flags-list .flag-go');
  await expect(items).toHaveText([
    'Line 3, column 12: Arabic-Indic digits “٣” outside text; numbers are written with 0-9',
    'Line 3, column 13: Arabic comma “،” where a comma “,” is expected',
  ]);
  await items.nth(1).click();
  const at = source.indexOf('٣،') + 1;
  expect(await getSelection(page)).toEqual({ anchor: at, head: at + 1 });
  expect(await getBytes(page)).toEqual(utf8(source));

  // Fixing it by hand clears the list.
  await page.evaluate((from) => window.rasf.editor.select(from, from + 2), at - 1);
  await page.keyboard.type('3,');
  await expect(page.locator('#flags')).toBeHidden();
});

test('the flags follow the interface language', async ({ page }) => {
  await openPage(page);
  await loadBytes(page, utf8('[١، 2]'), 'a.json');
  await page.locator('#status-flags').click();
  await page.evaluate(() => window.rasf.setLanguage('ar'));
  await expect(page.locator('#status-flags')).toHaveText('تنبيهات: 2');
  await expect(page.locator('#flags-list .flag-go').first()).toHaveText(
    'السطر 1، العمود 2: أرقام هندية «١» خارج النص؛ الأعداد تُكتب بالأرقام 0-9',
  );
});

test('YAML: tab indentation and an Arabic comma in a flow list are listed', async ({ page }) => {
  await openPage(page);
  const source = 'مدن: [الرياض، جدة]\nفريق:\n\tقائد: أحمد\n';
  await loadBytes(page, utf8(source), 'team.yaml');
  await page.locator('#status-flags').click();
  await expect(page.locator('#flags-list .flag-go')).toHaveText([
    'Line 1, column 13: Arabic comma “،” where a comma “,” is expected',
    'Line 3, column 1: Tab used for indentation; YAML allows only spaces',
  ]);
  expect(await getBytes(page)).toEqual(utf8(source));
});

test('in a large file, flags further down appear once the parser has read that far', async ({
  page,
}) => {
  await openPage(page);
  const items = Array.from({ length: 12_000 }, (_, i) => `  {"id": ${i}, "name": "اسم ${i}"}`);
  items[items.length - 1] = '  {"id": ٩، "name": "آخر"}';
  const source = `[\n${items.join(',\n')}\n]\n`;
  await loadBytes(page, utf8(source), 'big.json');
  await page.evaluate(() => window.rasf.editor.select(window.rasf.editor.text.length));
  await page.locator('#status-flags').click({ timeout: 15_000 });
  await expect(page.locator('#flags-list .flag-go')).toHaveCount(2, { timeout: 15_000 });
  await expect(page.locator('#flags-list .flag-go').first()).toContainText('Line 12001');
});

test.describe('validation', () => {
  test('errors and warnings are marked differently, listed, and a fix is applied on request', async ({
    page,
  }) => {
    await openPage(page);
    const source = '{\n  "a": 1 "b": 2,\n  "c": [١٢، 3]\n}\n';
    await loadBytes(page, utf8(source), 'v.json');
    await expect(page.locator('#status-flags')).toHaveText('Errors: 1 · Flags: 2');
    // Marks in the text: one kind for the error, another for the warnings; a sign by each line.
    await expect(page.locator('.rasf-diag-error').first()).toBeVisible();
    await expect(page.locator('.rasf-diag-warning').first()).toBeVisible();
    await expect(page.locator('.rasf-diag-sign-error')).toHaveCount(1);
    await expect(page.locator('.rasf-diag-sign-warning')).toHaveCount(1);
    // Nothing was changed by showing them.
    expect(await getBytes(page)).toEqual(utf8(source));

    await page.locator('#status-flags').click();
    await expect(page.locator('#flags-title')).toHaveText('Errors and flags (3)');
    const comma = page.locator('#flags-list li', { hasText: 'Arabic comma' });
    await expect(comma.locator('.flag-fix')).toHaveAttribute('title', 'Change to “,”');
    await comma.locator('.flag-fix').click();
    expect(await page.evaluate(() => window.rasf.editor.text)).toBe(
      '{\n  "a": 1 "b": 2,\n  "c": [١٢, 3]\n}\n',
    );
    // One undo takes the fix back.
    await page.keyboard.press('Control+z');
    expect(await page.evaluate(() => window.rasf.editor.text)).toBe(source);
    // The error has no fix: only a person knows what was meant.
    await expect(
      page.locator('#flags-list li.flag-error').first().locator('.flag-fix'),
    ).toHaveCount(0);
  });

  test('the words and Fix are beside the line the caret is on, and only there', async ({
    page,
  }) => {
    await openPage(page);
    const source = '{\n  "a": [١، 2],\n  "b": ٣,\n  "c": 1\n}\n';
    await loadBytes(page, utf8(source), 'v.json');
    await expect(page.locator('#status-flags')).toHaveText('Flags: 3');
    const note = page.locator('.rasf-diag-note');
    // The caret is on the first line, which has nothing flagged: no words anywhere.
    await expect(note).toHaveCount(0);
    await expect(page.locator('.rasf-diag-warning').first()).toBeVisible();

    // On a flagged line: its words, and a Fix for each thing with a fix.
    await page.evaluate((at) => window.rasf.editor.select(at), source.indexOf('"b"'));
    await expect(note).toHaveCount(1);
    await expect(note).toHaveText(
      'Arabic-Indic digits “٣” outside text; numbers are written with 0-9 Fix',
    );
    // The words are on screen only.
    expect(await getBytes(page)).toEqual(utf8(source));
    expect(await page.evaluate(() => window.rasf.editor.text)).toBe(source);
    // They sit after the end of the line, on the same row.
    const line = await page.locator('.cm-activeLine').boundingBox();
    const words = await note.boundingBox();
    if (!line || !words) throw new Error('not drawn');
    expect(words.y).toBeGreaterThanOrEqual(line.y - 1);
    expect(words.y + words.height).toBeLessThanOrEqual(line.y + line.height + 1);

    await note.locator('.rasf-diag-fix').click();
    expect(await page.evaluate(() => window.rasf.editor.text)).toBe(
      '{\n  "a": [١، 2],\n  "b": 3,\n  "c": 1\n}\n',
    );
    await expect(note).toHaveCount(0);
    await expect(page.locator('#status-flags')).toHaveText('Flags: 2');

    // A line with two things flagged says both; the keyboard fixes them one at a time.
    await page.evaluate(() => window.rasf.editor.select(8));
    await expect(note.locator('.rasf-diag-fix')).toHaveCount(2);
    await page.keyboard.press('Control+Period');
    await expect(page.locator('#status-flags')).toHaveText('Flags: 1');
    await page.keyboard.press('Control+Period');
    await expect(page.locator('#status-flags')).toBeHidden();
    expect(await page.evaluate(() => window.rasf.editor.text)).toBe(
      '{\n  "a": [1, 2],\n  "b": 3,\n  "c": 1\n}\n',
    );
    // Each fix was one step: three undos bring the file back.
    for (let i = 0; i < 3; i++) await page.keyboard.press('Control+z');
    expect(await getBytes(page)).toEqual(utf8(source));
  });

  test('the words follow the interface language', async ({ page }) => {
    await openPage(page);
    await loadBytes(page, utf8('[١]'), 'a.json');
    await expect(page.locator('.rasf-diag-note')).toContainText('Arabic-Indic digits');
    await page.evaluate(() => window.rasf.setLanguage('ar'));
    await expect(page.locator('.rasf-diag-note')).toContainText('أرقام هندية');
    await expect(page.locator('.rasf-diag-note')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('.rasf-diag-fix')).toHaveText('إصلاح');
  });

  test('a broken file can always be saved', async ({ page }) => {
    await openPage(page);
    const source = '{"a": [1, 2, ';
    await loadBytes(page, utf8(source), 'broken.json');
    await expect(page.locator('#status-flags')).toHaveText('Errors: 1');
    await page.evaluate(() => window.rasf.editor.select(window.rasf.editor.text.length));
    await page.keyboard.type('3');
    const download = page.waitForEvent('download');
    await page.keyboard.press('Control+s');
    const path = await (await download).path();
    const { readFileSync } = await import('node:fs');
    expect(readFileSync(path, 'utf8')).toBe('{"a": [1, 2, 3');
  });
});
