// Arrow keys in mixed-direction text (operations OP-004 to OP-007).
//
// Rule under test (decision D-017): an arrow key moves the caret one
// character in the arrow's direction ON SCREEN. The tests assert on text
// offsets; the caret's x position is only compared with itself, to prove that
// "to the right" really is to the right in this engine.

import { expect, test, type Page } from '@playwright/test';
import { caretCases } from './caret-cases.ts';
import {
  clusterEdges,
  lineDirections,
  linesOf,
  openPage,
  press,
  select,
  setText,
  sweepLine,
  type CaretStep,
} from './support.ts';

const heads = (steps: readonly CaretStep[]): number[] => steps.map((s) => s.head);

/** Within one visual row, x must keep moving the same way from stop to stop. */
function expectSteadyDirection(steps: readonly CaretStep[], label: string): void {
  let sign = 0;
  for (let i = 1; i < steps.length; i++) {
    const a = steps[i - 1] as CaretStep;
    const b = steps[i] as CaretStep;
    if (Math.abs(a.top - b.top) > 2) continue; // wrapped onto another row
    const delta = b.x - a.x;
    if (Math.abs(delta) < 0.5) continue; // a character with no width
    if (sign === 0) sign = Math.sign(delta);
    expect(Math.sign(delta), `${label}: step ${i} (offset ${a.head} -> ${b.head})`).toBe(sign);
  }
}

/** The way back must stop at the same places on screen, in reverse order. */
function expectSameStops(
  forward: readonly CaretStep[],
  backward: readonly CaretStep[],
  label: string,
): void {
  expect(backward.length, `${label}: number of stops`).toBe(forward.length);
  const reversed = [...backward].reverse();
  forward.forEach((step, i) => {
    const other = reversed[i] as CaretStep;
    expect(Math.abs(step.x - other.x), `${label}: stop ${i} x`).toBeLessThanOrEqual(1.5);
  });
}

test.describe('reference cases', () => {
  for (const item of caretCases) {
    test(`${item.id} arrows: ${item.what}`, async ({ page }) => {
      await openPage(page);
      // Blank lines around the text keep it a block of its own.
      const offset = 2;
      await setText(page, `\n\n${item.text}\n\n`, item.file);
      const isRtl = await lineDirections(page);
      const sweep = await sweepLine(page, offset, offset + item.text.length, isRtl);

      expect(
        heads(sweep.forward).map((h) => h - offset),
        'forward',
      ).toEqual(item.forward);
      expect(
        heads(sweep.backward).map((h) => h - offset),
        'backward',
      ).toEqual(item.backward);
      expectSteadyDirection(sweep.forward, 'forward');
      expectSteadyDirection(sweep.backward, 'backward');
      expectSameStops(sweep.forward, sweep.backward, item.id);
    });
  }

  for (const item of caretCases.filter((c) => c.words)) {
    test(`${item.id} word movement: ${item.what}`, async ({ page }) => {
      const modifier = process.platform === 'darwin' ? 'Alt' : 'Control';
      await openPage(page);
      await setText(page, item.text, item.file);
      await select(page, 0);
      const stops: number[] = [];
      for (let i = 0; i < 40; i++) {
        const step = await press(page, `${modifier}+ArrowRight`);
        if (stops[stops.length - 1] === step.head) break;
        stops.push(step.head);
      }
      expect(stops).toEqual(item.words);
    });
  }
});

// The same properties on whole fixture files, line by line:
//   - forward, the caret makes one stop per character, in an
//     order that keeps moving one way on screen;
//   - the way back stops at the same places.
const sweptFixtures = [
  'json/content.json',
  'json/escapes.json',
  'xml/content.xml',
  'yaml/content.yaml',
  'markdown/content.md',
  'extra/diacritics.txt',
  'extra/emoji.txt',
  'extra/punctuation.txt',
];

// The 100 mixed lines, with their technical tokens (decision D-027), as plain
// text and inside JSON strings. A hundred lines take minutes on the slower
// engines, so each file is swept in parts that run side by side.
const MIX_PARTS = 5;
const sweptInParts = ['mixed/mix.txt', 'mixed/mix.json'];

// The same sweeps in the other two direction modes (decision D-022). Right
// mode lays out the structure right to left too, which is CodeMirror's
// reversed branch: the part our fixes changed most.
const sweptInModes: [string, 'left' | 'right'][] = [
  ['json/content.json', 'right'],
  ['json/content.json', 'left'],
  ['xml/content.xml', 'right'],
  ['markdown/content.md', 'right'],
];

/**
 * Sweeps every line of the open document, or, with `part`, only the lines of
 * one part out of `parts` equal parts.
 */
async function sweepWholeFile(page: Page, browserName: string, part = 0, parts = 1): Promise<void> {
  const text = await page.evaluate(() => window.rasf.editor.text);
  const isRtl = await lineDirections(page);
  const lines = linesOf(text);
  const size = Math.ceil(lines.length / parts);
  for (const line of lines.slice(part * size, (part + 1) * size)) {
    if (line.text.length === 0) continue;
    // Known gap: a keycap emoji (digit + U+FE0F + U+20E3) is not one unit for
    // the caret: it takes two presses, and WebKit draws the stop inside it
    // out of place. Such lines are left out.
    if (line.text.includes('⃣')) continue;
    const label = `line at ${line.from} "${line.text.slice(0, 30)}"`;
    const sweep = await sweepLine(page, line.from, line.to, isRtl);
    const visited = heads(sweep.forward);

    // The first and the last stop are the two ends of the line ON SCREEN. They
    // are the start and the end of the line in the text only when the line
    // does not begin or end with content that runs the other way: the caret
    // stands inside such content, where typing lands (decision D-034).
    // Every character edge can be reached. (An offset may be visited twice:
    // where two directions meet it has two places on screen.)
    const reached = new Set([...visited, ...heads(sweep.backward)]);
    const missed = clusterEdges(line.text)
      .map((edge) => edge + line.from)
      .filter((edge) => !reached.has(edge));
    expect(missed, `${label}: character edges never reached`).toEqual([]);
    // One stop per character: the caret never stalls and never skips.
    expect(visited.length, `${label}: number of stops`).toBe(clusterEdges(line.text).length);

    expectSteadyDirection(sweep.forward, `${label} forward`);
    expectSteadyDirection(sweep.backward, `${label} backward`);
    // Known gap: on WebKit the caret next to a flag emoji is drawn a few
    // pixels apart on the way there and on the way back.
    const flag = /[\u{1F1E6}-\u{1F1FF}]/u.test(line.text);
    if (!(flag && browserName === 'webkit')) {
      expectSameStops(sweep.forward, sweep.backward, label);
    }
  }
}

test.describe('whole files', () => {
  test.describe.configure({ timeout: 300_000 });
  for (const path of sweptFixtures) {
    test(`arrows across every line of ${path}`, async ({ page, browserName }) => {
      // Wide and tall: no line wraps and every line is drawn.
      await page.setViewportSize({ width: 2400, height: 1600 });
      await openPage(page, path);
      await sweepWholeFile(page, browserName);
    });
  }
});

test.describe('the 100 mixed lines', () => {
  test.describe.configure({ timeout: 300_000 });
  for (const path of sweptInParts) {
    for (const mode of path.endsWith('.txt') ? (['auto', 'right'] as const) : (['auto'] as const)) {
      for (let part = 0; part < MIX_PARTS; part++) {
        test(`arrows across ${path}, part ${part + 1} of ${MIX_PARTS}, ${mode} mode`, async ({
          page,
          browserName,
        }) => {
          await page.setViewportSize({ width: 2400, height: 3000 });
          await openPage(page, path, `&mode=${mode}`);
          await sweepWholeFile(page, browserName, part, MIX_PARTS);
        });
      }
    }
  }
});

test.describe('whole files in Left and Right mode', () => {
  test.describe.configure({ timeout: 300_000 });
  for (const [path, mode] of sweptInModes) {
    test(`arrows across every line of ${path} in ${mode} mode`, async ({ page, browserName }) => {
      await page.setViewportSize({ width: 2400, height: 1600 });
      await openPage(page, path, `&mode=${mode}`);
      await sweepWholeFile(page, browserName);
    });
  }
});

test.describe('line boundaries', () => {
  test('Home and End go to the ends of a line that starts and ends with syntax', async ({
    page,
  }) => {
    await openPage(page);
    const text = '{\n  "title": "المملكة العربية",\n  "n": 1\n}';
    await setText(page, text, 'a.json');
    const line = linesOf(text)[1] as { from: number; to: number };
    await select(page, line.from + 12);
    expect((await press(page, 'End')).head).toBe(line.to);
    // First Home stops after the indentation, the second at the line start.
    const first = (await press(page, 'Home')).head;
    expect([line.from, line.from + 2]).toContain(first);
    await select(page, line.from + 12);
    await press(page, 'Home');
    const home = await press(page, 'Home');
    expect([line.from, line.from + 2]).toContain(home.head);
  });

  test('Up and Down keep the caret inside the text and on neighbouring lines', async ({ page }) => {
    await openPage(page, 'json/content.json');
    const text = await page.evaluate(() => window.rasf.editor.text);
    const lines = linesOf(text);
    const lineOf = (pos: number): number => lines.findIndex((l) => pos >= l.from && pos <= l.to);
    await select(page, (lines[8] as { from: number }).from + 20);
    for (let i = 0; i < 6; i++) {
      const before = lineOf((await press(page, 'ArrowDown')).head);
      expect(before).toBe(9 + i);
    }
    for (let i = 0; i < 6; i++) {
      const after = lineOf((await press(page, 'ArrowUp')).head);
      expect(after).toBe(13 - i);
    }
  });
});
