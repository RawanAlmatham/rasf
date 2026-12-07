/* global window, document */
// Draws the pictures of the user guide (docs/guide/images) and of the
// README (docs/images) from the real app, in Arabic and in English.
//
//   npm run dev                                   (in another terminal)
//   node scripts/guide-pictures.mjs [address]     default http://localhost:5173/

import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const base = process.argv[2] ?? 'http://localhost:5173/';
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'guide', 'images');
mkdirSync(out, { recursive: true });

const WORDS = {
  ar: { left: 'يسار', auto: 'تلقائي', right: 'يمين' },
  en: { left: 'Left', auto: 'Auto', right: 'Right' },
};

const browser = await chromium.launch();

async function open(query, size = { width: 1100, height: 680 }) {
  const page = await browser.newPage({ viewport: size, deviceScaleFactor: 1 });
  await page.goto(`${base}?${query.includes('theme=') ? '' : 'theme=light&'}${query}`);
  await page.waitForFunction(() => 'rasf' in window);
  await page.evaluate(() => window.rasf.ready);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  return page;
}

async function sheet(lang, images, file) {
  const page = await browser.newPage({ viewport: { width: 1800, height: 400 } });
  const cells = images
    .map(
      ([label, png]) =>
        `<figure><figcaption>${label}</figcaption><img src="data:image/png;base64,${png.toString('base64')}"></figure>`,
    )
    .join('');
  await page.setContent(
    `<html dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><body style="margin:0;padding:16px;background:#f3f1ec;font:600 22px 'Segoe UI',Tahoma,sans-serif">
     <div id="wrap" style="display:flex;gap:16px">${cells}</div>
     <style>figure{margin:0;flex:1}figcaption{margin:0 0 8px;color:#333}img{width:100%;border:1px solid #bbb;border-radius:6px}</style></body></html>`,
  );
  const height = await page.evaluate(
    () => Math.ceil(document.querySelector('#wrap').getBoundingClientRect().bottom) + 16,
  );
  await page.setViewportSize({ width: 1800, height });
  writeFileSync(join(out, file), await page.screenshot());
  await page.close();
}

for (const lang of ['ar', 'en']) {
  // The window with an Arabic JSON file.
  {
    const page = await open(`lang=${lang}&fixture=json/content.json`);
    writeFileSync(join(out, `${lang}-window.png`), await page.screenshot());
    await page.close();
  }
  // The three modes, on the same file.
  {
    const shots = [];
    for (const mode of ['left', 'auto', 'right']) {
      const page = await open(`lang=${lang}&mode=${mode}&fixture=markdown/content.md`, {
        width: 720,
        height: 420,
      });
      const editor = page.locator('.cm-editor');
      shots.push([WORDS[lang][mode], await editor.screenshot()]);
      await page.close();
    }
    await sheet(lang, shots, `${lang}-modes.png`);
  }
  // The Fields view.
  {
    const page = await open(`lang=${lang}&fixture=json/content.json`);
    await page.evaluate(() => window.rasf.app.settings.set({ showFields: true }));
    await page.waitForTimeout(300);
    writeFileSync(join(out, `${lang}-fields.png`), await page.locator('.cm-editor').screenshot());
    await page.close();
  }
}

// The README: the window in English, and in Arabic and dark with a Markdown preview.
const readme = join(out, '..', '..', 'images');
{
  const page = await open('lang=en&fixture=json/content.json');
  writeFileSync(join(readme, 'window-json.png'), await page.screenshot());
  await page.close();
}
{
  const page = await open('theme=dark&lang=ar&fixture=markdown/content.md', {
    width: 1280,
    height: 720,
  });
  await page.evaluate(() => window.rasf.app.settings.set({ showPreview: true }));
  await page.waitForTimeout(500);
  writeFileSync(join(readme, 'window-markdown-arabic.png'), await page.screenshot());
  await page.close();
}

await browser.close();
console.log(`pictures written to ${out}`);
