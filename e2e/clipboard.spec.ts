// Copy, cut, paste, undo and redo through the real keyboard and clipboard
// (OP-020 to OP-024, AC-05). Chromium only (decision D-028).

import { expect, test, type Page } from '@playwright/test';
import { getBytes, getText, openPage, pasteText, select } from './support.ts';

// The clipboard permissions are Chromium's names; WebKit and Firefox refuse them.
test.use({
  permissions: async ({ browserName }, use) =>
    use(browserName === 'chromium' ? ['clipboard-read', 'clipboard-write'] : []),
});

const utf8 = (text: string): number[] => Array.from(new TextEncoder().encode(text));

const loadBytes = (page: Page, bytes: number[], name: string): Promise<void> =>
  page.evaluate(
    ([b, n]) => {
      window.rasf.editor.load(new Uint8Array(b), n);
      window.rasf.editor.focus();
    },
    [bytes, name] as const,
  );

const clipboardText = (page: Page): Promise<string> =>
  page.evaluate(() => navigator.clipboard.readText());

// Mixed Arabic and Latin, a direction character, a CRLF line and an LF line.
const MIXED = 'الاسم: Rasf 2026-12-04\r\n"قيمة" \u200F(نص)\nend';

test('OP-020 copy puts the selection on the clipboard in logical order, as stored', async ({
  page,
  browserName,
}) => {
  test.skip(browserName === 'webkit', 'WebKit does not let a test page read the clipboard');
  await openPage(page);
  await loadBytes(page, utf8(MIXED), 'mixed.txt');
  const text = await getText(page);
  // Across the CRLF break: from inside the first line to inside the second.
  const from = text.indexOf('Rasf');
  const to = text.indexOf('(نص)') + 2;
  await select(page, from, to);
  await page.keyboard.press('Control+c');
  expect(await clipboardText(page)).toBe('Rasf 2026-12-04\r\n"قيمة" \u200F(ن');
  // Over the LF break as well: each break keeps its own ending.
  await select(page, 0, text.length);
  await page.keyboard.press('Control+c');
  expect(await clipboardText(page)).toBe(MIXED);
  expect(await getBytes(page)).toEqual(utf8(MIXED));
});

test('OP-021 cut puts the text on the clipboard and removes exactly it', async ({
  page,
  browserName,
}) => {
  test.skip(browserName === 'webkit', 'WebKit does not let a test page read the clipboard');
  await openPage(page);
  await loadBytes(page, utf8(MIXED), 'mixed.txt');
  const text = await getText(page);
  const from = text.indexOf('2026');
  const to = text.indexOf('قيمة') + 2;
  await select(page, from, to);
  await page.keyboard.press('Control+x');
  expect(await clipboardText(page)).toBe('2026-12-04\r\n"قي');
  expect(await getBytes(page)).toEqual(utf8('الاسم: Rasf مة" \u200F(نص)\nend'));
});

test('OP-022 paste inserts the text as received', async ({ page }) => {
  await openPage(page);
  await loadBytes(page, utf8('أول\r\nثاني\r\n'), 'lines.txt');
  // Direction characters, a no-break space, Arabic-Indic digits, a tatweel and
  // two line breaks: nothing is cleaned or normalised.
  const pasted = '\u202Bمرحبا\u202C\u00A0١٢٣ ـــ x\ny\r\nz';
  await select(page, 3); // end of the first line
  await pasteText(page, pasted);
  // The new line breaks take the ending of the line they go into (CRLF, D-012).
  expect(await getBytes(page)).toEqual(
    utf8('أول\u202Bمرحبا\u202C\u00A0١٢٣ ـــ x\r\ny\r\nz\r\nثاني\r\n'),
  );
});

test('OP-023 and OP-024 undo restores the original bytes; redo restores the edit', async ({
  page,
}) => {
  await openPage(page);
  const original = utf8('a\r\nب\nc\rد\r\n');
  await loadBytes(page, original, 'mixed.txt');
  // Join lines 2 and 3 (removes the LF), type, paste and cut.
  await select(page, 3);
  await page.keyboard.press('Delete');
  await page.keyboard.type('ع ');
  await pasteText(page, 'x\ny');
  await select(page, 0, 2);
  await page.keyboard.press('Control+x');
  const edited = await getBytes(page);
  expect(edited).not.toEqual(original);

  for (let i = 0; i < 10; i++) await page.keyboard.press('Control+z');
  expect(await getBytes(page)).toEqual(original);
  expect(await page.evaluate(() => window.rasf.editor.status.unsaved)).toBe(false);
  for (let i = 0; i < 10; i++) await page.keyboard.press('Control+y');
  expect(await getBytes(page)).toEqual(edited);
});
