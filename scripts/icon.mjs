/* global Image, document -- the function given to the browser runs there */

// Makes every file of the app icon from its two drawings,
// both in assets/icon:
//
//   rasf-icon.svg     the icon on its dark ground: for the taskbar, the
//                     window, the installer, the browser tab
//   rasf-symbol.svg   the two arrows alone: for the corner of the strip,
//                     where the frame of the theme is the ground
//
//   npm run icon
//
// It writes the icon as square PNG files (assets/icon/icon-<size>.png), gives
// the window its copies of the two drawings and of one PNG (apps/web/src),
// and has Tauri's own tool make the icon set of the desktop app
// (apps/desktop/src-tauri/icons).
//
// The PNG files are drawn by a browser (the one the tests already use),
// because the repository has no picture library and needs none for anything
// else.

import { execFileSync } from 'node:child_process';
import { copyFileSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'assets/icon');
const web = path.join(root, 'apps/web/src');
const icon = readFileSync(path.join(out, 'rasf-icon.svg'), 'utf8');

/** The sizes written, in pixels. 1024 is the source for the desktop icon set. */
const SIZES = [1024, 512, 256, 128, 64, 48, 32];

const browser = await chromium.launch();
const page = await browser.newPage();
const files = await page.evaluate(
  async ([drawing, sizes]) => {
    const image = new Image();
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(drawing)}`;
    await image.decode();
    const result = {};
    for (const size of sizes) {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const draw = canvas.getContext('2d');
      draw.imageSmoothingQuality = 'high';
      draw.drawImage(image, 0, 0, size, size);
      result[size] = canvas.toDataURL('image/png').split(',')[1];
    }
    return result;
  },
  [icon, SIZES],
);
await browser.close();

for (const [size, base64] of Object.entries(files)) {
  writeFileSync(path.join(out, `icon-${size}.png`), Buffer.from(base64, 'base64'));
}

// The window: the two drawings as they are, and a PNG for the browser tab.
copyFileSync(path.join(out, 'rasf-icon.svg'), path.join(web, 'icon.svg'));
copyFileSync(path.join(out, 'rasf-symbol.svg'), path.join(web, 'symbol.svg'));
copyFileSync(path.join(out, 'icon-128.png'), path.join(web, 'icon.png'));

// The desktop app's icon set, by Tauri's own tool. It also writes folders for
// phones, which this app does not have.
const desktop = path.join(root, 'apps/desktop');
execFileSync('npx', ['tauri', 'icon', path.join(out, 'icon-1024.png')], {
  cwd: desktop,
  stdio: 'inherit',
  shell: true,
});
for (const extra of ['android', 'ios']) {
  rmSync(path.join(desktop, 'src-tauri/icons', extra), { recursive: true, force: true });
}
console.log('icon files written');
