// Measures what stays in memory after a large document is replaced.
//
//   npm run speed:memory
//
// For each 10 MB fixture: the JavaScript heap with the file open, after it is
// replaced by an empty text file, and after an empty file of the same format.
// A document that is closed must not stay in memory. Headless is
// fine here: nothing is drawn. Large fixtures: npm run fixtures:large
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { defaultLargeFixturesDir } from '../fixtures/generate-large.mjs';

const root = resolve(import.meta.dirname, '..', '..');
const server = await preview({
  root: join(root, 'apps', 'web'),
  preview: { port: 4178, strictPort: true },
  logLevel: 'error',
});
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
await page.goto('http://localhost:4178/?theme=light&lang=en&picker=input');
await page.evaluate(() => window.rasf.ready);
const cdp = await page.context().newCDPSession(page);
const heap = async () => {
  await cdp.send('HeapProfiler.collectGarbage');
  await cdp.send('HeapProfiler.collectGarbage');
  const { usedSize } = await cdp.send('Runtime.getHeapUsage');
  return Math.round(usedSize / 1e5) / 10;
};
const load = async (name) => {
  const b64 = readFileSync(join(defaultLargeFixturesDir, name)).toString('base64');
  await page.evaluate(
    async ([data, n]) => {
      const bin = atob(data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      window.rasf.editor.load(bytes, n);
      await new Promise((r) => setTimeout(r, 1500));
    },
    [b64, name],
  );
};
const empty = (name) =>
  page.evaluate(async (n) => {
    window.rasf.editor.load(new Uint8Array(0), n);
    await new Promise((r) => setTimeout(r, 300));
  }, name);

console.log('start', await heap(), 'MB');
for (const name of ['large-10mb.json', 'large-10mb.xml', 'large-10mb.yaml', 'large-10mb.md']) {
  await load(name);
  const open = await heap();
  await empty('empty.txt');
  const afterText = await heap();
  await empty('empty' + name.slice(name.lastIndexOf('.')));
  const afterSame = await heap();
  console.log(
    name,
    'open',
    open,
    '| replaced by empty.txt',
    afterText,
    '| then by an empty file of the same format',
    afterSame,
  );
}
await browser.close();
await new Promise((r) => server.httpServer.close(r));
