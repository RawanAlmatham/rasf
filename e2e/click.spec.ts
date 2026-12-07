// Click placement (operation OP-003): a click puts the caret at the character
// edge nearest to the pointer, whatever the direction of the text there.
//
// Pixels are used only to choose where to click; the assertion is the offset.

import { expect, test } from '@playwright/test';
import { caretCases } from './caret-cases.ts';
import { caret, clusterEdges, openPage, setText, type Rect } from './support.ts';

/**
 * After a click aimed at one edge of a character: the caret is at that
 * offset, or at another offset drawn at the very same place (where two
 * directions meet, one place on screen belongs to two offsets).
 */
async function expectCaretAt(
  page: import('@playwright/test').Page,
  offset: number,
  x: number,
  label: string,
): Promise<void> {
  const after = await caret(page);
  if (after.head === offset) return;
  expect(Math.abs(after.x - x), `${label}: got offset ${after.head}`).toBeLessThanOrEqual(1.5);
}

for (const item of caretCases) {
  test(`${item.id} click: ${item.what}`, async ({ page, browserName }) => {
    // WebKit gives the mouse whole pixels, and measures a letter to whole
    // pixels too: a quarter of the way into a letter four pixels wide is no
    // longer on the side that was aimed at. There a letter needs six.
    const tooNarrow = browserName === 'webkit' ? 6 : 3;
    await openPage(page);
    await setText(page, item.text, item.file);
    const edges = clusterEdges(item.text);

    for (let i = 0; i + 1 < edges.length; i++) {
      const from = edges[i] as number;
      const to = edges[i + 1] as number;
      // The two sides of the character: where it starts and where it ends.
      const [start, end] = await page.evaluate(
        ([a, b]) => [window.rasf.editor.coordsAt(a, 1), window.rasf.editor.coordsAt(b, -1)],
        [from, to] as const,
      );
      if (!start || !end) throw new Error(`No coordinates for character at ${from}`);
      const width = (end as Rect).left - (start as Rect).left;
      if (Math.abs(width) < tooNarrow) continue; // nothing to aim at
      const y = ((start as Rect).top + (start as Rect).bottom) / 2;

      await page.mouse.click((start as Rect).left + width * 0.25, y);
      await expectCaretAt(page, from, (start as Rect).left, `near the start of character ${from}`);
      await page.mouse.click((start as Rect).left + width * 0.75, y);
      await expectCaretAt(page, to, (end as Rect).left, `near the end of character ${from}`);
    }
  });
}

test('a click beyond the end of a line lands at the line end', async ({ page }) => {
  await openPage(page);
  const text = '["عرب"]\n["abc"]';
  await setText(page, text, 'a.json');
  const end = await page.evaluate(() => window.rasf.editor.coordsAt(7, -1));
  if (!end) throw new Error('No coordinates');
  await page.mouse.click(end.left + 200, (end.top + end.bottom) / 2);
  expect((await caret(page)).head).toBe(7);
});
