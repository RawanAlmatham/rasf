// Compare with the file on disk (decision D-039): the user's
// version and the one another program wrote, side by side, read-only. Opens
// in place of the file, like Settings.
//
// Side by side, line against line. A line that was replaced
// stands beside the line that replaced it, with the words that differ tinted
// more strongly; a line that is on one side only faces an empty place. Colour
// never carries the meaning alone: a sign (− or +) is beside the line number.
//
// Arabic reads as it does in the file: in formats whose structure runs from
// the left (JSON, XML) each stretch of right-to-left text is kept together
// inside its quotes or tags; in the others a line starts from the side of its
// first letter.

import type { App } from './app.ts';
import { fill, h } from './dom.ts';
import type { PageView } from './pages.ts';
import { pageFrame } from './pages.ts';
import type { Comparison } from './session.ts';

/** Unchanged lines kept around each change. */
const CONTEXT = 3;

/** One row of the table: a line of each side, or an empty place. */
interface Row {
  readonly a?: number;
  readonly b?: number;
  readonly kind: 'same' | 'changed' | 'removed' | 'added';
}

const WORD = /[\p{L}\p{M}\p{N}_]/u;
const RTL = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}]/u;
/** Where a stretch of right-to-left text ends in a format whose structure runs from the left. */
const STRUCTURE = new Set(['"', "'", '<', '>', '{', '}', '[', ']', ':', ',', '=']);

/** The part of two lines that differs, widened to whole words: [from, to) in each. */
function differing(a: string, b: string): { a: [number, number]; b: [number, number] } {
  let start = 0;
  const most = Math.min(a.length, b.length);
  while (start < most && a[start] === b[start]) start++;
  let end = 0;
  while (end < most - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  // Whole words: a difference inside a word marks the word (and never splits a letter from its marks).
  while (start > 0 && WORD.test(a[start - 1] ?? '')) start--;
  const widen = (text: string): number => {
    let to = text.length - end;
    while (to < text.length && WORD.test(text[to] ?? '')) to++;
    return Math.max(to, start);
  };
  return { a: [start, widen(a)], b: [start, widen(b)] };
}

/** The stretches of right-to-left text in a line, each from its first letter to the structure after it. */
function rtlRuns(text: string): [number, number][] {
  const runs: [number, number][] = [];
  for (let i = 0; i < text.length; i++) {
    if (!RTL.test(text[i] ?? '')) continue;
    let to = i + 1;
    while (to < text.length && !STRUCTURE.has(text[to] ?? '')) to++;
    // Spaces before the structure belong to it, not to the text.
    while (to > i + 1 && text[to - 1] === ' ') to--;
    runs.push([i, to]);
    i = to - 1;
  }
  return runs;
}

/** A line as elements: right-to-left stretches kept together, the differing part marked. */
function lineContent(
  text: string,
  isolate: boolean,
  marked: readonly [number, number] | undefined,
): (Node | string)[] {
  const piece = (from: number, to: number): (Node | string)[] => {
    if (from >= to) return [];
    if (!marked || marked[1] <= from || marked[0] >= to || marked[0] >= marked[1]) {
      return [text.slice(from, to)];
    }
    const start = Math.max(from, marked[0]);
    const end = Math.min(to, marked[1]);
    return [
      text.slice(from, start),
      h('mark', { class: 'cmp-part' }, text.slice(start, end)),
      text.slice(end, to),
    ].filter((part) => part !== '');
  };
  if (!isolate) return piece(0, text.length);
  const out: (Node | string)[] = [];
  let at = 0;
  for (const [from, to] of rtlRuns(text)) {
    out.push(...piece(at, from), h('bdi', { dir: 'rtl' }, ...piece(from, to)));
    at = to;
  }
  out.push(...piece(at, text.length));
  return out;
}

export function comparePage(app: App, comparison: Comparison): PageView {
  const m = app.messages;
  const { mine, disk, changes } = comparison;
  // The structure of JSON and XML runs from the left; the other formats follow each line.
  const fromLeft = comparison.doc.editor.status.format.lineDirection === 'ltr';

  // Line against line: a run of lines only in yours, followed by a run of
  // lines only on disk, is one replaced by the other, pair by pair.
  const rows: Row[] = [];
  for (let i = 0; i < changes.length;) {
    const change = changes[i];
    if (!change) break;
    if (change.kind === 'same') {
      rows.push({ a: change.a, b: change.b, kind: 'same' });
      i++;
      continue;
    }
    const removed: number[] = [];
    const added: number[] = [];
    for (; i < changes.length; i++) {
      const next = changes[i];
      if (!next || next.kind === 'same') break;
      if (next.kind === 'removed') removed.push(next.a);
      else added.push(next.b);
    }
    for (let j = 0; j < Math.max(removed.length, added.length); j++) {
      const a = removed[j];
      const b = added[j];
      rows.push(
        a !== undefined && b !== undefined
          ? { a, b, kind: 'changed' }
          : a !== undefined
            ? { a, kind: 'removed' }
            : { ...(b === undefined ? {} : { b }), kind: 'added' },
      );
    }
  }

  // Which rows to show: every change, and a few unchanged lines around it.
  const keep = new Uint8Array(rows.length);
  rows.forEach((row, i) => {
    if (row.kind === 'same') return;
    for (let j = Math.max(0, i - CONTEXT); j <= Math.min(rows.length - 1, i + CONTEXT); j++) {
      keep[j] = 1;
    }
  });

  const cells = (
    side: 'mine' | 'disk',
    line: number | undefined,
    kind: 'same' | 'removed' | 'added' | 'none',
    marked?: readonly [number, number],
  ): HTMLElement[] => {
    const text = line === undefined ? '' : ((side === 'mine' ? mine : disk)[line] ?? '');
    const sign = kind === 'removed' ? '−' : kind === 'added' ? '+' : '';
    const label =
      kind === 'removed' ? m.compareOnlyMine : kind === 'added' ? m.compareOnlyDisk : '';
    return [
      h('td', { class: `cmp-num ${kind}` }, line === undefined ? '' : String(line + 1)),
      h(
        'td',
        { class: `cmp-sign ${kind}`, title: label || undefined, 'aria-label': label || undefined },
        sign,
      ),
      h(
        'td',
        { class: `cmp-text ${kind}`, dir: fromLeft ? 'ltr' : 'auto' },
        ...lineContent(text, fromLeft, marked),
      ),
    ];
  };

  const body = h('tbody');
  let skipped = 0;
  const flushSkipped = (): void => {
    if (skipped === 0) return;
    body.append(
      h(
        'tr',
        { class: 'cmp-skip' },
        h('td', { colspan: '6' }, fill(m.compareSkipped, { count: skipped })),
      ),
    );
    skipped = 0;
  };
  let onlyMine = 0;
  let onlyDisk = 0;
  rows.forEach((row, i) => {
    if (row.kind !== 'same') {
      if (row.a !== undefined) onlyMine++;
      if (row.b !== undefined) onlyDisk++;
    }
    if (!keep[i]) {
      skipped++;
      return;
    }
    flushSkipped();
    if (row.kind === 'same') {
      body.append(h('tr', {}, ...cells('mine', row.a, 'same'), ...cells('disk', row.b, 'same')));
    } else if (row.kind === 'changed') {
      const parts = differing(mine[row.a ?? 0] ?? '', disk[row.b ?? 0] ?? '');
      body.append(
        h(
          'tr',
          { 'data-change': 'changed' },
          ...cells('mine', row.a, 'removed', parts.a),
          ...cells('disk', row.b, 'added', parts.b),
        ),
      );
    } else if (row.kind === 'removed') {
      body.append(
        h(
          'tr',
          { 'data-change': 'removed' },
          ...cells('mine', row.a, 'removed'),
          ...cells('disk', undefined, 'none'),
        ),
      );
    } else {
      body.append(
        h(
          'tr',
          { 'data-change': 'added' },
          ...cells('mine', undefined, 'none'),
          ...cells('disk', row.b, 'added'),
        ),
      );
    }
  });
  flushSkipped();

  const same = rows.every((row) => row.kind === 'same');
  const actions = h(
    'div',
    { class: 'page-actions' },
    h(
      'button',
      {
        type: 'button',
        class: 'button main',
        id: 'compare-keep',
        onclick: () => app.keepMine(comparison.doc),
      },
      m.keepMine,
    ),
    h(
      'button',
      {
        type: 'button',
        class: 'button',
        id: 'compare-reload',
        onclick: () => app.reloadFromDisk(comparison.doc),
      },
      m.reload,
    ),
  );
  const table = h(
    'table',
    { class: 'cmp', id: 'compare-table' },
    h(
      'colgroup',
      {},
      h('col', { class: 'cmp-col-num' }),
      h('col', { class: 'cmp-col-sign' }),
      h('col', {}),
      h('col', { class: 'cmp-col-num' }),
      h('col', { class: 'cmp-col-sign' }),
      h('col', {}),
    ),
    h(
      'thead',
      {},
      h(
        'tr',
        {},
        h('th', { colspan: '3', scope: 'col' }, m.compareMine),
        h('th', { colspan: '3', scope: 'col' }, m.compareDisk),
      ),
    ),
    body,
  );
  const element = pageFrame(
    app,
    'compare-page',
    `${m.compareTitle}: ${app.nameOf(comparison.doc)}`,
    h(
      'p',
      { class: 'page-note', id: same ? 'compare-same' : 'compare-summary' },
      same ? m.compareSame : fill(m.compareSummary, { mine: onlyMine, disk: onlyDisk }),
    ),
    actions,
    ...(same ? [] : [table]),
  );
  return { element, update: () => undefined, destroy: () => undefined };
}
