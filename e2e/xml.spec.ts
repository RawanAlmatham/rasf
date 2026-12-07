// XML in the browser: a sentence with tags inside it reads as one
// sentence, Arabic names stay whole, and nothing in the file changes.

import { expect, test, type Page } from '@playwright/test';
import { getBytes, getText, openText } from './support.ts';

/** Left edge on screen of the first character of each piece of the text. */
const leftOf = (page: Page, pieces: string[]) =>
  page.evaluate((list) => {
    const text = window.rasf.editor.text;
    return list.map((piece) => {
      const at = text.indexOf(piece);
      // The whole piece: its leftmost edge on screen.
      let left = Infinity;
      for (let i = 0; i < piece.length; i++) {
        const rect = window.rasf.editor.coordsAt(at + i, 1);
        if (rect) left = Math.min(left, rect.left);
      }
      return left;
    });
  }, pieces);

test('a sentence with tags inside it reads right to left as one sentence', async ({ page }) => {
  const source = '<p>هذا نص <b>مهم</b> جدا</p>';
  await openText(page, source, 'a.xml');
  const bytes = await getBytes(page);

  // One island for the sentence; the element in it is one left-to-right
  // island, and its word an island inside that (decision D-062).
  const sentence = page.locator('.rasf-content');
  await expect(sentence).toHaveCount(1);
  await expect(sentence).toHaveText('هذا نص <b>مهم</b> جدا');
  await expect(sentence).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('.rasf-inline')).toHaveText(['<b>مهم</b>', 'مهم']);

  // On screen, from the right: هذا نص, then the element as it is written
  // (<b> on its left, </b> on its right), then جدا. The outer tags stay outside.
  const [open, first, b, word, closeB, last, close] = (await leftOf(page, [
    '<p>',
    'هذا',
    '<b>',
    'مهم',
    '</b>',
    'جدا',
    '</p>',
  ])) as [number, number, number, number, number, number, number];
  expect(open).toBeLessThan(last);
  expect(last).toBeLessThan(b);
  expect(b).toBeLessThan(word);
  expect(word).toBeLessThan(closeB);
  expect(closeB).toBeLessThan(first);
  expect(first).toBeLessThan(close);

  expect(await getText(page)).toBe(source);
  expect(await getBytes(page)).toEqual(bytes);
});

test('typing the closing tag does not move the sentence', async ({ page }) => {
  const open = '<doc>\n  <p>هذا نص <b>مهم</b> جدا';
  await openText(page, open + '\n</doc>', 'a.xml');
  const before = await leftOf(page, ['هذا', 'مهم', 'جدا']);
  await page.evaluate((at) => window.rasf.editor.select(at), open.length);
  await page.keyboard.type('</p>');
  await expect(page.locator('.cm-content')).toContainText('جدا</p>');
  expect(await leftOf(page, ['هذا', 'مهم', 'جدا'])).toEqual(before);
});

test('Arabic element and attribute names are islands in file order', async ({ page }) => {
  const source = '<عنصر خاصية="قيمة">نص</عنصر>';
  await openText(page, source, 'a.xml');
  await expect(page.locator('.rasf-content')).toHaveText(['عنصر', 'خاصية', 'قيمة', 'نص', 'عنصر']);
  const lefts = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.rasf-content')).map(
      (el) => el.getBoundingClientRect().left,
    ),
  );
  for (let i = 1; i < lefts.length; i++) {
    expect(lefts[i], `island ${i}`).toBeGreaterThan(lefts[i - 1] as number);
  }
  expect(await getText(page)).toBe(source);
});
