// Saves screenshots for people to review reading order (M0 check 1) and
// letter shaping (M0 check 2). Nothing is compared automatically: fonts
// differ between systems, so pixels are evidence for a reviewer, not a test.
//
// Files go to test-results/screenshots/<engine>-<system>/, or to the folder
// in RASF_SCREENSHOT_DIR (npm run screenshots writes to docs/m0/screenshots).

import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { openPage, platformName } from './support.ts';

const root = resolve(process.env['RASF_SCREENSHOT_DIR'] ?? 'test-results/screenshots');

const fixtures: [name: string, path: string][] = [
  ['reading-json', 'json/content.json'],
  ['reading-json-escapes', 'json/escapes.json'],
  ['reading-xml', 'xml/content.xml'],
  ['reading-yaml', 'yaml/content.yaml'],
  ['reading-markdown', 'markdown/content.md'],
  ['reading-mixed-catalogue', 'mixed/mix.txt'],
  ['shaping-letters', 'extra/letters.txt'],
  ['shaping-diacritics', 'extra/diacritics.txt'],
  ['shaping-lam-alef', 'extra/lam-alef.txt'],
  ['shaping-tatweel', 'extra/tatweel.txt'],
  ['shaping-zwj-zwnj', 'extra/zwj-zwnj.txt'],
  ['shaping-presentation-forms', 'extra/presentation-forms.txt'],
  ['shaping-decomposed', 'extra/decomposed.txt'],
  ['shaping-emoji', 'extra/emoji.txt'],
  ['direction-controls', 'bytes/utf8-direction-controls.txt'],
];

/** Makes the window tall enough to draw the whole document, then captures the editor. */
async function capture(
  page: import('@playwright/test').Page,
  browserName: string,
  name: string,
): Promise<void> {
  const dir = join(root, platformName(browserName));
  mkdirSync(dir, { recursive: true });
  await page.setViewportSize({ width: 1100, height: 6000 });
  // Height the window needs: the bars plus the text down to its last line.
  // (The content element itself stretches to fill the editor, so measure lines.)
  const height = await page.evaluate(async () => {
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const editor = document.querySelector('#editor');
    const status = document.querySelector('#status');
    const lines = document.querySelectorAll('.cm-line');
    const last = lines[lines.length - 1];
    if (!editor || !status || !last) return 800;
    const textBottom = last.getBoundingClientRect().bottom + 16;
    return Math.ceil(textBottom + status.getBoundingClientRect().height);
  });
  await page.setViewportSize({ width: 1100, height: Math.max(200, Math.min(6000, height)) });
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  await page.locator('#editor').screenshot({ path: join(dir, `${name}.png`) });
}

for (const [name, path] of fixtures) {
  test(`screenshot ${name}`, async ({ page, browserName }) => {
    await openPage(page, path);
    await expect(page.locator('.cm-content')).toBeVisible();
    await capture(page, browserName, name);
  });
}

test('screenshot shaping-across-colour-boundaries', async ({ page, browserName }) => {
  // A highlight that starts and ends inside words. The letters on both sides
  // of each edge must still join.
  const lines = [
    '{',
    '  "plain":     "المملكة العربية السعودية",',
    '  "inside":    "المملكة العربية السعودية",',
    '  "diacritic": "مُحَمَّد يَسْتَخْدِمُ النِّظَام",',
    '  "marked":    "مُحَمَّد يَسْتَخْدِمُ النِّظَام",',
    '  "lam-alef":  "الإسلام والسلام",',
    '  "split":     "الإسلام والسلام"',
    '}',
  ];
  const text = lines.join('\n');
  await openPage(page);
  await page.evaluate((t) => {
    window.rasf.editor.load(new TextEncoder().encode(t), 'shaping.json');
  }, text);
  const marks: { from: number; to: number }[] = [];
  const markInside = (lineIndex: number, word: string, from: number, to: number): void => {
    const lineStart = lines.slice(0, lineIndex).join('\n').length + 1;
    const at = lineStart + (lines[lineIndex] as string).indexOf(word);
    marks.push({ from: at + from, to: at + to });
  };
  markInside(2, 'المملكة', 2, 5); // middle of a word
  markInside(2, 'السعودية', 0, 3); // start of a word to its middle
  markInside(4, 'يَسْتَخْدِمُ', 3, 8); // through letters with diacritics
  markInside(6, 'الإسلام', 1, 2); // the Lam of a Lam-Alef pair, without its Alef
  markInside(6, 'والسلام', 4, 6);
  await page.evaluate((m) => window.rasf.editor.setMarks(m), marks);
  await capture(page, browserName, 'shaping-across-colour-boundaries');
});

test('screenshot interface-arabic-dark', async ({ page, browserName }) => {
  await page.goto('/?theme=dark&lang=ar&picker=input&fixture=markdown/content.md');
  await page.evaluate(() => window.rasf.ready);
  const dir = join(root, platformName(browserName));
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: join(dir, 'interface-arabic-dark.png') });
});

test('screenshot selection-across-directions', async ({ page, browserName }) => {
  // One continuous selection in the text shows as separate pieces on screen
  // where the direction changes.
  const lines = [
    '{',
    '  "note": "تم تحديث النظام (Python 3.12) بنجاح",',
    '  "path": "افتح C:\\\\Users\\\\Admin الآن",',
    '  "status": "System status: مكتمل — Ready"',
    '}',
  ];
  await openPage(page);
  await page.evaluate((t) => {
    window.rasf.editor.load(new TextEncoder().encode(t), 'selection.json');
    window.rasf.editor.focus();
  }, lines.join('\n'));
  const text = lines.join('\n');
  const from = text.indexOf('النظام');
  const to = text.indexOf('C:') + 5;
  await page.evaluate(([a, b]) => window.rasf.editor.select(a, b), [from, to] as const);
  await capture(page, browserName, 'selection-across-directions');
});
