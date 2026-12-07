// The file layer as the user meets it: opening bytes that are not
// valid UTF-8, choosing an encoding, explicit conversions that can be undone,
// saves that would lose characters, and the XML declaration check.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { chooseCommand, getBytes, getText, openPage, select } from './support.ts';

const fixturesDir = join(import.meta.dirname, '..', 'fixtures');
const bytesOf = (path: string): number[] => Array.from(readFileSync(join(fixturesDir, path)));
const utf8 = (text: string): number[] => Array.from(new TextEncoder().encode(text));

const loadBytes = (page: Page, bytes: number[], name: string): Promise<void> =>
  page.evaluate(
    ([b, n]) => {
      window.rasf.editor.load(new Uint8Array(b), n);
      window.rasf.editor.focus();
    },
    [bytes, name] as const,
  );

const status = (page: Page) =>
  page.evaluate(() => {
    const { profile, unsaved } = window.rasf.editor.status;
    return { encoding: profile.encoding, bom: profile.bom, unsaved };
  });

const undo = async (page: Page): Promise<void> => {
  await page.evaluate(() => window.rasf.editor.focus());
  await page.keyboard.press('Control+z');
};

test('bytes that are not valid UTF-8 open as Windows-1256 with a warning, unchanged', async ({
  page,
}) => {
  await openPage(page, 'bytes/invalid-utf8.txt');
  await expect(page.locator('#status-encoding')).toHaveText('Windows-1256');
  await expect(page.locator('#notice')).toBeVisible();
  await expect(page.locator('#notice-text')).toContainText('not valid UTF-8 (byte');
  expect(await getBytes(page)).toEqual(bytesOf('bytes/invalid-utf8.txt'));
  // The next valid file clears the warning.
  await page.evaluate(() => window.rasf.loadFixture('json/content.json'));
  await expect(page.locator('#notice')).toBeHidden();
});

test('a file can be reopened in Windows-1256 by choice, and back', async ({ page }) => {
  await openPage(page, 'json/content.json');
  const original = bytesOf('json/content.json');
  const text = await getText(page);
  await chooseCommand(page, '#status-encoding', 'reopen.windows-1256');
  await expect(page.locator('#status-encoding')).toHaveText('Windows-1256');
  expect(await getText(page)).not.toBe(text);
  expect(await getBytes(page)).toEqual(original);
  expect((await status(page)).unsaved).toBe(false);
  await chooseCommand(page, '#status-encoding', 'reopen.utf-8');
  await expect(page.locator('#status-encoding')).toHaveText('UTF-8');
  expect(await getText(page)).toBe(text);
});

test('reopening in an encoding the bytes do not fit says so and changes nothing', async ({
  page,
}) => {
  await openPage(page, 'bytes/windows-1256-crlf.txt');
  const text = await getText(page);
  await chooseCommand(page, '#status-encoding', 'reopen.utf-8');
  await expect(page.locator('#notice-text')).toContainText('not valid UTF-8 (byte');
  await expect(page.locator('#status-encoding')).toHaveText('Windows-1256');
  expect(await getText(page)).toBe(text);
});

test('converting the encoding is an edit: unsaved, exact bytes, undone by Ctrl+Z', async ({
  page,
}) => {
  await openPage(page);
  const original = utf8('{"اسم": "رصف"}\r\n');
  await loadBytes(page, original, 'name.json');
  await chooseCommand(page, '#status-encoding', 'convert.utf-16le-bom');
  expect(await status(page)).toEqual({ encoding: 'utf-16le', bom: true, unsaved: true });
  const expected = [0xff, 0xfe];
  for (const ch of '{"اسم": "رصف"}\r\n') {
    const unit = ch.charCodeAt(0);
    expected.push(unit & 0xff, unit >> 8);
  }
  expect(await getBytes(page)).toEqual(expected);
  await undo(page);
  expect(await status(page)).toEqual({ encoding: 'utf-8', bom: false, unsaved: false });
  expect(await getBytes(page)).toEqual(original);
  await page.keyboard.press('Control+y');
  expect(await status(page)).toEqual({ encoding: 'utf-16le', bom: true, unsaved: true });
});

test('converting to an encoding that cannot hold a character is refused', async ({ page }) => {
  await openPage(page);
  await loadBytes(page, utf8('سلام 😀\n'), 'note.txt');
  await chooseCommand(page, '#status-encoding', 'convert.windows-1256');
  await expect(page.locator('#notice-text')).toContainText('cannot be written in Windows-1256');
  await expect(page.locator('#notice-text')).toContainText('U+1F600');
  expect(await status(page)).toEqual({ encoding: 'utf-8', bom: false, unsaved: false });
  expect(await page.evaluate(() => window.rasf.editor.selection)).toEqual({ anchor: 5, head: 7 });
});

test('a save that would lose characters offers UTF-8 instead', async ({ page }) => {
  await openPage(page, 'bytes/windows-1256-crlf.txt');
  await select(page, 0);
  await page.keyboard.type('✓');
  let downloads = 0;
  page.on('download', () => downloads++);
  await page.locator('#save').click();
  await expect(page.locator('#notice-text')).toContainText('cannot be saved in Windows-1256');
  expect(downloads).toBe(0);
  expect(await page.evaluate(() => window.rasf.editor.selection)).toEqual({ anchor: 0, head: 1 });

  const download = page.waitForEvent('download');
  await page.locator('#notice-action').click();
  const path = await (await download).path();
  const written = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path));
  expect(written.startsWith('✓')).toBe(true);
  expect(written).toContain('\r\n');
  await expect(page.locator('#status-encoding')).toHaveText('UTF-8');
  await expect(page.locator('#notice')).toBeHidden();
});

test('line endings change only by choice, and the change can be undone', async ({ page }) => {
  await openPage(page, 'bytes/utf8-mixed-endings.txt');
  const original = bytesOf('bytes/utf8-mixed-endings.txt');
  await expect(page.locator('#status-endings')).toHaveText('Mixed line endings');
  await chooseCommand(page, '#status-endings', 'endings.CRLF');
  await expect(page.locator('#status-endings')).toHaveText('CRLF');
  const text = await getText(page);
  expect(await getBytes(page)).toEqual(utf8(text.split('\n').join('\r\n')));
  expect((await status(page)).unsaved).toBe(true);
  await undo(page);
  expect(await getBytes(page)).toEqual(original);
  expect((await status(page)).unsaved).toBe(false);
});

test('a new document is UTF-8 without a byte-order mark, with LF', async ({ page }) => {
  await openPage(page);
  await page.evaluate(() => window.rasf.editor.focus());
  await page.keyboard.type('أ');
  await page.keyboard.press('Enter');
  await page.keyboard.type('ب');
  expect(await getBytes(page)).toEqual(utf8('أ\nب'));
});

test('an XML declaration that names another encoding is flagged', async ({ page }) => {
  await openPage(page);
  await loadBytes(
    page,
    utf8('<?xml version="1.0" encoding="windows-1256"?>\n<a>نص</a>\n'),
    'a.xml',
  );
  // The status bar says there is something to check; a click lists it.
  await expect(page.locator('#status-flags')).toHaveText('Flags: 1');
  await page.locator('#status-flags').click();
  await expect(page.locator('#flags')).toBeVisible();
  await expect(page.locator('#flags-list .flag-go')).toHaveText(
    'Line 1, column 31: The declaration says windows-1256, but the file is saved as UTF-8',
  );
  // Converting the file to the declared encoding settles it.
  await chooseCommand(page, '#status-encoding', 'convert.windows-1256');
  await expect(page.locator('#flags')).toBeHidden();
  await expect(page.locator('#status-flags')).toBeHidden();
});
