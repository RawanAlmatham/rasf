// Deleting and typing at direction boundaries (operations OP-011 to OP-019,
// OP-023, OP-024).
//
// Rules under test (decision D-017):
//   - Backspace removes what comes before the caret IN THE TEXT, Delete what
//     comes after it, whatever side that is on screen.
//   - Backspace removes one diacritic at a time; Delete removes a letter
//     together with its diacritics.
//   - Typed characters are stored in the order they were typed.

import { expect, test } from '@playwright/test';
import { getHead, getText, openPage, select, setText, typeIn } from './support.ts';

const modifier = process.platform === 'darwin' ? 'Meta' : 'Control';

interface DeleteCase {
  id: string;
  what: string;
  file: string;
  text: string;
  at: number | [anchor: number, head: number];
  key: 'Backspace' | 'Delete';
  result: string;
  head: number;
}

const WORD = 'abc عرب def';
const NAME = '["مُحَمَّد"]';

const deleteCases: DeleteCase[] = [
  {
    id: 'DEL-01',
    what: 'Backspace before an Arabic word removes the space before it',
    file: 'a.txt',
    text: WORD,
    at: 4,
    key: 'Backspace',
    result: 'abcعرب def',
    head: 3,
  },
  {
    id: 'DEL-02',
    what: 'Delete before an Arabic word removes its first letter',
    file: 'a.txt',
    text: WORD,
    at: 4,
    key: 'Delete',
    result: 'abc رب def',
    head: 4,
  },
  {
    id: 'DEL-03',
    what: 'Backspace after an Arabic word removes its last letter',
    file: 'a.txt',
    text: WORD,
    at: 7,
    key: 'Backspace',
    result: 'abc عر def',
    head: 6,
  },
  {
    id: 'DEL-04',
    what: 'Delete after an Arabic word removes the space after it',
    file: 'a.txt',
    text: WORD,
    at: 7,
    key: 'Delete',
    result: 'abc عربdef',
    head: 7,
  },
  {
    id: 'DEL-05',
    what: 'Backspace at the start of a JSON string removes the opening quote only',
    file: 'a.json',
    text: '["عرب"]',
    at: 2,
    key: 'Backspace',
    result: '[عرب"]',
    head: 1,
  },
  {
    id: 'DEL-06',
    what: 'Backspace at the end of a JSON string removes its last letter',
    file: 'a.json',
    text: '["عرب"]',
    at: 5,
    key: 'Backspace',
    result: '["عر"]',
    head: 4,
  },
  {
    id: 'DEL-07',
    what: 'Delete at the end of a JSON string removes the closing quote only',
    file: 'a.json',
    text: '["عرب"]',
    at: 5,
    key: 'Delete',
    result: '["عرب]',
    head: 5,
  },
  {
    id: 'DEL-08',
    what: 'Backspace after a letter with one diacritic removes the diacritic only',
    file: 'a.json',
    text: NAME,
    at: 4,
    key: 'Backspace',
    result: '["محَمَّد"]',
    head: 3,
  },
  {
    id: 'DEL-09',
    what: 'Delete before a letter with a diacritic removes both',
    file: 'a.json',
    text: NAME,
    at: 2,
    key: 'Delete',
    result: '["حَمَّد"]',
    head: 2,
  },
  {
    id: 'DEL-10',
    what: 'Backspace after a letter with two diacritics removes the last one only',
    file: 'a.json',
    text: NAME,
    at: 9,
    key: 'Backspace',
    result: '["مُحَمَد"]',
    head: 8,
  },
  {
    id: 'DEL-11',
    what: 'Delete before a letter with two diacritics removes all three',
    file: 'a.json',
    text: NAME,
    at: 6,
    key: 'Delete',
    result: '["مُحَد"]',
    head: 6,
  },
  {
    id: 'DEL-12',
    what: 'Backspace after Lam-Alef removes the Alef only',
    file: 'a.txt',
    text: 'سلام',
    at: 3,
    key: 'Backspace',
    result: 'سلم',
    head: 2,
  },
  {
    id: 'DEL-13',
    what: 'Backspace after an emoji removes the whole emoji',
    file: 'a.txt',
    text: 'تم 😀 ok',
    at: 5,
    key: 'Backspace',
    result: 'تم  ok',
    head: 3,
  },
  {
    id: 'DEL-14',
    what: 'Backspace after an escape sequence removes one character of it',
    file: 'a.json',
    text: '["a\\nb"]',
    at: 5,
    key: 'Backspace',
    result: '["a\\b"]',
    head: 4,
  },
  {
    id: 'DEL-15',
    what: 'Backspace with a selection across a boundary removes exactly the selected text',
    file: 'a.txt',
    text: WORD,
    at: [2, 5],
    key: 'Backspace',
    result: 'abرب def',
    head: 2,
  },
  {
    id: 'DEL-16',
    what: 'Backspace at the start of a line joins it to the line above',
    file: 'a.txt',
    text: 'عرب\nabc',
    at: 4,
    key: 'Backspace',
    result: 'عربabc',
    head: 3,
  },
  {
    id: 'DEL-17',
    what: 'Delete before an opening bracket removes only that bracket',
    file: 'a.json',
    text: '["النظام (Beta) متاح"]',
    at: 9,
    key: 'Delete',
    result: '["النظام Beta) متاح"]',
    head: 9,
  },
];

for (const item of deleteCases) {
  test(`${item.id} ${item.what}`, async ({ page }) => {
    await openPage(page);
    await setText(page, item.text, item.file);
    if (typeof item.at === 'number') await select(page, item.at);
    else await select(page, item.at[0], item.at[1]);
    await page.keyboard.press(item.key);
    expect(await getText(page)).toBe(item.result);
    expect(await getHead(page)).toBe(item.head);
  });
}

test('TYPE-01 typing Arabic then English into an empty JSON string keeps typing order', async ({
  page,
}) => {
  await openPage(page);
  await setText(page, '[""]', 'a.json');
  await typeIn(page, 'english');
  await select(page, 2);
  await page.keyboard.type('مرحبا');
  expect(await getText(page)).toBe('["مرحبا"]');
  expect(await getHead(page)).toBe(7);
  await page.keyboard.type(' Python 3.12');
  expect(await getText(page)).toBe('["مرحبا Python 3.12"]');
  expect(await getHead(page)).toBe(19);
  await page.keyboard.type(' ثم عربي.');
  expect(await getText(page)).toBe('["مرحبا Python 3.12 ثم عربي."]');
  expect(await getHead(page)).toBe(28);
});

test('TYPE-02 the caret advances by one after every typed character', async ({ page }) => {
  await openPage(page);
  await setText(page, '[""]', 'a.json');
  await select(page, 2);
  let expected = 2;
  for (const ch of 'عر ab ١٢ (x) "') {
    await page.keyboard.type(ch);
    expected += 1;
    expect(await getHead(page), `after typing ${ch}`).toBe(expected);
  }
  expect(await getText(page)).toBe('["عر ab ١٢ (x) ""]');
});

test('TYPE-03 typing at the two sides of an Arabic word inserts at the caret offset', async ({
  page,
}) => {
  await openPage(page);
  await setText(page, WORD, 'a.txt');
  await typeIn(page, 'english');
  await select(page, 7);
  await page.keyboard.type('ي');
  expect(await getText(page)).toBe('abc عربي def');
  expect(await getHead(page)).toBe(8);
  await select(page, 4);
  await page.keyboard.type('x');
  expect(await getText(page)).toBe('abc xعربي def');
  expect(await getHead(page)).toBe(5);
});

test('TYPE-04 brackets are stored as typed and nothing is added', async ({ page }) => {
  await openPage(page);
  await setText(page, '["النظام "]', 'a.json');
  await typeIn(page, 'english');
  await select(page, 9);
  await page.keyboard.type('(');
  expect(await getText(page)).toBe('["النظام ("]');
  // A short pause between keys, as a person types. See TYPE-08 for no pause.
  await page.keyboard.type('Beta) [', { delay: 25 });
  await page.keyboard.type('تجربة', { delay: 25 });
  await page.keyboard.type('] {x}', { delay: 25 });
  expect(await getText(page)).toBe('["النظام (Beta) [تجربة] {x}"]');
  expect(await getHead(page)).toBe(27);
});

test('TYPE-05 the first strong character decides the direction while typing', async ({ page }) => {
  await openPage(page);
  await setText(page, '', 'a.md');
  const lineDirection = (): Promise<string> =>
    page.evaluate(() => {
      const line = document.querySelector('.cm-line');
      return line ? getComputedStyle(line).direction : '';
    });
  // A short pause between keys, as a person types. See TYPE-08 for no pause.
  await page.keyboard.type('123 ', { delay: 25 });
  expect(await lineDirection()).toBe('ltr');
  await page.keyboard.type('مرحبا', { delay: 25 });
  expect(await lineDirection()).toBe('rtl');
  await page.keyboard.type(' Hello', { delay: 25 });
  expect(await lineDirection()).toBe('rtl');
  expect(await getText(page)).toBe('123 مرحبا Hello');
  // Nothing invisible was added to make that happen.
  expect(await getText(page)).not.toMatch(/[‎‏؜‪-‮⁦-⁩]/);
});

test('TYPE-08 keys with no pause between them survive a change of line direction', async ({
  page,
  browserName,
}) => {
  // Known gap on WebKit: when a letter flips the line from left-to-right to
  // right-to-left, keys that arrive in the same instant can land at the start
  // of the line. Not seen at human typing speed (TYPE-05). To be looked at in
  // the caret issue and in the real desktop window.
  test.fixme(browserName === 'webkit', 'WebKit: instant keys after a direction flip');
  await openPage(page);
  await setText(page, '', 'a.md');
  await page.keyboard.type('123 مرحبا Hello');
  expect(await getText(page)).toBe('123 مرحبا Hello');
});

test('TYPE-06 a string that is not closed yet is already shown as content', async ({ page }) => {
  await openPage(page);
  await setText(page, '{ "title": ', 'a.json');
  await select(page, 11);
  await page.keyboard.type('"المملكة');
  const open = await page.evaluate(() => window.rasf.editor.regions().at(-1));
  expect(open).toMatchObject({ kind: 'content', direction: 'rtl', from: 12, to: 19 });
  await page.keyboard.type('" }');
  const closed = await page.evaluate(() => window.rasf.editor.regions().at(-1));
  expect(closed).toMatchObject({ kind: 'content', direction: 'rtl', from: 12, to: 19 });
});

test('TYPE-07 undo and redo restore the text exactly', async ({ page }) => {
  await openPage(page);
  const original = '["عرب abc"]';
  await setText(page, original, 'a.json');
  await select(page, 5);
  await page.keyboard.type('ية');
  expect(await getText(page)).toBe('["عربية abc"]');
  for (let i = 0; i < 4 && (await getText(page)) !== original; i++) {
    await page.keyboard.press(`${modifier}+z`);
  }
  expect(await getText(page)).toBe(original);
  const redo = process.platform === 'darwin' ? 'Meta+Shift+z' : 'Control+y';
  for (let i = 0; i < 4 && (await getText(page)) === original; i++) {
    await page.keyboard.press(redo);
  }
  expect(await getText(page)).toContain('عربي');
});
