// The scenario pack (scenarios/README.md): every file of the pack
// opens as the guide says and saves back with identical bytes, and what the
// first pass over the scenarios found stays fixed. Chromium only (decision D-028).

import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { openPage, wholeDocumentDrawn } from './support.ts';

const dir = resolve('scenarios/files');

interface Entry {
  path: string;
  encoding: string;
  bom: boolean;
}

const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as {
  files: Entry[];
};

const FORMATS: Record<string, string> = {
  json: 'json',
  xml: 'xml',
  yaml: 'yaml',
  md: 'markdown',
};

const READ = ['utf-8', 'utf-16le', 'utf-16be', 'windows-1256'];

/**
 * What a file that version 1 cannot read as itself opens as. Bytes that are
 * not valid UTF-8 open as Windows-1256, which loses nothing. UTF-16 without
 * its mark is valid UTF-8 (every other byte is zero), so it opens as that.
 */
const opensAs = (encoding: string): string =>
  READ.includes(encoding)
    ? encoding
    : encoding === 'utf-16le without mark'
      ? 'utf-8'
      : 'windows-1256';

async function open(page: Page, path: string): Promise<number[]> {
  const bytes = Array.from(readFileSync(join(dir, path)));
  await page.evaluate(
    ([b, name]) => {
      window.rasf.app.openBytes(new Uint8Array(b), name);
      window.rasf.editor.focus();
    },
    [bytes, path.split('/').pop() as string] as const,
  );
  return bytes;
}

/** Where the first character of `needle` is drawn: its left edge. */
async function leftOf(page: Page, needle: string, nth = 0): Promise<number> {
  const x = await page.evaluate(
    ([text, skip]) => {
      const source = window.rasf.editor.text;
      let at = -1;
      for (let i = 0; i <= skip; i++) at = source.indexOf(text, at + 1);
      if (at < 0) return null;
      const before = window.rasf.editor.coordsAt(at, 1);
      const after = window.rasf.editor.coordsAt(at + 1, -1);
      return before && after ? Math.min(before.left, after.left) : null;
    },
    [needle, nth] as const,
  );
  if (x === null) throw new Error(`not drawn: ${needle}`);
  return x;
}

/** The direction of the content that holds `needle`. */
const directionAt = (page: Page, needle: string): Promise<string | undefined> =>
  page.evaluate((text) => {
    const at = window.rasf.editor.text.indexOf(text);
    return window.rasf.editor
      .regions()
      .find((r) => r.kind === 'content' && r.from <= at && at < r.to)?.direction;
  }, needle);

test('every file of the pack opens and saves back with identical bytes', async ({ page }) => {
  test.setTimeout(120_000);
  await openPage(page);
  for (const entry of manifest.files) {
    const bytes = await open(page, entry.path);
    const seen = await page.evaluate(() => ({
      format: window.rasf.editor.status.format.id,
      encoding: window.rasf.editor.status.profile.encoding,
      bom: window.rasf.editor.status.profile.bom,
      saved: Array.from(window.rasf.editor.toBytes()),
    }));
    const ending = entry.path.split('.').pop() as string;
    expect(seen.format, entry.path).toBe(FORMATS[ending] ?? 'text');
    expect(seen.encoding, entry.path).toBe(opensAs(entry.encoding));
    expect(seen.bom, entry.path).toBe(entry.bom);
    expect(seen.saved, entry.path).toEqual(bytes);
  }
});

test('the status bar says what each special file is', async ({ page }) => {
  await openPage(page);
  const status = async (path: string, id: string, text: string): Promise<void> => {
    await open(page, path);
    await expect(page.locator(id), path).toHaveText(text);
  };
  await status('encodings/letter-windows-1256.txt', '#status-encoding', 'Windows-1256');
  await expect(page.locator('#status-endings')).toHaveText('CRLF');
  await expect(page.locator('#notice')).toContainText('opened as Windows-1256');
  await status('encodings/note-utf8-bom.txt', '#status-encoding', 'UTF-8 with BOM');
  await status('encodings/note-utf16-le.txt', '#status-encoding', 'UTF-16 LE with BOM');
  await status('encodings/note-utf16-be.txt', '#status-encoding', 'UTF-16 BE with BOM');
  await status('encodings/mixed-line-endings.txt', '#status-endings', 'Mixed line endings');
  await status('json/orders-minified.json', '#status-endings', 'No line breaks');
  await status('encodings/one-bad-byte.txt', '#status-encoding', 'Windows-1256');
  await expect(page.locator('#notice')).toContainText('byte 108');
});

test('invisible characters are counted, and the misleading ones named', async ({ page }) => {
  await openPage(page);
  const marks = async (path: string, text: string): Promise<void> => {
    await open(page, path);
    await expect(page.locator('#status-marks'), path).toHaveText(text);
  };
  await marks('json/hidden-characters.json', 'Invisible characters: 7, 2 to check');
  await marks('text/pasted-from-word.txt', 'Invisible characters: 21, 3 to check');
  await marks('encodings/bom-inside.txt', 'Invisible characters: 1');
  await marks('text/letters-and-marks.txt', 'Invisible characters: 4');
  await open(page, 'json/store-catalogue.json');
  await expect(page.locator('#status-marks')).toBeHidden();
});

test('errors and flags of the files that hold them', async ({ page }) => {
  await openPage(page);
  const flags = async (path: string, text: string): Promise<void> => {
    await open(page, path);
    await expect(page.locator('#status-flags'), path).toHaveText(text);
  };
  await flags('json/broken.json', 'Errors: 4');
  await flags('xml/broken.xml', 'Errors: 3');
  await flags('xml/wrong-declaration.xml', 'Flags: 1');
  await flags('xml/typographic-quotes.xml', 'Flags: 2');
  await flags('yaml/typed-on-arabic-keyboard.yaml', 'Flags: 4');
  // An Arabic comma at the end of one line does not hide what is wrong on the next.
  await flags('json/typed-on-arabic-keyboard.json', 'Flags: 13');
  // Invisible characters between the tokens are named, each with a fix.
  await flags('json/invisible-syntax.json', 'Flags: 4');
  for (const clean of ['json/store-catalogue.json', 'xml/strings.xml', 'yaml/site-config.yaml']) {
    await open(page, clean);
    await expect(page.locator('#status-flags'), clean).toBeHidden();
  }
});

// ---------------------------------------------------------------------------
// What the first pass over the scenarios found, fixed since (decision D-050).

test('a list of short codes joined by "و" keeps its order', async ({ page }) => {
  // Tall enough to draw every line of the file: a line out of view has no place.
  await page.setViewportSize({ width: 1100, height: 2800 });
  await openPage(page);
  await open(page, 'text/mixed-lines.txt');
  // "C++ و C# و F# و .NET و Node.js": whichever side the line starts from,
  // C# is between C++ and F#.
  const [a, b, c] = [
    await leftOf(page, 'C++ و'),
    await leftOf(page, 'C# و'),
    await leftOf(page, 'F# و'),
  ];
  expect(Math.sign(b - a)).toBe(Math.sign(c - b));
});

test('a path with Arabic folder names reads as one path', async ({ page }) => {
  // Tall enough to draw every line of the file: a line out of view has no place.
  await page.setViewportSize({ width: 1100, height: 2800 });
  await openPage(page);
  await open(page, 'text/mixed-lines.txt');
  // C:\Users\سارة\Documents\…: each part to the right of the part before it.
  const parts = [
    await leftOf(page, 'C:\\Users'),
    await leftOf(page, 'سارة\\Doc'),
    await leftOf(page, 'Documents\\'),
  ];
  expect(parts[0]).toBeLessThan(parts[1] as number);
  expect(parts[1]).toBeLessThan(parts[2] as number);
});

test('a range reads from the right; a date stays as typed; a sign is on the right of its number', async ({
  page,
}) => {
  // Part 1 (decisions D-052 and D-057).
  await page.setViewportSize({ width: 1100, height: 2900 });
  await openPage(page);
  await open(page, 'text/mixed-lines.txt');
  for (const mode of ['auto', 'left', 'right'] as const) {
    await page.evaluate((m) => window.rasf.editor.setDirectionMode(m), mode);
    // "الصفحات 10-20": 10 on the right, 20 to its left.
    expect(await leftOf(page, '10-20 من'), mode).toBeGreaterThan(await leftOf(page, '20 من الفصل'));
    expect(await leftOf(page, '8:00-16:00'), mode).toBeGreaterThan(
      await leftOf(page, '16:00 يومي'),
    );
    expect(await leftOf(page, '2024-2025'), mode).toBeGreaterThan(
      await leftOf(page, '2025 والنتيجة'),
    );
    // The date: the year on the left, as typed.
    expect(await leftOf(page, '2026-12-05'), mode).toBeLessThan(await leftOf(page, '05 والوقت'));
    // Signs: on the right of the number, with both kinds of digits.
    expect(await leftOf(page, '-15%'), mode).toBeGreaterThan(await leftOf(page, '15%.'));
    expect(await leftOf(page, '-5 إلى'), mode).toBeGreaterThan(await leftOf(page, '5 إلى'));
    expect(await leftOf(page, '+40'), mode).toBeGreaterThan(await leftOf(page, '40.'));
    expect(await leftOf(page, '-٥ إلى'), mode).toBeGreaterThan(await leftOf(page, '٥ إلى'));
    expect(await leftOf(page, '+٤٠'), mode).toBeGreaterThan(await leftOf(page, '٤٠.'));
    // The plus of a phone number stays in front of it.
    expect(await leftOf(page, '+966'), mode).toBeLessThan(await leftOf(page, '966 50'));
  }
});

test('a path whose file name has a space is one path', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 2900 });
  await openPage(page);
  await open(page, 'text/mixed-lines.txt');
  // C:\Users\سارة\Documents\تقرير نهائي.docx: the name between the folder and the extension.
  const folder = await leftOf(page, 'Documents\\تقرير');
  const first = await leftOf(page, 'تقرير نهائي');
  const second = await leftOf(page, 'نهائي.docx');
  const extension = await leftOf(page, '.docx', 1);
  expect(folder).toBeLessThan(second);
  // The name itself reads from the right: its first word is on the right.
  expect(second).toBeLessThan(first);
  expect(first).toBeLessThan(extension);
});

test('an inline tag with Arabic names keeps the order of its parts', async ({ page }) => {
  await openPage(page);
  await open(page, 'xml/article.xml');
  // <رابط عنوان="…">: the name of the tag, then the name of the attribute.
  expect(await leftOf(page, 'رابط عنوان')).toBeLessThan(await leftOf(page, 'عنوان="https'));
});

test('an Arabic value that starts with a placeholder, a tag or a Latin word reads right to left', async ({
  page,
}) => {
  // Decision D-051, which replaced the first-letter rule.
  await openPage(page);
  await open(page, 'json/app-translations.ar.json');
  expect(await directionAt(page, '{{count}} عناصر')).toBe('rtl');
  expect(await directionAt(page, '%d ملفات تم')).toBe('rtl');
  expect(await directionAt(page, '<b>تنبيه')).toBe('rtl');
  expect(await directionAt(page, 'PDF هو التنسيق')).toBe('rtl');
  expect(await directionAt(page, 'مرحباً {{name}}')).toBe('rtl');
});

test('an English sentence with tags keeps its Arabic words in order', async ({ page }) => {
  await openPage(page);
  await open(page, 'xml/article.xml');
  // The word <em>مرحبا</em> means hello, and <em>شكراً</em> means thanks.
  expect(await leftOf(page, 'مرحبا</em>')).toBeLessThan(await leftOf(page, 'شكراً</em>'));
});

test('a closing tag inside a JSON string is drawn as typed', async ({ page }) => {
  await openPage(page);
  await open(page, 'json/app-translations.ar.json');
  // </b> in "اضغط <b>حفظ</b> ثم…": the slash is to the left of the letter.
  expect(await leftOf(page, '/b> ثم')).toBeLessThan(await leftOf(page, 'b> ثم'));
});

// ---------------------------------------------------------------------------
// Part 1: Left and Right move lines to a side
// and never change the order anything reads in (decision D-051). Checked on
// every small file of the pack, so that no format has a case of its own.

/**
 * For every line with text: the places of its characters on screen, as the
 * order of their offsets from left to right (row by row in a wrapped line).
 * With `inContent`, the same for every piece of content instead of every line.
 */
const orderOnScreen = (page: Page, inContent: boolean): Promise<string[]> =>
  page.evaluate((byContent) => {
    const editor = window.rasf.editor;
    const text = editor.text;
    const spans: [number, number][] = [];
    if (byContent) {
      for (const r of editor.regions()) if (r.kind === 'content') spans.push([r.from, r.to]);
    } else {
      let from = 0;
      for (const line of text.split(String.fromCharCode(10))) {
        if (line.trim().length > 0) spans.push([from, from + line.length]);
        from += line.length + 1;
      }
    }
    return spans.map(([from, to]) => {
      const places: { i: number; x: number; y: number }[] = [];
      for (let p = from; p < to; p++) {
        // What has no place of its own on screen is left out: a space (where
        // a long line turns to its next row the engines do not put it at the
        // same end of the row), and a mark that sits on a letter or a hidden
        // character (WebKit measures to whole pixels, and gave such a one a
        // width in one mode and none in another).
        const character = text.charAt(p);
        if (character.trim() === '' || /[\p{M}\p{Cf}]/u.test(character)) continue;
        const a = editor.coordsAt(p, 1);
        const b = editor.coordsAt(p + 1, -1);
        if (!a || !b || Math.abs(a.top - b.top) > 4) continue;
        if (Math.abs(a.left - b.left) < 0.5) continue;
        places.push({ i: p - from, x: Math.min(a.left, b.left), y: a.top });
      }
      // Rows: tops that are within a few pixels of each other. (Rounding each
      // top by itself put a character on a row of its own when its top fell
      // just across the rounding, as tops with fractions do on WebKit.)
      places.sort((m, n) => m.y - n.y);
      let row = 0;
      let rowTop = places[0]?.y ?? 0;
      for (const place of places) {
        if (place.y - rowTop > 6) {
          row++;
          rowTop = place.y;
        }
        place.y = row;
      }
      places.sort((m, n) => m.y - n.y || m.x - n.x || m.i - n.i);
      return places.map((place) => place.i).join(' ');
    });
  }, inContent);

/**
 * The same order in two drawings of the same text. A letter is compared when
 * it has a place of its own in both: inside a joined pair such as lam and
 * alef one letter has no width, and WebKit, which measures to whole pixels,
 * gives it none in one mode and a pixel in another. No more than a couple of
 * letters of a piece may be left out this way.
 */
function expectSameOrder(got: string[], want: string[], label: string): void {
  expect(got.length, label).toBe(want.length);
  got.forEach((order, index) => {
    const here = order.split(' ');
    const there = (want[index] as string).split(' ');
    const inBoth = new Set(here.filter((i) => there.includes(i)));
    const where = `${label}, piece ${String(index)}`;
    expect(Math.max(here.length, there.length) - inBoth.size, where).toBeLessThanOrEqual(2);
    expect(
      here.filter((i) => inBoth.has(i)),
      where,
    ).toEqual(there.filter((i) => inBoth.has(i)));
  });
}

const SMALL = 9000;
const smallFiles = manifest.files.filter((file) => {
  const kind = file.path.split('/')[0] ?? '';
  if (!['text', 'markdown', 'json', 'xml', 'yaml'].includes(kind)) return false;
  return READ.includes(file.encoding) && readFileSync(join(dir, file.path)).length < SMALL;
});

test('in every small file of the pack, Left and Right leave the order of every text as it is', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1500, height: 4200 });
  await openPage(page);
  expect(smallFiles.length).toBeGreaterThan(25);
  for (const file of smallFiles) {
    await open(page, file.path);
    await wholeDocumentDrawn(page);
    const kind = file.path.split('/')[0] ?? '';
    // Lines of plain text keep their order whatever the side. Lines of
    // structure are mirrored by Right, and in Markdown the marker of a line
    // goes to the side (decision D-064): there each piece of content is compared.
    const byContent = kind !== 'text';
    const structure = kind === 'json' || kind === 'xml' || kind === 'yaml';
    const auto = await orderOnScreen(page, byContent);
    expect(auto.length, file.path).toBeGreaterThan(0);
    for (const mode of ['left', 'right'] as const) {
      await page.evaluate((m) => window.rasf.editor.setDirectionMode(m), mode);
      await wholeDocumentDrawn(page);
      expectSameOrder(await orderOnScreen(page, byContent), auto, `${file.path} in ${mode}`);
    }
    if (structure) {
      // Left is the same as Auto for the whole line too.
      await page.evaluate(() => window.rasf.editor.setDirectionMode('auto'));
      const lines = await orderOnScreen(page, false);
      await page.evaluate(() => window.rasf.editor.setDirectionMode('left'));
      expectSameOrder(await orderOnScreen(page, false), lines, `${file.path} lines in left`);
    }
  }
});
