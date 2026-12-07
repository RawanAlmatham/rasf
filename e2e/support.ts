// Shared helpers for the browser tests. The page exposes `window.rasf` (see
// apps/web/src/main.ts); the tests drive the editor through it and through
// real keyboard and mouse input.

import type { Page } from '@playwright/test';

export interface Rect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface Region {
  from: number;
  to: number;
  kind: 'content' | 'unit' | 'part';
  direction: 'ltr' | 'rtl';
}

export interface Block {
  from: number;
  to: number;
  direction: 'ltr' | 'rtl';
  side: 'left' | 'right';
}

export type DirectionMode = 'auto' | 'left' | 'right';

interface FontChoice {
  family: string;
  size: number;
  sources?: readonly { src: string; weight?: number | string; style?: 'normal' | 'italic' }[];
}

/** The part of the page's test hook that the tests use. */
interface Hook {
  ready: Promise<void>;
  loadFixture(path: string): Promise<void>;
  setLanguage(language: 'en' | 'ar'): void;
  setTheme(theme: 'light' | 'dark'): void;
  /** The browser host: true while any open file has unsaved changes. */
  host: { readonly unsaved: boolean };
  /** The window: its settings and its open files. */
  app: {
    readonly settings: {
      readonly value: Record<string, string | number | boolean>;
      set(patch: Record<string, string | number | boolean>): void;
      reset(): void;
      serialize(): string;
    };
    readonly docs: readonly { readonly editor: { readonly status: { unsaved: boolean } } }[];
    loadSample(path: string, inNewTab?: boolean): Promise<void>;
    /** Opens a text in a tab of its own. */
    openBytes(bytes: Uint8Array, name: string): unknown;
    readonly page: 'none' | 'settings' | 'shortcuts';
    showPage(page: 'none' | 'settings' | 'shortcuts'): void;
    /** Settings is a sheet beside the file. */
    readonly settingsOpen: boolean;
    toggleSettings(open?: boolean): void;
    readonly keyboard: 'ar' | 'en' | undefined;
  };
  editor: {
    readonly text: string;
    readonly length: number;
    readonly selection: { anchor: number; head: number };
    readonly selectedPieces: { from: number; to: number }[];
    readonly selectedText: string;
    readonly status: {
      fileName: string | undefined;
      unsaved: boolean;
      format: { id: string };
      directionMode: DirectionMode;
      profile: { encoding: string; bom: boolean };
    };
    readonly directionMode: DirectionMode;
    setDirectionMode(mode: DirectionMode): void;
    readonly showInvisibles: boolean;
    setShowInvisibles(show: boolean): void;
    readonly theme: { id: string; scheme: 'light' | 'dark'; editor: { background: string } };
    setTheme(choice: { family: string; scheme: 'light' | 'dark' | 'system' }): void;
    readonly fonts: { arabic: FontChoice; latin: FontChoice };
    setFonts(fonts: { arabic: FontChoice; latin: FontChoice }): void;
    readonly fontsReady: Promise<void>;
    load(bytes: Uint8Array, fileName: string): void;
    toBytes(): Uint8Array;
    select(anchor: number, head?: number): void;
    insert(text: string): void;
    focus(): void;
    setMarks(ranges: { from: number; to: number }[]): void;
    coordsAt(position: number, side?: -1 | 1): Rect | null;
    caretRect(): Rect | null;
    positionAt(x: number, y: number): number | null;
    regions(): Region[];
    blocks(): Block[];
  };
}

declare global {
  interface Window {
    rasf: Hook;
  }
}

/** Opens the page, optionally with a fixture, and waits until it is ready. */
export async function openPage(page: Page, fixture?: string, extra = ''): Promise<void> {
  const query = `?theme=light&lang=en&picker=input${fixture ? `&fixture=${fixture}` : ''}${extra}`;
  // The first page of a freshly started browser sometimes never finishes
  // loading when several browsers start together; a second try always has.
  for (let attempt = 0; ; attempt++) {
    try {
      await page.goto(`/${query}`, { timeout: 8000 });
      await page.waitForFunction(() => 'rasf' in window, undefined, { timeout: 8000 });
      break;
    } catch (error) {
      if (attempt >= 2) throw error;
    }
  }
  await page.evaluate(() => window.rasf.ready);
  await page.evaluate(() => document.fonts.ready);
}

/**
 * Runs one of the window's actions about the file: clicks what opens the
 * command box (the encoding or the line endings in the status bar) and
 * chooses the action there.
 */
export async function chooseCommand(page: Page, opener: string, id: string): Promise<void> {
  await page.locator(opener).click();
  await page.locator(`#command-list [data-command="${id}"]`).click();
}

/** The names on the tabs, in order. */
export const tabNames = (page: Page): Promise<string[]> =>
  page.locator('#tabs .tab-name').allTextContents();

/** Shows `text` as a document of the given file name and focuses the editor. */
export async function openText(page: Page, text: string, fileName: string): Promise<void> {
  await openPage(page);
  await setText(page, text, fileName);
}

/**
 * Sets the language that typing gives (decision D-060). The tests press the
 * keys of a US keyboard: with "english" a Latin letter stays a Latin letter
 * wherever the caret is, which is what a test about something else wants.
 */
export async function typeIn(page: Page, language: 'caret' | 'arabic' | 'english'): Promise<void> {
  await page.evaluate((l) => window.rasf.app.settings.set({ typingLanguage: l }), language);
}

/** Replaces the document without reloading the page. */
export async function setText(page: Page, text: string, fileName: string): Promise<void> {
  await page.evaluate(
    ([t, name]) => {
      window.rasf.editor.load(new TextEncoder().encode(t), name);
      window.rasf.editor.focus();
    },
    [text, fileName] as const,
  );
}

/**
 * Waits until every line of the document is drawn with its regions. The editor draws only the
 * lines in view, and learns the size of the window a moment after it changes,
 * so use a tall window and then wait here.
 */
export async function wholeDocumentDrawn(page: Page): Promise<void> {
  // Every content region has its element (parsing runs in the background).
  // In plain text the line itself is the content and has no element of its own.
  await page.waitForFunction(
    () =>
      window.rasf.editor.status.format.id === 'text' ||
      document.querySelectorAll('.rasf-content').length >=
        window.rasf.editor.regions().filter((r) => r.kind === 'content').length,
  );
  await page.waitForFunction(
    () =>
      document.querySelectorAll('.cm-line').length >= window.rasf.editor.text.split('\n').length,
  );
}

export const getText = (page: Page): Promise<string> =>
  page.evaluate(() => window.rasf.editor.text);

export const getSelection = (page: Page): Promise<{ anchor: number; head: number }> =>
  page.evaluate(() => ({ ...window.rasf.editor.selection }));

export const getHead = (page: Page): Promise<number> =>
  page.evaluate(() => window.rasf.editor.selection.head);

export async function select(page: Page, anchor: number, head: number = anchor): Promise<void> {
  await page.evaluate(
    ([a, h]) => {
      window.rasf.editor.focus();
      window.rasf.editor.select(a, h);
    },
    [anchor, head] as const,
  );
}

/**
 * Pastes text where the caret is, as Ctrl+V does.
 *
 * Chromium and Firefox take it from the clipboard. WebKit does not let a
 * test page write to the clipboard, and Ctrl+V there pastes whatever the
 * machine's own clipboard holds: it is given the paste itself, the event the
 * browser sends with the text in it.
 */
export async function pasteText(page: Page, text: string): Promise<void> {
  if (page.context().browser()?.browserType().name() !== 'webkit') {
    await page.evaluate((t) => navigator.clipboard.writeText(t), text);
    await page.keyboard.press('Control+v');
    return;
  }
  await page.evaluate((t) => {
    const data = new DataTransfer();
    data.setData('text/plain', t);
    const target = document.activeElement ?? document.body;
    target.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    );
  }, text);
}

/** The document as the bytes that saving would write. */
export const getBytes = (page: Page): Promise<number[]> =>
  page.evaluate(() => Array.from(window.rasf.editor.toBytes()));

/** `engine-system`, for example "webkit-darwin": where results and screenshots are filed. */
export function platformName(browserName: string): string {
  return `${browserName}-${process.platform}`;
}

export interface CaretStep {
  head: number;
  anchor: number;
  /** Left edge of the drawn caret, in pixels. */
  x: number;
  /** Top of the visual row the caret is on. */
  top: number;
}

/** Presses a key and reports where the caret is afterwards. */
export async function press(page: Page, key: string): Promise<CaretStep> {
  await page.keyboard.press(key);
  return caret(page);
}

export const caret = (page: Page): Promise<CaretStep> =>
  page.evaluate(() => {
    const { anchor, head } = window.rasf.editor.selection;
    const rect = window.rasf.editor.caretRect();
    return { anchor, head, x: rect ? rect.left : NaN, top: rect ? rect.top : NaN };
  });

/**
 * Presses `key` until the caret stops moving or leaves [from, to], starting
 * from `start`. Returns every caret position in order, the start included.
 */
export async function walk(
  page: Page,
  key: string,
  start: number,
  from: number,
  to: number,
): Promise<CaretStep[]> {
  await select(page, start);
  const steps = [await caret(page)];
  for (let guard = 0; guard < 2000; guard++) {
    const step = await press(page, key);
    const last = steps[steps.length - 1] as CaretStep;
    if (step.head === last.head || step.head < from || step.head > to) break;
    steps.push(step);
  }
  return steps;
}

export interface Sweep {
  /** Caret stops from the logical start of the line to its end. */
  forward: CaretStep[];
  /** The way back, starting where `forward` ended. */
  backward: CaretStep[];
}

type ArrowKey = 'ArrowRight' | 'ArrowLeft';
const opposite = (key: ArrowKey): ArrowKey => (key === 'ArrowRight' ? 'ArrowLeft' : 'ArrowRight');

/**
 * Moves the caret across one line with the arrow keys, from its start to its
 * end and back. The caret enters the line through the keyboard, never by
 * setting a position, so it starts at the true visual edge even where one
 * text position has two places on screen.
 *
 * `isRtl(position)` says whether the line at a position runs right to left;
 * on such a line ArrowLeft moves forward.
 */
export async function sweepLine(
  page: Page,
  from: number,
  to: number,
  isRtl: (position: number) => boolean = () => false,
): Promise<Sweep> {
  const forwardKeyAt = (position: number): ArrowKey =>
    isRtl(position) ? 'ArrowLeft' : 'ArrowRight';
  const forwardKey = forwardKeyAt(from);
  const inside = (step: CaretStep): boolean => step.head >= from && step.head <= to;
  /** From outside the line, steps back onto it. */
  const comeBack = (outside: CaretStep): Promise<CaretStep> =>
    press(
      page,
      outside.head < from ? forwardKeyAt(outside.head) : opposite(forwardKeyAt(outside.head)),
    );

  const run = async (key: ArrowKey): Promise<CaretStep[]> => {
    // Go to the edge we start from: until the caret leaves the line or stops.
    let current = await caret(page);
    for (let guard = 0; guard < 2000; guard++) {
      const next = await press(page, opposite(key));
      if (!inside(next)) {
        current = await comeBack(next);
        break;
      }
      if (next.head === current.head && next.x === current.x) break;
      current = next;
    }
    const steps = [current];
    for (let guard = 0; guard < 2000; guard++) {
      const next = await press(page, key);
      const last = steps[steps.length - 1] as CaretStep;
      if (!inside(next)) {
        await comeBack(next);
        break;
      }
      if (next.head === last.head && next.x === last.x) break;
      steps.push(next);
    }
    return steps;
  };

  await select(page, from);
  const forward = await run(forwardKey);
  const backward = await run(opposite(forwardKey));
  return { forward, backward };
}

/** For a document open in the page: says whether the line at a position is right to left. */
export async function lineDirections(page: Page): Promise<(position: number) => boolean> {
  const blocks = await page.evaluate(() => window.rasf.editor.blocks());
  // A line in no block (a blank line between two Markdown blocks) has the
  // direction of the editor: right to left in Right mode only.
  const base = await page.evaluate(() => window.rasf.editor.directionMode === 'right');
  return (position) => {
    let rtl = base;
    for (const b of blocks) if (position >= b.from && position <= b.to) rtl = b.direction === 'rtl';
    return rtl;
  };
}

/** Start and end offset of every line of a text. */
export function linesOf(text: string): { from: number; to: number; text: string }[] {
  let from = 0;
  return text.split('\n').map((line) => {
    const entry = { from, to: from + line.length, text: line };
    from = entry.to + 1;
    return entry;
  });
}

/** Offsets inside `text` where the caret may stop: the edges of its grapheme clusters. */
export function clusterEdges(text: string): number[] {
  const edges = [0];
  for (const { index, segment } of new Intl.Segmenter(undefined, {
    granularity: 'grapheme',
  }).segment(text)) {
    edges.push(index + segment.length);
  }
  return edges;
}
