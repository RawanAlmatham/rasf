// The Fields view (decision D-069): the values of a JSON, YAML or
// XML file are boxes in their places, and typing is taken inside a box only.
// Chromium only (decision D-028).

import { expect, test, type Page } from '@playwright/test';
import {
  getBytes,
  getSelection,
  getText,
  openPage,
  pasteText,
  select,
  setText,
  typeIn,
  wholeDocumentDrawn,
} from './support.ts';

// The clipboard permissions are Chromium's names; WebKit and Firefox refuse them.
test.use({
  permissions: async ({ browserName }, use) =>
    use(browserName === 'chromium' ? ['clipboard-read', 'clipboard-write'] : []),
});

const lines = (...parts: string[]): string => parts.join('\n');

const JSON_TEXT = lines(
  '{',
  '  "name": "أحمد بن محمد",',
  '  "job": "Engineer",',
  '  "city": "",',
  '  "id": 1024,',
  '  "on": true,',
  '  "skills": ["تحليل", "Python"]',
  '}',
  '',
);

const XML_TEXT = lines(
  '<resources>',
  '  <string name="app_name">رصف</string>',
  '  <string name="terms">أنت توافق على <b>الشروط</b>.</string>',
  '  <a href="https://example.org" title="صفحة" class="btn">افتح</a>',
  '  <string name="empty"></string>',
  '</resources>',
  '',
);

const YAML_TEXT = lines(
  'title: دليل المستخدم',
  'version: 2',
  'draft: true',
  'author: "سارة"',
  "note: 'ملاحظة'",
  'tags:',
  '  - توثيق',
  '  - Arabic',
  '',
);

/** Opens `text` and turns the Fields view on with its tool. */
async function openFields(page: Page, text: string, fileName: string): Promise<void> {
  await openPage(page);
  await typeIn(page, 'english');
  await setText(page, text, fileName);
  await page.locator('#fields-tool').click();
  await expect(page.locator('.cm-editor')).toHaveClass(/rasf-fields/);
  await wholeDocumentDrawn(page);
}

/** The text of every box on screen, in the order of the file. */
const boxes = (page: Page): Promise<string[]> =>
  page.locator('.cm-content .rasf-field').allTextContents();

/** The caret at the start of `text` in the document, plus `offset`. */
async function caretAt(page: Page, text: string, offset = 0): Promise<number> {
  const at = (await getText(page)).indexOf(text);
  if (at < 0) throw new Error(`"${text}" is not in the document`);
  await select(page, at + offset);
  return at + offset;
}

test.describe('the view and its tool', () => {
  test('the tool is there for JSON, YAML and XML, and for nothing else', async ({ page }) => {
    await openPage(page);
    const tool = page.locator('#fields-tool');
    for (const [name, has] of [
      ['a.json', true],
      ['a.yaml', true],
      ['a.xml', true],
      ['a.md', false],
      ['a.txt', false],
    ] as const) {
      await setText(page, 'x', name);
      if (has) await expect(tool, name).toBeVisible();
      else await expect(tool, name).toBeHidden();
    }
  });

  test('the tool turns the view on and off, and the choice is remembered', async ({ page }) => {
    await openPage(page);
    await setText(page, JSON_TEXT, 'a.json');
    const tool = page.locator('#fields-tool');
    await expect(tool).toHaveAttribute('aria-pressed', 'false');
    await expect(tool).toHaveAttribute('aria-label', 'Fields');
    expect(await boxes(page)).toEqual([]);
    await tool.click();
    await expect(tool).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.cm-content .rasf-field').first()).toBeVisible();
    expect(await page.evaluate(() => window.rasf.app.settings.value['showFields'])).toBe(true);
    // The keyboard is back in the file.
    await expect(page.locator('.cm-content')).toBeFocused();
    // The shortcut does the same.
    await page.keyboard.press('Control+Shift+L');
    await expect(tool).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.cm-content .rasf-field')).toHaveCount(0);
    // And the command box.
    await page.keyboard.press('Control+Shift+P');
    await page.locator('#command-list [data-command="fields.toggle"]').click();
    await expect(tool).toHaveAttribute('aria-pressed', 'true');
  });

  test('the view never changes the file: the same bytes with it on and off', async ({ page }) => {
    await openPage(page);
    for (const [text, name] of [
      [JSON_TEXT, 'a.json'],
      [XML_TEXT, 'a.xml'],
      [YAML_TEXT, 'a.yaml'],
    ] as const) {
      await setText(page, text, name);
      const before = await getBytes(page);
      await page.locator('#fields-tool').click();
      await expect(page.locator('.cm-content .rasf-field').first()).toBeVisible();
      expect(await getBytes(page), name).toEqual(before);
      expect(await page.evaluate(() => window.rasf.editor.status.unsaved)).toBe(false);
      await page.locator('#fields-tool').click();
      expect(await getBytes(page), name).toEqual(before);
    }
  });
});

test.describe('what is a box', () => {
  test('JSON: every value is a box, a number and true too; a key is not', async ({ page }) => {
    await openFields(page, JSON_TEXT, 'a.json');
    expect(await boxes(page)).toEqual([
      'أحمد بن محمد',
      'Engineer',
      '1024',
      'true',
      'تحليل',
      'Python',
    ]);
    // The empty value is an empty box, in two halves around the place of its text.
    await expect(page.locator('.rasf-field-empty-start')).toHaveCount(1);
    await expect(page.locator('.rasf-field-empty-end')).toHaveCount(1);
    // A box is the piece of content itself, with a frame: its direction is that of its text.
    const first = page.locator('.cm-content .rasf-field').first();
    await expect(first).toHaveClass(/rasf-content/);
    await expect(first).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('.cm-content .rasf-field').nth(1)).toHaveAttribute('dir', 'ltr');
    // The quotes around a value are still there, quieter.
    await expect(page.locator('.rasf-field-quote').first()).toHaveText('"');
    const opacity = await page
      .locator('.rasf-field-quote')
      .first()
      .evaluate((el) => getComputedStyle(el).opacity);
    expect(Number(opacity)).toBeLessThan(0.6);
  });

  test('XML: attribute values and every piece of text between two tags', async ({ page }) => {
    await openFields(page, XML_TEXT, 'a.xml');
    expect(await boxes(page)).toEqual([
      'app_name',
      'رصف',
      'terms',
      'أنت توافق على ',
      'الشروط',
      '.',
      'https://example.org',
      'صفحة',
      'btn',
      'افتح',
      'empty',
    ]);
    // The element with nothing between its tags: an empty box there.
    await expect(page.locator('.rasf-field-empty-start')).toHaveCount(1);
    // Several attributes on one line: every box is on that line, beside its name.
    const tops = await page
      .locator('.cm-line')
      .nth(3)
      .locator('.rasf-field')
      .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
    expect(tops).toHaveLength(4);
    expect(new Set(tops).size).toBe(1);
  });

  test('XML: a sentence with tags is several boxes, in the order it reads in', async ({ page }) => {
    const sentence =
      '<s>مرحباً <g id="name" example="سارة">%1$s</g>، لديك <g id="count">%2$d</g> رسالة</s>';
    await openPage(page);
    await typeIn(page, 'english');
    await setText(page, sentence, 'a.xml');
    await wholeDocumentDrawn(page);
    // Where each piece of the sentence is on screen, without the view.
    const pieces = ['مرحباً', 'name', 'سارة', '%1$s', 'لديك', 'count', '%2$d', 'رسالة'];
    const places = (): Promise<number[]> =>
      page.evaluate((wanted) => {
        const content = document.querySelector('.cm-content') as Element;
        return wanted.map((piece) => {
          const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const at = (node.textContent ?? '').indexOf(piece);
            if (at < 0) continue;
            const range = document.createRange();
            range.setStart(node, at);
            range.setEnd(node, at + piece.length);
            return Math.round(range.getBoundingClientRect().right);
          }
          return -1;
        });
      }, pieces);
    /** The pieces from the right of the screen to the left. */
    const order = (xs: number[]): string[] =>
      pieces
        .map((piece, i) => [piece, xs[i] ?? -1] as const)
        .sort((a, b) => b[1] - a[1])
        .map(([piece]) => piece);
    const before = order(await places());
    await page.locator('#fields-tool').click();
    await expect(page.locator('.cm-content .rasf-field').first()).toBeVisible();
    expect(await boxes(page)).toEqual([
      'مرحباً ',
      'name',
      'سارة',
      '%1$s',
      '، لديك ',
      'count',
      '%2$d',
      ' رسالة',
    ]);
    // The boxes do not change the order the sentence reads in: right to left.
    expect(order(await places())).toEqual(before);
    // A box inside the sentence is inside the sentence's island; no box is in another box.
    const nesting = await page.locator('.cm-content .rasf-field').evaluateAll((els) => ({
      nested: els.filter((el) => el.parentElement?.closest('.rasf-field')).length,
      inSentence: els.filter((el) => el.closest('.rasf-content[dir="rtl"]')).length,
    }));
    expect(nesting.nested).toBe(0);
    expect(nesting.inSentence).toBe(8);
    // Each takes its own text.
    await caretAt(page, 'لديك', 4);
    await page.keyboard.type('!');
    await caretAt(page, 'count', 5);
    await page.keyboard.type('2');
    await caretAt(page, '%1$s', 4);
    await page.keyboard.type('x');
    expect(await getText(page)).toBe(
      '<s>مرحباً <g id="name" example="سارة">%1$sx</g>، لديك! <g id="count2">%2$d</g> رسالة</s>',
    );
    // A tag is not in a box: nothing is written in it.
    await caretAt(page, '<g id="name"', 2);
    await page.keyboard.type('z');
    expect(await getText(page)).toContain('<g id="name"');
  });

  test('YAML: every value is a box, a number and true too; a key is not', async ({ page }) => {
    await openFields(page, YAML_TEXT, 'a.yaml');
    expect(await boxes(page)).toEqual([
      'دليل المستخدم',
      '2',
      'true',
      'سارة',
      'ملاحظة',
      'توثيق',
      'Arabic',
    ]);
  });

  test('a box is as wide as its text, with a least width; a long one wraps inside itself', async ({
    page,
  }) => {
    const long = 'كلمة '.repeat(60).trim();
    await page.setViewportSize({ width: 900, height: 700 });
    await openFields(
      page,
      lines('{', '  "a": "x",', '  "b": "أحمد بن محمد",', `  "c": "${long}"`, '}', ''),
      'a.json',
    );
    const sizes = await page.locator('.cm-content .rasf-field').evaluateAll((els) =>
      els.map((el) => {
        const box = el.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(el);
        const text = range.getBoundingClientRect();
        const line = (el.closest('.cm-line') as HTMLElement).getBoundingClientRect();
        const char = parseFloat(getComputedStyle(el).fontSize);
        return {
          width: box.width,
          height: box.height,
          text: text.width,
          left: box.left,
          right: box.right,
          lineLeft: line.left,
          lineRight: line.right,
          char,
        };
      }),
    );
    const [short, name, wrapped] = sizes;
    if (!short || !name || !wrapped) throw new Error('three boxes expected');
    // One letter: the least width, wider than the letter.
    expect(short.width).toBeGreaterThan(short.text + 20);
    expect(short.width).toBeLessThan(80);
    // A name: its text and the room around it, no more.
    expect(name.width).toBeGreaterThan(name.text + 18);
    expect(name.width).toBeLessThan(name.text + 26);
    // A long value: no wider than its line, and several rows high.
    expect(wrapped.left).toBeGreaterThanOrEqual(wrapped.lineLeft - 0.5);
    expect(wrapped.right).toBeLessThanOrEqual(wrapped.lineRight + 0.5);
    expect(wrapped.height).toBeGreaterThan(name.height * 2);
    // Nothing is wider than the window.
    const fits = await page.evaluate(() => {
      const scroller = document.querySelector('.cm-scroller') as HTMLElement;
      return scroller.scrollWidth <= scroller.clientWidth;
    });
    expect(fits).toBe(true);
  });

  test('the box the caret is in stands out, and only that one', async ({ page }) => {
    await openFields(page, JSON_TEXT, 'a.json');
    await caretAt(page, 'Engineer', 3);
    const on = page.locator('.cm-content .rasf-field-on');
    await expect(on).toHaveCount(1);
    await expect(on).toHaveText('Engineer');
    const look = await on.evaluate((el) => {
      const style = getComputedStyle(el);
      return { edge: style.borderTopColor, ring: style.boxShadow };
    });
    const accent = await page.evaluate(() => {
      const editor = window.rasf.editor as unknown as { theme: { editor: { accent: string } } };
      const hex = editor.theme.editor.accent;
      const n = parseInt(hex.slice(1), 16);
      return `rgb(${String(n >> 16)}, ${String((n >> 8) & 255)}, ${String(n & 255)})`;
    });
    expect(look.edge).toBe(accent);
    expect(look.ring).not.toBe('none');
    // On a key: no box stands out.
    await caretAt(page, '"job"', 2);
    await expect(on).toHaveCount(0);
    // In the empty value: its two halves.
    await caretAt(page, '"city": ""', 9);
    await expect(page.locator('.rasf-field-empty.rasf-field-on')).toHaveCount(2);
  });
});

test.describe('the keyboard', () => {
  test('Tab goes to the next field and selects its text; Shift+Tab goes back', async ({ page }) => {
    await openFields(page, JSON_TEXT, 'a.json');
    await select(page, 0);
    const chosen = async (): Promise<string> => {
      const { anchor, head } = await getSelection(page);
      return (await getText(page)).slice(Math.min(anchor, head), Math.max(anchor, head));
    };
    const seen: string[] = [];
    for (let i = 0; i < 7; i++) {
      await page.keyboard.press('Tab');
      seen.push(await chosen());
    }
    expect(seen).toEqual(['أحمد بن محمد', 'Engineer', '', '1024', 'true', 'تحليل', 'Python']);
    // The last field: Tab stays, and writes nothing.
    await page.keyboard.press('Tab');
    expect(await chosen()).toBe('Python');
    expect(await getText(page)).toBe(JSON_TEXT);
    await page.keyboard.press('Shift+Tab');
    expect(await chosen()).toBe('تحليل');
    for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+Tab');
    // The empty value: the caret between its quotes.
    const { anchor, head } = await getSelection(page);
    expect(anchor).toBe(head);
    expect(head).toBe(JSON_TEXT.indexOf('""') + 1);
    // Enter goes on like Tab, and never breaks the line.
    await page.keyboard.press('Enter');
    expect(await chosen()).toBe('1024');
    expect(await getText(page)).toBe(JSON_TEXT);
  });

  test('typing over a field that Tab selected replaces its text, as in a form', async ({
    page,
  }) => {
    await openFields(page, JSON_TEXT, 'a.json');
    await select(page, 0);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.type('Writer');
    expect(await getText(page)).toBe(JSON_TEXT.replace('Engineer', 'Writer'));
    // Undo gives it back.
    await page.keyboard.press('Control+z');
    expect(await getText(page)).toBe(JSON_TEXT);
  });

  test('Home and End stop at the two ends of the text of the field', async ({ page }) => {
    await openFields(page, JSON_TEXT, 'a.json');
    const start = await caretAt(page, 'Engineer', 3);
    await page.keyboard.press('End');
    expect((await getSelection(page)).head).toBe(start - 3 + 'Engineer'.length);
    await page.keyboard.press('Home');
    expect((await getSelection(page)).head).toBe(start - 3);
    // Shift selects up to there.
    await caretAt(page, 'Engineer', 3);
    await page.keyboard.press('Shift+End');
    expect(await getSelection(page)).toEqual({
      anchor: start,
      head: start - 3 + 'Engineer'.length,
    });
    // An Arabic value: Home is where its text begins.
    const arabic = await caretAt(page, 'أحمد بن محمد', 4);
    await page.keyboard.press('Home');
    expect((await getSelection(page)).head).toBe(arabic - 4);
    await page.keyboard.press('End');
    expect((await getSelection(page)).head).toBe(arabic - 4 + 'أحمد بن محمد'.length);
  });

  test('Ctrl+A in a field selects its text; again, the whole file', async ({ page }) => {
    await openFields(page, JSON_TEXT, 'a.json');
    const at = await caretAt(page, 'Engineer', 3);
    await page.keyboard.press('Control+a');
    expect(await getSelection(page)).toEqual({ anchor: at - 3, head: at - 3 + 8 });
    await page.keyboard.press('Control+a');
    expect(await getSelection(page)).toEqual({ anchor: 0, head: JSON_TEXT.length });
  });
});

test.describe('typing', () => {
  test('inside a box it is written; an Arabic value grows from its own side', async ({ page }) => {
    await openFields(page, JSON_TEXT, 'a.json');
    await typeIn(page, 'caret');
    await caretAt(page, 'أحمد بن محمد', 'أحمد بن محمد'.length);
    await page.keyboard.insertText(' العتيبي');
    expect(await getText(page)).toBe(JSON_TEXT.replace('أحمد بن محمد', 'أحمد بن محمد العتيبي'));
    await expect(page.locator('.cm-content .rasf-field').first()).toHaveText(
      'أحمد بن محمد العتيبي',
    );
    await expect(page.locator('.cm-content .rasf-field-on')).toHaveCount(1);
  });

  test('outside every box nothing is written, and a notice says why', async ({ page }) => {
    await openFields(page, JSON_TEXT, 'a.json');
    // On a key.
    await caretAt(page, '"job"', 2);
    await page.keyboard.type('x');
    expect(await getText(page)).toBe(JSON_TEXT);
    await expect(page.locator('#notice')).toBeVisible();
    await expect(page.locator('#notice-text')).toHaveText(/inside the boxes only/);
    // What is drawn is what the file holds: the letter is not on screen either.
    await expect(page.locator('.cm-line').nth(2)).toHaveText('  "job": "Engineer",');
    // In another key, in the indentation of a line, before the first bracket.
    for (const place of [JSON_TEXT.indexOf('"id"') + 2, JSON_TEXT.indexOf('\n') + 1, 0]) {
      await select(page, place);
      await page.keyboard.type('7');
      await page.keyboard.press('Space');
    }
    expect(await getText(page)).toBe(JSON_TEXT);
    // A paste and a cut too.
    await caretAt(page, '"on"', 1);
    await pasteText(page, 'pasted');
    await select(page, 0, 12);
    await page.keyboard.press('Control+x');
    expect(await getText(page)).toBe(JSON_TEXT);
    expect(await page.evaluate(() => window.rasf.editor.status.unsaved)).toBe(false);
    // The notice goes when it is closed, and with the view.
    await page.locator('#notice-dismiss').click();
    await expect(page.locator('#notice')).toBeHidden();
    await caretAt(page, '"job"', 2);
    await page.keyboard.type('x');
    await expect(page.locator('#notice')).toBeVisible();
    await page.locator('#fields-tool').click();
    await expect(page.locator('#notice')).toBeHidden();
    // With the view off the same key writes.
    await caretAt(page, '"job"', 2);
    await page.keyboard.type('x');
    expect(await getText(page)).toBe(JSON_TEXT.replace('"job"', '"jxob"'));
  });

  test('Backspace and Delete stop at the two ends of a box, with no notice', async ({ page }) => {
    await openFields(page, JSON_TEXT, 'a.json');
    await caretAt(page, 'Engineer');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Backspace');
    expect(await getText(page)).toBe(JSON_TEXT);
    await caretAt(page, 'Engineer', 8);
    await page.keyboard.press('Delete');
    expect(await getText(page)).toBe(JSON_TEXT);
    await expect(page.locator('#notice')).toBeHidden();
    // Inside, they delete.
    await page.keyboard.press('Backspace');
    expect(await getText(page)).toBe(JSON_TEXT.replace('Engineer', 'Enginee'));
    // A selection from one box into the next is not deleted.
    const text = await getText(page);
    await select(page, text.indexOf('محمد",') + 2, text.indexOf('Enginee') + 3);
    await page.keyboard.press('Delete');
    expect(await getText(page)).toBe(text);
  });

  test('an empty value takes text, and becomes a box like the others', async ({ page }) => {
    await openFields(page, JSON_TEXT, 'a.json');
    // A click on the empty box puts the caret in it.
    await page.locator('.rasf-field-empty-end').click();
    expect((await getSelection(page)).head).toBe(JSON_TEXT.indexOf('""') + 1);
    await page.keyboard.type('Riyadh');
    expect(await getText(page)).toBe(JSON_TEXT.replace('""', '"Riyadh"'));
    await expect(page.locator('.rasf-field-empty')).toHaveCount(0);
    await expect(page.locator('.cm-content .rasf-field-on')).toHaveText('Riyadh');
    // Emptied again, it is an empty box again, and still takes text.
    for (let i = 0; i < 6; i++) await page.keyboard.press('Backspace');
    expect(await getText(page)).toBe(JSON_TEXT);
    await expect(page.locator('.rasf-field-empty')).toHaveCount(2);
    await page.keyboard.type('x');
    expect(await getText(page)).toBe(JSON_TEXT.replace('""', '"x"'));
  });

  test('JSON: a quote, a backslash and a pasted line break are written as escapes', async ({
    page,
  }) => {
    await openFields(page, JSON_TEXT, 'a.json');
    await caretAt(page, 'Engineer', 8);
    await page.keyboard.type(' "A" \\');
    const expected = JSON_TEXT.replace('Engineer', 'Engineer \\"A\\" \\\\');
    expect(await getText(page)).toBe(expected);
    // The file is still valid, and holds what was typed.
    expect((JSON.parse(await getText(page)) as { job: string }).job).toBe('Engineer "A" \\');
    // The caret is after what was typed.
    expect((await getSelection(page)).head).toBe(
      expected.indexOf('Engineer') + 'Engineer \\"A\\" \\\\'.length,
    );
    // A paste of two lines with a quote.
    await page.keyboard.press('Control+a');
    await pasteText(page, 'one\n"two"');
    expect((JSON.parse(await getText(page)) as { job: string }).job).toBe('one\n"two"');
    expect(await getText(page)).toContain('"job": "one\\n\\"two\\""');
  });

  test('XML: a quote in an attribute and "<" in text are written as entities', async ({ page }) => {
    await openFields(page, XML_TEXT, 'a.xml');
    await caretAt(page, 'صفحة', 4);
    await page.keyboard.type(' "x" <');
    expect(await getText(page)).toContain('title="صفحة &quot;x&quot; &lt;"');
    // In text, "<" would start a tag: a tag is structure, and is not typed here.
    await caretAt(page, 'رصف', 3);
    await page.keyboard.type(' 3 < 5 > 2');
    expect(await getText(page)).toContain('<string name="app_name">رصف 3 &lt; 5 > 2</string>');
    // The empty element takes text between its tags.
    await page.locator('.rasf-field-empty-end').click();
    await page.keyboard.type('new');
    expect(await getText(page)).toContain('<string name="empty">new</string>');
  });

  test('YAML: each kind of quote is written its own way; a number is a field too', async ({
    page,
  }) => {
    await openFields(page, YAML_TEXT, 'a.yaml');
    await caretAt(page, 'سارة', 4);
    await page.keyboard.type(' "x"');
    expect(await getText(page)).toContain('author: "سارة \\"x\\""');
    await caretAt(page, 'ملاحظة', 6);
    await page.keyboard.type(" it's");
    expect(await getText(page)).toContain("note: 'ملاحظة it''s'");
    // A value without quotes: a space typed at its end stays inside its box.
    await caretAt(page, 'توثيق', 5);
    await page.keyboard.type(' x y');
    expect(await getText(page)).toContain('  - توثيق x y\n');
    // The number takes digits like any other value.
    await caretAt(page, 'version: 2', 10);
    await page.keyboard.type('5');
    expect(await getText(page)).toContain('version: 25\n');
  });

  test('a value that is not there yet has an empty box, and takes text', async ({ page }) => {
    // YAML: a key with nothing after its colon. What is typed is written after a space.
    await openFields(page, lines('title:', 'next: x', ''), 'a.yaml');
    await expect(page.locator('.rasf-field-empty-start')).toHaveCount(1);
    await select(page, 0);
    await page.keyboard.press('Tab');
    expect((await getSelection(page)).head).toBe('title:'.length);
    await page.keyboard.type('Hello');
    expect(await getText(page)).toBe(lines('title: Hello', 'next: x', ''));
    expect((await getSelection(page)).head).toBe('title: Hello'.length);
    await expect(page.locator('.cm-content .rasf-field-on')).toHaveText('Hello');
    // JSON: a number deleted to its last digit leaves an empty box, which takes a new one.
    await setText(page, lines('{', '  "id": 7,', '  "b": 1', '}', ''), 'a.json');
    await wholeDocumentDrawn(page);
    await caretAt(page, '7', 1);
    await page.keyboard.press('Backspace');
    expect(await getText(page)).toContain('"id": ,');
    await expect(page.locator('.rasf-field-empty-start')).toHaveCount(1);
    await page.keyboard.type('42');
    expect(await getText(page)).toBe(lines('{', '  "id": 42,', '  "b": 1', '}', ''));
    await expect(page.locator('.rasf-field-empty')).toHaveCount(0);
  });

  test('a tool still works everywhere: replace, a fix and undo are not typing', async ({
    page,
  }) => {
    await openFields(page, JSON_TEXT, 'a.json');
    await page.evaluate((at) => {
      const editor = window.rasf.editor as unknown as {
        replaceRanges(changes: { from: number; to: number; insert: string }[]): void;
      };
      editor.replaceRanges([{ from: at, to: at + 3, insert: 'work' }]);
    }, JSON_TEXT.indexOf('job'));
    expect(await getText(page)).toBe(JSON_TEXT.replace('"job"', '"work"'));
    await page.keyboard.press('Control+z');
    expect(await getText(page)).toBe(JSON_TEXT);
  });
});

test.describe('with the rest of the editor', () => {
  test('the regions, and so the direction of every text, are the same with the view on', async ({
    page,
  }) => {
    await openPage(page);
    for (const [text, name] of [
      [JSON_TEXT, 'a.json'],
      [XML_TEXT, 'a.xml'],
      [YAML_TEXT, 'a.yaml'],
    ] as const) {
      await setText(page, text, name);
      await wholeDocumentDrawn(page);
      const marks = (): Promise<string[]> =>
        page
          .locator('.cm-content .rasf-content, .cm-content .rasf-inline')
          .evaluateAll((els) =>
            els.map((el) => `${el.getAttribute('dir') ?? ''}:${el.textContent}`),
          );
      const before = await marks();
      await page.locator('#fields-tool').click();
      await expect(page.locator('.cm-content .rasf-field').first()).toBeVisible();
      expect(await marks(), name).toEqual(before);
      await page.locator('#fields-tool').click();
      await expect(page.locator('.cm-content .rasf-field')).toHaveCount(0);
    }
  });

  test('Left and Right move the lines with their boxes', async ({ page }) => {
    await openFields(page, JSON_TEXT, 'a.json');
    const box = page.locator('.cm-content .rasf-field').first();
    const auto = await box.boundingBox();
    await page.locator('#direction [data-mode="right"]').click();
    await expect(page.locator('.cm-editor')).toHaveAttribute('dir', 'rtl');
    const right = await box.boundingBox();
    if (!auto || !right) throw new Error('not drawn');
    expect(right.x).toBeGreaterThan(auto.x + 100);
    expect(await boxes(page)).toEqual([
      'أحمد بن محمد',
      'Engineer',
      '1024',
      'true',
      'تحليل',
      'Python',
    ]);
    // Typing in a box is the same there.
    await caretAt(page, 'Engineer', 8);
    await page.keyboard.type('s');
    expect(await getText(page)).toBe(JSON_TEXT.replace('Engineer', 'Engineers'));
  });

  test('a click in a box puts the caret where it was clicked', async ({ page }) => {
    await openFields(page, JSON_TEXT, 'a.json');
    const box = await page.locator('.cm-content .rasf-field').nth(1).boundingBox();
    if (!box) throw new Error('not drawn');
    // Near the right end of "Engineer".
    await page.mouse.click(box.x + box.width - 14, box.y + box.height / 2);
    const head = (await getSelection(page)).head;
    const start = JSON_TEXT.indexOf('Engineer');
    expect(head).toBeGreaterThanOrEqual(start + 6);
    expect(head).toBeLessThanOrEqual(start + 8);
    // On the frame's own room at the left: the start of the text.
    await page.mouse.click(box.x + 4, box.y + box.height / 2);
    expect((await getSelection(page)).head).toBe(start);
  });

  test('every open file follows the view, and a new one opens in it', async ({ page }) => {
    await openFields(page, JSON_TEXT, 'a.json');
    await page.evaluate((t) => {
      window.rasf.app.openBytes(new TextEncoder().encode(t), 'b.yaml');
    }, YAML_TEXT);
    await expect(page.locator('.doc:not([hidden]) .cm-editor')).toHaveClass(/rasf-fields/);
    await expect(page.locator('.doc:not([hidden]) .rasf-field').first()).toBeVisible();
    await expect(page.locator('#fields-tool')).toHaveAttribute('aria-pressed', 'true');
  });
});
