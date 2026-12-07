// Speed measurements: open time, typing delay, scrolling and
// memory with large files, in Chromium (Playwright) or in the real Tauri
// window on Windows (WebView2, reached over the Chrome DevTools protocol).
//
//   node scripts/fixtures/generate-large.mjs        once, to create the files
//   npm run build -w @rasf/web                      the site that is measured
//   node scripts/speed/measure.mjs                  Chromium
//   node scripts/speed/measure.mjs --throttle 4     Chromium, CPU slowed 4x
//   node scripts/speed/measure.mjs --target tauri   the release desktop app
//
// Options: --settle <ms> (wait after opening, default 1500), --headed (Chromium in a real window, drawing with the GPU),
// --files a,b (names in the large-fixture folder), --out file.json,
// --dir <large-fixture folder>.
//
// Method (also in docs/m0/speed.md):
//   open      editor.load(bytes) until the first screen is drawn and its
//             content regions carry their direction. The bytes are already
//             in the page, so disk reading is not included. Median of 3.
//   typing    real key presses at the start, middle and end of the file:
//             time from the input event to just after the next frame.
//   scrolling jumps to 10 places (time to draw), then 40 wheel steps
//             (longest frame and 95th-percentile frame time).
//   memory    JavaScript heap after garbage collection, minus the empty
//             editor; for Tauri also the working set of all app processes.

import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus, totalmem, release, platform } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { defaultLargeFixturesDir } from '../fixtures/generate-large.mjs';

const root = resolve(import.meta.dirname, '..', '..');

function option(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? fallback : process.argv[i + 1];
}

const target = option('target', 'chromium');
const throttle = Number(option('throttle', '1'));
// Headless Chromium draws in software; --headed uses a real window and the GPU,
// as the desktop app does.
const headed = process.argv.includes('--headed');
// Time between opening a file and typing in it, for background parsing.
const settleMs = Number(option('settle', '1500'));
const dir = resolve(option('dir', defaultLargeFixturesDir));
const outFile = option('out', undefined);
const manifestPath = join(dir, 'manifest.json');
if (!existsSync(manifestPath)) {
  console.error(`No large fixtures in ${dir}. Run: node scripts/fixtures/generate-large.mjs`);
  process.exit(1);
}
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const wanted = option('files', undefined)?.split(',');
const files = manifest.filter((f) => !wanted || wanted.includes(f.name));

// --- Code that runs in the page -------------------------------------------

const PAGE_HELPERS = String.raw`
window.__speed = {
  frames(n = 2) {
    return new Promise((resolve) => {
      const step = (left) => (left === 0 ? resolve() : requestAnimationFrame(() => step(left - 1)));
      step(n);
    });
  },
  async until(test, timeout = 20000) {
    const start = performance.now();
    while (!test()) {
      if (performance.now() - start > timeout) return false;
      await new Promise((r) => requestAnimationFrame(r));
    }
    return true;
  },
  async open(name) {
    const bytes = window.__bytes;
    const t0 = performance.now();
    window.rasf.editor.load(bytes, name);
    const t1 = performance.now();
    await this.frames(2);
    const t2 = performance.now();
    const directed = await this.until(() => document.querySelector('.rasf-content'));
    const t3 = performance.now();
    return { loadMs: t1 - t0, firstScreenMs: t2 - t0, directedMs: directed ? t3 - t0 : null };
  },
  startTyping() {
    this.latencies = [];
    this.phase = '';
    const record = (event, kind) => {
      const start = event.timeStamp;
      const phase = this.phase;
      requestAnimationFrame(() => {
        const channel = new MessageChannel();
        channel.port1.onmessage = () =>
          this.latencies.push({ ms: performance.now() - start, kind, phase });
        channel.port2.postMessage(0);
      });
    };
    this.onKey = (e) => { if (e.key === 'Enter' || e.key === 'Backspace') record(e, e.key); };
    this.onInput = (e) => { if (e.inputType === 'insertText' || e.inputType === 'insertCompositionText') record(e, 'char'); };
    document.addEventListener('keydown', this.onKey, true);
    document.addEventListener('beforeinput', this.onInput, true);
  },
  stopTyping() {
    document.removeEventListener('keydown', this.onKey, true);
    document.removeEventListener('beforeinput', this.onInput, true);
    return this.latencies;
  },
  /** An offset inside Arabic content at about this fraction of the document. */
  arabicAt(fraction) {
    const text = window.rasf.editor.text;
    const from = Math.floor(text.length * fraction);
    const re = /[ء-ي]/g;
    re.lastIndex = Math.min(from, Math.max(0, text.length - 1));
    const m = re.exec(text);
    return m ? m.index : 0;
  },
  async jumps(count) {
    const scroller = document.querySelector('.cm-scroller');
    const times = [];
    for (let i = 1; i <= count; i++) {
      const t0 = performance.now();
      scroller.scrollTop = ((scroller.scrollHeight - scroller.clientHeight) * i) / count;
      await this.frames(2);
      times.push(performance.now() - t0);
    }
    scroller.scrollTop = 0;
    await this.frames(2);
    return times;
  },
  startFrames() {
    this.frameTimes = [];
    this.recording = true;
    let last = performance.now();
    const tick = (now) => {
      this.frameTimes.push(now - last);
      last = now;
      if (this.recording) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  },
  stopFrames() {
    this.recording = false;
    return this.frameTimes.slice(1);
  },
};
`;

// --- Helpers ------------------------------------------------------------------

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor((s.length - 1) / 2)] : null;
};
const percentile = (xs, p) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)] : null;
};
const round = (x) => (x === null || x === undefined ? null : Math.round(x * 10) / 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function heapMB(cdp) {
  await cdp.send('HeapProfiler.collectGarbage');
  const { metrics } = await cdp.send('Performance.getMetrics');
  const used = metrics.find((m) => m.name === 'JSHeapUsedSize')?.value ?? 0;
  return used / 1e6;
}

/** Working set of the desktop app and its WebView2 processes, in MB (Windows). */
function tauriWorkingSetMB() {
  const script =
    '$ids = @(Get-Process rasf-desktop -ErrorAction SilentlyContinue | % Id); ' +
    '$all = Get-CimInstance Win32_Process; ' +
    '$set = @{}; foreach ($i in $ids) { $set[[int]$i] = $true }; ' +
    'do { $added = $false; foreach ($p in $all) { if ($set[[int]$p.ParentProcessId] -and -not $set[[int]$p.ProcessId]) { $set[[int]$p.ProcessId] = $true; $added = $true } } } while ($added); ' +
    '($all | ? { $set[[int]$_.ProcessId] } | Measure-Object WorkingSetSize -Sum).Sum';
  const out = execFileSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8' });
  return Number(out.trim()) / 1e6;
}

// --- Start the page -----------------------------------------------------------

async function startChromium() {
  const server = await preview({
    root: join(root, 'apps', 'web'),
    configFile: join(root, 'apps', 'web', 'vite.config.ts'),
    preview: { port: 4175, strictPort: true },
    logLevel: 'error',
  });
  const browser = await chromium.launch({
    headless: !headed,
    // A covered or locked window would otherwise get no frames at all.
    args: [
      '--disable-features=CalculateNativeWinOcclusion',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
    ],
  });
  const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
  await page.goto('http://localhost:4175/?theme=light&lang=en&picker=input');
  return {
    page,
    engine: `Chromium ${browser.version()} (Playwright, ${headed ? 'headed, GPU' : 'headless, software drawing'})`,
    close: async () => {
      await browser.close();
      await new Promise((r) => server.httpServer.close(r));
    },
  };
}

async function startTauri() {
  const exe = join(root, 'apps', 'desktop', 'src-tauri', 'target', 'release', 'rasf-desktop.exe');
  if (!existsSync(exe)) throw new Error(`Build the desktop app first: ${exe}`);
  const port = 9333;
  const child = spawn(exe, [], {
    env: {
      ...process.env,
      // A covered or locked window would otherwise get no frames at all.
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} --disable-features=CalculateNativeWinOcclusion --disable-backgrounding-occluded-windows --disable-renderer-backgrounding`,
      RASF_START_QUERY: 'theme=light&lang=en',
    },
    stdio: 'ignore',
  });
  let browser;
  for (let i = 0; i < 60 && !browser; i++) {
    try {
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    } catch {
      await sleep(250);
    }
  }
  if (!browser) throw new Error('Could not reach the desktop window');
  let page;
  for (let i = 0; i < 60 && !page; i++) {
    page = browser.contexts().flatMap((c) => c.pages())[0];
    if (!page) await sleep(250);
  }
  const version = execFileSync(
    'reg',
    [
      'query',
      'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
      '/v',
      'pv',
    ],
    { encoding: 'utf8' },
  ).match(/pv\s+REG_SZ\s+(\S+)/)?.[1];
  return {
    page,
    engine: `Tauri window, WebView2 ${version ?? '?'}`,
    close: async () => {
      await browser.close().catch(() => undefined);
      child.kill();
    },
  };
}

// --- Measure -------------------------------------------------------------------

const session = target === 'tauri' ? await startTauri() : await startChromium();
const { page } = session;
await page.waitForFunction(() => 'rasf' in window, undefined, { timeout: 30000 });
await page.evaluate(() => window.rasf.ready);
await page.evaluate(PAGE_HELPERS);
const cdp = await page.context().newCDPSession(page);
await cdp.send('Performance.enable');
if (throttle > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });

const baselineHeap = await heapMB(cdp);
const baselineSet = target === 'tauri' ? tauriWorkingSetMB() : null;
const results = [];

for (const file of files) {
  process.stdout.write(`${file.name} ... `);
  // Memory is measured against the empty editor just before this file.
  const fileBaselineHeap = await heapMB(cdp);
  const fileBaselineSet = target === 'tauri' ? tauriWorkingSetMB() : null;
  const b64 = readFileSync(join(dir, file.name)).toString('base64');
  await page.evaluate((data) => {
    const bin = atob(data);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    window.__bytes = bytes;
  }, b64);

  const opens = [];
  for (let i = 0; i < 3; i++) {
    opens.push(await page.evaluate((name) => window.__speed.open(name), file.name));
    await sleep(300);
  }
  await page.evaluate(() => {
    window.__bytes = undefined;
  });
  // Let background parsing settle before measuring memory and input.
  await sleep(settleMs);
  const heap = (await heapMB(cdp)) - fileBaselineHeap;
  const workingSet = target === 'tauri' ? tauriWorkingSetMB() : null;

  await page.evaluate(() => window.__speed.startTyping());
  for (const [phase, fraction] of [
    ['start', 0.001],
    ['middle', 0.5],
    ['end', 0.995],
  ]) {
    await page.evaluate((p) => {
      window.__speed.phase = p;
    }, phase);
    const at = await page.evaluate((f) => window.__speed.arabicAt(f), fraction);
    await page.evaluate((pos) => {
      window.rasf.editor.focus();
      window.rasf.editor.select(pos);
    }, at);
    await page.evaluate(() => window.__speed.frames(3));
    for (let i = 0; i < 10; i++) {
      await page.keyboard.type(i % 2 ? ' ' : 'ب');
      await sleep(60);
    }
    await page.keyboard.press('Enter');
    await sleep(60);
    await page.keyboard.press('Backspace');
    await sleep(60);
  }
  await sleep(200);
  const typed = await page.evaluate(() => window.__speed.stopTyping());
  const typing = typed.filter((t) => t.kind === 'char').map((t) => t.ms);
  const byPhase = (phase) =>
    typed.filter((t) => t.kind === 'char' && t.phase === phase).map((t) => t.ms);
  const lineBreaks = typed.filter((t) => t.kind !== 'char').map((t) => t.ms);

  const jumps = await page.evaluate(() => window.__speed.jumps(10));
  const box = await page.locator('.cm-scroller').boundingBox();
  if (box) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.evaluate(() => window.__speed.startFrames());
  for (let i = 0; i < 40; i++) {
    await page.mouse.wheel(0, 300);
    await sleep(16);
  }
  await sleep(200);
  const frames = await page.evaluate(() => window.__speed.stopFrames());

  const result = {
    file: file.name,
    size: file.size,
    lines: file.lines,
    openMs: {
      load: round(median(opens.map((o) => o.loadMs))),
      firstScreen: round(median(opens.map((o) => o.firstScreenMs))),
      directed: round(median(opens.map((o) => o.directedMs ?? Infinity))),
      firstOpenDirected: round(opens[0].directedMs),
    },
    typingMs: {
      count: typing.length,
      p50: round(median(typing)),
      p95: round(percentile(typing, 95)),
      max: round(Math.max(...typing)),
      startMax: round(Math.max(...byPhase('start'))),
      middleMax: round(Math.max(...byPhase('middle'))),
      endMax: round(Math.max(...byPhase('end'))),
      enterBackspaceMax: round(Math.max(...lineBreaks)),
    },
    scrollMs: {
      jumpMedian: round(median(jumps)),
      jumpMax: round(Math.max(...jumps)),
      frameP95: round(percentile(frames, 95)),
      frameMax: round(Math.max(...frames)),
    },
    memoryMB: {
      jsHeap: round(heap),
      workingSet: workingSet === null ? null : round(workingSet - fileBaselineSet),
      emptyEditorHeapBefore: round(fileBaselineHeap),
    },
  };
  results.push(result);
  console.log(
    `open ${result.openMs.directed} ms, typing p95 ${result.typingMs.p95} ms, heap +${result.memoryMB.jsHeap} MB`,
  );
  await page.evaluate(() => window.rasf.editor.load(new Uint8Array(0), 'empty.txt'));
  await sleep(500);
}

const report = {
  date: new Date().toISOString(),
  target,
  engine: session.engine,
  cpuThrottle: throttle,
  machine: {
    cpu: cpus()[0]?.model.trim(),
    cores: cpus().length,
    memoryGB: Math.round(totalmem() / 1e9),
    os: `${platform()} ${release()}`,
  },
  window: '1100 x 800',
  baseline: { jsHeapMB: round(baselineHeap), workingSetMB: round(baselineSet) },
  results,
};

await session.close();

const out =
  outFile ??
  join(
    root,
    'tmp',
    'speed',
    `speed-${target}${headed ? '-headed' : ''}${throttle > 1 ? `-throttle${throttle}` : ''}.json`,
  );
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
console.log(`\nSaved ${out}`);
