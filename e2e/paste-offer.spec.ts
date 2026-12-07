// The offer after a paste: paste inserts exactly what was
// received; a quiet row offers to clean it or fit it to JSON or XML;
// cleaning touches only the pasted text and is one undo step; the offer can
// be switched off. Chromium only (decision D-028).

import { expect, test, type Page } from '@playwright/test';
import { getText, openPage, pasteText, setText } from './support.ts';

// The clipboard permissions are Chromium's names; WebKit and Firefox refuse them.
test.use({
  permissions: async ({ browserName }, use) =>
    use(browserName === 'chromium' ? ['clipboard-read', 'clipboard-write'] : []),
});

const c = (...codes: number[]) => String.fromCharCode(...codes);
const RLM = c(0x200f);
const NBSP = c(0x00a0);

async function paste(page: Page, text: string, at: number): Promise<void> {
  await page.evaluate((p) => {
    window.rasf.editor.focus();
    window.rasf.editor.select(p);
  }, at);
  await pasteText(page, text);
}

test('paste inserts what was received; the offer cleans only what is chosen', async ({ page }) => {
  await openPage(page);
  await setText(page, 'قبل  بعد', 'a.md');
  const pasted = `${RLM}قال${NBSP}“نعم”${RLM}`;
  await paste(page, pasted, 4);
  // Exactly as received.
  expect(await getText(page)).toBe(`قبل ${pasted} بعد`);

  const offer = page.locator('#paste-offer');
  await expect(offer).toBeVisible();
  // The kinds found are in the row itself, each one to switch on or off.
  await expect(page.locator('#paste-choices label')).toHaveText([
    'Hidden direction marks: 2',
    'No-break spaces: 1',
    'Curly quotes: 2',
  ]);
  // Curly quotes start unticked; the rest ticked.
  await expect(page.locator('#paste-direction-marks')).toBeChecked();
  await expect(page.locator('#paste-nbsp')).toBeChecked();
  await expect(page.locator('#paste-curly-quotes')).not.toBeChecked();

  await page.locator('#paste-clean').click();
  expect(await getText(page)).toBe('قبل قال “نعم” بعد');
  // The quotes are still there to offer; one more choice cleans them too.
  await expect(offer).toBeVisible();
  // Nothing is ticked now, so there is nothing to clean yet.
  await expect(page.locator('#paste-clean')).toBeDisabled();
  await page.locator('#paste-curly-quotes').check();
  await page.locator('#paste-clean').click();
  expect(await getText(page)).toBe('قبل قال "نعم" بعد');
  await expect(offer).toBeHidden();

  // Each cleaning is one undo step.
  await page.keyboard.press('Control+z');
  expect(await getText(page)).toBe('قبل قال “نعم” بعد');
  await page.keyboard.press('Control+z');
  expect(await getText(page)).toBe(`قبل ${pasted} بعد`);
});

test('an ordinary paste offers nothing; the next edit ends an offer', async ({ page }) => {
  await openPage(page);
  await setText(page, 'x', 'a.txt');
  await paste(page, 'نص عادي', 1);
  await expect(page.locator('#paste-offer')).toBeHidden();
  await paste(page, `a${NBSP}b`, 0);
  await expect(page.locator('#paste-offer')).toBeVisible();
  await page.keyboard.type('!');
  await expect(page.locator('#paste-offer')).toBeHidden();
});

test('pasted into a JSON string, a Windows path can be fitted to JSON', async ({ page }) => {
  await openPage(page);
  await setText(page, '{"path": ""}', 'a.json');
  await paste(page, 'C:\\Users\\أحمد\\ملف.txt', 10);
  await page.locator('#paste-fit').click();
  const text = await getText(page);
  expect(text).toBe('{"path": "C:\\\\Users\\\\أحمد\\\\ملف.txt"}');
  expect(JSON.parse(text)).toEqual({ path: 'C:\\Users\\أحمد\\ملف.txt' });
  // Outside a string nothing is offered to fit.
  await setText(page, '[]', 'b.json');
  await paste(page, '"a\\b"', 1);
  await expect(page.locator('#paste-fit')).toHaveCount(0);
});

test('pasted into XML text, < and & can be fitted to XML', async ({ page }) => {
  await openPage(page);
  await setText(page, '<a>نص </a>', 'a.xml');
  await paste(page, 'x < y & z', 6);
  await expect(page.locator('#paste-fit')).toHaveText('Fit to XML');
  await page.locator('#paste-fit').click();
  expect(await getText(page)).toBe('<a>نص x &lt; y &amp; z</a>');
});

test('the offer can be switched off in Settings', async ({ page }) => {
  await openPage(page);
  await page.evaluate(() => window.rasf.app.settings.set({ pasteOffer: false }));
  await setText(page, 'x', 'a.txt');
  await paste(page, `a${NBSP}b`, 0);
  expect(await getText(page)).toBe(`a${NBSP}bx`);
  await expect(page.locator('#paste-offer')).toBeHidden();
});
