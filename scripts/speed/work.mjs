// Measures the work the page does for one key press in large files: script,
// style and layout, up to the point where the result could be painted.
//
//   npm run speed:work                      all large fixtures
//   npm run speed:work -- --throttle 4      processor slowed 4x
//   npm run speed:work -- --files long-line-1mb.json --wrap off
//
// Why a second script next to measure.mjs: that one times a key press until
// the next screen frame, in a real window. The system slows the frames of a
// window that is covered, minimised or on a locked screen to one per second,
// which ruins the numbers. This one needs no frames, so it gives the same
// result headless, covered or in front. It leaves painting out; measure.mjs
// in a window that is kept in front remains the full check.
//
// Large fixtures: npm run fixtures:large

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { defaultLargeFixturesDir } from '../fixtures/generate-large.mjs';

const root = resolve(import.meta.dirname, '..', '..');

function option(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? fallback : process.argv[i + 1];
}

const throttle = Number(option('throttle', '1'));
const mode = option('mode', 'auto');
const dir = resolve(option('dir', defaultLargeFixturesDir));
const outFile = option('out', undefined);
const manifestPath = join(dir, 'manifest.json');
if (!existsSync(manifestPath)) {
  console.error(`No large fixtures in ${dir}. Run: npm run fixtures:large`);
  process.exit(1);
}
const wanted = option('files', undefined)?.split(',');
const files = JSON.parse(readFileSync(manifestPath, 'utf8')).filter(
  (f) => !wanted || wanted.includes(f.name),
);

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)];
const worst = (xs) => Math.max(...xs);
const round = (x) => Math.round(x * 10) / 10;

const server = await preview({
  root: join(root, 'apps', 'web'),
  preview: { port: 4176, strictPort: true },
  logLevel: 'error',
});
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
await page.goto(`http://localhost:4176/?theme=light&lang=en&picker=input&mode=${mode}`);
await page.evaluate(() => window.rasf.ready);
const cdp = await page.context().newCDPSession(page);
if (throttle > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });

const results = [];
for (const file of files) {
  const b64 = readFileSync(join(dir, file.name)).toString('base64');
  const result = await page.evaluate(
    async ([data, name]) => {
      const bin = atob(data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const editor = window.rasf.editor;
      const frame = () => new Promise((r) => setTimeout(r, 30));
      /** Forces style and layout, as painting would need them. */
      const settle = () => {
        document.querySelector('.cm-content').getBoundingClientRect();
        editor.caretRect();
      };

      const t0 = performance.now();
      editor.load(bytes, name);
      settle();
      const openMs = performance.now() - t0;
      // Let background parsing run for a while, as a user would before typing.
      for (let i = 0; i < 130; i++) await frame();

      const text = editor.text;
      const arabicAt = (fraction) => {
        const re = /[ء-ي]/g;
        re.lastIndex = Math.min(Math.floor(text.length * fraction), text.length - 1);
        return re.exec(text)?.index ?? 0;
      };
      const keys = {};
      for (const [phase, fraction] of [
        ['start', 0.001],
        ['middle', 0.5],
        ['end', 0.995],
      ]) {
        editor.focus();
        editor.select(arabicAt(fraction));
        settle();
        await frame();
        await frame();
        const times = [];
        for (let i = 0; i < 12; i++) {
          const k0 = performance.now();
          editor.insert(i % 2 ? ' ' : 'ب');
          settle();
          times.push(performance.now() - k0);
          await frame();
        }
        // The first key after a jump also pays for parsing up to there.
        keys[phase] = times.slice(2);
      }
      editor.load(new Uint8Array(0), 'empty.txt');
      return { openMs, keys };
    },
    [b64, file.name],
  );
  const all = Object.values(result.keys).flat();
  const row = {
    file: file.name,
    openMs: round(result.openMs),
    keyMedianMs: round(median(all)),
    keyWorstMs: round(worst(all)),
    byPlace: Object.fromEntries(
      Object.entries(result.keys).map(([place, times]) => [place, round(median(times))]),
    ),
  };
  results.push(row);
  console.log(
    `${row.file.padEnd(20)} open ${String(row.openMs).padStart(7)} ms   key median ${String(row.keyMedianMs).padStart(6)} ms   worst ${String(row.keyWorstMs).padStart(6)} ms   start/middle/end ${row.byPlace.start}/${row.byPlace.middle}/${row.byPlace.end}`,
  );
}

if (outFile) {
  writeFileSync(
    outFile,
    JSON.stringify(
      { measured: 'work per key: script, style and layout', throttle, mode, results },
      null,
      2,
    ) + '\n',
  );
  console.log(`Saved ${outFile}`);
}
await browser.close();
await new Promise((r) => server.httpServer.close(r));
