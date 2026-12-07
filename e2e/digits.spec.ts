// The switch for the digits that typing gives (decision D-055):
// 123, as the keyboard gives them, ١٢٣. Chromium only (decision D-028).

import { expect, test, type Page } from '@playwright/test';
import { getText, openPage, pasteText, select, setText } from './support.ts';

// The clipboard permissions are Chromium's names; WebKit and Firefox refuse them.
test.use({
  permissions: async ({ browserName }, use) =>
    use(browserName === 'chromium' ? ['clipboard-read', 'clipboard-write'] : []),
});

const choose = (page: Page, digits: 'western' | 'keyboard' | 'arabic') =>
  page.locator(`#digits [data-digits="${digits}"]`).click();
const chosen = (page: Page) =>
  page.locator('#digits [aria-checked="true"]').getAttribute('data-digits');

test('by default a digit is written as the keyboard gives it', async ({ page }) => {
  await openPage(page);
  await setText(page, '', 'a.txt');
  expect(await chosen(page)).toBe('keyboard');
  await page.keyboard.type('5 ٥');
  expect(await getText(page)).toBe('5 ٥');
});

test('١٢٣ turns typed digits into Arabic-Indic ones, and nothing else', async ({ page }) => {
  await openPage(page);
  await setText(page, 'old 2020 ', 'a.txt');
  await choose(page, 'arabic');
  expect(await chosen(page)).toBe('arabic');
  // The keyboard is back in the file: typing goes on at once.
  await select(page, 9);
  await page.keyboard.type('عام 2026 بنسبة 95.5%');
  // What was in the file is as it was; the separator and the sign are as typed.
  expect(await getText(page)).toBe('old 2020 عام ٢٠٢٦ بنسبة ٩٥.٥%');
  // A paste is not typing.
  await pasteText(page, ' 123');
  expect(await getText(page)).toBe('old 2020 عام ٢٠٢٦ بنسبة ٩٥.٥% 123');
  // Undo takes back what was typed, as typed.
  await choose(page, 'keyboard');
  await page.keyboard.type('7');
  expect((await getText(page)).endsWith('1237')).toBe(true);
});

test('123 turns typed Arabic-Indic digits into Western ones', async ({ page }) => {
  await openPage(page);
  await setText(page, '', 'a.txt');
  await choose(page, 'western');
  await page.keyboard.type('عام ٢٠٢٦ و ۱۴ و 7');
  expect(await getText(page)).toBe('عام 2026 و 14 و 7');
});

test('in JSON a number stays a number: only the inside of a string changes', async ({ page }) => {
  await openPage(page);
  const text = '{"n": , "t": ""}';
  await setText(page, text, 'a.json');
  await choose(page, 'arabic');
  await select(page, text.indexOf(' ,'));
  await page.keyboard.type('15');
  await select(page, (await getText(page)).indexOf('""') + 1);
  await page.keyboard.type('15');
  expect(await getText(page)).toBe('{"n":15 , "t": "١٥"}');
});

test('in XML the inside of a tag keeps Western digits; text and values change', async ({
  page,
}) => {
  await openPage(page);
  const text = '<h a="">x</h>';
  await setText(page, text, 'a.xml');
  await choose(page, 'arabic');
  await select(page, 2);
  await page.keyboard.type('1');
  await select(page, (await getText(page)).indexOf('""') + 1);
  await page.keyboard.type('2');
  await select(page, (await getText(page)).indexOf('x') + 1);
  await page.keyboard.type('3');
  expect(await getText(page)).toBe('<h1 a="٢">x٣</h>');
});

test('the choice is a setting: it holds for every file and is in the settings and the commands', async ({
  page,
}) => {
  await openPage(page);
  await setText(page, '', 'a.txt');
  await choose(page, 'arabic');
  expect(await page.evaluate(() => window.rasf.app.settings.value['typedDigits'])).toBe('arabic');
  await page.evaluate(() => {
    window.rasf.app.openBytes(new TextEncoder().encode(''), 'b.txt');
    window.rasf.editor.focus();
  });
  await page.keyboard.type('4');
  expect(await getText(page)).toBe('٤');
  // From the command box.
  await page.keyboard.press('Control+Shift+p');
  await page.locator('#command-list [data-command="digits.western"]').click();
  expect(await chosen(page)).toBe('western');
  // From the settings.
  await page.evaluate(() => window.rasf.app.settings.set({ typedDigits: 'keyboard' }));
  expect(await chosen(page)).toBe('keyboard');
});

test('the switch is in the strip next to the direction switch, and the arrow keys move in it', async ({
  page,
}) => {
  await openPage(page);
  await setText(page, '', 'a.txt');
  const left = (selector: string) =>
    page.locator(selector).evaluate((element) => element.getBoundingClientRect().left);
  expect(await left('#digits')).toBeGreaterThan(await left('#direction'));
  // 123 on the left, ١٢٣ on the right, in both interface languages.
  for (const language of ['en', 'ar'] as const) {
    await page.evaluate((l) => window.rasf.setLanguage(l), language);
    expect(await left('#digits [data-digits="western"]')).toBeLessThan(
      await left('#digits [data-digits="arabic"]'),
    );
  }
  await page.evaluate(() => window.rasf.setLanguage('en'));
  await page.locator('#digits [data-digits="keyboard"]').focus();
  await page.keyboard.press('ArrowRight');
  expect(await chosen(page)).toBe('arabic');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  expect(await chosen(page)).toBe('western');
  await expect(page.locator('#digits [data-digits="western"]')).toHaveAttribute(
    'aria-label',
    /0 to 9/,
  );
});
