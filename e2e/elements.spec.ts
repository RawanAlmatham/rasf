// An element on one line is one unit, drawn as it is written (decision
// D-062): the opening tag on the left, the closing tag on the right,
// what is between them in its own order. And XML in Right mode: every line
// reads as in Auto and starts from the right.

import { expect, test, type Page } from '@playwright/test';
import {
  getBytes,
  getHead,
  getText,
  lineDirections,
  openPage,
  openText,
  select,
  setText,
  sweepLine,
  typeIn,
  type CaretStep,
} from './support.ts';

/** Left and right edge on screen of the first place `piece` is written at. */
const boxOf = (page: Page, piece: string, nth = 0) =>
  page.evaluate(
    ([wanted, skip]) => {
      const text = window.rasf.editor.text;
      let at = -1;
      for (let i = 0; i <= skip; i++) at = text.indexOf(wanted, at + 1);
      let left = Infinity;
      let right = -Infinity;
      for (let i = 0; i < wanted.length; i++) {
        const a = window.rasf.editor.coordsAt(at + i, 1);
        const b = window.rasf.editor.coordsAt(at + i + 1, -1);
        if (!a || !b) continue;
        left = Math.min(left, a.left, b.left);
        right = Math.max(right, a.right, b.right);
      }
      return { at, left, right };
    },
    [piece, nth] as const,
  );

/** The pieces in the order they stand on screen, from the left. */
async function onScreen(page: Page, pieces: string[]): Promise<string[]> {
  const boxes = await Promise.all(pieces.map(async (p) => ({ p, box: await boxOf(page, p) })));
  return boxes.sort((a, b) => a.box.left - b.box.left).map((b) => b.p);
}

test.describe('an element inside text read from the right', () => {
  test('a value that is one element is drawn as it is written', async ({ page }) => {
    // Found in testing: the two tags looked the wrong way round.
    const source = '{"hello": "<b>السلام عليكم</b>"}';
    await openText(page, source, 'a.json');
    const bytes = await getBytes(page);
    expect(await onScreen(page, ['<b>', 'السلام', '</b>'])).toEqual(['<b>', 'السلام', '</b>']);
    // The Arabic between the tags still reads from the right.
    expect(await onScreen(page, ['السلام', 'عليكم'])).toEqual(['عليكم', 'السلام']);
    expect(await getText(page)).toBe(source);
    expect(await getBytes(page)).toEqual(bytes);
  });

  test('the sentence keeps its order, and each element in it reads as it is written', async ({
    page,
  }) => {
    const source = '{"a": "اضغط <b>حفظ</b> ثم افتح <a href=\\"/help\\">المساعدة</a>."}';
    await openText(page, source, 'a.json');
    // From the left: the end of the sentence first, its start last.
    expect(
      await onScreen(page, ['اضغط', '<b>', 'حفظ', '</b>', 'ثم', '<a ', 'المساعدة', '</a>']),
    ).toEqual(['<a ', 'المساعدة', '</a>', 'ثم', '<b>', 'حفظ', '</b>', 'اضغط']);
  });

  test('the same in XML, in plain text and in a Markdown paragraph', async ({ page }) => {
    await openPage(page);
    for (const [file, text] of [
      ['a.xml', '<p>أنت توافق على <b>الشروط</b> و<i>سياسة الخصوصية</i>.</p>'],
      ['a.txt', 'أنت توافق على <b>الشروط</b> و<i>سياسة الخصوصية</i>.'],
      ['a.md', 'أنت توافق على <b>الشروط</b> و<i>سياسة الخصوصية</i>.\n'],
    ] as const) {
      await setText(page, text, file);
      await expect
        .poll(() => onScreen(page, ['توافق', '<b>', 'الشروط', '</b>', '<i>', 'سياسة', '</i>']), {
          message: file,
        })
        .toEqual(['<i>', 'سياسة', '</i>', '<b>', 'الشروط', '</b>', 'توافق']);
      expect(await onScreen(page, ['سياسة', 'الخصوصية']), file).toEqual(['الخصوصية', 'سياسة']);
    }
  });

  test('typing a space beside a tag moves nothing', async ({ page }) => {
    // Found in testing: the time and the tag were one unit, and a space typed
    // between them sent the tag to the other side of the time.
    const source = '<p>يبدأ العمل الساعة 9:00 AM<br/>وينتهي الساعة 5:30 PM.</p>';
    await openText(page, source, 'a.xml');
    await typeIn(page, 'english');
    const order = ['وينتهي', '<br/>', '9:00 AM', 'العمل'];
    expect(await onScreen(page, order)).toEqual(order);
    await select(page, source.indexOf('<br/>'));
    await page.keyboard.press('Space');
    expect(await getText(page)).toBe(source.replace('AM<br/>', 'AM <br/>'));
    expect(await onScreen(page, order)).toEqual(order);
    await page.keyboard.press('Control+z');
    await select(page, source.indexOf('9:00'));
    await page.keyboard.press('Space');
    expect(await onScreen(page, order)).toEqual(order);
  });

  test('a click at either end of what an element holds types where the caret is drawn', async ({
    page,
  }) => {
    const source = '<p>هذا نص <b>مهم</b> جدا</p>';
    await openText(page, source, 'a.xml');
    const word = await boxOf(page, 'مهم');
    const y = await page.evaluate((at) => {
      const rect = window.rasf.editor.coordsAt(at, 1);
      return rect ? (rect.top + rect.bottom) / 2 : 0;
    }, word.at);
    const end = word.at + 3;

    // Its left end on screen is the end of the word, also when the click
    // falls on the tag beside it.
    for (const x of [word.left + 1, word.left - 2]) {
      await page.mouse.click(x, y);
      expect(await getHead(page), `x ${String(x)}`).toBe(end);
    }
    await page.keyboard.insertText('ة');
    expect(await getText(page)).toBe(source.replace('مهم', 'مهمة'));
    await page.keyboard.press('Control+z');

    // Its right end is the start of the word.
    for (const x of [word.right - 1, word.right + 2]) {
      await page.mouse.click(x, y);
      expect(await getHead(page), `x ${String(x)}`).toBe(word.at);
    }
    await page.keyboard.insertText('ال');
    expect(await getText(page)).toBe(source.replace('مهم', 'المهم'));
    // The new letters joined the word between the two tags.
    expect(await onScreen(page, ['<b>', 'المهم', '</b>'])).toEqual(['<b>', 'المهم', '</b>']);
  });

  test('a tag beside a number: the arrows stop at every place on screen, both ways', async ({
    page,
  }) => {
    await openPage(page);
    const text = '<p>الساعة 9:00 AM<br/>وينتهي</p>';
    const offset = 2;
    await setText(page, `\n\n${text}\n\n`, 'a.xml');
    const sweep = await sweepLine(page, offset, offset + text.length, await lineDirections(page));
    const xs = (steps: CaretStep[]): number[] => steps.map((s) => Math.round(s.x));
    // Always to the right on the way there, always to the left on the way back.
    const forward = xs(sweep.forward);
    expect([...forward].sort((a, b) => a - b)).toEqual(forward);
    // The same places on the way back. Within a pixel: where two directions
    // meet, WebKit measures the one place from its two sides a pixel apart.
    const back = xs(sweep.backward).reverse();
    expect(back.length).toBe(forward.length);
    back.forEach((x, i) =>
      expect(Math.abs(x - (forward[i] as number)), `stop ${String(i)}`).toBeLessThanOrEqual(1),
    );
    // Every position of the text is reached, one way or the other.
    const reached = new Set([...sweep.forward, ...sweep.backward].map((s) => s.head - offset));
    for (let i = 0; i <= text.length; i++)
      expect(reached.has(i), `position ${String(i)}`).toBe(true);
  });
});

test.describe('XML in Right mode', () => {
  const source = [
    '<resources>',
    '    <string name="app_name">رصف</string>',
    '    <مقالة xml:lang="ar" dir="rtl" رقم="42">نص</مقالة>',
    '</resources>',
    '',
  ].join('\n');

  test('every line reads as in Auto and starts from the right', async ({ page }) => {
    await openText(page, source, 'a.xml');
    const bytes = await getBytes(page);
    const pieces = ['<string', 'name=', '"app_name"', 'رصف', '</string>'];
    const names = ['مقالة', 'xml:lang', 'dir=', '"rtl"', 'رقم', '"42"'];
    const auto = [await onScreen(page, pieces), await onScreen(page, names)];
    expect(auto).toEqual([pieces, names]);

    await page.evaluate(() => window.rasf.editor.setDirectionMode('right'));
    await expect
      .poll(() =>
        page
          .locator('.cm-line')
          .nth(1)
          .evaluate((l) => getComputedStyle(l).textAlign),
      )
      .toBe('right');
    expect([await onScreen(page, pieces), await onScreen(page, names)]).toEqual(auto);
    // The line itself still runs left to right: a tag is never mirrored.
    expect(
      await page
        .locator('.cm-line')
        .nth(1)
        .evaluate((l) => getComputedStyle(l).direction),
    ).toBe('ltr');

    // It ends at the right edge, and its indentation is on the right.
    const edge = await page.locator('.cm-content').evaluate((c) => c.getBoundingClientRect().right);
    const outer = await boxOf(page, '<resources>');
    const inner = await boxOf(page, '</string>');
    expect(edge - outer.right).toBeLessThan(40);
    expect(outer.right - inner.right).toBeGreaterThan(20);
    expect(await getBytes(page)).toEqual(bytes);
  });

  test('a tag can be typed: its brackets are drawn as they are typed', async ({ page }) => {
    // Found in testing: in Right mode "<" was drawn as ">".
    await openText(page, '<a>\n\n</a>\n', 'a.xml');
    await typeIn(page, 'english');
    await page.evaluate(() => window.rasf.editor.setDirectionMode('right'));
    await select(page, 4);
    await page.keyboard.type('<b>x</b>');
    expect(await getText(page)).toBe('<a>\n<b>x</b>\n</a>\n');
    expect(
      await page
        .locator('.cm-line')
        .nth(1)
        .evaluate((l) => getComputedStyle(l).direction),
    ).toBe('ltr');
    expect(await onScreen(page, ['<b>', 'x', '</b>'])).toEqual(['<b>', 'x', '</b>']);
    // The first character typed stands at the left end of what was typed.
    const open = await boxOf(page, '<b>');
    const close = await boxOf(page, '</b>');
    expect(open.left).toBeLessThan(close.left);
  });
});
