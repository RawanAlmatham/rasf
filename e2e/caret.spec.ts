// The caret in mixed-direction text (decision D-034): it stands
// where typing lands, carries a flag for the direction, Home and End follow
// the text as written, and the Windows direction keys switch the mode.

import { expect, test, type Page } from '@playwright/test';
import {
  caret,
  getSelection,
  getText,
  openPage,
  openText,
  typeIn,
  press,
  select,
  setText,
  type DirectionMode,
} from './support.ts';

const mode = (page: Page): Promise<DirectionMode> =>
  page.evaluate(() => window.rasf.editor.directionMode);
const flag = (page: Page) =>
  page.evaluate(
    () => (document.querySelector('.cm-editor') as Element).getAttribute('data-rasf-caret') ?? '',
  );
const leftOf = (page: Page, position: number, side: -1 | 1) =>
  page.evaluate(([p, s]) => window.rasf.editor.coordsAt(p, s)?.left ?? NaN, [
    position,
    side,
  ] as const);

test.describe('the caret stands where typing lands', () => {
  test('arriving from the left at an Arabic value, a typed letter appears at the caret', async ({
    page,
  }) => {
    await openText(page, '["الريا"]', 'a.json');
    await select(page, 0);
    await press(page, 'ArrowRight');
    const arrived = await press(page, 'ArrowRight');
    // On screen: just right of the opening quote. In the text: the end of the value.
    expect(arrived.head).toBe(7);
    expect(Math.abs(arrived.x - (await leftOf(page, 2, -1)))).toBeLessThan(1.5);

    await page.keyboard.type('ض');
    expect(await getText(page)).toBe('["الرياض"]');
    const after = await caret(page);
    expect(after.head).toBe(8);
    // The caret did not jump to the other end: it is still at the left edge.
    expect(Math.abs(after.x - arrived.x)).toBeLessThan(1.5);
  });

  test('arriving from the right, a typed letter appears at the caret too', async ({ page }) => {
    const source = '["رياض"]';
    await openText(page, source, 'a.json');
    await select(page, source.length);
    await press(page, 'ArrowLeft');
    const arrived = await press(page, 'ArrowLeft');
    // On screen: just left of the closing quote. In the text: the start of the value.
    expect(arrived.head).toBe(2);
    await page.keyboard.type('ال');
    expect(await getText(page)).toBe('["الرياض"]');
    const after = await caret(page);
    expect(after.head).toBe(4);
    // The new letters are between the caret and the closing quote.
    expect(after.x).toBeLessThan(await leftOf(page, 2, 1));
    expect(arrived.x).toBeGreaterThan(await leftOf(page, 5, 1));
  });

  test('Backspace at the left edge of an Arabic value removes the letter next to the caret', async ({
    page,
  }) => {
    await openText(page, '["الرياض"]', 'a.json');
    await select(page, 0);
    await press(page, 'ArrowRight');
    await press(page, 'ArrowRight');
    await page.keyboard.press('Backspace');
    expect(await getText(page)).toBe('["الريا"]');
  });

  test('a position set by the program is kept; only its side is chosen', async ({ page }) => {
    await openText(page, '["عرب abc عرب"]', 'a.json');
    await select(page, 2);
    const start = await caret(page);
    await select(page, 13);
    const end = await caret(page);
    expect(start.head).toBe(2);
    expect(end.head).toBe(13);
    // The start of the Arabic value is its right end; its end is its left end.
    expect(start.x).toBeGreaterThan(end.x);
  });

  test('a click next to the opening quote puts the caret at the end of the value', async ({
    page,
  }) => {
    await openText(page, '["الرياض"]', 'a.json');
    // The right edge of the opening quote, and a point just inside it.
    const quote = await page.evaluate(() => window.rasf.editor.coordsAt(2, -1));
    if (!quote) throw new Error('no coordinates');
    await page.mouse.click(quote.left - 2, (quote.top + quote.bottom) / 2);
    expect((await getSelection(page)).head).toBe(8);
    await page.keyboard.type('!');
    expect(await getText(page)).toBe('["الرياض!"]');
  });

  test('Up and Down keep the caret in its place on screen', async ({ page }) => {
    await openText(page, '["الرياض",\n "الدمام"]', 'a.json');
    await select(page, 0);
    await press(page, 'ArrowRight');
    const top = await press(page, 'ArrowRight');
    const down = await press(page, 'ArrowDown');
    expect(Math.abs(down.x - top.x)).toBeLessThan(12);
    const up = await press(page, 'ArrowUp');
    expect(Math.abs(up.x - top.x)).toBeLessThan(1.5);
    expect(up.head).toBe(top.head);
  });
});

// Lines that came up in testing: a line that starts or ends with a word of the
// other direction. End used to stop at the end of that word, in the middle
// of the line.
const EDGE_LINES = [
  'نظام 11 Windows',
  'أحمد, Sara, محمد, John, فاطمة',
  'int x = 5; // عدد العناصر',
  't("مرحبا", "عالم")',
  'Windows هو النظام الأكثر استخداماً.',
  'The word مرحبا',
  'أستخدم برنامج Photoshop كل يوم.',
];

/** Where the text of the line that starts at `from` is drawn, and which way it reads. */
const lineExtent = (page: Page, from: number, to: number) =>
  page.evaluate(
    ([a, b]) => {
      let left = Infinity;
      let right = -Infinity;
      for (let p = a; p < b; p++) {
        const one = window.rasf.editor.coordsAt(p, 1);
        const two = window.rasf.editor.coordsAt(p + 1, -1);
        if (!one || !two) continue;
        left = Math.min(left, one.left, two.left);
        right = Math.max(right, one.left, two.left);
      }
      const first = window.rasf.editor.coordsAt(a, 1);
      return {
        left,
        right,
        y: first ? (first.top + first.bottom) / 2 : 0,
        rtl: window.rasf.editor
          .blocks()
          .some((k) => k.direction === 'rtl' && a >= k.from && a <= k.to),
      };
    },
    [from, to] as const,
  );

for (const mode of ['auto', 'left', 'right'] as const) {
  test(`Home is the edge on the side the line starts from, End the other edge, whatever the line starts or ends with (${mode})`, async ({
    page,
  }) => {
    const source = EDGE_LINES.join('\n');
    await openText(page, source, 'a.txt');
    await page.evaluate((m) => window.rasf.editor.setDirectionMode(m), mode);
    let from = 0;
    for (const line of EDGE_LINES) {
      const to = from + line.length;
      const text = await lineExtent(page, from, to);
      for (const at of [from + 1, from + Math.floor(line.length / 2), to - 1]) {
        await select(page, at);
        const home = await press(page, 'Home');
        await select(page, at);
        const end = await press(page, 'End');
        // The side the line starts from: its own in Auto (a line read from
        // the right starts on the right), the one it was moved to otherwise.
        // Home is that edge of the line on screen and End the other one
        // (decision D-063), whatever order the text reads in.
        const homeOnRight = mode === 'auto' ? text.rtl : mode === 'right';
        expect(
          Math.abs(home.x - (homeOnRight ? text.right : text.left)),
          `Home in ${line}`,
        ).toBeLessThan(1.5);
        expect(
          Math.abs(end.x - (homeOnRight ? text.left : text.right)),
          `End in ${line}`,
        ).toBeLessThan(1.5);
        // In the text these are the two ends of the line: its start is on
        // the right when it reads from the right.
        expect(home.head, line).toBe(homeOnRight === text.rtl ? from : to);
        expect(end.head, line).toBe(homeOnRight === text.rtl ? to : from);
      }
      from = to + 1;
    }
  });

  test(`a click beside the text of a line goes to the end of the line on that side (${mode})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1100, height: 700 });
    const source = EDGE_LINES.join('\n');
    await openText(page, source, 'a.txt');
    await page.evaluate((m) => window.rasf.editor.setDirectionMode(m), mode);
    const content = await page.evaluate(() => {
      const r = (document.querySelector('.cm-content') as Element).getBoundingClientRect();
      return { left: r.left, right: r.right };
    });
    let from = 0;
    for (const line of EDGE_LINES) {
      const to = from + line.length;
      const text = await lineExtent(page, from, to);
      // On the left of the text, and on its right: just beside it, and at the edge of the room.
      for (const x of [text.left - 3, content.left + 1, text.right + 3, content.right - 2]) {
        if (x >= text.left && x <= text.right) continue;
        await page.mouse.click(x, text.y);
        const now = await caret(page);
        const onLeft = x < text.left;
        const wantEnd = text.rtl ? onLeft : !onLeft;
        expect(now.head, `${line}, click at ${Math.round(x)}`).toBe(wantEnd ? to : from);
        expect(Math.abs(now.x - (onLeft ? text.left : text.right)), `${line}, caret`).toBeLessThan(
          1.5,
        );
      }
      from = to + 1;
    }
  });
}

test('a drag down the left edge of left-aligned Arabic lines takes every line it passes', async ({
  page,
}) => {
  // Let go a little outside the text, the last line
  // was left out, because the place was taken for the START of that line.
  const lines = [
    'عدد الطلاب 250 طالباً.',
    'السعر 1,250.50 ريال.',
    'التاريخ 2026-12-05 والوقت 10:30.',
  ];
  await openText(page, lines.join('\n'), 'a.txt');
  await page.evaluate(() => window.rasf.editor.setDirectionMode('left'));
  const first = await lineExtent(page, 0, lines[0]?.length ?? 0);
  const lastFrom = (lines[0]?.length ?? 0) + (lines[1]?.length ?? 0) + 2;
  const last = await lineExtent(page, lastFrom, lastFrom + (lines[2]?.length ?? 0));
  for (const out of [2, 6]) {
    await select(page, 0);
    await page.mouse.move(first.left - out, first.y);
    await page.mouse.down();
    await page.mouse.move(first.left - out, (first.y + last.y) / 2, { steps: 4 });
    await page.mouse.move(last.left - out, last.y, { steps: 4 });
    await page.mouse.up();
    // From the end of the first line (its left end) to the end of the last.
    expect(await page.evaluate(() => window.rasf.editor.selectedText), `${out}px out`).toBe(
      `\n${lines[1] ?? ''}\n${lines[2] ?? ''}`,
    );
  }
});

test.describe('Home and End', () => {
  test('go to the start and the end of the line, in the text and on screen', async ({ page }) => {
    const source = 'مفتاح: قيمة # تعليق';
    await openText(page, source, 'a.yaml');
    await select(page, 8);
    expect((await press(page, 'Home')).head).toBe(0);
    expect((await press(page, 'End')).head).toBe(source.length);
    // A YAML line reads from the left: its start is its left end, also when
    // it starts with an Arabic key (decision D-058).
    await press(page, 'Home');
    const home = await caret(page);
    expect(home.x).toBeLessThan(await leftOf(page, 4, 1));
    expect(home.x).toBeLessThanOrEqual(await leftOf(page, 5, -1));
  });

  test('typing # after Home comments a YAML line out, even when it starts with Arabic', async ({
    page,
  }) => {
    await openText(page, 'مفتاح: قيمة', 'a.yaml');
    await select(page, 7);
    await page.keyboard.press('Home');
    await page.keyboard.type('# ');
    expect(await getText(page)).toBe('# مفتاح: قيمة');
  });

  test('on a right-to-left Markdown line Home is at the right edge and End at the left', async ({
    page,
  }) => {
    const source = 'هذه فقرة عربية قصيرة';
    await openText(page, source, 'a.md');
    await select(page, 5);
    const home = await press(page, 'Home');
    const end = await press(page, 'End');
    expect(home.head).toBe(0);
    expect(end.head).toBe(source.length);
    expect(home.x).toBeGreaterThan(end.x);
  });

  test('Shift + Home and Shift + End select to the ends of the line', async ({ page }) => {
    const source = '  "city": "الرياض",';
    await openText(page, source, 'a.json');
    // After the first letter of the Arabic word, which is drawn on its right.
    await select(page, 12);
    await page.keyboard.press('Shift+End');
    // What is drawn between the caret and the end of the line (decision D-053).
    expect((await getSelection(page)).head).toBe(source.length);
    expect(await page.evaluate(() => window.rasf.editor.selectedText)).toBe('ا",');
    await select(page, 12);
    await page.keyboard.press('Shift+Home');
    expect((await getSelection(page)).head).toBe(0);
    expect(await page.evaluate(() => window.rasf.editor.selectedText)).toBe('  "city": "لرياض');
  });

  test('in a wrapped line they stop at the row first', async ({ page }) => {
    await page.setViewportSize({ width: 600, height: 500 });
    const source = `["${'كلمة عربية طويلة '.repeat(14).trim()}"]`;
    await openText(page, source, 'a.json');
    const middle = Math.floor(source.length / 2);
    await select(page, middle);
    const home = await press(page, 'Home');
    expect(home.head).toBeGreaterThan(0);
    expect(home.head).toBeLessThan(middle);
    const end = await press(page, 'End');
    expect(end.head).toBeGreaterThan(middle);
    expect(end.head).toBeLessThan(source.length);
    // On the first row Home is the start of the line; on the last row End is its end.
    await select(page, 3);
    expect((await press(page, 'Home')).head).toBe(0);
    await select(page, source.length - 3);
    expect((await press(page, 'End')).head).toBe(source.length);
  });

  test('pressed again at the edge of a row, End goes on to the end of the line and Home to its start', async ({
    page,
  }) => {
    // Scenario 2.8: the second press did nothing.
    await page.setViewportSize({ width: 600, height: 500 });
    for (const [name, source] of [
      ['a.txt', 'كلمة عربية طويلة '.repeat(14).trim()],
      ['b.txt', 'a long English line '.repeat(14).trim()],
    ] as const) {
      await openText(page, source, name);
      const middle = Math.floor(source.length / 2);
      await select(page, middle);
      const row = await press(page, 'End');
      expect(row.head, name).toBeGreaterThan(middle);
      expect(row.head, name).toBeLessThan(source.length);
      // At once, with no pause between the two presses.
      await page.keyboard.press('End');
      const line = await press(page, 'End');
      expect(line.head, name).toBe(source.length);
      expect(line.top, name).toBeGreaterThan(row.top);

      await select(page, middle);
      const start = await press(page, 'Home');
      expect(start.head, name).toBeGreaterThan(0);
      expect(start.head, name).toBeLessThan(middle);
      const first = await press(page, 'Home');
      expect(first.head, name).toBe(0);
      expect(first.top, name).toBeLessThan(start.top);
    }
  });

  test('on a line moved to the other side, Shift with Home and End selects from the caret to that edge', async ({
    page,
  }) => {
    // Scenarios 2.3 and 2.6: in Left mode Home on an
    // Arabic line went to its right end, and selecting "from the start of
    // the line" started from the wrong end.
    const source = 'أستخدم برنامج Photoshop كل يوم.\nThis line is English.\n';
    await openText(page, source, 'a.txt');
    const arabic = source.indexOf('\n');
    for (const mode of ['left', 'right'] as const) {
      await page.evaluate((m) => window.rasf.editor.setDirectionMode(m), mode);
      for (const [from, to] of [
        [0, arabic],
        [arabic + 1, source.length - 1],
      ] as const) {
        const edges = await lineExtent(page, from, to);
        const label = `${mode}, line at ${String(from)}`;
        await select(page, from + 5);
        const home = await press(page, 'Home');
        expect(
          Math.abs(home.x - (mode === 'left' ? edges.left : edges.right)),
          `Home, ${label}`,
        ).toBeLessThan(1.5);
        // From that edge, Shift + End takes the whole line.
        await page.keyboard.press('Shift+End');
        expect(await page.evaluate(() => window.rasf.editor.selectedText), label).toBe(
          source.slice(from, to),
        );
        // And from the middle, Shift + Home takes what is between the caret and that edge.
        await select(page, from + 5);
        const middle = await caret(page);
        await page.keyboard.press('Shift+Home');
        const pieces = await page.evaluate(() => window.rasf.editor.selectedPieces);
        const chosen = await page.evaluate(
          ([a, b]) => {
            const out: { i: number; mid: number }[] = [];
            for (let i = a; i < b; i++) {
              const one = window.rasf.editor.coordsAt(i, 1);
              const two = window.rasf.editor.coordsAt(i + 1, -1);
              if (one && two) out.push({ i, mid: (one.left + two.left) / 2 });
            }
            return out;
          },
          [from, to] as const,
        );
        for (const { i, mid } of chosen) {
          const between = mode === 'left' ? mid < middle.x : mid > middle.x;
          const selected = pieces.some((p) => i >= p.from && i < p.to);
          expect(selected, `${label}, character ${String(i)}`).toBe(between);
        }
      }
    }
  });
});

test.describe('the flag on the caret', () => {
  test('points the way of the language that typing will give', async ({ page }) => {
    await openText(page, '{"city": "الرياض"}', 'a.json');
    // No word at the caret and no key pressed yet: the text at the caret.
    await select(page, 0);
    await expect.poll(() => flag(page)).toBe('ltr');
    // Inside the Arabic value: Arabic will be typed.
    await select(page, 13);
    await expect.poll(() => flag(page)).toBe('rtl');
    // Inside the Latin key: English.
    await select(page, 4);
    await expect.poll(() => flag(page)).toBe('ltr');
    // The switch on English: the flag says so, also inside the Arabic value.
    await typeIn(page, 'english');
    await select(page, 13);
    await expect.poll(() => flag(page)).toBe('ltr');
    await page.keyboard.type(' Riyadh');
    await expect.poll(() => flag(page)).toBe('ltr');
    // The switch on Arabic: also inside the Latin key.
    await typeIn(page, 'arabic');
    await select(page, 4);
    await expect.poll(() => flag(page)).toBe('rtl');
    await typeIn(page, 'caret');
    await expect.poll(() => flag(page)).toBe('ltr');
  });

  test('is there in a brand-new empty file, before anything is loaded', async ({ page }) => {
    await openPage(page);
    await page.locator('#empty-new').click();
    await expect.poll(() => flag(page)).toBe('ltr');
    await page.keyboard.type('ب');
    await expect.poll(() => flag(page)).toBe('rtl');
    // Leaving the file and coming back keeps the flag.
    await page.locator('#find').click();
    await page.keyboard.press('Escape');
    await expect.poll(() => flag(page)).toBe('rtl');
  });

  test('follows the mode where there is no letter to go by', async ({ page }) => {
    await openText(page, '{\n  \n}', 'a.json');
    await select(page, 4);
    await expect.poll(() => flag(page)).toBe('ltr');
    await page.evaluate(() => window.rasf.editor.setDirectionMode('right'));
    await expect.poll(() => flag(page)).toBe('rtl');
  });
});

test.describe('Ctrl + Shift, the Windows direction keys', () => {
  const chord = async (page: Page, shift: 'ShiftLeft' | 'ShiftRight') => {
    await page.keyboard.down('Control');
    await page.keyboard.down(shift);
    await page.keyboard.up(shift);
    await page.keyboard.up('Control');
  };

  test('Ctrl + Right Shift is Right mode, Ctrl + Left Shift is Left mode', async ({ page }) => {
    await openText(page, '{"city": "الرياض"}', 'a.json');
    await select(page, 5);
    const before = await getSelection(page);
    expect(await mode(page)).toBe('auto');
    await chord(page, 'ShiftRight');
    expect(await mode(page)).toBe('right');
    await chord(page, 'ShiftLeft');
    expect(await mode(page)).toBe('left');
    // Nothing else moved or changed.
    expect(await getSelection(page)).toEqual(before);
    expect(await getText(page)).toBe('{"city": "الرياض"}');
  });

  test('other uses of Ctrl and Shift do not switch the mode or move the caret', async ({
    page,
  }) => {
    await openText(page, '{"city": "الرياض"}', 'a.json');
    await select(page, 5);
    const before = await getSelection(page);
    // Shift alone, Ctrl alone, and Alt + Shift (the keyboard-language key on Windows).
    await page.keyboard.press('Shift');
    await page.keyboard.press('Control');
    await page.keyboard.press('Alt+Shift');
    await page.keyboard.press('Shift+Alt');
    expect(await mode(page)).toBe('auto');
    expect(await getSelection(page)).toEqual(before);
    // A shortcut with a third key between the two: Ctrl + Shift + Z, which is redo.
    await page.keyboard.type('x');
    await page.keyboard.press('Control+z');
    expect(await getText(page)).toBe('{"city": "الرياض"}');
    await page.keyboard.press('Control+Shift+z');
    expect(await mode(page)).toBe('auto');
    expect(await getText(page)).toBe('{"citxy": "الرياض"}');
    // Ctrl + Y, the Windows key for redo, works as well.
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+y');
    expect(await getText(page)).toBe('{"citxy": "الرياض"}');
  });

  test('a direction the browser sets on the text is put back', async ({ page }) => {
    await openText(page, '{"city": "الرياض"}', 'a.json');
    await page.evaluate(() => {
      (document.querySelector('.cm-content') as Element).setAttribute('dir', 'rtl');
    });
    await expect(page.locator('.cm-content')).toHaveAttribute('dir', 'ltr');
    expect(await mode(page)).toBe('auto');
  });
});

test.describe('input methods and keyboard switching', () => {
  test('text composed with an input method goes in at the caret, which stays in place', async ({
    page,
    browserName,
  }) => {
    // It drives the input method through Chromium's own interface (CDP).
    test.skip(browserName !== 'chromium', 'Input methods are driven through CDP, Chromium only');
    await openText(page, '["مرحبا"]', 'a.json');
    await select(page, 0);
    await press(page, 'ArrowRight');
    const before = await press(page, 'ArrowRight');
    const cdp = await page.context().newCDPSession(page);
    // A composition in progress, then the finished word.
    await cdp.send('Input.imeSetComposition', { text: ' بك', selectionStart: 3, selectionEnd: 3 });
    await cdp.send('Input.imeSetComposition', { text: ' بكم', selectionStart: 4, selectionEnd: 4 });
    await cdp.send('Input.insertText', { text: ' بكم' });
    await expect.poll(() => getText(page)).toBe('["مرحبا بكم"]');
    const after = await caret(page);
    expect(after.head).toBe(11);
    // Still at the left edge of the value, where the word was added.
    expect(Math.abs(after.x - before.x)).toBeLessThan(1.5);
  });

  test('switching the keyboard language between letters keeps the caret', async ({ page }) => {
    await setTextAndFocus(page, '[""]', 'a.json', 2);
    await page.keyboard.type('نص');
    await page.keyboard.press('Alt+Shift');
    await page.keyboard.type(' text');
    await page.keyboard.press('Alt+Shift');
    await page.keyboard.type(' نص');
    expect(await getText(page)).toBe('["نص text نص"]');
    expect((await getSelection(page)).head).toBe(12);
  });
});

test.describe('numbers inside Arabic text', () => {
  test('digits typed into a number keep their order, on screen and in the file', async ({
    page,
  }) => {
    // Offsets: the number 120 is at 8 to 11.
    await openText(page, '["السعر 120 ريال"]', 'a.json');
    await select(page, 11);
    await page.keyboard.type('5');
    expect(await getText(page)).toBe('["السعر 1205 ريال"]');
    expect((await getSelection(page)).head).toBe(12);
    // A number reads left to right even inside Arabic: the 5 is right of the 0.
    expect(await leftOf(page, 11, 1)).toBeGreaterThan(await leftOf(page, 10, 1));

    await select(page, 8);
    await page.keyboard.type('9');
    expect(await getText(page)).toBe('["السعر 91205 ريال"]');
    expect(await leftOf(page, 8, 1)).toBeLessThan(await leftOf(page, 9, 1));

    await select(page, 13);
    await page.keyboard.press('Backspace');
    expect(await getText(page)).toBe('["السعر 9120 ريال"]');
    await select(page, 8);
    await page.keyboard.press('Delete');
    expect(await getText(page)).toBe('["السعر 120 ريال"]');
  });
});

async function setTextAndFocus(page: Page, text: string, file: string, position: number) {
  await openText(page, text, file);
  await setText(page, text, file);
  await select(page, position);
}
