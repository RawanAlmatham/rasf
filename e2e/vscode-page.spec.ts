// The page of the VS Code extension (apps/vscode), in a browser, with a
// stand-in for VS Code: a document that applies the page's edits one after
// another, each from its version, as the extension does. The page's files are
// served from apps/vscode/dist/webview, built here if they are not there.

import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const dist = resolve(import.meta.dirname, '../apps/vscode/dist/webview');
const ORIGIN = 'https://rasf-vscode.test';

test.beforeAll(() => {
  if (!existsSync(join(dist, 'main.js'))) execSync('npm run build -w rasf', { stdio: 'ignore' });
});

const page = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><link rel="stylesheet" href="main.css"></head>
<body class="vscode-light"><div id="editor"></div>
<script type="module" src="main.js"></script></body></html>`;

/** VS Code, as far as the page can tell. */
function standIn(start: { text: string; fileName: string }): void {
  const w = window as unknown as Record<string, unknown>;
  let text = start.text;
  let version = 1;
  let queue = Promise.resolve();
  const resyncs: number[] = [];
  const offsetAt = (t: string, p: { line: number; character: number }): number => {
    let at = 0;
    for (let line = 0; line < p.line; line++) at = t.indexOf('\n', at) + 1;
    return at + p.character;
  };
  const post = (message: unknown): void => {
    setTimeout(() => window.postMessage(message, '*'), 0);
  };
  w['acquireVsCodeApi'] = () => ({
    postMessage(message: {
      type: string;
      version: number;
      from: { line: number; character: number };
      to: { line: number; character: number };
      insert: string;
    }) {
      if (message.type === 'ready') {
        post({
          type: 'init',
          text,
          version,
          fileName: start.fileName,
          language: 'en',
          fontSize: 15,
          readOnly: false,
        });
        return;
      }
      // Applying an edit takes a moment, as in VS Code.
      queue = queue.then(
        () =>
          new Promise<void>((done) =>
            setTimeout(() => {
              if (message.version !== version) {
                resyncs.push(version);
                post({ type: 'text', text, version });
              } else {
                text =
                  text.slice(0, offsetAt(text, message.from)) +
                  message.insert +
                  text.slice(offsetAt(text, message.to));
                version++;
              }
              done();
            }, 3),
          ),
      );
    },
  });
  // VS Code takes Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z for its own undo history.
  window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && (key === 'z' || key === 'y')) event.preventDefault();
  });
  w['vscodeStandIn'] = {
    text: () => text,
    resyncs: () => resyncs.length,
    settled: () => queue,
    /** A change made in VS Code: undo, another editor. */
    change(next: string) {
      text = next;
      version++;
      post({ type: 'text', text, version });
    },
  };
}

async function open(p: Page, text: string, fileName = 'data.json'): Promise<void> {
  await p.route(`${ORIGIN}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname.slice(1) || 'index.html';
    if (path === 'index.html') return route.fulfill({ body: page, contentType: 'text/html' });
    const types: Record<string, string> = {
      js: 'text/javascript',
      css: 'text/css',
      woff2: 'font/woff2',
    };
    const body = readFileSync(join(dist, path));
    return route.fulfill({
      body,
      contentType: types[path.split('.').pop() ?? ''] ?? 'application/octet-stream',
    });
  });
  await p.addInitScript(standIn, { text, fileName });
  await p.goto(`${ORIGIN}/index.html`);
  await expect(p.locator('.cm-content')).toContainText(text.split('\n')[0] ?? '');
}

const documentText = (p: Page): Promise<string> =>
  p.evaluate(async () => {
    const s = (window as unknown as { vscodeStandIn: { settled(): Promise<void>; text(): string } })
      .vscodeStandIn;
    await s.settled();
    // Edits still on their way to the stand-in.
    await new Promise((done) => setTimeout(done, 50));
    await s.settled();
    return s.text();
  });

const resyncs = (p: Page): Promise<number> =>
  p.evaluate(() =>
    (window as unknown as { vscodeStandIn: { resyncs(): number } }).vscodeStandIn.resyncs(),
  );

/** The text the page shows, line by line. */
const pageText = (p: Page): Promise<string> =>
  p.locator('.cm-line').evaluateAll((lines) => lines.map((l) => l.textContent).join('\n'));

test('what is typed in the page reaches the document, Arabic and all', async ({ page: p }) => {
  await open(p, '{\n  "name": "رصف"\n}\n');
  await p.locator('.cm-line', { hasText: 'رصف' }).click();
  await p.keyboard.type(' محرر');
  await expect.poll(() => documentText(p)).toContain('محرر');
  expect(await documentText(p)).toBe(`${await pageText(p)}`);
  expect(await resyncs(p)).toBe(0);
});

test('fast typing loses nothing and needs no resync', async ({ page: p }) => {
  await open(p, 'سطر\n');
  await p.locator('.cm-line').first().click();
  await p.keyboard.press('End');
  const typed = ' عربي and English ١٢٣ '.repeat(4);
  await p.keyboard.type(typed, { delay: 0 });
  await p.keyboard.press('Enter');
  await p.keyboard.type('آخر', { delay: 0 });
  await expect.poll(() => documentText(p)).toBe(`سطر${typed}\nآخر\n`);
  expect(await resyncs(p)).toBe(0);
});

test('a change made in VS Code is shown in the page', async ({ page: p }) => {
  await open(p, 'a: نص\n', 'data.yaml');
  await p.evaluate(() =>
    (window as unknown as { vscodeStandIn: { change(t: string): void } }).vscodeStandIn.change(
      'a: نص\nb: ثاني\n',
    ),
  );
  await expect(p.locator('.cm-content')).toContainText('ثاني');
  // Typing after it goes on from the new version.
  await p.locator('.cm-line', { hasText: 'ثاني' }).click();
  await p.keyboard.press('End');
  await p.keyboard.type(' جدا');
  await expect.poll(() => documentText(p)).toBe('a: نص\nb: ثاني جدا\n');
  expect(await resyncs(p)).toBe(0);
});

test('Ctrl+Z is left to VS Code', async ({ page: p }) => {
  await open(p, 'نص\n', 'notes.txt');
  await p.locator('.cm-line').first().click();
  await p.keyboard.press('End');
  await p.keyboard.type('ا');
  await expect.poll(() => documentText(p)).toBe('نصا\n');
  await p.keyboard.press('ControlOrMeta+z');
  // The page did not undo by itself; VS Code would, and send the text back.
  await expect.poll(() => documentText(p)).toBe('نصا\n');
  await expect(p.locator('.cm-content')).toContainText('نصا');
});
