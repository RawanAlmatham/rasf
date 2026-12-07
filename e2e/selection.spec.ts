// Selection (operations OP-008 to OP-010, decision D-053).
//
// A selection is what lies between two places on screen: what the mouse
// passed over, or what Shift and the movement keys walked over. On screen it
// is always one joined shape. In the text it can be several pieces; they are
// one selection. Chromium only (decision D-028).

import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import {
  caret,
  getSelection,
  getText,
  openPage,
  pasteText,
  press,
  select,
  setText,
  typeIn,
  type DirectionMode,
  type Rect,
} from './support.ts';

// The clipboard permissions are Chromium's names; WebKit and Firefox refuse them.
test.use({
  permissions: async ({ browserName }, use) =>
    use(browserName === 'chromium' ? ['clipboard-read', 'clipboard-write'] : []),
});

const modifier = process.platform === 'darwin' ? 'Meta' : 'Control';

const at = async (page: Page, pos: number, side: -1 | 1): Promise<Rect> => {
  const rect = await page.evaluate(([p, s]) => window.rasf.editor.coordsAt(p, s), [
    pos,
    side,
  ] as const);
  if (!rect) throw new Error('No coordinates');
  return rect;
};

const selectedText = (page: Page): Promise<string> =>
  page.evaluate(() => window.rasf.editor.selectedText);
const pieces = (page: Page): Promise<[number, number][]> =>
  page.evaluate(() => window.rasf.editor.selectedPieces.map((p) => [p.from, p.to]));
const setMode = (page: Page, mode: DirectionMode): Promise<void> =>
  page.evaluate((m) => window.rasf.editor.setDirectionMode(m), mode);

/**
 * Waits until the highlight of the selection that is there now has been drawn. The editor draws
 * it in the frame after the selection changes; a fixed wait read the frame before on WebKit,
 * which showed the selection of the last mouse move but one.
 */
const drawn = (page: Page): Promise<void> =>
  page.evaluate(
    () =>
      new Promise<void>((done) => {
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 20)));
      }),
  );

/**
 * How far a character's edge may be from a place and still count as at it. WebKit measures a
 * letter of a joined word as a box rounded outward to whole pixels, so an edge can be most of a
 * pixel from where the neighbouring text says it is.
 */
const NEAR = 1.1;

/** The highlight on screen: its two outer edges, and how much of the way between them it covers. */
async function highlight(page: Page): Promise<{ left: number; right: number; covered: number }> {
  await drawn(page);
  return page.evaluate(() => {
    const rects = Array.from(document.querySelectorAll('.rasf-selection'))
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 0)
      .sort((a, b) => a.left - b.left);
    let covered = 0;
    let reach = -Infinity;
    for (const r of rects) {
      covered += Math.max(0, r.right - Math.max(r.left, reach));
      reach = Math.max(reach, r.right);
    }
    return {
      left: rects.length ? Math.min(...rects.map((r) => r.left)) : NaN,
      right: rects.length ? Math.max(...rects.map((r) => r.right)) : NaN,
      covered,
    };
  });
}

/** Presses the mouse at one place on a row, moves it to another, and lets go. */
async function drag(page: Page, x0: number, x1: number, y: number, y1 = y): Promise<void> {
  await page.mouse.move(x0, y);
  await page.mouse.down();
  await page.mouse.move((x0 + x1) / 2, (y + y1) / 2, { steps: 5 });
  await page.mouse.move(x1, y1, { steps: 5 });
  await page.mouse.up();
}

/** The highlight has no gap, and runs from one given place to the other. */
function expectSolid(
  shown: { left: number; right: number; covered: number },
  x0: number,
  x1: number,
  label = '',
): void {
  expect(shown.left, `${label} left edge`).toBeCloseTo(Math.min(x0, x1), 0);
  expect(shown.right, `${label} right edge`).toBeCloseTo(Math.max(x0, x1), 0);
  expect(shown.covered, `${label} no gap`).toBeCloseTo(Math.abs(x1 - x0), 0);
}

const MIXED = 'abc عرب def';

test('SEL-01 Shift+arrow selects what the caret walks over, one character at a time', async ({
  page,
}) => {
  await openPage(page);
  await setText(page, MIXED, 'a.txt');
  await select(page, 0);
  await press(page, 'ArrowRight');
  await press(page, 'ArrowRight');
  const start = (await at(page, 2, 1)).left;
  const seen: string[] = [];
  for (let i = 0; i < 6; i++) {
    const step = await press(page, 'Shift+ArrowRight');
    seen.push(await selectedText(page));
    // No gap between where the selection started and where the caret is.
    expectSolid(await highlight(page), start, step.x, `step ${i + 1}`);
  }
  // The Arabic word is entered from its left, which is its last letter.
  expect(seen).toEqual(['c', 'c ', 'c ب', 'c رب', 'c عرب', 'c عرب ']);
  // Back again shrinks it the same way.
  await press(page, 'Shift+ArrowLeft');
  expect(await selectedText(page)).toBe('c عرب');
  await press(page, 'Shift+ArrowLeft');
  expect(await selectedText(page)).toBe('c رب');
  expect(await pieces(page)).toEqual([
    [2, 4],
    [5, 7],
  ]);
});

test('SEL-02 Shift+arrow inside a JSON string: the highlight follows the caret', async ({
  page,
}) => {
  await openPage(page);
  await setText(page, '["عرب abc عرب"]', 'a.json');
  await select(page, 0);
  await press(page, 'ArrowRight');
  const from = await press(page, 'ArrowRight');
  let last = '';
  for (let i = 0; i < 9; i++) {
    const step = await press(page, 'Shift+ArrowRight');
    const text = await selectedText(page);
    expect(text.length, `step ${i + 1}`).toBe(last.length + 1);
    last = text;
    expectSolid(await highlight(page), from.x, step.x, `step ${i + 1}`);
  }
});

test('SEL-03 double-click selects exactly one word, Arabic or English', async ({ page }) => {
  await openPage(page);
  await setText(page, '["عرب abc"]', 'a.json');
  const middleOf = async (from: number, to: number): Promise<{ x: number; y: number }> => {
    const a = await at(page, from, 1);
    const b = await at(page, to, -1);
    return { x: (a.left + b.left) / 2, y: (a.top + a.bottom) / 2 };
  };
  const arabic = await middleOf(3, 4);
  await page.mouse.dblclick(arabic.x, arabic.y);
  let { anchor, head } = await getSelection(page);
  expect([Math.min(anchor, head), Math.max(anchor, head)]).toEqual([2, 5]);

  const english = await middleOf(7, 8);
  await page.mouse.dblclick(english.x, english.y);
  ({ anchor, head } = await getSelection(page));
  expect([Math.min(anchor, head), Math.max(anchor, head)]).toEqual([6, 9]);
});

test('SEL-04 dragging from English into Arabic selects what the mouse passed over', async ({
  page,
}) => {
  await openPage(page);
  await setText(page, MIXED, 'a.txt');
  const start = await at(page, 1, 1);
  // Between the first and the second letter of the Arabic word.
  const end = await at(page, 5, 1);
  const y = (start.top + start.bottom) / 2;
  await drag(page, start.left, end.left, y);
  // "bc ", and the two letters of the word that are drawn on its left.
  expect(await selectedText(page)).toBe('bc رب');
  expect(await pieces(page)).toEqual([
    [1, 4],
    [5, 7],
  ]);
  expectSolid(await highlight(page), start.left, end.left);
});

test('SEL-05 Shift+End and Shift+Home select to the two ends of the line on screen', async ({
  page,
}) => {
  await openPage(page);
  const text = '{\n  "title": "المملكة",\n  "n": 1\n}';
  await setText(page, text, 'a.json');
  const lineFrom = 2;
  const lineTo = text.indexOf('\n', lineFrom);
  // After the first letter of the Arabic word, which is drawn on its right.
  await select(page, lineFrom + 13);
  const caret = (await at(page, lineFrom + 13, -1)).left;
  const end = await press(page, 'Shift+End');
  expect(end.head).toBe(lineTo);
  // What is drawn between the caret and the end of the line: the first
  // letter, the closing quote and the comma. One joined piece on screen.
  expect(await selectedText(page)).toBe('ا",');
  expectSolid(await highlight(page), caret, end.x);

  await select(page, lineFrom + 13);
  const home = await press(page, 'Shift+Home');
  expect(home.head).toBe(lineFrom);
  expect(await selectedText(page)).toBe('  "title": "لمملكة');
  expectSolid(await highlight(page), caret, home.x);

  await press(page, `${modifier}+a`);
  expect(await getSelection(page)).toEqual({ anchor: 0, head: text.length });
});

const SENTENCE = 'أستخدم برنامج Photoshop كل يوم.';

test('SEL-06 a drag from the start of an Arabic sentence into a Latin word', async ({ page }) => {
  await openPage(page);
  await setText(page, SENTENCE, 'a.txt');
  const start = await at(page, 0, 1);
  // Between "Photo" and "shop".
  const end = await at(page, SENTENCE.indexOf('shop'), -1);
  const y = (start.top + start.bottom) / 2;
  await drag(page, start.left, end.left, y);
  // The Arabic words and the half of the word the mouse reached.
  expect(await selectedText(page)).toBe('أستخدم برنامج shop');
  expectSolid(await highlight(page), start.left, end.left);
});

for (const mode of ['auto', 'left', 'right'] as const) {
  test(`SEL-07 a drag over a whole line selects the whole line (${mode})`, async ({ page }) => {
    await openPage(page);
    const lines = [SENTENCE, 'Windows هو النظام الأكثر استخداماً.', 'مرحبا is the first word.'];
    await setText(page, lines.join('\n'), 'a.txt');
    await setMode(page, mode);
    const text = await getText(page);
    let from = 0;
    for (const line of lines) {
      // The two ends of the line on screen, whatever its order.
      const xs: number[] = [];
      for (let p = from; p <= from + line.length; p++) {
        xs.push((await at(page, p, p === from ? 1 : -1)).left);
      }
      const y = await at(page, from, 1).then((r) => (r.top + r.bottom) / 2);
      const left = Math.min(...xs);
      const right = Math.max(...xs);
      await select(page, text.length);
      await drag(page, right + 3, left - 3, y);
      expect(await selectedText(page), `${line} right to left`).toBe(line);
      await select(page, text.length);
      await drag(page, left - 3, right + 3, y);
      expect(await selectedText(page), `${line} left to right`).toBe(line);
      from += line.length + 1;
    }
  });
}

test('SEL-08 over several lines: the first row to its end, the last row from its start', async ({
  page,
}) => {
  await openPage(page);
  const text = `${MIXED}\nسطر ثان second`;
  await setText(page, text, 'a.txt');
  // From inside the Arabic word of the first line (which reads left to
  // right) to the left end of the second line (which reads right to left).
  const start = await at(page, 5, 1);
  const end = await at(page, text.indexOf('second'), 1);
  // The left end of "second" is also where the line itself ends, and at the
  // very edge the engines do not take the same one of the two: a pixel inside
  // the word there is no doubt.
  await drag(
    page,
    start.left,
    end.left + 1,
    (start.top + start.bottom) / 2,
    (end.top + end.bottom) / 2,
  );
  // First line: what is drawn from the place to the right end. Second line: all of it.
  expect(await selectedText(page)).toBe('ع def\nسطر ثان second');
  // (The caret stands inside the last stretch, at the start of "second": the
  // stretch is kept as two pieces so that one of them ends at the caret.)
  const second = text.indexOf('second');
  expect(await pieces(page)).toEqual([
    [4, 5],
    [7, second],
    [second, text.length],
  ]);
});

test('SEL-09 copy takes the pieces in the order they are read', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit does not let a test page read the clipboard');
  await openPage(page);
  await setText(page, MIXED, 'a.txt');
  const start = await at(page, 1, 1);
  const end = await at(page, 5, 1);
  await drag(page, start.left, end.left, (start.top + start.bottom) / 2);
  await page.keyboard.press('Control+c');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('bc رب');
  // Cut removes them all and leaves one caret.
  await page.keyboard.press('Control+x');
  expect(await getText(page)).toBe('aع def');
  expect(await pieces(page)).toEqual([]);
  await page.keyboard.press('Control+z');
  expect(await getText(page)).toBe(MIXED);
});

test('SEL-10 typing over a selection of two pieces removes both and writes once', async ({
  page,
}) => {
  await openPage(page);
  await setText(page, MIXED, 'a.txt');
  await typeIn(page, 'english');
  const start = await at(page, 1, 1);
  const end = await at(page, 5, 1);
  const y = (start.top + start.bottom) / 2;
  await drag(page, start.left, end.left, y);
  await page.keyboard.type('X');
  // Written where the caret stood: at the end the mouse was let go at.
  expect(await getText(page)).toBe('aعX def');
  expect(await getSelection(page)).toEqual({ anchor: 3, head: 3 });
  await page.keyboard.type('Y');
  expect(await getText(page)).toBe('aعXY def');
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  expect(await getText(page)).toBe(MIXED);

  // Enter, Backspace and a paste: the same.
  await drag(page, start.left, end.left, y);
  await page.keyboard.press('Backspace');
  expect(await getText(page)).toBe('aع def');
  expect(await pieces(page)).toEqual([]);
  await page.keyboard.press('Control+z');
  await drag(page, start.left, end.left, y);
  await pasteText(page, '1\n2');
  expect(await getText(page)).toBe('aع1\n2 def');
  await page.keyboard.press('Control+z');
  expect(await getText(page)).toBe(MIXED);

  // A letter the editor writes itself for the key (decision D-060): the same.
  await typeIn(page, 'arabic');
  await drag(page, start.left, end.left, y);
  expect((await pieces(page)).length).toBe(2);
  await page.keyboard.press('KeyA');
  expect(await getText(page)).toBe('aعش def');
});

test('SEL-10b a paste over two pieces writes the pasted text once, whatever its lines', async ({
  page,
}) => {
  await openPage(page);
  await setText(page, MIXED, 'a.txt');
  const start = await at(page, 1, 1);
  const end = await at(page, 5, 1);
  const y = (start.top + start.bottom) / 2;
  // As many lines as pieces, and the lines the same: both are written.
  // (One line was written: the edit alone cannot tell "-" from "-\n-".)
  // A line break alone is written too (it was lost, and both pieces with it).
  for (const pasted of ['-\n-', '\n', '-', 'x\ny\nz', '\n\n', 'سطر\nline']) {
    await drag(page, start.left, end.left, y);
    expect((await pieces(page)).length, pasted).toBe(2);
    await pasteText(page, pasted);
    expect(await getText(page), JSON.stringify(pasted)).toBe(`aع${pasted} def`);
    // One caret, after the pasted text.
    expect(await pieces(page)).toEqual([]);
    expect(await getSelection(page)).toEqual({
      anchor: 2 + pasted.length,
      head: 2 + pasted.length,
    });
    // One step back takes the paste away and brings both pieces back.
    await page.keyboard.press('Control+z');
    expect(await getText(page)).toBe(MIXED);
  }

  // Pieces that touch (the caret stands where they meet): typing and a paste write once.
  await setText(page, SENTENCE, 'a.txt');
  const from = await at(page, 0, 1);
  const shop = SENTENCE.indexOf('shop');
  const to = await at(page, shop, -1);
  await drag(page, from.left, to.left, (from.top + from.bottom) / 2);
  const selected = await pieces(page);
  expect(selected.length).toBeGreaterThan(1);
  const removed = selected.reduce((sum, [a, b]) => sum + (b - a), 0);
  await page.keyboard.type('X');
  expect((await getText(page)).length).toBe(SENTENCE.length - removed + 1);
  await page.keyboard.press('Control+z');
  expect(await getText(page)).toBe(SENTENCE);
  await drag(page, from.left, to.left, (from.top + from.bottom) / 2);
  await pasteText(page, 'X\nX');
  expect((await getText(page)).length).toBe(SENTENCE.length - removed + 3);
  expect((await getText(page)).split('X\nX').length).toBe(2);
});

test('SEL-11 a triple click selects the line, without its line break', async ({ page }) => {
  await openPage(page);
  const text = `${SENTENCE}\nسطر ثان`;
  await setText(page, text, 'a.txt');
  const middle = await at(page, 10, 1);
  await page.mouse.click(middle.left, (middle.top + middle.bottom) / 2, { clickCount: 3 });
  expect(await getSelection(page)).toEqual({ anchor: 0, head: SENTENCE.length });
  expect(await selectedText(page)).toBe(SENTENCE);
  // Nothing of the next line is highlighted.
  const next = await at(page, SENTENCE.length + 1, 1);
  const rows = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.rasf-selection')).map(
      (el) => el.getBoundingClientRect().top,
    ),
  );
  for (const top of rows) expect(top).toBeLessThan(next.top - 2);
});

test('SEL-12 an arrow key leaves the selection at its end on that side', async ({ page }) => {
  await openPage(page);
  await setText(page, MIXED, 'a.txt');
  const start = await at(page, 1, 1);
  const end = await at(page, 5, 1);
  const y = (start.top + start.bottom) / 2;
  await drag(page, start.left, end.left, y);
  const right = await press(page, 'ArrowRight');
  expect(await pieces(page)).toEqual([]);
  expect(right.x).toBeCloseTo(end.left, 0);
  await drag(page, start.left, end.left, y);
  const left = await press(page, 'ArrowLeft');
  expect(left.x).toBeCloseTo(start.left, 0);
  expect(left.head).toBe(1);
});

test('SEL-13 Shift+click carries the selection on from where it started', async ({ page }) => {
  await openPage(page);
  await setText(page, MIXED, 'a.txt');
  const start = await at(page, 1, 1);
  const end = await at(page, 5, 1);
  const far = await at(page, MIXED.length - 1, 1);
  const y = (start.top + start.bottom) / 2;
  await page.mouse.click(start.left, y);
  await page.keyboard.down('Shift');
  await page.mouse.click(end.left, y);
  expect(await selectedText(page)).toBe('bc رب');
  await page.mouse.click(far.left, y);
  await page.keyboard.up('Shift');
  expect(await selectedText(page)).toBe('bc عرب de');
  expectSolid(await highlight(page), start.left, far.left);
});

test('SEL-14 there is one caret: Ctrl+click moves it and adds none', async ({ page }) => {
  await openPage(page);
  await setText(page, MIXED, 'a.txt');
  const a = await at(page, 1, 1);
  const b = await at(page, 9, 1);
  const y = (a.top + a.bottom) / 2;
  await page.mouse.click(a.left, y);
  await page.keyboard.down('Control');
  await page.mouse.click(b.left, y);
  await page.keyboard.up('Control');
  expect(await getSelection(page)).toEqual({ anchor: 9, head: 9 });
  await page.keyboard.type('X');
  expect(await getText(page)).toBe('abc عرب dXef');
});

test('SEL-15 a letter is never selected without its marks', async ({ page }) => {
  await openPage(page);
  const text = 'abc مَرْحَباً def';
  await setText(page, text, 'a.txt');
  const start = await at(page, 1, 1);
  const y = (start.top + start.bottom) / 2;
  const from = text.indexOf('م');
  const to = text.indexOf(' def');
  // Stop at every place inside the word: the selection is whole letters.
  for (let p = from; p <= to; p++) {
    const end = await at(page, p, 1);
    await select(page, text.length);
    await drag(page, start.left, end.left, y);
    for (const [a, b] of await pieces(page)) {
      for (const edge of [a, b]) {
        const next = text.charAt(edge);
        expect(/\p{M}/u.test(next), `position ${edge} of ${a}..${b}`).toBe(false);
      }
    }
  }
});

// ---------------------------------------------------------------------------
// The wide tests: the lines of the scenario file, in the three
// modes. Whatever is selected, the highlight is one joined shape on every
// row, and it holds exactly the characters that are drawn inside it.

interface LineShape {
  from: number;
  to: number;
  rtl: boolean;
  /** For each character with a width: its offset in the document and its two edges. */
  chars: { i: number; left: number; right: number }[];
  /** The two edges of the area the lines are drawn in. */
  edges: { left: number; right: number };
  top: number;
  bottom: number;
}

const lineShape = (page: Page, number: number): Promise<LineShape> =>
  page.evaluate((n) => {
    const editor = window.rasf.editor;
    const text = editor.text;
    let from = 0;
    for (let k = 1; k < n; k++) from = text.indexOf(String.fromCharCode(10), from) + 1;
    let to = text.indexOf(String.fromCharCode(10), from);
    if (to < 0) to = text.length;
    const chars: { i: number; left: number; right: number }[] = [];
    for (let p = from; p < to; p++) {
      const a = editor.coordsAt(p, 1);
      const b = editor.coordsAt(p + 1, -1);
      if (!a || !b) continue;
      const left = Math.min(a.left, b.left);
      const right = Math.max(a.left, b.left);
      if (right - left > 0.5) chars.push({ i: p, left, right });
    }
    const first = editor.coordsAt(from, 1);
    const content = (document.querySelector('.cm-content') as Element).getBoundingClientRect();
    const rtl = editor
      .blocks()
      .some((b) => b.direction === 'rtl' && from >= b.from && from <= b.to);
    return {
      from,
      to,
      rtl,
      chars,
      edges: { left: content.left, right: content.right },
      top: first ? first.top : 0,
      bottom: first ? first.bottom : 0,
    };
  }, number);

/** The highlight, as the joined pieces of every row: [left, right] by the row's top. */
const highlightRows = async (
  page: Page,
): Promise<{ top: number; left: number; right: number }[]> => {
  await drawn(page);
  return page.evaluate(() =>
    Array.from(document.querySelectorAll('.rasf-selection'))
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 0)
      .map((r) => ({ top: Math.round(r.top), left: r.left, right: r.right }))
      .sort((a, b) => a.top - b.top || a.left - b.left),
  );
};

const selectedOffsets = (page: Page): Promise<number[]> =>
  page.evaluate(() => {
    const out: number[] = [];
    for (const piece of window.rasf.editor.selectedPieces) {
      for (let i = piece.from; i < piece.to; i++) out.push(i);
    }
    return out;
  });

const WIDE_FILE = 'scenarios/files/text/mixed-lines.txt';
const WIDE_LINES = [2, 3, 6, 7, 8, 11, 13, 15, 22, 25, 38, 44, 48, 51, 53, 57, 69, 79, 86];

async function openWide(
  page: Page,
  mode: DirectionMode,
  file = WIDE_FILE,
  width = 1000,
): Promise<void> {
  await page.setViewportSize({ width, height: 2900 });
  await openPage(page);
  const bytes = Array.from(readFileSync(file));
  await page.evaluate(
    ([b, name]) => {
      window.rasf.app.openBytes(new Uint8Array(b), name);
      window.rasf.editor.focus();
    },
    [bytes, file.split('/').pop() as string] as const,
  );
  await setMode(page, mode);
  await page.waitForTimeout(400);
}

/**
 * Drags along one line between several pairs of places and checks each time
 * that the highlight is one joined piece from one place to the other, and
 * that it holds exactly the characters drawn between them.
 */
async function checkDragsAlong(page: Page, number: number, where = ''): Promise<void> {
  const shape = await lineShape(page, number);
  const xs = stops(shape);
  if (xs.length < 3) return;
  const y = (shape.top + shape.bottom) / 2;
  const pick = (fraction: number): number =>
    xs[Math.min(xs.length - 1, Math.round(fraction * (xs.length - 1)))] as number;
  for (const [a, b] of [
    [0, 1],
    [1, 0],
    [0.3, 0.7],
    [0.5, 0],
    [0.5, 1],
    [0.8, 0.2],
  ] as const) {
    const x0 = pick(a);
    const x1 = pick(b);
    if (Math.abs(x1 - x0) < 2) continue;
    const label = `${where}line ${number}, ${a} to ${b}`;
    await select(page, 0);
    await drag(page, x0, x1, y);
    const rows = await highlightRows(page);
    expect(rows.length, `${label}: one piece`).toBe(1);
    const shown = rows[0] as { left: number; right: number };
    expect(Math.abs(shown.left - Math.min(x0, x1)), `${label}: left edge`).toBeLessThan(1.5);
    expect(Math.abs(shown.right - Math.max(x0, x1)), `${label}: right edge`).toBeLessThan(1.5);
    // Exactly the characters drawn between the two places.
    const inside = shape.chars
      .filter((c) => c.left >= Math.min(x0, x1) - NEAR && c.right <= Math.max(x0, x1) + NEAR)
      .map((c) => c.i)
      .sort((m, n) => m - n);
    const wide = new Set(shape.chars.map((c) => c.i));
    const got = (await selectedOffsets(page)).filter((i) => wide.has(i));
    expect(got, label).toEqual(inside);
  }
}

/** The edges between characters of a line, as places on screen, from left to right. */
const stops = (shape: LineShape): number[] => {
  const xs = new Set<number>();
  for (const c of shape.chars) {
    xs.add(Math.round(c.left * 10) / 10);
    xs.add(Math.round(c.right * 10) / 10);
  }
  return [...xs].sort((a, b) => a - b);
};

for (const mode of ['auto', 'left', 'right'] as const) {
  test(`SEL-16 drags along one line: one joined piece, holding what is drawn in it (${mode})`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await openWide(page, mode);
    for (const number of WIDE_LINES) await checkDragsAlong(page, number);
  });

  test(`SEL-17 drags over several lines: every row joined, from its place to its end (${mode})`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await openWide(page, mode);
    for (const [first, last, a, b] of [
      [3, 6, 0.6, 0.3],
      [6, 8, 0.4, 0.5],
      [7, 11, 0.5, 0.5],
      [13, 15, 0.3, 0.7],
      [48, 53, 0.5, 0.4],
      [57, 55, 0.5, 0.5],
      [8, 2, 0.2, 0.6],
    ] as const) {
      const one = await lineShape(page, first);
      const two = await lineShape(page, last);
      const x0 = stops(one)[Math.round(a * (stops(one).length - 1))] as number;
      const x1 = stops(two)[Math.round(b * (stops(two).length - 1))] as number;
      const label = `lines ${first} to ${last}`;
      await select(page, 0);
      await drag(page, x0, x1, (one.top + one.bottom) / 2, (two.top + two.bottom) / 2);
      const rows = await highlightRows(page);
      // One piece on every row, the rows touching each other.
      expect(rows.length, `${label}: one piece a row`).toBe(Math.abs(last - first) + 1);
      expect(new Set(rows.map((r) => r.top)).size, `${label}: rows`).toBe(rows.length);
      const [top, bottom, xTop, xBottom] = first < last ? [one, two, x0, x1] : [two, one, x1, x0];
      const upper = rows[0] as { left: number; right: number };
      const lower = rows[rows.length - 1] as { left: number; right: number };
      // The first row: from its place to the end side of the row.
      if (top.rtl) {
        expect(
          Math.abs(upper.right - xTop),
          `${label}: first row starts at its place`,
        ).toBeLessThan(1.5);
        expect(
          Math.abs(upper.left - top.edges.left),
          `${label}: first row to its end`,
        ).toBeLessThan(1.5);
      } else {
        expect(Math.abs(upper.left - xTop), `${label}: first row starts at its place`).toBeLessThan(
          1.5,
        );
        expect(
          Math.abs(upper.right - top.edges.right),
          `${label}: first row to its end`,
        ).toBeLessThan(1.5);
      }
      // The last row: from the start side of the row to its place.
      if (bottom.rtl) {
        expect(Math.abs(lower.left - xBottom), `${label}: last row ends at its place`).toBeLessThan(
          1.5,
        );
        expect(
          Math.abs(lower.right - bottom.edges.right),
          `${label}: last row from its start`,
        ).toBeLessThan(1.5);
      } else {
        expect(
          Math.abs(lower.right - xBottom),
          `${label}: last row ends at its place`,
        ).toBeLessThan(1.5);
        expect(
          Math.abs(lower.left - bottom.edges.left),
          `${label}: last row from its start`,
        ).toBeLessThan(1.5);
      }
      // The rows between: the whole width.
      for (const row of rows.slice(1, -1)) {
        expect(Math.abs(row.left - top.edges.left), `${label}: a whole row`).toBeLessThan(1.5);
        expect(Math.abs(row.right - top.edges.right), `${label}: a whole row`).toBeLessThan(1.5);
      }
      // The characters: of the first row those on its end side, of the last those on its start side.
      const got = new Set(await selectedOffsets(page));
      for (const c of top.chars) {
        const want = top.rtl ? c.right <= xTop + NEAR : c.left >= xTop - NEAR;
        expect(got.has(c.i), `${label}: first row, offset ${c.i - top.from}`).toBe(want);
      }
      for (const c of bottom.chars) {
        const want = bottom.rtl ? c.left >= xBottom - NEAR : c.right <= xBottom + NEAR;
        expect(got.has(c.i), `${label}: last row, offset ${c.i - bottom.from}`).toBe(want);
      }
    }
  });

  test(`SEL-18 a double click draws the word, a triple click the line (${mode})`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await openWide(page, mode);
    const text = await getText(page);
    for (const number of [2, 7, 8, 11, 15, 48, 57, 79]) {
      const shape = await lineShape(page, number);
      const y = (shape.top + shape.bottom) / 2;
      const words = [...text.slice(shape.from, shape.to).matchAll(/[\p{L}\p{N}\p{M}_]+/gu)];
      for (const word of words) {
        const from = shape.from + word.index;
        const to = from + word[0].length;
        const drawn = shape.chars.filter((c) => c.i >= from && c.i < to);
        if (drawn.length === 0) continue;
        const middle = drawn[Math.floor(drawn.length / 2)] as { left: number; right: number };
        await select(page, 0);
        await page.mouse.dblclick((middle.left + middle.right) / 2, y);
        const label = `line ${number}, "${word[0]}"`;
        expect(await selectedText(page), label).toBe(word[0]);
        const rows = await highlightRows(page);
        const left = Math.min(...drawn.map((c) => c.left));
        const right = Math.max(...drawn.map((c) => c.right));
        // A word of one direction is one piece, drawn exactly on it.
        const pieces = rows.reduce((sum, r) => sum + (r.right - r.left), 0);
        expect(pieces, `${label}: drawn`).toBeGreaterThan(2);
        expect(
          Math.abs(Math.min(...rows.map((r) => r.left)) - left),
          `${label}: left`,
        ).toBeLessThan(1.5);
        expect(
          Math.abs(Math.max(...rows.map((r) => r.right)) - right),
          `${label}: right`,
        ).toBeLessThan(1.5);
      }
      // Three clicks: the text of the line, from its first character to its last.
      const anywhere = shape.chars[Math.floor(shape.chars.length / 2)] as { left: number };
      await select(page, 0);
      await page.mouse.click(anywhere.left + 1, y, { clickCount: 3 });
      expect(await selectedText(page), `line ${number}`).toBe(text.slice(shape.from, shape.to));
      const rows = await highlightRows(page);
      expect(rows.length, `line ${number}: one piece`).toBe(1);
      const row = rows[0] as { left: number; right: number };
      expect(Math.abs(row.left - Math.min(...shape.chars.map((c) => c.left)))).toBeLessThan(1.5);
      expect(Math.abs(row.right - Math.max(...shape.chars.map((c) => c.right)))).toBeLessThan(1.5);
    }
  });

  test(`SEL-19 Shift with the arrows across whole lines: always one joined piece (${mode})`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await openWide(page, mode);
    for (const number of [3, 7, 13, 57]) {
      const shape = await lineShape(page, number);
      // From the left end of the line to its right end, a step at a time.
      const xs = stops(shape);
      const y = (shape.top + shape.bottom) / 2;
      await page.mouse.click((xs[0] as number) - 1, y);
      const start = await caret(page);
      let before = -1;
      for (let step = 0; step < shape.chars.length + 4; step++) {
        const now = await press(page, 'Shift+ArrowRight');
        // On another row. (Not "another top": Firefox draws the caret a
        // fraction of a pixel higher beside a Latin letter than beside an Arabic one.)
        if (Math.abs(now.top - start.top) > 4) break;
        const rows = await highlightRows(page);
        const label = `line ${number}, step ${step + 1}`;
        expect(rows.length, `${label}: one piece`).toBe(1);
        const row = rows[0] as { left: number; right: number };
        expect(Math.abs(row.left - start.x), `${label}: from where it started`).toBeLessThan(1.5);
        expect(Math.abs(row.right - now.x), `${label}: to the caret`).toBeLessThan(1.5);
        // It only grows.
        expect(row.right, label).toBeGreaterThan(before);
        before = row.right;
        if (Math.abs(now.x - (xs[xs.length - 1] as number)) < 1) break;
      }
      expect(await selectedText(page), `line ${number}`).toBe(
        (await getText(page)).slice(shape.from, shape.to),
      );
    }
  });
}

// The same in the other formats, where a line is structure with texts in it.
const OTHER_FILES: [string, number[]][] = [
  ['scenarios/files/json/app-translations.ar.json', [4, 7, 20, 24, 26, 30, 32]],
  ['scenarios/files/json/store-catalogue.json', [8, 12, 25]],
  ['scenarios/files/xml/article.xml', [8, 10, 11]],
  ['scenarios/files/xml/strings.xml', [5, 14]],
  ['scenarios/files/yaml/site-config.yaml', [3, 6, 12]],
  ['scenarios/files/markdown/README.ar.md', [1, 5, 9, 14]],
];

for (const mode of ['auto', 'right'] as const) {
  for (const [file, numbers] of OTHER_FILES) {
    const name = file.split('/').pop() as string;
    test(`SEL-20 drags along lines of ${name}: one joined piece (${mode})`, async ({ page }) => {
      test.setTimeout(240_000);
      await openWide(page, mode, file, 1500);
      const count = (await getText(page)).split(String.fromCharCode(10)).length;
      for (const number of numbers) {
        if (number <= count) await checkDragsAlong(page, number, `${name} `);
      }
    });
  }
}

test('SEL-21 a wrapped line: a drag on one of its rows, and from one row to the next', async ({
  page,
}) => {
  await openWide(page, 'auto', 'scenarios/files/text/caret-practice.txt', 620);
  const text = await getText(page);
  const from = text.indexOf('هذا نص عربي فيه عبارة');
  const to = text.indexOf(String.fromCharCode(10), from);
  // The rows of the line: the tops its characters are drawn at.
  const tops: number[] = [];
  const xAt: Record<number, number[]> = {};
  for (let p = from; p < to; p += 3) {
    const r = await at(page, p, 1);
    // One row, whatever fraction of a pixel a Latin letter sits higher than an Arabic one.
    const top = tops.find((known) => Math.abs(known - r.top) < 4) ?? Math.round(r.top);
    if (!tops.includes(top)) tops.push(top);
    (xAt[top] ??= []).push(r.left);
  }
  expect(tops.length).toBeGreaterThan(1);
  const [first, second] = [tops[0] as number, tops[1] as number];
  const height = (await at(page, from, 1)).bottom - first;
  const mid = (list: number[], f: number): number =>
    [...list].sort((m, n) => m - n)[Math.round(f * (list.length - 1))] as number;

  // On one row.
  const a = mid(xAt[first] as number[], 0.3);
  const b = mid(xAt[first] as number[], 0.7);
  await drag(page, a, b, first + height / 2);
  let rows = await highlightRows(page);
  expect(rows.length).toBe(1);
  expect(Math.abs((rows[0] as { left: number }).left - Math.min(a, b))).toBeLessThan(1.5);
  expect(Math.abs((rows[0] as { right: number }).right - Math.max(a, b))).toBeLessThan(1.5);

  // From the first row to the second: one piece a row, and the two touch.
  const c = mid(xAt[second] as number[], 0.5);
  await select(page, 0);
  await drag(page, a, c, first + height / 2, second + height / 2);
  rows = await highlightRows(page);
  expect(rows.length).toBe(2);
  const rects = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.rasf-selection'))
      .map((el) => el.getBoundingClientRect())
      .sort((m, n) => m.top - n.top)
      .map((r) => [r.top, r.bottom]),
  );
  expect(
    Math.abs(((rects[0] as number[])[1] as number) - ((rects[1] as number[])[0] as number)),
  ).toBeLessThan(1);
  // The line reads right to left: the first row from its place to the left
  // edge, the second from the right edge to its place.
  const edges = await page.evaluate(() => {
    const r = (document.querySelector('.cm-content') as Element).getBoundingClientRect();
    return { left: r.left, right: r.right };
  });
  expect(Math.abs((rows[0] as { right: number }).right - a)).toBeLessThan(1.5);
  expect(Math.abs((rows[0] as { left: number }).left - edges.left)).toBeLessThan(1.5);
  expect(Math.abs((rows[1] as { left: number }).left - c)).toBeLessThan(1.5);
  expect(Math.abs((rows[1] as { right: number }).right - edges.right)).toBeLessThan(1.5);
});

test('SEL-22 Shift with Down and Up: the rows of the selection touch, and one line is the caret line', async ({
  page,
}) => {
  await openWide(page, 'auto');
  const shape = await lineShape(page, 3);
  const xs = stops(shape);
  await page.mouse.click(xs[Math.round(xs.length / 2)] as number, (shape.top + shape.bottom) / 2);
  await press(page, 'Shift+ArrowDown');
  await press(page, 'Shift+ArrowDown');
  const rects = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.rasf-selection'))
      .map((el) => el.getBoundingClientRect())
      .sort((m, n) => m.top - n.top)
      .map((r) => ({ top: r.top, bottom: r.bottom })),
  );
  expect(rects.length).toBe(3);
  for (let i = 1; i < rects.length; i++) {
    const above = rects[i - 1] as { bottom: number };
    const below = rects[i] as { top: number };
    expect(Math.abs(above.bottom - below.top), `rows ${i} and ${i + 1}`).toBeLessThan(1);
  }
  // One caret, one caret line, whatever the number of pieces.
  await expect(page.locator('.cm-activeLine:visible')).toHaveCount(1);
  // (One mark in each column beside the text, all on the same line.)
  const marked = await page
    .locator('.cm-activeLineGutter:visible')
    .evaluateAll(
      (list) => new Set(list.map((el) => Math.round(el.getBoundingClientRect().top))).size,
    );
  expect(marked).toBe(1);
  const carets = await page.evaluate(
    () =>
      Array.from(document.querySelectorAll<HTMLElement>('.cm-cursor')).filter(
        (el) => getComputedStyle(el).display !== 'none',
      ).length,
  );
  expect(carets).toBe(1);
  await press(page, 'Shift+ArrowUp');
  await press(page, 'Shift+ArrowUp');
  expect(await pieces(page)).toEqual([]);
});
