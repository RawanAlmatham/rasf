// Part 3 of the scenario guide, scenario by scenario (scenarios/3-الملفات.md):
// invisible characters, encodings and line endings. Each test does what its
// scenario tells a person to do, on the same file of the pack, and checks
// what the scenario says to expect, so that they are tried by the machine
// instead of by hand.
//
// What saving would write is read from the editor (`toBytes`): the bytes a
// save hands to the system. Chromium only (decision D-028).

import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { chooseCommand, getBytes, getHead, getText, openPage, press, select } from './support.ts';

const dir = resolve('scenarios/files');
const c = (...codes: number[]): string => String.fromCodePoint(...codes);
const NBSP = c(0xa0);
const ZWSP = c(0x200b);
const RLM = c(0x200f);
const BOM = c(0xfeff);
const NUL = c(0);
const REPLACEMENT = c(0xfffd);
/** Line and paragraph separators and their kin: not line breaks for Rasf. */
const UNUSUAL = [0x2028, 0x2029, 0x85, 0x0b, 0x0c].map((code) => c(code));
const ARABIC_LETTER = new RegExp(`[${c(0x621)}-${c(0x64a)}]`);
const ARABIC_WORD = new RegExp(`[${c(0x621)}-${c(0x64a)}]{3,}`);
const PRESENTATION_FORM = new RegExp(`[${c(0xfe70)}-${c(0xfefc)}]`);

const bytesOf = (path: string): number[] => Array.from(readFileSync(join(dir, path)));

/** Opens a file of the pack in a tab of its own, as the file dialog would. */
async function open(page: Page, path: string): Promise<number[]> {
  const bytes = bytesOf(path);
  await page.evaluate(
    ([b, name]) => {
      window.rasf.app.openBytes(new Uint8Array(b), name);
      window.rasf.editor.focus();
    },
    [bytes, path.split('/').pop() as string] as const,
  );
  return bytes;
}

const marks = (page: Page) => page.locator('#status-marks');
const flags = (page: Page) => page.locator('#status-flags');
const encoding = (page: Page) => page.locator('#status-encoding');
const endings = (page: Page) => page.locator('#status-endings');
const saved = (page: Page) => page.locator('#status-saved');
const notice = (page: Page) => page.locator('#notice-text');
const markers = (page: Page) => page.locator('.doc:not([hidden]) .rasf-invisible');
const showAll = (page: Page, on = true) =>
  page.evaluate((show) => window.rasf.app.settings.set({ showInvisibles: show }), on);

/** The number of the line that holds a position, counted from 1. */
const lineOf = (text: string, position: number): number =>
  text.slice(0, position).split('\n').length;
/** Where line `n` (from 1) starts in the text. */
const lineStart = (text: string, n: number): number =>
  n === 1 ? 0 : text.split('\n', n - 1).join('\n').length + 1;

/** The lines the markers that are shown stand on, with their names. */
async function markerLines(page: Page, only = ''): Promise<string[]> {
  return page.evaluate((cls) => {
    const out: string[] = [];
    const lines = Array.from(document.querySelectorAll('.doc:not([hidden]) .cm-line'));
    lines.forEach((line, index) => {
      for (const marker of Array.from(line.querySelectorAll('.rasf-invisible'))) {
        if (cls && !marker.classList.contains(cls)) continue;
        out.push(`${String(index + 1)}:${marker.textContent ?? ''}`);
      }
    });
    return out;
  }, only);
}

/** Searches for a text and gives what the find row says. */
async function find(page: Page, text: string): Promise<string> {
  await page.keyboard.press('Control+f');
  await page.locator('#find-input').fill(text);
  await expect(page.locator('#find-count')).not.toHaveText('');
  return (await page.locator('#find-count').textContent()) ?? '';
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1300, height: 1500 });
  await openPage(page);
});

test.describe('أ. invisible characters', () => {
  test('3.1 the status bar says a file holds invisible characters', async ({ page }) => {
    const bytes = await open(page, 'json/hidden-characters.json');
    await expect(marks(page)).toHaveText('Invisible characters: 7, 2 to check');
    // Hidden: lines 2 and 3 look like the same key twice.
    await expect(markers(page)).toHaveCount(0);
    const text = await getText(page);
    expect(text.split('\n')[1]).toContain('"user"');
    expect(text.split('\n')[2]).toContain(`"user${ZWSP}"`);
    expect(await getBytes(page)).toEqual(bytes);
  });

  test('3.2 one switch shows them as small tags with their names; a setting makes them signs', async ({
    page,
  }) => {
    const bytes = await open(page, 'json/hidden-characters.json');
    // From the "…" menu.
    await page.locator('#more').click();
    await page
      .getByRole('menu')
      .getByRole('menuitemcheckbox', { name: 'Show invisible characters' })
      .click();
    await expect(markers(page)).toHaveCount(7);
    const shown = await markerLines(page);
    // Line 3: ZWSP before the closing quote. Line 4: an RLM on each side of «مدير».
    // Line 7: NBSP between «علي» and «حسن».
    expect(shown).toEqual(['3:ZWSP', '4:RLM', '4:RLM', '5:RLO', '5:PDF', '6:RLO', '7:NBSP']);
    await expect(markers(page).first()).toHaveClass(/rasf-invisible-tag/);

    // Pointing at one opens a card that explains it: its name, its code, what it does.
    await markers(page).first().hover();
    const card = page.locator('#invisible-card');
    await expect(card).toBeVisible();
    await expect(card.locator('h3')).toContainText('Zero-width space');
    await expect(card.locator('h3')).toContainText('U+200B');
    await page.keyboard.press('Escape');

    // Settings: signs in place of names.
    await page.evaluate(() => window.rasf.app.settings.set({ invisibleStyle: 'signs' }));
    await expect(markers(page).first()).toHaveClass(/rasf-invisible-sign/);
    await expect(markers(page)).toHaveCount(7);
    // On screen only.
    expect(await getBytes(page)).toEqual(bytes);
    expect(await page.evaluate(() => window.rasf.editor.status.unsaved)).toBe(false);
  });

  test('3.3 characters that mislead a reader change nothing on screen, and are listed first in red', async ({
    page,
  }) => {
    await open(page, 'json/hidden-characters.json');
    const text = await getText(page);
    /** True if the letters of `word` stand from left to right in the order they are stored in. */
    const asStored = async (word: string): Promise<boolean> => {
      const at = text.indexOf(word);
      const lefts = await page.evaluate(
        ([from, length]) =>
          Array.from({ length }, (_, i) => window.rasf.editor.coordsAt(from + i, 1)?.left ?? NaN),
        [at, word.length] as const,
      );
      return lefts.every((x, i) => i === 0 || x > (lefts[i - 1] as number));
    };
    for (const shown of [false, true]) {
      await showAll(page, shown);
      // Line 6 reads "invoice" then "fdp.exe": the true order, not "invoiceexe.pdf".
      expect(await asStored('fdp.exe'), `fdp.exe, shown ${String(shown)}`).toBe(true);
      // Line 5 reads "nimda", not "admin".
      expect(await asStored('nimda'), `nimda, shown ${String(shown)}`).toBe(true);
    }
    await marks(page).click();
    const rows = page.locator('#inspector-list .panel-row');
    await expect(rows.first().locator('b')).toContainText('Right-to-left override');
    await expect(rows.first()).toHaveClass(/danger/);
    await expect(rows.first().locator('small')).toHaveText(
      'Can make text read differently from how it is stored.',
    );
  });

  test('3.4 an embedding or an isolate with no partner on its line is to check', async ({
    page,
  }) => {
    await open(page, 'text/pasted-from-word.txt');
    await expect(marks(page)).toHaveText('Invisible characters: 21, 3 to check');
    await showAll(page);
    // The three: the override of line 11, the embedding of line 12, the isolate of line 13.
    const toCheck = await markerLines(page, 'rasf-invisible-danger');
    expect(toCheck.map((entry) => entry.split(':')[0])).toEqual(['11', '12', '13']);
    // The closed embedding of line 14 and what line 3 holds are not among them.
    const all = (await markerLines(page)).map((entry) => entry.split(':')[0]);
    expect(all).toContain('14');
    expect(all).toContain('3');
    await marks(page).click();
    await expect(page.locator('#inspector-list .panel-row.danger')).toHaveCount(3);
  });

  test('3.5 the Persian non-joiner is not a mistake', async ({ page }) => {
    await open(page, 'text/other-languages.txt');
    await expect(marks(page)).toHaveText('Invisible characters: 2');
    await marks(page).click();
    const rows = page.locator('#inspector-list .panel-row');
    await expect(rows).toHaveCount(1);
    await expect(rows.first().locator('b')).toHaveText('2 × Zero-width non-joiner');
    await expect(rows.first().locator('small')).toHaveText('Normal here: part of the spelling.');
    // Not offered for removal.
    await expect(rows.first().locator('[data-action="remove"]')).toHaveCount(0);
  });

  test('3.6 nothing is removed unless asked, and each removal is one step of undo', async ({
    page,
  }) => {
    const bytes = await open(page, 'text/pasted-from-word.txt');
    await expect(marks(page)).toHaveText(/^Invisible characters: 21/);
    await marks(page).click();
    // One kind, from the list.
    await page.locator('#inspector-list [data-action="remove"]').first().click();
    await expect(marks(page)).not.toHaveText(/^Invisible characters: 21/);
    await page.evaluate(() => window.rasf.editor.focus());
    await page.keyboard.press('Control+z');
    await expect(marks(page)).toHaveText(/^Invisible characters: 21/);
    expect(await getBytes(page)).toEqual(bytes);

    // The first line selected: "Remove all in the selection".
    const text = await getText(page);
    await select(page, 0, text.indexOf('\n'));
    const inSelection = page.locator('#inspector-remove-selection');
    await expect(inSelection).toBeEnabled();
    await inSelection.click();
    await expect(marks(page)).not.toHaveText(/^Invisible characters: 21/);
    expect((await getText(page)).split('\n').slice(1)).toEqual(text.split('\n').slice(1));
    await page.evaluate(() => window.rasf.editor.focus());
    await page.keyboard.press('Control+z');
    await expect(marks(page)).toHaveText(/^Invisible characters: 21/);
    expect(await getBytes(page)).toEqual(bytes);
  });

  test('3.7 hidden, the arrows pass over direction characters; shown, each one is a stop', async ({
    page,
  }) => {
    await open(page, 'json/hidden-characters.json');
    const text = await getText(page);
    const word = `${RLM}مدير${RLM}`;
    const from = text.indexOf(word);
    const to = from + word.length;
    /**
     * How many presses of the left arrow the caret spends inside the value of
     * line 4, from its right end, before it leaves the value on the left.
     */
    const presses = async (): Promise<number> => {
      await select(page, from);
      let count = 0;
      for (; count < 20; count++) {
        const step = await press(page, 'ArrowLeft');
        if (step.head < from || step.head > to) break;
      }
      return count;
    };
    await showAll(page, false);
    expect(await presses()).toBe(4);
    await showAll(page, true);
    expect(await presses()).toBe(6);
  });

  test('3.8 a no-break space is not a space: counted, shown, and not found by a space', async ({
    page,
  }) => {
    await open(page, 'text/pasted-from-word.txt');
    const text = await getText(page);
    const at = text.indexOf(`رقم${NBSP}2026`);
    expect(lineOf(text, at)).toBe(4);
    // Searched with an ordinary space: nothing.
    expect(await find(page, 'رقم 2026')).toBe('No matches');
    await page.keyboard.press('Escape');
    await showAll(page);
    expect(await markerLines(page)).toContain('4:NBSP');
  });

  test('3.9 keys that look the same: the hidden mark is counted; the look-alikes are a known limit', async ({
    page,
  }) => {
    await open(page, 'json/duplicate-keys.json');
    await expect(marks(page)).toHaveText('Invisible characters: 1');
    await showAll(page);
    expect((await markerLines(page)).map((entry) => entry.split(':')[0])).toEqual(['5']);
    // No flag for the key that is truly written twice, nor for the other pairs.
    await expect(flags(page)).toBeHidden();
  });

  test('3.10 an invisible character between the tokens of JSON is named, with a fix', async ({
    page,
  }) => {
    await open(page, 'json/invisible-syntax.json');
    await expect(flags(page)).toHaveText('Flags: 4');
    await flags(page).click();
    const items = page.locator('#flags-list .flag-go');
    await expect(items).toHaveCount(4);
    const said = await items.allTextContents();
    expect(said[0]).toContain('Line 3');
    expect(said[0]).toContain('Invisible character (No-break space) outside text');
    expect(said[1]).toContain('Line 3');
    expect(said[1]).toContain('No-break space');
    expect(said[2]).toContain('Line 4');
    expect(said[2]).toContain('Zero-width space');
    expect(said[3]).toContain('Line 5');
    expect(said[3]).toContain('Byte-order mark');
    await page.keyboard.press('Escape');

    // The caret in line 3, Ctrl+. twice.
    const text = await getText(page);
    await select(page, lineStart(text, 3) + 1);
    await page.keyboard.press('Control+Period');
    await expect(flags(page)).toHaveText('Flags: 3');
    await page.keyboard.press('Control+Period');
    await expect(flags(page)).toHaveText('Flags: 2');
    // The rest from the list.
    for (const left of [1, 0]) {
      const list = page.locator('#flags-list');
      if (!(await list.isVisible())) await flags(page).click();
      await list.locator('.flag-fix').first().click();
      if (left > 0) await expect(flags(page)).toHaveText('Flags: 1');
    }
    await expect(flags(page)).toBeHidden();
    await expect(marks(page)).toBeHidden();
    // The file is valid JSON now, and its text kept its no-break space inside a string.
    const fixed = await getText(page);
    expect(() => JSON.parse(fixed) as unknown).not.toThrow();
  });

  test('3.11 presentation forms in an open file are found only as they are written (a known limit)', async ({
    page,
  }) => {
    await open(page, 'text/letters-and-marks.txt');
    expect(await find(page, 'مرحبا')).toBe('1 of 1');
    const text = await getText(page);
    const { anchor } = await page.evaluate(() => window.rasf.editor.selection);
    const head = await getHead(page);
    const found = Math.min(anchor, head);
    expect(lineOf(text, found)).toBe(30);
    // The second word of the line: the first is written in presentation forms.
    expect(text.slice(lineStart(text, 30), found)).toMatch(PRESENTATION_FORM);
  });

  test('3.12 unusual line breaks are not lines, stay in the file, and are drawn with a mark', async ({
    page,
  }) => {
    const bytes = await open(page, 'encodings/unusual-line-breaks.txt');
    const text = await getText(page);
    // Five lines: only the ordinary line breaks make lines.
    await expect(page.locator('.doc:not([hidden]) .cm-line')).toHaveCount(text.split('\n').length);
    expect(text.split('\n').filter((line) => line.length > 0).length).toBe(5);
    const unusual = [...text].filter((ch) => UNUSUAL.includes(ch)).length;
    expect(unusual).toBeGreaterThan(0);
    // Each is drawn in its place with a visible mark.
    await expect(page.locator('.doc:not([hidden]) .cm-specialChar')).toHaveCount(unusual);
    expect(await getBytes(page)).toEqual(bytes);
    // Known (finding 11): they are not counted with the invisible characters.
  });
});

test.describe('ب. encodings', () => {
  const letter = 'encodings/letter-windows-1256.txt';

  test('3.13 an old Arabic file opens as Windows-1256, and says so', async ({ page }) => {
    const bytes = await open(page, letter);
    await expect(encoding(page)).toHaveText('Windows-1256');
    await expect(endings(page)).toHaveText('CRLF');
    await expect(notice(page)).toContainText('Windows-1256');
    const text = await getText(page);
    // Arabic that reads, with no replacement character.
    expect(text).toMatch(ARABIC_WORD);
    expect(text).not.toContain(REPLACEMENT);
    expect(await getBytes(page)).toEqual(bytes);
  });

  test('3.14 an edit does not change the encoding: a word added and removed gives the same bytes', async ({
    page,
  }) => {
    const bytes = await open(page, letter);
    const text = await getText(page);
    await select(page, text.length);
    await page.keyboard.insertText(' كلمة');
    await expect(encoding(page)).toHaveText('Windows-1256');
    const edited = await getBytes(page);
    expect(edited).not.toEqual(bytes);
    // Still one byte per Arabic letter, still CRLF, no mark at the start.
    expect(edited.length).toBe(bytes.length + ' كلمة'.length);
    for (let i = 0; i < ' كلمة'.length; i++) await page.keyboard.press('Backspace');
    expect(await getBytes(page)).toEqual(bytes);
  });

  test('3.15 a character the encoding cannot hold: nothing is written, and it is named', async ({
    page,
  }) => {
    const bytes = await open(page, letter);
    const text = await getText(page);
    await select(page, text.length);
    await page.keyboard.insertText('ی');
    // What saving would write cannot be made: no "?" in its place.
    await page.locator('#save').click();
    await expect(notice(page)).toContainText('cannot be saved in Windows-1256');
    await expect(notice(page)).toContainText('U+06CC');
    await expect(notice(page)).toContainText('Nothing was written');
    // The character is selected.
    expect(await page.evaluate(() => window.rasf.editor.selectedText)).toBe('ی');
    // An offer to save as UTF-8.
    await expect(page.locator('#notice-action')).toContainText('UTF-8');
    // The file is still unsaved; the bytes on disk were not replaced by anything.
    await expect(saved(page)).toHaveText('Unsaved');
    await page.keyboard.press('Backspace');
    expect(await getBytes(page)).toEqual(bytes);
  });

  test('3.16 reopening in another encoding and converting are two things', async ({ page }) => {
    const bytes = await open(page, letter);
    await chooseCommand(page, '#status-encoding', 'convert.utf-8');
    await expect(encoding(page)).toHaveText('UTF-8');
    await expect(saved(page)).toHaveText('Unsaved');
    await page.evaluate(() => window.rasf.editor.focus());
    await page.keyboard.press('Control+z');
    await expect(encoding(page)).toHaveText('Windows-1256');
    await expect(saved(page)).toHaveText('');
    expect(await getBytes(page)).toEqual(bytes);

    // Reopen as UTF-8 is refused, with the place of the first byte that is not UTF-8.
    await chooseCommand(page, '#status-encoding', 'reopen.utf-8');
    await expect(notice(page)).toContainText('not valid UTF-8 (byte');
    await expect(encoding(page)).toHaveText('Windows-1256');
    expect(await getBytes(page)).toEqual(bytes);
  });

  test('3.17 the byte-order mark stays as it is, and is said in the status bar', async ({
    page,
  }) => {
    for (const [path, said] of [
      ['encodings/note-utf8-bom.txt', 'UTF-8 with BOM'],
      ['text/customers.csv', 'UTF-8 with BOM'],
      ['json/store-catalogue.json', 'UTF-8'],
    ] as const) {
      const bytes = await open(page, path);
      await expect(encoding(page), path).toHaveText(said);
      // The mark is not a character of the first line.
      expect((await getText(page)).startsWith(BOM), path).toBe(false);
      expect(await getBytes(page), path).toEqual(bytes);
    }
  });

  test('3.18 a byte-order mark inside the file is an invisible character with a name', async ({
    page,
  }) => {
    await open(page, 'encodings/bom-inside.txt');
    await expect(marks(page)).toHaveText(/^Invisible characters: 1/);
    const text = await getText(page);
    expect(text.indexOf(BOM)).toBe(lineStart(text, 2));
    await marks(page).click();
    await expect(page.locator('#inspector-list .panel-row b')).toContainText('Byte-order mark');
  });

  test('3.19 UTF-16 is known by its mark and saved with it', async ({ page }) => {
    for (const [path, said] of [
      ['encodings/note-utf16-le.txt', 'UTF-16 LE with BOM'],
      ['encodings/note-utf16-be.txt', 'UTF-16 BE with BOM'],
    ] as const) {
      const bytes = await open(page, path);
      await expect(encoding(page), path).toHaveText(said);
      const text = await getText(page);
      expect(text, path).toMatch(ARABIC_WORD);
      expect(text, path).not.toContain(NUL);
      expect(await getBytes(page), path).toEqual(bytes);
    }
  });

  test('3.20 UTF-16 without its mark is not recognised (a known limit); reopening reads it', async ({
    page,
  }) => {
    const bytes = await open(page, 'encodings/note-utf16-le-no-mark.txt');
    await expect(encoding(page)).toHaveText('UTF-8');
    // Not readable: an empty character between every two.
    expect(await getText(page)).toContain(NUL);
    expect(await getBytes(page)).toEqual(bytes);
    await chooseCommand(page, '#status-encoding', 'reopen.utf-16le');
    await expect(encoding(page)).toHaveText('UTF-16 LE');
    const text = await getText(page);
    expect(text).toMatch(ARABIC_WORD);
    expect(text).not.toContain(NUL);
    expect(await getBytes(page)).toEqual(bytes);
  });

  test('3.21 one bad byte: the whole file opens as Windows-1256, and nothing is lost', async ({
    page,
  }) => {
    const bad = await open(page, 'encodings/one-bad-byte.txt');
    await expect(encoding(page)).toHaveText('Windows-1256');
    await expect(notice(page)).toContainText('byte 108');
    expect(await getBytes(page)).toEqual(bad);
    const two = await open(page, 'encodings/two-encodings.txt');
    await expect(encoding(page)).toHaveText('Windows-1256');
    expect(await getBytes(page)).toEqual(two);
  });

  test('3.22 encodings Rasf does not read open as Windows-1256 with no byte lost (a known limit)', async ({
    page,
  }) => {
    for (const path of ['encodings/arabic-iso-8859-6.txt', 'encodings/french-windows-1252.txt']) {
      const bytes = await open(page, path);
      await expect(encoding(page), path).toHaveText('Windows-1256');
      expect(await getBytes(page), path).toEqual(bytes);
    }
    // The French file: its small accented letters read rightly, because
    // Windows-1256 keeps them where Windows-1252 has them; its capital
    // accented letters are Arabic letters.
    const french = await getText(page);
    expect(french).toContain('Café, déjà vu');
    expect(french.split('\n')[2]).toMatch(ARABIC_LETTER);
  });

  test('3.23 text that was damaged before is shown as it is, and not "repaired"', async ({
    page,
  }) => {
    const damaged = await open(page, 'encodings/already-damaged.txt');
    await expect(encoding(page)).toHaveText('UTF-8');
    await expect(page.locator('#notice')).toBeHidden();
    expect(await getText(page)).toContain('Ø§Ù„');
    expect(await getBytes(page)).toEqual(damaged);

    const replaced = await open(page, 'encodings/replacement-characters.txt');
    expect(await getText(page)).toContain(REPLACEMENT);
    // The marks can be searched for.
    expect(await find(page, REPLACEMENT)).toMatch(/^1 of \d+$/);
    expect(await getBytes(page)).toEqual(replaced);
  });

  test('3.24 an XML declaration that names another encoding is flagged, with a fix', async ({
    page,
  }) => {
    await open(page, 'xml/wrong-declaration.xml');
    await expect(flags(page)).toHaveText('Flags: 1');
    const before = await getText(page);
    expect(before.split('\n')[0]).toMatch(/encoding="windows-1256"/i);
    await select(page, 3);
    await page.keyboard.press('Control+Period');
    await expect(flags(page)).toBeHidden();
    expect((await getText(page)).split('\n')[0]).toContain('encoding="UTF-8"');
    await page.keyboard.press('Control+z');
    expect(await getText(page)).toBe(before);
    await expect(flags(page)).toHaveText('Flags: 1');

    // A declaration that is right has no flag.
    await open(page, 'xml/customers-windows-1256.xml');
    await expect(encoding(page)).toHaveText('Windows-1256');
    await expect(flags(page)).toBeHidden();
  });
});

test.describe('ج. line endings', () => {
  test('3.25 mixed line endings stay as they are', async ({ page }) => {
    const bytes = await open(page, 'encodings/mixed-line-endings.txt');
    await expect(endings(page)).toHaveText('Mixed line endings');
    const text = await getText(page);
    const end = lineStart(text, 4) - 1;
    await select(page, end);
    await page.keyboard.insertText(' كلمة');
    await expect(endings(page)).toHaveText('Mixed line endings');
    expect(await getBytes(page)).not.toEqual(bytes);
    for (let i = 0; i < ' كلمة'.length; i++) await page.keyboard.press('Backspace');
    expect(await getBytes(page)).toEqual(bytes);

    // A new line takes the ending of the line the edit started in.
    await select(page, end);
    await page.keyboard.press('Enter');
    const withLine = await getBytes(page);
    expect(withLine.length - bytes.length === 1 || withLine.length - bytes.length === 2).toBe(true);
    await page.keyboard.press('Backspace');
    expect(await getBytes(page)).toEqual(bytes);
  });

  test('3.26 line endings are changed when asked, and the change can be undone', async ({
    page,
  }) => {
    const bytes = await open(page, 'encodings/mixed-line-endings.txt');
    await chooseCommand(page, '#status-endings', 'endings.LF');
    await expect(endings(page)).toHaveText('LF');
    await expect(saved(page)).toHaveText('Unsaved');
    expect(await getBytes(page)).not.toContain(13);
    await page.evaluate(() => window.rasf.editor.focus());
    await page.keyboard.press('Control+z');
    await expect(endings(page)).toHaveText('Mixed line endings');
    expect(await getBytes(page)).toEqual(bytes);
  });

  test('3.27 nothing is added or removed at the end of the file or of a line', async ({ page }) => {
    for (const path of ['encodings/no-final-newline.json', 'markdown/README.ar.md']) {
      const bytes = await open(page, path);
      const text = await getText(page);
      await select(page, text.length);
      await page.keyboard.insertText('x');
      await page.keyboard.press('Backspace');
      expect(await getBytes(page), path).toEqual(bytes);
      // In the middle too: after the two spaces that end a line of Markdown.
      const hardBreak = text.indexOf('  \n');
      if (hardBreak > 0) {
        await select(page, hardBreak + 2);
        await page.keyboard.insertText('x');
        await page.keyboard.press('Backspace');
        expect(await getBytes(page), `${path}, after two spaces`).toEqual(bytes);
      }
    }
    // The JSON file has no line break at its end, and gets none.
    expect(bytesOf('encodings/no-final-newline.json').at(-1)).not.toBe(10);
  });

  test('3.28 the whole pack: every file opens and would save back with the same bytes', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as {
      files: { path: string }[];
    };
    expect(manifest.files.length).toBeGreaterThan(60);
    for (const file of manifest.files) {
      const bytes = bytesOf(file.path);
      await page.evaluate(
        ([b, name]) => {
          window.rasf.editor.load(new Uint8Array(b), name);
        },
        [bytes, file.path.split('/').pop() as string] as const,
      );
      expect(await getBytes(page), file.path).toEqual(bytes);
    }
  });
});
