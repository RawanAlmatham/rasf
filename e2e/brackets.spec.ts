// Brackets and quotes (decision D-033): the matching bracket is
// marked, pairing happens in the structure only, and a bracket inside Arabic
// text is drawn mirrored but stored as typed.

import { expect, test, type Page } from '@playwright/test';
import { getText, openText, select, setText } from './support.ts';

const matched = (page: Page) => page.locator('.cm-matchingBracket');
const at = (page: Page, piece: string, offset = 0) =>
  page.evaluate(([p, o]) => window.rasf.editor.text.indexOf(p) + o, [piece, offset] as const);
const leftOf = (page: Page, position: number) =>
  page.evaluate((pos) => window.rasf.editor.coordsAt(pos, 1)?.left ?? NaN, position);

test.describe('the matching bracket', () => {
  const source = '{"list": ["x", "النظام (الإصدار الجديد) متاح"]}';

  test('is marked for a bracket of the structure', async ({ page }) => {
    await openText(page, source, 'a.json');
    await select(page, source.indexOf('[') + 1);
    await expect(matched(page)).toHaveText(['[', ']']);
    await select(page, source.length);
    await expect(matched(page)).toHaveText(['{', '}']);
  });

  test('is marked for a bracket inside Arabic text, and the text is stored as typed', async ({
    page,
  }) => {
    await openText(page, source, 'a.json');
    const open = source.indexOf('(');
    const close = source.indexOf(')');
    await select(page, close + 1);
    await expect(matched(page)).toHaveText(['(', ')']);
    // Drawn mirrored: in right-to-left text the opening bracket is on the right.
    expect(await leftOf(page, open)).toBeGreaterThan(await leftOf(page, close));
    // Stored as typed: the opening bracket comes first in the file.
    expect(await getText(page)).toBe(source);
    expect(open).toBeLessThan(close);
  });

  test('a bracket with no partner gets no mark and changes nothing around it', async ({ page }) => {
    await openText(page, '["النظام (الإصدار الجديد متاح"]', 'a.json');
    await select(page, (await at(page, '(')) + 1);
    await expect(matched(page)).toHaveCount(0);
    await expect(page.locator('.rasf-content')).toHaveAttribute('dir', 'rtl');
  });
});

test.describe('pairing', () => {
  test('in the structure of a JSON file, an opening bracket or quote brings its partner', async ({
    page,
  }) => {
    await openText(page, '', 'a.json');
    await page.keyboard.type('{');
    expect(await getText(page)).toBe('{}');
    await page.keyboard.type('"');
    expect(await getText(page)).toBe('{""}');
    await page.keyboard.type('مفتاح');
    // Typing the closing quote goes over the one that was added.
    await page.keyboard.type('"');
    expect(await getText(page)).toBe('{"مفتاح"}');
    await page.keyboard.type(': [');
    expect(await getText(page)).toBe('{"مفتاح": []}');
    await page.keyboard.type('"قيمة"]}');
    expect(await getText(page)).toBe('{"مفتاح": ["قيمة"]}');
  });

  test('inside text nothing is ever added', async ({ page }) => {
    await openText(page, '["النظام "]', 'a.json');
    await select(page, await at(page, 'النظام ', 7));
    // A short pause between keys, as a person types: on WebKit keys with no
    // pause at all can land at the start of the line while it is drawn again
    // (the known gap of TYPE-08 in editing.spec.ts).
    await page.keyboard.type('(الجديد [x] {y}', { delay: 25 });
    expect(await getText(page)).toBe('["النظام (الجديد [x] {y}"]');
  });

  test('Backspace removes a pair that was added, and only one character otherwise', async ({
    page,
  }) => {
    await openText(page, '', 'a.json');
    await page.keyboard.type('[');
    expect(await getText(page)).toBe('[]');
    await page.keyboard.press('Backspace');
    expect(await getText(page)).toBe('');

    // A pair that was in the file already: Backspace removes one character.
    await setText(page, '[]', 'a.json');
    await select(page, 1);
    await page.keyboard.press('Backspace');
    expect(await getText(page)).toBe(']');
  });

  test('undo takes back the pair in one step', async ({ page }) => {
    await openText(page, '', 'a.json');
    await page.keyboard.type('{');
    await page.keyboard.press('Control+z');
    expect(await getText(page)).toBe('');
  });

  test('YAML and XML pair in their structure; Markdown and plain text never pair', async ({
    page,
  }) => {
    await openText(page, 'key: ', 'a.yaml');
    await select(page, 5);
    await page.keyboard.type('[');
    expect(await getText(page)).toBe('key: []');

    await setText(page, '<a b=></a>', 'a.xml');
    await select(page, 5);
    await page.keyboard.type('"');
    expect(await getText(page)).toBe('<a b=""></a>');
    // In XML text a quote is just a quote.
    await select(page, (await getText(page)).indexOf('</a>'));
    await page.keyboard.type('"(');
    expect(await getText(page)).toBe('<a b="">"(</a>');

    await setText(page, '', 'a.md');
    await page.keyboard.type('([{"');
    expect(await getText(page)).toBe('([{"');

    await setText(page, '', 'a.txt');
    await page.keyboard.type('([{"');
    expect(await getText(page)).toBe('([{"');
  });
});

test.describe('nested and incomplete brackets', () => {
  test('stay editable without flipping the text around them (MIX-022)', async ({ page }) => {
    const body = 'النظام (الإصدار الجديد (Beta)) متاح';
    await openText(page, `["${body}"]`, 'a.json');
    const region = page.locator('.rasf-content');
    const lineDirection = () =>
      page.evaluate(
        () => getComputedStyle(document.querySelector('.cm-line') as Element).direction,
      );

    // Remove the brackets one by one, from the last to the first, then type them back.
    const positions: number[] = [];
    for (let i = 0; i < body.length; i++) if ('()'.includes(body.charAt(i))) positions.push(i + 2);
    for (const position of [...positions].reverse()) {
      await select(page, position + 1);
      await page.keyboard.press('Backspace');
      await expect(region).toHaveAttribute('dir', 'rtl');
      expect(await lineDirection()).toBe('ltr');
    }
    expect(await getText(page)).toBe(`["${body.replace(/[()]/g, '')}"]`);
    for (const position of positions) {
      await select(page, position);
      await page.keyboard.type(body.charAt(position - 2));
      await expect(region).toHaveAttribute('dir', 'rtl');
      await expect(region).toHaveCount(1);
    }
    expect(await getText(page)).toBe(`["${body}"]`);
  });
});
