// Line endings are recorded per line break, so a file with mixed endings is
// written back exactly as it was read. The text itself always uses "\n".
//
// Storage is run-length encoded: a file where every line ends in CRLF is a
// single run, however many lines it has.
//
// Rule for edits (decision D-012 in docs/decisions.md):
//   A line break that an edit inserts takes the ending of the line where the
//   edit starts. If that line has no ending (it is the last line), it takes the
//   ending of the nearest line above; if there is none, LF.
//   Line breaks the edit does not touch keep their ending; the tail of a split
//   or joined line keeps the ending it had.

export type LineEnding = '\n' | '\r\n' | '\r';

export const LF: LineEnding = '\n';
export const CRLF: LineEnding = '\r\n';
export const CR: LineEnding = '\r';

/** `count` consecutive line breaks that all use `ending`. */
export interface LineEndingRun {
  readonly ending: LineEnding;
  readonly count: number;
}

/** One ending per line break, in order, run-length encoded. */
export type LineEndings = readonly LineEndingRun[];

/** The default for new files and for an edit with nothing to copy from. */
export const DEFAULT_LINE_ENDING: LineEnding = LF;

/** Total number of line breaks. */
export function countLineBreaks(endings: LineEndings): number {
  let total = 0;
  for (const run of endings) total += run.count;
  return total;
}

/** Ending of line break `index` (the break that ends line `index`), or undefined past the end. */
export function lineEndingAt(endings: LineEndings, index: number): LineEnding | undefined {
  if (index < 0) return undefined;
  let start = 0;
  for (const run of endings) {
    if (index < start + run.count) return run.ending;
    start += run.count;
  }
  return undefined;
}

/** Expands runs into one ending per line break. */
export function expandLineEndings(endings: LineEndings): LineEnding[] {
  const out: LineEnding[] = [];
  for (const run of endings) for (let i = 0; i < run.count; i++) out.push(run.ending);
  return out;
}

/** Builds runs from one ending per line break. */
export function compressLineEndings(list: readonly LineEnding[]): LineEndingRun[] {
  const runs: LineEndingRun[] = [];
  for (const ending of list) appendRun(runs, ending, 1);
  return runs;
}

function appendRun(runs: LineEndingRun[], ending: LineEnding, count: number): void {
  if (count <= 0) return;
  const last = runs[runs.length - 1];
  if (last && last.ending === ending) runs[runs.length - 1] = { ending, count: last.count + count };
  else runs.push({ ending, count });
}

/** Line breaks [from, to) as runs. */
function sliceRuns(endings: LineEndings, from: number, to: number, into: LineEndingRun[]): void {
  let start = 0;
  for (const run of endings) {
    const end = start + run.count;
    const a = Math.max(from, start);
    const b = Math.min(to, end);
    if (a < b) appendRun(into, run.ending, b - a);
    start = end;
    if (start >= to) break;
  }
}

/**
 * Updates the recorded endings for one edit.
 *
 * @param fromLine  zero-based line where the edit starts
 * @param removedBreaks  line breaks the edit removes, starting with the break that ends `fromLine`
 * @param insertedBreaks  line breaks in the inserted text
 * @param fallback  the ending of new breaks when there is no neighbour to follow
 */
export function spliceLineEndings(
  endings: LineEndings,
  fromLine: number,
  removedBreaks: number,
  insertedBreaks: number,
  fallback: LineEnding = DEFAULT_LINE_ENDING,
): LineEndingRun[] {
  const total = countLineBreaks(endings);
  if (fromLine < 0 || removedBreaks < 0 || insertedBreaks < 0 || fromLine + removedBreaks > total) {
    throw new RangeError(
      `Edit at line ${fromLine} removing ${removedBreaks} breaks does not fit ${total} breaks`,
    );
  }
  const inherited =
    lineEndingAt(endings, fromLine) ?? lineEndingAt(endings, fromLine - 1) ?? fallback;
  const out: LineEndingRun[] = [];
  sliceRuns(endings, 0, fromLine, out);
  appendRun(out, inherited, insertedBreaks);
  sliceRuns(endings, fromLine + removedBreaks, total, out);
  return out;
}

/**
 * Replaces every line break in `raw` with "\n" and records the original
 * endings. CRLF, lone CR and lone LF are line breaks; nothing else is.
 */
export function splitLineEndings(raw: string): { text: string; endings: LineEndingRun[] } {
  const runs: LineEndingRun[] = [];
  const text = raw.replace(/\r\n|\r|\n/g, (match) => {
    appendRun(runs, match as LineEnding, 1);
    return '\n';
  });
  return { text, endings: runs };
}

/** Puts the recorded endings back. `text` must use "\n" only, one per recorded ending. */
export function joinLineEndings(text: string, endings: LineEndings): string {
  if (text.includes('\r')) {
    throw new RangeError('Text must use "\\n" line breaks only; it contains "\\r"');
  }
  const total = countLineBreaks(endings);
  if (endings.every((run) => run.ending === LF)) {
    const breaks = countNewlines(text);
    if (breaks !== total) throw lineCountError(breaks, total);
    return text;
  }
  const lines = text.split('\n');
  if (lines.length - 1 !== total) throw lineCountError(lines.length - 1, total);
  const parts: string[] = [];
  let line = 0;
  for (const run of endings) {
    for (let i = 0; i < run.count; i++) {
      parts.push(lines[line++] as string, run.ending);
    }
  }
  parts.push(lines[line] as string);
  return parts.join('');
}

function countNewlines(text: string): number {
  let n = 0;
  for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) n++;
  return n;
}

function lineCountError(actual: number, expected: number): RangeError {
  return new RangeError(
    `Text has ${actual} line breaks but the profile records ${expected}; update it with spliceLineEndings`,
  );
}
