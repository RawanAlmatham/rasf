// Search and replace that understand Arabic writing: options
// under the find row, replace, replace all as one undo step, the find row in
// both interface languages. Chromium only (decision D-028).

import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { getBytes, getText, openPage, platformName, setText } from './support.ts';

const utf8 = (text: string): number[] => Array.from(new TextEncoder().encode(text));
const c = (...codes: number[]) => String.fromCharCode(...codes);
// مُحَمَّد with its marks
const NAME = `م${c(0x064f)}ح${c(0x064e)}م${c(0x0651)}${c(0x064e)}د`;

async function find(page: Page, query: string): Promise<void> {
  await page.keyboard.press('Control+f');
  await page.locator('#find-input').fill(query);
}

/** The three switches inside the field; the others are in the menu for Arabic letters. */
const IN_FIELD = ['matchCase', 'wholeWord', 'regex'];

async function option(page: Page, name: string, on = true): Promise<void> {
  if (!IN_FIELD.includes(name) && (await page.locator('#find-options').isHidden())) {
    await page.locator('#find-options-toggle').click();
  }
  await page.locator(`#find-option-${name}`).setChecked(on);
}

const markCount = (page: Page) => page.locator('.rasf-mark').count();

test('ignoring diacritics finds the word with its marks; the text is unchanged', async ({
  page,
}) => {
  await openPage(page);
  const source = `{"اسم": "${NAME}", "آخر": "محمد"}`;
  await setText(page, source, 'a.json');
  await find(page, 'محمد');
  await expect(page.locator('#find-count')).toHaveText('1 of 1');
  await option(page, 'ignoreDiacritics');
  // The row stays on the match it was on (the second of two now).
  await expect(page.locator('#find-count')).toHaveText('2 of 2');
  await expect.poll(() => markCount(page)).toBeGreaterThanOrEqual(2);
  // The first match selects the whole word with its marks.
  await page.locator('#find-input').press('Enter');
  const selected = await page.evaluate(() => {
    const { anchor, head } = window.rasf.editor.selection;
    return window.rasf.editor.text.slice(Math.min(anchor, head), Math.max(anchor, head));
  });
  expect([NAME, 'محمد']).toContain(selected);
  expect(await getBytes(page)).toEqual(utf8(source));
});

test('whole words, with attached prefixes as an option', async ({ page }) => {
  await openPage(page);
  await setText(page, 'كتاب الكتاب والكتاب كتابة', 'a.txt');
  await find(page, 'كتاب');
  await expect(page.locator('#find-count')).toHaveText('1 of 4');
  await option(page, 'wholeWord');
  await expect(page.locator('#find-count')).toHaveText('1 of 1');
  await expect(page.locator('#find-option-prefixes')).toBeEnabled();
  await option(page, 'prefixes');
  await expect(page.locator('#find-count')).toHaveText('1 of 3');
});

test('replace one by one, then replace all as one undo step', async ({ page }) => {
  await openPage(page);
  const source = 'مدرسة مدرسه المدرسة\nmadrasa مدرسة\n';
  await setText(page, source, 'a.txt');
  await page.keyboard.press('Control+h');
  await expect(page.locator('#find-replace')).toBeVisible();
  await page.locator('#find-input').fill('مدرسه');
  await expect(page.locator('#find-count')).toHaveText('1 of 1');
  await option(page, 'tehYeh');
  await expect(page.locator('#find-count')).toHaveText('2 of 4');
  await page.locator('#replace-input').fill('مدرسة');
  // The current match is selected: one press replaces it and moves on.
  await page.locator('#replace-one').click();
  const once = 'مدرسة مدرسة المدرسة\nmadrasa مدرسة\n';
  expect(await getText(page)).toBe(once);

  await page.locator('#find-input').fill('مدرسة');
  await option(page, 'tehYeh', false);
  await page.locator('#replace-input').fill('school');
  await page.locator('#replace-all').click();
  await expect(page.locator('#find-count')).toHaveText('Replaced: 4');
  expect(await getText(page)).toBe('school school الschool\nmadrasa school\n');
  // One undo takes the whole replace back; the next, the single one.
  await page.evaluate(() => window.rasf.editor.focus());
  await page.keyboard.press('Control+z');
  expect(await getText(page)).toBe(once);
  await page.keyboard.press('Control+z');
  expect(await getText(page)).toBe(source);
});

test('regular expressions with groups in the replacement', async ({ page }) => {
  await openPage(page);
  await setText(page, 'التاريخ 04/12/2026 و 31/01/1999', 'a.txt');
  await page.keyboard.press('Control+h');
  await option(page, 'regex');
  await page.locator('#find-input').fill('(\\d{2})/(\\d{2})/(\\d{4})');
  await expect(page.locator('#find-count')).toHaveText('1 of 2');
  await page.locator('#replace-input').fill('$3-$2-$1');
  await page.locator('#replace-all').click();
  expect(await getText(page)).toBe('التاريخ 2026-12-04 و 1999-01-31');
  // A broken pattern says so and finds nothing.
  await page.locator('#find-input').fill('(');
  await expect(page.locator('#find-count')).toHaveText('Not a valid pattern');
});

test('the find row in the Arabic interface', async ({ page }) => {
  await openPage(page);
  await page.evaluate(() => window.rasf.setLanguage('ar'));
  await setText(page, 'أحمد احمد إحمد', 'a.txt');
  await find(page, 'احمد');
  await expect(page.locator('#find-options-toggle')).toHaveText('الحروف العربية');
  await option(page, 'alefForms');
  await expect(page.locator('label[for="find-option-alefForms"]')).toContainText(
    'أشكال الألف واحدة',
  );
  await expect(page.locator('#find-count')).toHaveText(/^\d+ من 3$/);
  await page.locator('#find-replace-toggle').click();
  await expect(page.locator('#replace-all')).toHaveText('استبدال الكل');
});

test('the row is compact: three switches in the field, the Arabic ones in a menu', async ({
  page,
  browserName,
}) => {
  await openPage(page);
  await setText(page, `${NAME} محمد أحمد احمد`, 'a.txt');
  await find(page, 'محمد');
  // One row: the field holds its three switches; replace is not open.
  const field = await page.locator('.find-field').boundingBox();
  for (const name of IN_FIELD) {
    const box = await page.locator(`label[for="find-option-${name}"]`).boundingBox();
    if (!field || !box) throw new Error('not drawn');
    expect(box.x).toBeGreaterThan(field.x);
    expect(box.x + box.width).toBeLessThanOrEqual(field.x + field.width);
    await expect(page.locator(`#find-option-${name}`)).toHaveAttribute('aria-label', /.+/);
  }
  await expect(page.locator('#find-replace')).toBeHidden();
  await expect(page.locator('#find-options')).toBeHidden();

  // The button says how many Arabic switches are on.
  const toggle = page.locator('#find-options-toggle');
  await expect(toggle).toHaveText('Arabic letters');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#find-options label')).toHaveCount(6);
  await page.locator('#find-option-ignoreDiacritics').check();
  await expect(toggle).toHaveText('Arabic letters · 1');
  // The word with its marks is found too now.
  await expect(page.locator('#find-count')).toHaveText(/ of 2$/);
  await page.locator('#find-option-alefForms').check();
  await expect(toggle).toHaveText('Arabic letters · 2');
  // "With attached prefixes" waits for "Whole word", and says so.
  await expect(page.locator('#find-option-prefixes')).toBeDisabled();
  await expect(page.locator('label[for="find-option-prefixes"]')).toHaveAttribute(
    'title',
    'Works with Whole word',
  );
  const dir = resolve(process.env['RASF_SCREENSHOT_DIR'] ?? 'test-results/screenshots');
  mkdirSync(join(dir, platformName(browserName)), { recursive: true });
  await page.screenshot({ path: join(dir, platformName(browserName), 'find-compact.png') });

  // Escape closes the menu only; the row stays, and the keyboard is on the button.
  await page.keyboard.press('Escape');
  await expect(page.locator('#find-options')).toBeHidden();
  await expect(page.locator('#findbar')).toBeVisible();
  await expect(toggle).toBeFocused();
  // A click elsewhere closes it too.
  await toggle.click();
  await page.locator('#find-input').click();
  await expect(page.locator('#find-options')).toBeHidden();

  // Replace opens a second row under the first.
  await page.locator('#find-replace-toggle').click();
  const first = await page.locator('.findbar').boundingBox();
  const second = await page.locator('#find-replace').boundingBox();
  if (!first || !second) throw new Error('not drawn');
  expect(second.y).toBeGreaterThanOrEqual(first.y + first.height - 1);
  await expect(page.locator('#replace-input')).toBeFocused();
});
