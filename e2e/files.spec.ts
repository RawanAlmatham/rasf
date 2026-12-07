// Files through the real editor in a real browser: byte-exact round trip
// (M0 check 4, decision D-008), line endings after edits (D-012), and the
// browser host's open and save.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { getBytes, getText, openPage, select } from './support.ts';

const fixturesDir = join(import.meta.dirname, '..', 'fixtures');
const manifest = JSON.parse(readFileSync(join(fixturesDir, 'manifest.json'), 'utf8')) as {
  fixtures: { path: string }[];
};
const bytesOf = (path: string): number[] => Array.from(readFileSync(join(fixturesDir, path)));

const loadFixture = (page: Page, path: string): Promise<void> =>
  page.evaluate((p) => window.rasf.loadFixture(p), path);

test('every fixture is saved byte for byte after being displayed', async ({ page }) => {
  await openPage(page);
  for (const { path } of manifest.fixtures) {
    await loadFixture(page, path);
    expect(await getBytes(page), path).toEqual(bytesOf(path));
  }
});

const edited = [
  'json/content.json',
  'bytes/utf8-bom-crlf.txt',
  'bytes/utf8-mixed-endings.txt',
  'bytes/utf16le-bom-crlf.txt',
  'bytes/utf16be-bom-lf.txt',
  'bytes/windows-1256-crlf.txt',
  'bytes/utf8-cr.txt',
  'bytes/utf8-direction-controls.txt',
];

test('typing a character and removing it again leaves the bytes unchanged', async ({ page }) => {
  await openPage(page);
  for (const path of edited) {
    await loadFixture(page, path);
    const length = (await getText(page)).length;
    await select(page, Math.min(3, length));
    await page.keyboard.type('ع');
    expect(await page.evaluate(() => window.rasf.editor.status.unsaved), path).toBe(true);
    await page.keyboard.press('Backspace');
    expect(await getBytes(page), path).toEqual(bytesOf(path));
    expect(await page.evaluate(() => window.rasf.editor.status.unsaved), path).toBe(false);
  }
});

test('Enter adds a line break with the ending of the line it is typed on', async ({ page }) => {
  await openPage(page);
  const utf8 = (text: string): number[] => Array.from(new TextEncoder().encode(text));
  const load = (text: string): Promise<void> =>
    page.evaluate((bytes) => {
      window.rasf.editor.load(new Uint8Array(bytes), 'endings.txt');
      window.rasf.editor.focus();
    }, utf8(text));

  await load('one\r\ntwo\nthree\rfour');
  await select(page, 3); // end of "one", a CRLF line
  await page.keyboard.press('Enter');
  await page.keyboard.type('x');
  expect(await getBytes(page)).toEqual(utf8('one\r\nx\r\ntwo\nthree\rfour'));

  await load('one\r\ntwo\nthree\rfour');
  await select(page, 7); // end of "two", an LF line
  await page.keyboard.press('Enter');
  expect(await getBytes(page)).toEqual(utf8('one\r\ntwo\n\nthree\rfour'));

  await load('one\r\ntwo\nthree\rfour');
  await select(page, 18); // end of "four", the last line: takes the ending above (CR)
  await page.keyboard.press('Enter');
  expect(await getBytes(page)).toEqual(utf8('one\r\ntwo\nthree\rfour\r'));
});

test('open with the file picker, edit, and save as a download', async ({ page }) => {
  await openPage(page);
  const original = bytesOf('bytes/utf8-bom-crlf.txt');

  const chooser = page.waitForEvent('filechooser');
  await page.locator('#open').click();
  await (
    await chooser
  ).setFiles({
    name: 'ملف.json',
    mimeType: 'application/json',
    buffer: Buffer.from(original),
  });
  await expect(page.locator('.tab.active .tab-name')).toHaveText('ملف.json');
  await expect(page.locator('#status-format')).toHaveText('JSON');
  await expect(page.locator('#status-encoding')).toContainText('UTF-8');
  await expect(page.locator('#status-endings')).toHaveText('CRLF');
  expect(await getBytes(page)).toEqual(original);

  await select(page, 0);
  await page.keyboard.type('ع');
  await expect(page.locator('#status-saved')).toHaveAttribute('data-unsaved', 'true');
  await expect(page).toHaveTitle(/^● /);

  const download = page.waitForEvent('download');
  await page.locator('#save').click();
  const saved = await download;
  expect(saved.suggestedFilename()).toBe('ملف.json');
  const path = await saved.path();
  const written = Array.from(readFileSync(path));
  // The byte-order mark stays first; the new letter follows it.
  const letter = Array.from(new TextEncoder().encode('ع'));
  expect(written).toEqual([...original.slice(0, 3), ...letter, ...original.slice(3)]);
  await expect(page.locator('#status-saved')).toHaveAttribute('data-unsaved', 'false');
});

test('a character the encoding cannot hold stops the save with a message', async ({ page }) => {
  await openPage(page, 'bytes/windows-1256-crlf.txt');
  await expect(page.locator('#status-encoding')).toHaveText('Windows-1256');
  await select(page, 0);
  await page.keyboard.type('€✓');
  let downloads = 0;
  page.on('download', () => downloads++);
  await page.locator('#save').click();
  await expect(page.locator('#notice')).toBeVisible();
  await expect(page.locator('#notice-text')).toContainText('Windows-1256');
  expect(downloads).toBe(0);
  await expect(page.locator('#status-saved')).toHaveAttribute('data-unsaved', 'true');
});
