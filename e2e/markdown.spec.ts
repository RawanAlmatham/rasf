// Markdown in the browser: where markers sit, lists, tables, code
// and YAML front matter.

import { expect, test, type Page } from '@playwright/test';
import { getText, openPage, openText, setText } from './support.ts';

/** Direction of each line on screen, with its text. */
const lineDirections = (page: Page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll('.cm-line')).map(
      (el) => `${getComputedStyle(el).direction} ${el.textContent ?? ''}`,
    ),
  );

/** Left edge on screen of the character at the start of each piece. */
const leftOf = (page: Page, pieces: string[]) =>
  page.evaluate((list) => {
    const text = window.rasf.editor.text;
    return list.map((piece) => {
      const at = text.indexOf(piece);
      let left = Infinity;
      for (let i = 0; i < piece.length; i++) {
        const rect = window.rasf.editor.coordsAt(at + i, 1);
        if (rect) left = Math.min(left, rect.left);
      }
      return left;
    });
  }, pieces);

test('in a right-to-left block the marker is on the right of its text', async ({ page }) => {
  const source = '# عنوان\n\n- بند أول\n\n1. بند مرقم\n\n> اقتباس هنا\n';
  await openText(page, source, 'a.md');
  const [hash, title, dash, item, number, numbered, quote, quoted] = (await leftOf(page, [
    '#',
    'عنوان',
    '-',
    'بند أول',
    '1.',
    'بند مرقم',
    '>',
    'اقتباس هنا',
  ])) as number[];
  expect(hash).toBeGreaterThan(title as number);
  expect(dash).toBeGreaterThan(item as number);
  expect(number).toBeGreaterThan(numbered as number);
  expect(quote).toBeGreaterThan(quoted as number);
  expect(await getText(page)).toBe(source);
});

test('an English item in an Arabic list stays on the list side', async ({ page }) => {
  const source = '- الرياض\n- Project Management System\n- جدة\n';
  await openText(page, source, 'a.md');
  expect(await lineDirections(page)).toEqual([
    'rtl - الرياض',
    'rtl - Project Management System',
    'rtl - جدة',
    'ltr ',
  ]);
  // The English item still reads left to right in its place.
  const [p, m] = (await leftOf(page, ['Project', 'System'])) as [number, number];
  expect(p).toBeLessThan(m);
  expect(await getText(page)).toBe(source);
});

test('a table keeps one direction: its first column is on the right in an Arabic table', async ({
  page,
}) => {
  const source = '| الاسم | Status |\n| --- | --- |\n| أحمد | Ready |\n';
  await openText(page, source, 'a.md');
  expect((await lineDirections(page)).slice(0, 3).map((l) => l.slice(0, 3))).toEqual([
    'rtl',
    'rtl',
    'rtl',
  ]);
  const [name, status, ahmed, ready] = (await leftOf(page, [
    'الاسم',
    'Status',
    'أحمد',
    'Ready',
  ])) as [number, number, number, number];
  expect(name).toBeGreaterThan(status);
  expect(ahmed).toBeGreaterThan(ready);
});

test('code starts from the left inside a right-to-left list, and inline code is an island', async ({
  page,
}) => {
  const source = '- استخدم `npm install` هنا\n\n  ```js\n  const x = "نص";\n  ```\n';
  await openText(page, source, 'a.md');
  const directions = await lineDirections(page);
  expect(directions[0]).toBe('rtl - استخدم `npm install` هنا');
  expect(directions.slice(2, 5).map((l) => l.slice(0, 3))).toEqual(['ltr', 'ltr', 'ltr']);
  const code = page.locator('.rasf-inline', { hasText: 'npm install' });
  await expect(code).toHaveAttribute('dir', 'ltr');
});

test('YAML front matter follows the YAML rules', async ({ page }) => {
  const source = '---\ntitle: عنوان المقال\nlang: ar\n---\n\n# مرحبا\n';
  await openText(page, source, 'a.md');
  expect((await lineDirections(page)).slice(0, 4)).toEqual([
    'ltr ---',
    'ltr title: عنوان المقال',
    'ltr lang: ar',
    'ltr ---',
  ]);
  // The key and the value are separate islands; the value is right to left.
  await expect(page.locator('.rasf-content', { hasText: 'عنوان المقال' })).toHaveAttribute(
    'dir',
    'rtl',
  );
  await expect(page.locator('.rasf-content', { hasText: /^title$/ })).toHaveAttribute('dir', 'ltr');
  // The heading below is still Markdown.
  expect((await lineDirections(page))[5]).toBe('rtl # مرحبا');
  expect(await getText(page)).toBe(source);
});

// --- The marker follows the side (decision D-064) -----------------

/** Left and right edge on screen of the first place `piece` is written at. */
const edgesOf = (page: Page, piece: string) =>
  page.evaluate((wanted) => {
    const at = window.rasf.editor.text.indexOf(wanted);
    let left = Infinity;
    let right = -Infinity;
    for (let i = 0; i < wanted.length; i++) {
      const a = window.rasf.editor.coordsAt(at + i, 1);
      const b = window.rasf.editor.coordsAt(at + i + 1, -1);
      if (!a || !b) continue;
      left = Math.min(left, a.left, b.left);
      right = Math.max(right, a.right, b.right);
    }
    return { left, right };
  }, piece);

const MARKERS: [string, string][] = [
  ['# ', 'عنوان عربي'],
  ['## ', 'English heading'],
  ['- ', 'بند أول'],
  ['- [ ] ', 'مهمة لم تنجز'],
  ['- [x] ', 'Done in English'],
  ['1. ', 'بند مرقم'],
  ['> ', 'اقتباس هنا'],
];
const MARKED = [
  '# عنوان عربي',
  '',
  '## English heading',
  '',
  '- بند أول',
  '',
  '- [ ] مهمة لم تنجز',
  '- [x] Done in English',
  '',
  '1. بند مرقم',
  '',
  '> اقتباس هنا',
  '',
].join('\n');

for (const mode of ['left', 'right'] as const) {
  test(`in ${mode} mode the marker of a line is the first thing on the ${mode}, whatever its text`, async ({
    page,
  }) => {
    // Scenarios 1.42 and 1.48: in Left an Arabic
    // heading kept its "#" on the right of its text.
    await openText(page, MARKED, 'a.md');
    const texts = () =>
      page.evaluate(() =>
        window.rasf.editor
          .regions()
          .filter((region) => region.kind === 'content')
          .map((region) => region.direction),
      );
    const auto = await texts();
    await page.evaluate((m) => window.rasf.editor.setDirectionMode(m), mode);
    await expect
      .poll(async () => (await lineDirections(page))[0]?.slice(0, 3))
      .toBe(mode === 'left' ? 'ltr' : 'rtl');
    const content = await page.locator('.cm-content').evaluate((c) => ({
      left: c.getBoundingClientRect().left,
      right: c.getBoundingClientRect().right,
    }));
    for (const [marker, text] of MARKERS) {
      const m = await edgesOf(
        page,
        marker.trim() === '-' ? `${marker}${text}`.slice(0, 1) + ' ' + text.slice(0, 2) : marker,
      );
      const t = await edgesOf(page, text);
      if (mode === 'left') {
        expect(m.left, `${marker}${text}`).toBeLessThan(t.left);
        expect(m.left - content.left, `${marker}${text}`).toBeLessThan(40);
      } else {
        expect(m.right, `${marker}${text}`).toBeGreaterThan(t.right);
        expect(content.right - m.right, `${marker}${text}`).toBeLessThan(40);
      }
    }
    // Every text still reads in its own order.
    expect(await texts()).toEqual(auto);
    expect(auto).toContain('rtl');
    expect(auto).toContain('ltr');
    expect(await getText(page)).toBe(MARKED);
  });
}

test('a table follows the side: its first column is on the side the lines start from', async ({
  page,
}) => {
  const source = '| الاسم | Status |\n| --- | --- |\n| أحمد | Ready |\n';
  await openText(page, source, 'a.md');
  const columns = async (): Promise<boolean> => {
    const [name, status] = (await leftOf(page, ['الاسم', 'Status'])) as [number, number];
    return name < status;
  };
  // An Arabic table: the first column on the right.
  expect(await columns()).toBe(false);
  await page.evaluate(() => window.rasf.editor.setDirectionMode('left'));
  await expect.poll(columns).toBe(true);
  await page.evaluate(() => window.rasf.editor.setDirectionMode('right'));
  await expect.poll(columns).toBe(false);
});

test('in Right mode code starts from the right and still reads from the left; the front matter is mirrored', async ({
  page,
}) => {
  // Part 1, section E, and scenario 1.49.
  const source =
    '---\ntitle: عنوان المقال\nlang: ar\n---\n\n# مرحبا\n\n```js\nif (a) {\n  const x = 1;\n}\n```\n';
  await openText(page, source, 'a.md');
  await page.evaluate(() => window.rasf.editor.setDirectionMode('right'));
  await expect.poll(async () => (await lineDirections(page))[1]).toBe('rtl title: عنوان المقال');
  const lines = await lineDirections(page);
  // The front matter: as a YAML file in Right mode, the key on the right of its value.
  expect(lines.slice(0, 4).map((l) => l.slice(0, 3))).toEqual(['rtl', 'rtl', 'rtl', 'rtl']);
  const [key, value] = (await leftOf(page, ['title', 'عنوان المقال'])) as [number, number];
  expect(key).toBeGreaterThan(value);
  // Code: every line runs left to right and ends at the right edge.
  expect(lines.slice(7, 12).map((l) => l.slice(0, 3))).toEqual(['ltr', 'ltr', 'ltr', 'ltr', 'ltr']);
  const edge = await page.locator('.cm-content').evaluate((c) => c.getBoundingClientRect().right);
  const first = await edgesOf(page, 'if (a) {');
  const inner = await edgesOf(page, 'const x = 1;');
  expect(edge - first.right).toBeLessThan(40);
  expect((await leftOf(page, ['const', 'x = 1']))[0]).toBeLessThan(
    (await leftOf(page, ['const', 'x = 1']))[1] as number,
  );
  // Its indentation is on the right.
  expect(first.right - inner.right).toBeGreaterThan(8);

  // In Left and in Auto both are on the left, as before.
  for (const mode of ['left', 'auto'] as const) {
    await page.evaluate((m) => window.rasf.editor.setDirectionMode(m), mode);
    await expect.poll(async () => (await lineDirections(page))[1]).toBe('ltr title: عنوان المقال');
    const code = await page
      .locator('.cm-line')
      .nth(8)
      .evaluate((l) => getComputedStyle(l).textAlign);
    expect(code, mode).not.toBe('right');
  }
  expect(await getText(page)).toBe(source);
});

test('a space typed at the end of a line stays where the caret is', async ({ page }) => {
  // A space at the very end of a line was laid out in the direction of the
  // line: after an Arabic text in a line that runs the other way it appeared
  // at the far end, and the caret jumped there.
  await openPage(page);
  for (const [file, text, mode] of [
    ['a.yaml', 'name: أحمد', 'auto'],
    ['a.md', '- بند عربي', 'left'],
    ['a.md', '# عنوان', 'left'],
    ['a.md', 'English text', 'right'],
  ] as const) {
    await setText(page, text, file);
    await page.evaluate((m) => window.rasf.editor.setDirectionMode(m), mode);
    const label = `${file} ${mode} ${text}`;
    const caretX = () => page.evaluate(() => window.rasf.editor.caretRect()?.left ?? NaN);
    await page.evaluate((at) => {
      window.rasf.editor.focus();
      window.rasf.editor.select(at);
    }, text.length);
    await expect.poll(caretX, { message: label }).toBeGreaterThan(0);
    const before = await caretX();
    await page.keyboard.press('Space');
    expect(await getText(page), label).toBe(`${text} `);
    await expect
      .poll(async () => Math.abs((await caretX()) - before), { message: label })
      .toBeLessThan(2);
    // A second word goes on from there.
    await page.keyboard.insertText(mode === 'right' ? 'more' : 'آخر');
    expect(await getText(page), label).toBe(`${text} ${mode === 'right' ? 'more' : 'آخر'}`);
  }
});
