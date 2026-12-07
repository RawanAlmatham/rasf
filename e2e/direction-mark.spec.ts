// The command that writes the direction of a text into the file (decision
// D-056): a direction mark before its first character, for programs
// that go by the first letter. Only on the user's word. Chromium only (D-028).

import { expect, test, type Page } from '@playwright/test';
import { getBytes, getText, openPage, select, setText, typeIn } from './support.ts';

const RLM = String.fromCharCode(0x200f);
const LRM = String.fromCharCode(0x200e);

const run = async (page: Page, id: string): Promise<void> => {
  await page.keyboard.press('Control+Shift+p');
  await page.locator(`#command-list [data-command="${id}"]`).click();
};

const unsaved = (page: Page): Promise<boolean> =>
  page.evaluate(() => window.rasf.editor.status.unsaved);

test('plain text: a right-to-left mark before the line, and nothing else changes', async ({
  page,
}) => {
  await openPage(page);
  const text = 'سطر أول\n  Windows هو النظام الأكثر استخداماً.\nlast';
  await setText(page, text, 'a.txt');
  await typeIn(page, 'english');
  await select(page, text.indexOf('النظام'));
  await page.keyboard.press('Control+Shift+d');
  // After the indentation, before the first character of the line.
  expect(await getText(page)).toBe(text.replace('Windows', `${RLM}Windows`));
  expect(await unsaved(page)).toBe(true);
  await expect(page.locator('#notice-text')).toContainText('Right-to-left mark');
  // It is counted with the invisible characters.
  await expect(page.locator('#status-marks')).toBeVisible();
  // The keyboard is back in the file, and the caret is where it was.
  await page.keyboard.type('X');
  expect(await getText(page)).toContain('هو Xالنظام');
  // Undo takes both back.
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  expect(await getText(page)).toBe(text);
});

test('asked twice, nothing more is written', async ({ page }) => {
  await openPage(page);
  const text = 'Windows هو النظام';
  await setText(page, text, 'a.txt');
  await select(page, 3);
  await run(page, 'direction.write');
  const once = await getBytes(page);
  await run(page, 'direction.write');
  expect(await getBytes(page)).toEqual(once);
  await expect(page.locator('#notice-text')).toContainText('already');
});

test('the mark says the order the text is shown in; the other one can be asked for', async ({
  page,
}) => {
  await openPage(page);
  await setText(page, 'The word مرحبا means hello.', 'a.txt');
  await select(page, 2);
  await run(page, 'direction.write');
  expect(await getText(page)).toBe(`${LRM}The word مرحبا means hello.`);
  // The other mark takes its place, and the text is shown the other way.
  await run(page, 'direction.write.rtl');
  expect(await getText(page)).toBe(`${RLM}The word مرحبا means hello.`);
  expect(await page.evaluate(() => window.rasf.editor.blocks()[0]?.direction)).toBe('rtl');
  await run(page, 'direction.write.ltr');
  expect(await getText(page)).toBe(`${LRM}The word مرحبا means hello.`);
  expect(await page.evaluate(() => window.rasf.editor.blocks()[0]?.direction)).toBe('ltr');
});

test('JSON: the mark goes inside the string the caret is in; outside a text nothing is written', async ({
  page,
}) => {
  await openPage(page);
  const text = '{\n  "title": "PDF هو التنسيق المطلوب",\n  "n": 5\n}';
  await setText(page, text, 'a.json');
  await select(page, text.indexOf('التنسيق'));
  await run(page, 'direction.write');
  expect(await getText(page)).toBe(text.replace('"PDF', `"${RLM}PDF`));
  // The file is still valid JSON.
  expect(() => JSON.parse(text.replace('"PDF', `"${RLM}PDF`)) as unknown).not.toThrow();
  await expect(page.locator('#status-flags')).toBeHidden();

  const before = await getText(page);
  await select(page, before.indexOf('5'));
  await run(page, 'direction.write');
  expect(await getText(page)).toBe(before);
  await expect(page.locator('#notice-text')).toContainText('caret');
});

test('it is in the menu, and the Arabic window names it', async ({ page }) => {
  await openPage(page);
  await setText(page, 'Windows هو النظام', 'a.txt');
  await page.evaluate(() => window.rasf.setLanguage('ar'));
  await page.locator('#more').click();
  await page.locator('.menu-item', { hasText: 'تثبيت اتجاه هذا النص في الملف' }).click();
  expect(await getText(page)).toBe(`${RLM}Windows هو النظام`);
  await expect(page.locator('#notice-text')).toContainText('علامة من اليمين إلى اليسار');
});

test('nothing writes such a mark unless asked: switching modes and typing never do', async ({
  page,
}) => {
  await openPage(page);
  await setText(page, 'Windows هو النظام', 'a.txt');
  for (const mode of ['right', 'left', 'auto'] as const) {
    await page.evaluate((m) => window.rasf.editor.setDirectionMode(m), mode);
  }
  await page.keyboard.type(' أ');
  const text = await getText(page);
  expect(text.includes(RLM) || text.includes(LRM)).toBe(false);
});
