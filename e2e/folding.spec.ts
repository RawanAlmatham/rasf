// Folding (decision D-047): what is between brackets or tags,
// under a key or under a heading can be collapsed and opened again, by the
// arrows beside the line numbers and by the keyboard. On screen only: the
// file never changes. Chromium only (decision D-028).

import { expect, test, type Page } from '@playwright/test';
import { getBytes, getHead, getText, openPage, press, select, setText } from './support.ts';

const JSON_SAMPLE = [
  '{',
  '  "title": "المملكة",',
  '  "release": {',
  '    "version": "2.15.3",',
  '    "notes": ["إصلاحات", "تحسينات"]',
  '  },',
  '  "cities": [',
  '    { "name": "الرياض" },',
  '    { "name": "جدة" }',
  '  ],',
  '  "active": true',
  '}',
  '',
].join('\n');

const utf8 = (text: string): number[] => Array.from(new TextEncoder().encode(text));
// The gutter keeps one hidden arrow to hold its width: only the visible ones count.
const arrows = (page: Page) => page.locator('.cm-foldGutter .rasf-fold-arrow:visible');
const marks = (page: Page) => page.locator('.cm-content .rasf-fold-mark');
const folded = (page: Page) =>
  page.evaluate(() =>
    (window.rasf.editor as unknown as { folded: { from: number; to: number }[] }).folded.map(
      (range) => window.rasf.editor.text.slice(range.from, range.to),
    ),
  );
const lineNumbers = (page: Page) =>
  page.locator('.cm-lineNumbers .cm-gutterElement').evaluateAll((elements) =>
    elements
      .filter((element) => (element as HTMLElement).offsetHeight > 0)
      .map((element) => element.textContent)
      .filter((text) => text && /^\d+$/.test(text)),
  );

test('an arrow beside the line number collapses and opens; the file never changes', async ({
  page,
}) => {
  await openPage(page);
  await setText(page, JSON_SAMPLE, 'a.json');
  // Every line that opens something has an arrow, always visible; the others have none.
  await expect(arrows(page)).toHaveCount(3);
  await expect(page.locator('.cm-foldGutter .rasf-fold-open:visible')).toHaveCount(3);
  for (const arrow of await arrows(page).all()) await expect(arrow).toBeVisible();
  // The arrows are between the line numbers and the text.
  const number = await page.locator('.cm-lineNumbers').boundingBox();
  const gutter = await page.locator('.cm-foldGutter').boundingBox();
  const content = await page.locator('.cm-content').boundingBox();
  if (!number || !gutter || !content) throw new Error('not drawn');
  expect(gutter.x).toBeGreaterThanOrEqual(number.x + number.width - 1);
  expect(gutter.x + gutter.width).toBeLessThanOrEqual(content.x + 1);

  // Collapse "release": its lines are hidden, a mark stands for them.
  await arrows(page).nth(1).click();
  await expect(marks(page)).toHaveCount(1);
  expect(await folded(page)).toEqual([
    '\n    "version": "2.15.3",\n    "notes": ["إصلاحات", "تحسينات"]\n  ',
  ]);
  expect(await lineNumbers(page)).toEqual(['1', '2', '3', '7', '8', '9', '10', '11', '12', '13']);
  await expect(page.locator('.cm-foldGutter .rasf-fold-closed:visible')).toHaveCount(1);
  // The text is all there, and nothing counts as changed.
  expect(await getText(page)).toBe(JSON_SAMPLE);
  expect(await getBytes(page)).toEqual(utf8(JSON_SAMPLE));
  expect(await page.evaluate(() => window.rasf.editor.status.unsaved)).toBe(false);

  // A click on the mark opens it again.
  await marks(page).click();
  await expect(marks(page)).toHaveCount(0);
  expect(await folded(page)).toEqual([]);
  expect((await lineNumbers(page)).length).toBe(13);

  // The outermost: the whole object.
  await arrows(page).first().click();
  expect((await folded(page))[0]?.length).toBe(JSON_SAMPLE.length - 3);
  await page.locator('.cm-foldGutter .rasf-fold-closed:visible').click();
  expect(await folded(page)).toEqual([]);
});

test('the keyboard collapses and opens, here and everywhere', async ({ page }) => {
  await openPage(page);
  await setText(page, JSON_SAMPLE, 'a.json');
  await select(page, JSON_SAMPLE.indexOf('"cities"'));
  await page.keyboard.press('Control+Shift+BracketLeft');
  expect(await folded(page)).toEqual(['\n    { "name": "الرياض" },\n    { "name": "جدة" }\n  ']);
  await page.keyboard.press('Control+Shift+BracketRight');
  expect(await folded(page)).toEqual([]);

  await page.keyboard.press('Control+Alt+BracketLeft');
  expect((await folded(page)).length).toBeGreaterThanOrEqual(1);
  await expect(marks(page).first()).toBeVisible();
  await page.keyboard.press('Control+Alt+BracketRight');
  expect(await folded(page)).toEqual([]);

  // The same actions are in the command box and in the list of shortcuts.
  await page.keyboard.press('Control+Shift+KeyP');
  await page.locator('#command-list [data-command="fold.here"]').click();
  expect((await folded(page)).length).toBe(1);
  await page.keyboard.press('F1');
  await expect(page.locator('[data-shortcut="fold.here"] kbd')).toHaveText('Ctrl+Shift+[');
  await expect(page.locator('[data-shortcut="fold.openAll"] kbd')).toHaveText('Ctrl+Alt+]');
});

test('the caret passes over a collapsed stretch, and typing never lands inside it', async ({
  page,
}) => {
  await openPage(page);
  await setText(page, JSON_SAMPLE, 'a.json');
  await arrows(page).nth(1).click();
  const from = JSON_SAMPLE.indexOf('{', 5) + 1;
  const to = JSON_SAMPLE.indexOf('},');
  await select(page, from);
  const after = await press(page, 'ArrowRight');
  expect(after.head).toBe(to);
  const back = await press(page, 'ArrowLeft');
  expect(back.head).toBe(from);
  // Down from the line above goes to the collapsed line, then past it.
  await select(page, JSON_SAMPLE.indexOf('"title"'));
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  const head = await getHead(page);
  expect(head).toBeGreaterThanOrEqual(JSON_SAMPLE.indexOf('"cities"') - 2);
  expect(head).toBeLessThan(JSON_SAMPLE.indexOf('"active"'));
});

test('find opens a collapsed stretch that holds the match', async ({ page }) => {
  await openPage(page);
  await setText(page, JSON_SAMPLE, 'a.json');
  await arrows(page).nth(1).click();
  await expect(marks(page)).toHaveCount(1);
  await page.keyboard.press('Control+f');
  await page.locator('#find-input').fill('تحسينات');
  await expect(page.locator('#find-count')).toHaveText('1 of 1');
  await expect(marks(page)).toHaveCount(0);
  await expect(page.locator('.cm-content')).toContainText('تحسينات');
});

test('an error inside a collapsed stretch still shows its sign', async ({ page }) => {
  await openPage(page);
  const source = '{\n  "a": {\n    "n": ٣\n  },\n  "b": 1\n}\n';
  await setText(page, source, 'a.json');
  await expect(page.locator('#status-flags')).toHaveText('Flags: 1');
  await expect(page.locator('.rasf-diag-sign-warning')).toHaveCount(1);
  const signLine = async (): Promise<number> => {
    const sign = await page.locator('.rasf-diag-sign-warning').boundingBox();
    const lines = await page.locator('.cm-lineNumbers .cm-gutterElement').evaluateAll((elements) =>
      elements
        .filter((element) => /^\d+$/.test(element.textContent ?? ''))
        .map((element) => ({
          n: Number(element.textContent),
          top: element.getBoundingClientRect().top,
          bottom: element.getBoundingClientRect().bottom,
        })),
    );
    const y = (sign?.y ?? 0) + (sign?.height ?? 0) / 2;
    return (
      lines.find((line) => line.top <= y && y <= line.bottom && line.bottom > line.top)?.n ?? 0
    );
  };
  expect(await signLine()).toBe(3);
  // Collapse "a": the sign moves to the line that hides it.
  await arrows(page).nth(1).click();
  await expect(marks(page)).toHaveCount(1);
  await expect(page.locator('.rasf-diag-sign-warning')).toHaveCount(1);
  expect(await signLine()).toBe(2);
});

test('XML, YAML and Markdown fold what belongs together', async ({ page }) => {
  await openPage(page);
  await setText(
    page,
    '<items>\n  <item id="1">\n    <name>قهوة</name>\n  </item>\n</items>\n',
    'a.xml',
  );
  await expect(arrows(page)).toHaveCount(2);
  await arrows(page).nth(1).click();
  expect(await folded(page)).toEqual(['\n    <name>قهوة</name>\n  ']);

  await setText(
    page,
    'فريق:\n  قائد: أحمد\n  أعضاء:\n    - سارة\n    - خالد\nنشط: true\n',
    'a.yaml',
  );
  await expect(arrows(page)).toHaveCount(2);
  await arrows(page).first().click();
  expect(await folded(page)).toEqual(['\n  قائد: أحمد\n  أعضاء:\n    - سارة\n    - خالد']);

  const md = '# الأول\n\nنص.\n\n## فرعي\n\nنص آخر.\n\n# الثاني\n\nنهاية.\n';
  await setText(page, md, 'a.md');
  await expect(arrows(page)).toHaveCount(3);
  // A heading hides what is under it, sub-headings included, up to the next heading of its level.
  await arrows(page).first().click();
  expect(await folded(page)).toEqual(['\n\nنص.\n\n## فرعي\n\nنص آخر.']);
  await expect(page.locator('.cm-content')).toContainText('الثاني');
});

test('in Right mode the arrows are on the right and point the right way', async ({ page }) => {
  await openPage(page);
  await setText(page, JSON_SAMPLE, 'a.json');
  await page.locator('#direction [data-mode="right"]').click();
  const gutter = await page.locator('.cm-foldGutter').boundingBox();
  const content = await page.locator('.cm-content').boundingBox();
  if (!gutter || !content) throw new Error('not drawn');
  expect(gutter.x).toBeGreaterThanOrEqual(content.x + content.width - 1);
  await arrows(page).nth(1).click();
  await expect(marks(page)).toHaveCount(1);
  expect(await getBytes(page)).toEqual(utf8(JSON_SAMPLE));
  const closed = page.locator('.cm-foldGutter .rasf-fold-closed:visible');
  expect(await closed.evaluate((element) => getComputedStyle(element).transform)).not.toBe(
    await page
      .locator('.cm-foldGutter .rasf-fold-open')
      .first()
      .evaluate((element) => getComputedStyle(element).transform),
  );
});

test('a file of one megabyte folds at once', async ({ page }) => {
  test.slow();
  const item = '  { "name": "الرياض", "tags": ["أ", "ب"], "n": 1 },\n';
  const text = `{\n"list": [\n${item.repeat(Math.ceil(1_000_000 / item.length))}  {}\n]\n}\n`;
  await openPage(page);
  await setText(page, text, 'big.json');
  await expect(arrows(page).first()).toBeVisible({ timeout: 15_000 });
  const took = await page.evaluate(async () => {
    const editor = window.rasf.editor as unknown as { fold(): boolean; unfold(): boolean };
    window.rasf.editor.select(3);
    // The parser reads a large file in the background: wait until the line can fold.
    const started = performance.now();
    while (!editor.fold() && performance.now() - started < 10_000) {
      await new Promise((done) => setTimeout(done, 50));
    }
    const before = performance.now();
    editor.unfold();
    editor.fold();
    return performance.now() - before;
  });
  expect(took).toBeLessThan(500);
  expect((await folded(page)).length).toBe(1);
});
