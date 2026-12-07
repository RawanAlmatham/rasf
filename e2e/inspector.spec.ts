// The inspector of invisible characters (decision D-043): one
// switch shows them all, each with its own marker; pointing at one explains
// it; the status bar says they are there; the ones that can mislead are
// marked; removing happens only when asked; the caret passes over the hidden
// ones. Chromium only (decision D-028).

import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import {
  getBytes,
  getSelection,
  getText,
  openPage,
  platformName,
  press,
  select,
  setText,
} from './support.ts';

const shots = resolve(process.env['RASF_SCREENSHOT_DIR'] ?? 'test-results/screenshots');
const c = (...codes: number[]): string => String.fromCodePoint(...codes);
const RLM = c(0x200f);
const RLO = c(0x202e);
const RLI = c(0x2067);
const ZWNJ = c(0x200c);
const NBSP = c(0xa0);
const SHY = c(0xad);
const BOM = c(0xfeff);
const ZWSP = c(0x200b);

/** A JSON file with a mark at both ends of a value, a Persian non-joiner, a no-break space and an override. */
const SAMPLE = [
  '{',
  `  "عنوان": "${RLM}التقرير 2026${RLM}",`,
  `  "كلمة": "می${ZWNJ}خواهم",`,
  `  "سعر": "100${NBSP}ريال",`,
  `  "ملف": "invoice${RLO}fdp.exe"`,
  '}',
].join('\n');

const utf8 = (text: string): number[] => Array.from(new TextEncoder().encode(text));
const markers = (page: Page) => page.locator('#editor .rasf-invisible');
const showAll = (page: Page, on = true) =>
  page.evaluate((show) => window.rasf.app.settings.set({ showInvisibles: show }), on);

async function shot(page: Page, browserName: string, name: string): Promise<void> {
  const dir = join(shots, platformName(browserName));
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: join(dir, `inspector-${name}.png`) });
}

test.describe('the status bar and the list', () => {
  test('the note counts them while they are hidden; the list names each kind', async ({
    page,
    browserName,
  }) => {
    await openPage(page);
    await setText(page, SAMPLE, 'a.json');
    const note = page.locator('#status-marks');
    await expect(note).toHaveText('Invisible characters: 5, 1 to check');
    await expect(note).toHaveClass(/danger/);
    await expect(markers(page)).toHaveCount(0);

    await note.click();
    const rows = page.locator('#inspector-list .panel-row');
    // The one to look at first is first.
    await expect(rows.locator('b')).toHaveText([
      '1 × Right-to-left override',
      '2 × Right-to-left mark',
      '1 × Zero-width non-joiner',
      '1 × No-break space',
    ]);
    await expect(rows.nth(0)).toHaveClass(/danger/);
    await expect(rows.nth(0).locator('small')).toHaveText(
      'Can make text read differently from how it is stored.',
    );
    // A joiner doing its ordinary work is explained as normal, and is not offered for removal.
    await expect(rows.nth(2).locator('small')).toHaveText('Normal here: part of the spelling.');
    await expect(rows.nth(2).locator('[data-action="remove"]')).toHaveCount(0);
    await expect(rows.nth(1).locator('[data-action="remove"]')).toHaveText('Remove all');
    await showAll(page);
    await shot(page, browserName, 'list');
    // Nothing was removed by looking.
    expect(await getBytes(page)).toEqual(utf8(SAMPLE));
  });

  test('“Show me” goes to the one that can mislead and says why', async ({ page, browserName }) => {
    await openPage(page);
    await setText(page, SAMPLE, 'a.json');
    await page.locator('#status-marks').click();
    await page.locator('#inspector-list [data-id="RLO"] [data-action="show"]').click();
    const at = SAMPLE.indexOf(RLO);
    expect(await getSelection(page)).toEqual({ anchor: at, head: at + 1 });
    // The markers are switched on to show it.
    await expect(markers(page)).toHaveCount(5);
    const card = page.locator('#invisible-card');
    await expect(card).toBeVisible();
    await expect(card.locator('h3')).toHaveText('Right-to-left overrideRLO · U+202E');
    await expect(card.locator('.card-note')).toHaveText(
      'Can make text read differently from how it is stored.',
    );
    await shot(page, browserName, 'card');
    await page.keyboard.press('Escape');
    await expect(card).toBeHidden();
  });

  test('an isolate with no partner on its line is to check, and so marked', async ({ page }) => {
    await openPage(page);
    await setText(page, `أول ${RLI}ثان\nسطر ${RLM} عادي`, 'a.txt');
    await expect(page.locator('#status-marks')).toHaveText('Invisible characters: 2, 1 to check');
    await showAll(page);
    await expect(markers(page)).toHaveText(['RLI', 'RLM']);
    await expect(markers(page).nth(0)).toHaveClass(/rasf-invisible-danger/);
    await expect(markers(page).nth(1)).not.toHaveClass(/rasf-invisible-danger/);
    await page.locator('#status-marks').click();
    await expect(page.locator('#inspector-list [data-id="RLI"] small')).toHaveText(
      'Has no partner on its line: probably a leftover.',
    );
  });
});

test.describe('markers', () => {
  test('one switch shows a marker for every kind, on screen only', async ({ page }) => {
    await openPage(page);
    const text = `a${RLM}b${ZWNJ}c${NBSP}d${SHY}e${BOM}f${ZWSP}g${RLO}h`;
    await setText(page, text, 'a.txt');
    await expect(markers(page)).toHaveCount(0);
    await showAll(page);
    await expect(markers(page)).toHaveText(['RLM', 'ZWNJ', 'NBSP', 'SHY', 'BOM', 'ZWSP', 'RLO']);
    await expect(markers(page).first()).toHaveAttribute('aria-label', 'RLM U+200F');
    await expect(markers(page).last()).toHaveClass(/rasf-invisible-danger/);
    expect(await getBytes(page)).toEqual(utf8(text));
    expect(await page.evaluate(() => window.rasf.editor.status.unsaved)).toBe(false);
    await showAll(page, false);
    await expect(markers(page)).toHaveCount(0);
  });

  test('they can be small signs instead of name tags', async ({ page, browserName }) => {
    await openPage(page);
    await setText(page, SAMPLE, 'a.json');
    await showAll(page);
    await expect(markers(page).first()).toHaveClass(/rasf-invisible-tag/);
    await page.keyboard.press('Control+Comma');
    await page.locator('#set-section-direction').click();
    const choice = page.locator('#set-invisibleStyle');
    // An example under the choice shows what it looks like.
    await expect(choice.getByRole('radio')).toHaveCount(2);
    const example = page.locator('#set-invisible-example');
    await expect(example.locator('.sample-mark.tags').first()).toHaveText('RLM');
    await shot(page, browserName, 'settings');
    await choice.getByRole('radio', { name: 'Sign' }).click();
    await expect(example.locator('.sample-mark.signs').first()).toHaveText('←');
    await page.keyboard.press('Escape');
    await expect(markers(page)).toHaveText(['←', '←', '¦', '°', '⇐']);
    await expect(markers(page).first()).toHaveClass(/rasf-invisible-sign/);
    expect(await getBytes(page)).toEqual(utf8(SAMPLE));
  });

  test('pointing at one says what it is, and removes only when asked', async ({ page }) => {
    await openPage(page);
    await setText(page, SAMPLE, 'a.json');
    await showAll(page);
    await markers(page).nth(3).hover();
    const card = page.locator('#invisible-card');
    await expect(card.locator('h3')).toHaveText('No-break spaceNBSP · U+00A0');
    await expect(card.locator('p').first()).toContainText('keeps the words beside it on one line');
    // The pointer can travel to the card.
    await card.hover();
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: 'Remove this one' }).click();
    expect(await getText(page)).toBe(SAMPLE.replace(NBSP, ''));
    await expect(card).toBeHidden();
    await expect(page.locator('#status-marks')).toHaveText('Invisible characters: 4, 1 to check');

    // One undo step brings it back.
    await page.keyboard.press('Control+z');
    expect(await getText(page)).toBe(SAMPLE);

    // "Remove all like it" takes both marks, and nothing else.
    await markers(page).nth(0).hover();
    await expect(card.locator('h3')).toContainText('Right-to-left mark');
    await card.getByRole('button', { name: 'Remove all like it' }).click();
    expect(await getText(page)).toBe(SAMPLE.split(RLM).join(''));
    await page.keyboard.press('Control+z');
    expect(await getText(page)).toBe(SAMPLE);

    // A joiner that is part of the spelling: one can go, "all" is not offered.
    await markers(page).nth(2).hover();
    await expect(card.locator('.card-note')).toHaveText('Normal here: part of the spelling.');
    await expect(card.getByRole('button', { name: 'Remove all like it' })).toHaveCount(0);
    await expect(card.getByRole('button', { name: 'Remove this one' })).toBeVisible();
  });
});

test.describe('removing', () => {
  test('all in the selection, or all in the file, each as one undo step', async ({ page }) => {
    await openPage(page);
    await setText(page, SAMPLE, 'a.json');
    await page.locator('#status-marks').click();
    // Nothing selected: nothing to remove "in the selection".
    await expect(page.locator('#inspector-remove-selection')).toBeDisabled();

    // The second line only: its two marks.
    const from = SAMPLE.indexOf('\n') + 1;
    const to = SAMPLE.indexOf('\n', from);
    await select(page, from, to);
    await page.locator('#status-marks').click();
    await page.locator('#status-marks').click();
    await page.locator('#inspector-remove-selection').click();
    const withoutMarks = SAMPLE.split(RLM).join('');
    expect(await getText(page)).toBe(withoutMarks);
    await expect(page.locator('#status-marks')).toHaveText('Invisible characters: 3, 1 to check');

    await page.locator('#inspector-remove-all').click();
    const bare = withoutMarks.replace(ZWNJ, '').replace(NBSP, '').replace(RLO, '');
    expect(await getText(page)).toBe(bare);
    await expect(page.locator('#status-marks')).toBeHidden();
    await expect(page.locator('#inspector')).toBeHidden();

    await page.keyboard.press('Control+z');
    expect(await getText(page)).toBe(withoutMarks);
    await page.keyboard.press('Control+z');
    expect(await getText(page)).toBe(SAMPLE);
  });

  test('one kind from the list, and from the command box', async ({ page }) => {
    await openPage(page);
    await setText(page, SAMPLE, 'a.json');
    await page.locator('#status-marks').click();
    await page.locator('#inspector-list [data-id="RLO"] [data-action="remove"]').click();
    expect(await getText(page)).toBe(SAMPLE.replace(RLO, ''));
    await expect(page.locator('#status-marks')).toHaveText('Invisible characters: 4');
    await expect(page.locator('#status-marks')).not.toHaveClass(/danger/);

    await page.keyboard.press('Control+Shift+KeyP');
    await page.keyboard.type('remove all invisible');
    await page.keyboard.press('Enter');
    expect(await getText(page)).not.toMatch(new RegExp(`[${RLM}${ZWNJ}${NBSP}]`));
  });
});

test.describe('the caret and hidden characters', () => {
  test('the arrows pass over a hidden direction character instead of stopping on it', async ({
    page,
  }) => {
    await openPage(page);
    await setText(page, `ab${RLM}${RLM}cd`, 'a.txt');
    await select(page, 1);
    // One press, one step on screen: past "b", then past "c" (the two marks take no room).
    expect((await press(page, 'ArrowRight')).head).toBe(2);
    expect((await press(page, 'ArrowRight')).head).toBe(5);
    // Coming back, the caret rests on the other side of the two marks: the
    // same place on screen. The next press goes past "b".
    expect((await press(page, 'ArrowLeft')).head).toBe(4);
    expect((await press(page, 'ArrowLeft')).head).toBe(1);

    // Shown, each marker is a place to stop.
    await showAll(page);
    await select(page, 2);
    expect((await press(page, 'ArrowRight')).head).toBe(3);
    expect((await press(page, 'ArrowRight')).head).toBe(4);
  });

  test('Backspace and Delete remove the visible character and leave the hidden ones', async ({
    page,
  }) => {
    await openPage(page);
    const text = `ab${RLM}cd`;
    await setText(page, text, 'a.txt');
    // The caret after the hidden mark: Backspace removes "b", not the mark.
    await select(page, 3);
    await page.keyboard.press('Backspace');
    expect(await getText(page)).toBe(`a${RLM}cd`);
    // The caret before it: Delete removes "c".
    await select(page, 1);
    await page.keyboard.press('Delete');
    expect(await getText(page)).toBe(`a${RLM}d`);
    // Shown, the mark itself is what the key removes: the user can see it.
    await showAll(page);
    await select(page, 2);
    await page.keyboard.press('Backspace');
    expect(await getText(page)).toBe('ad');
  });
});

test('in the Arabic interface the list and the card are Arabic', async ({ page, browserName }) => {
  await openPage(page);
  await setText(page, SAMPLE, 'a.json');
  await page.evaluate(() => window.rasf.setLanguage('ar'));
  await expect(page.locator('#status-marks')).toHaveText('المحارف المخفية: 5، منها 1 للمراجعة');
  await page.locator('#status-marks').click();
  await expect(page.locator('#inspector-list [data-id="RLO"] b')).toHaveText(
    '1 × فرض الاتجاه من اليمين',
  );
  await page.locator('#inspector-list [data-id="RLO"] [data-action="show"]').click();
  const card = page.locator('#invisible-card');
  await expect(card.locator('h3')).toContainText('فرض الاتجاه من اليمين');
  await expect(card.getByRole('button', { name: 'إزالة هذا' })).toBeVisible();
  await shot(page, browserName, 'arabic');
});
