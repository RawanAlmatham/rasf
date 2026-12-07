/* global document */
// Puts the screenshots of the desktop window on Windows, macOS and Linux side
// by side, one sheet per screen, so the three can be compared at a glance.
// The screenshots come from apps/desktop/scripts/ci-screenshots.sh:
// on Windows run locally, on macOS and Linux by the Desktop workflow.
//
//   node scripts/compare-systems.mjs <windows-dir> <macos-dir> <linux-dir> <out-dir>

import { chromium } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [windows, macos, linux, out] = process.argv.slice(2);
if (!out) {
  console.error('Usage: compare-systems.mjs <windows-dir> <macos-dir> <linux-dir> <out-dir>');
  process.exit(2);
}
mkdirSync(out, { recursive: true });
const systems = [
  ['Windows', windows],
  ['macOS', macos],
  ['Linux', linux],
];
const names = [
  ...new Set(
    systems.flatMap(([, dir]) =>
      existsSync(dir)
        ? readdirSync(dir).filter((n) => n.endsWith('.png') && !n.includes('not-ready'))
        : [],
    ),
  ),
].sort();

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 2400, height: 400 } });
for (const name of names) {
  const cells = systems
    .map(([label, dir]) => {
      const file = join(dir, name);
      const image = existsSync(file)
        ? `<img src="data:image/png;base64,${readFileSync(file).toString('base64')}">`
        : '<div class="none">no picture</div>';
      return `<figure><figcaption>${label}</figcaption>${image}</figure>`;
    })
    .join('');
  await page.setContent(
    `<html><body style="margin:0;padding:16px;background:#eee;font:600 22px 'Segoe UI',sans-serif">
     <h1 style="margin:0 0 12px;font-size:24px">${name.replace('.png', '')}</h1>
     <div id="wrap" style="display:flex;gap:16px;align-items:flex-start">${cells}</div>
     <style>figure{margin:0;flex:1}figcaption{margin-bottom:6px}img{width:100%;border:1px solid #999}
     .none{padding:40px;border:1px dashed #999;color:#777}</style></body></html>`,
  );
  const height = await page.evaluate(
    () => Math.ceil(document.querySelector('#wrap').getBoundingClientRect().bottom) + 16,
  );
  await page.setViewportSize({ width: 2400, height });
  writeFileSync(join(out, `compare-${name}`), await page.screenshot());
}
await browser.close();
console.log(`${names.length} sheets in ${out}`);
