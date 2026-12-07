// Selection that follows the eye (decision D-053).
//
// A selection used to be one stretch of the text. In a line that mixes two
// directions such a stretch is drawn in pieces: dragging from the start of an
// Arabic sentence into the middle of a Latin word highlighted the half of the
// word the mouse had not reached, and left the half it had passed over. In
// Left mode a drag over a whole line left its first Arabic words out.
//
// Here a selection is what lies between two places ON SCREEN: where the
// mouse was pressed and where it is now, or the two ends that Shift and the
// movement keys move. On one row that is everything between the two places;
// over several rows it is the first row from its place to the row's end, the
// rows between, and the last row from its start to its place. The highlight
// is always one joined shape: it grows and shrinks with the mouse and never
// jumps, and it never has a hole. It is drawn by selection-layer.ts.
//
// In the text such a selection may be several pieces. They are kept as
// several ranges of the editor's selection, but they are one selection:
//   - copy and cut take the pieces in the order they are read (clipboard.ts);
//   - typing or pasting over them removes them all and writes once, where
//     the caret is (a paste is written here, from the pasted text itself);
//   - nothing else may leave several ranges behind: there are no multiple
//     carets in this editor.
//
// A double click still selects a word. A triple click selects the line, from
// its first character to its last, without the line break.

import {
  Annotation,
  EditorSelection,
  EditorState,
  Prec,
  Transaction,
  findClusterBreak,
  type Extension,
  type SelectionRange,
  type TransactionSpec,
} from '@codemirror/state';
import { Direction, EditorView, keymap, type KeyBinding } from '@codemirror/view';
import { lineEdgeHead, placed, stepOnScreen } from './caret.ts';
import { coordsOf, edgePlace, extentOf, rowAt, type Row } from './rows.ts';
import { selectionLayer } from './selection-layer.ts';

/** A place between two characters: the position, and the character it belongs to. */
interface Caret {
  readonly pos: number;
  readonly assoc: -1 | 1;
}

interface Piece {
  from: number;
  to: number;
}

/** Marks a selection of several pieces that this file made. */
const swept = Annotation.define<boolean>();

/** The two ends of the selection a view has now, if this file made it. */
interface Sweep {
  readonly anchor: Caret;
  readonly head: Caret;
  readonly selection: EditorSelection;
  /** What the rows depended on when it was made: the width, the size of the letters. */
  readonly layout: string;
  /** The place across the line that Up and Down keep to, when they made it. */
  readonly goal?: number | undefined;
}

/** What decides where lines wrap. A selection made under another layout is drawn piece by piece. */
const layoutOf = (view: EditorView): string =>
  `${String(view.lineWrapping)} ${String(view.contentDOM.clientWidth)} ${String(view.defaultCharacterWidth)}`;

/** The two ends of the selection, when it is one that was made between two places on screen. */
function sweptEnds(view: EditorView): Sweep | undefined {
  const known = sweeps.get(view);
  if (!known || !view.state.selection.eq(known.selection)) return undefined;
  return known.layout === layoutOf(view) ? known : undefined;
}
const sweeps = new WeakMap<EditorView, Sweep>();

const side = (assoc: number, fallback: -1 | 1): -1 | 1 =>
  assoc < 0 ? -1 : assoc > 0 ? 1 : fallback;

/** The two ends of a selection that was made some other way. */
function endsOf(range: SelectionRange): { anchor: Caret; head: Caret } {
  if (range.empty) {
    const caret = { pos: range.head, assoc: side(range.assoc, 1) };
    return { anchor: caret, head: caret };
  }
  const forward = range.head > range.anchor;
  return {
    anchor: { pos: range.anchor, assoc: forward ? 1 : -1 },
    head: { pos: range.head, assoc: forward ? -1 : 1 },
  };
}

/** The ends of the selection the view has now. */
function currentEnds(view: EditorView): { anchor: Caret; head: Caret; goal?: number | undefined } {
  const known = sweeps.get(view);
  const selection = view.state.selection;
  if (known && selection.eq(known.selection)) return known;
  return { ...endsOf(selection.main), goal: selection.main.goalColumn };
}

const leftOf = (view: EditorView, caret: Caret): number | undefined =>
  coordsOf(view, caret.pos, caret.assoc)?.left;

// --- What lies between two places on a row -------------------------------------------

const isBreak = (text: string, index: number): boolean =>
  index <= 0 ||
  index >= text.length ||
  findClusterBreak(text, findClusterBreak(text, index, false), true) === index;

/**
 * How far an edge of a character may lie outside the two places and the
 * character still be between them. The engines do not measure alike: WebKit
 * rounds the box of a letter in a joined word outward to whole pixels, so
 * where a word of the other direction begins, the edge of the last letter and
 * the place beside it can be most of a pixel apart.
 */
const NEAR = 1;

/**
 * The pieces of a row that are drawn between two horizontal places. A
 * character is taken when both its edges are between them.
 */
function between(view: EditorView, row: Row, x0: number, x1: number): Piece[] {
  if (row.to <= row.from) return [];
  const line = view.state.doc.lineAt(row.from);
  const low = Math.min(x0, x1) - NEAR;
  const high = Math.max(x0, x1) + NEAR;
  const out: Piece[] = [];
  for (const span of view.bidiSpans(line)) {
    const first = Math.max(row.from, line.from + span.from);
    const last = Math.min(row.to, line.from + span.to);
    if (first >= last) continue;
    const ltr = span.dir === Direction.LTR;
    const x = (pos: number): number =>
      coordsOf(view, pos, pos === first ? 1 : -1)?.left ??
      (ltr === pos > first ? Infinity : -Infinity);
    // Along the span the edges only move one way: to the right in a
    // left-to-right span, to the left in a right-to-left one.
    const pastStart = (pos: number): boolean => (ltr ? x(pos) >= low : x(pos) <= high);
    const beforeEnd = (pos: number): boolean => (ltr ? x(pos) <= high : x(pos) >= low);
    let lo = first;
    let hi = last + 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (pastStart(mid)) hi = mid;
      else lo = mid + 1;
    }
    let from = lo;
    if (from > last) continue;
    lo = first - 1;
    hi = last;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (beforeEnd(mid)) lo = mid;
      else hi = mid - 1;
    }
    let to = lo;
    // Never a part of a letter with its marks.
    while (from < to && !isBreak(line.text, from - line.from)) from++;
    while (to > from && !isBreak(line.text, to - line.from)) to--;
    if (to > from) out.push({ from, to });
  }
  return out;
}

function merge(pieces: Piece[]): Piece[] {
  const sorted = pieces.filter((p) => p.to > p.from).sort((a, b) => a.from - b.from);
  const out: Piece[] = [];
  for (const piece of sorted) {
    const last = out[out.length - 1];
    if (last && piece.from <= last.to) last.to = Math.max(last.to, piece.to);
    else out.push({ from: piece.from, to: piece.to });
  }
  return out;
}

/**
 * The pieces of the text between two places on screen.
 *
 * On one row: what is drawn between them. Over several rows: the first row
 * from its place to the row's end, the rows between, and the last row from
 * its start to its place. "End" and "start" are those of each row's own
 * direction: the end of an Arabic row is on the left.
 */
function piecesBetween(view: EditorView, a: Caret, b: Caret): Piece[] {
  const stretch = [{ from: Math.min(a.pos, b.pos), to: Math.max(a.pos, b.pos) }];
  const rowA = rowAt(view, a.pos, a.assoc);
  const rowB = rowAt(view, b.pos, b.assoc);
  const xA = leftOf(view, a);
  const xB = leftOf(view, b);
  if (rowA.from === rowB.from) {
    // A row that is not drawn (far off screen): the stretch of the text.
    if (xA === undefined || xB === undefined) return merge(stretch);
    return merge(between(view, rowA, xA, xB));
  }
  const [first, firstRow, firstX, last, lastRow, lastX] =
    rowA.from < rowB.from ? [a, rowA, xA, b, rowB, xB] : [b, rowB, xB, a, rowA, xA];
  const pieces: Piece[] = [];
  if (firstX === undefined) pieces.push({ from: first.pos, to: firstRow.to });
  else pieces.push(...between(view, firstRow, firstX, firstRow.rtl ? -Infinity : Infinity));
  // What is between the two rows, line breaks included.
  pieces.push({ from: firstRow.to, to: lastRow.from });
  if (lastX === undefined) pieces.push({ from: lastRow.from, to: last.pos });
  else pieces.push(...between(view, lastRow, lastRow.rtl ? Infinity : -Infinity, lastX));
  return merge(pieces);
}

/** The selection between two places on screen; the caret is drawn at `head`. */
function sweep(view: EditorView, anchor: Caret, head: Caret, goal?: number): EditorSelection {
  let selection: EditorSelection;
  const pieces =
    anchor.pos === head.pos && anchor.assoc === head.assoc ? [] : piecesBetween(view, anchor, head);
  if (pieces.length === 0) {
    selection = EditorSelection.create([EditorSelection.cursor(head.pos, head.assoc)]);
  } else {
    // The caret can stand where two pieces meet in the text: at the far side
    // of a word of the other direction, which is its first letter. The two
    // stay two ranges there, so that one of them ends at the caret.
    const around = pieces.findIndex((p) => p.from < head.pos && head.pos < p.to);
    if (around !== -1) {
      const whole = pieces[around] as Piece;
      pieces.splice(
        around,
        1,
        { from: whole.from, to: head.pos },
        { from: head.pos, to: whole.to },
      );
    }
    // The piece the caret stands at the end of, on the caret's side, is the main one.
    let main = pieces.findIndex((p) => (head.assoc > 0 ? p.from : p.to) === head.pos);
    if (main === -1) main = pieces.findIndex((p) => p.from === head.pos || p.to === head.pos);
    if (main === -1) {
      let best = Infinity;
      pieces.forEach((p, i) => {
        const distance = Math.min(Math.abs(p.from - head.pos), Math.abs(p.to - head.pos));
        if (distance < best) {
          best = distance;
          main = i;
        }
      });
    }
    // The caret keeps the side it has: at the far edge of a word of the other
    // direction it belongs to the character outside the selection.
    const ranges = pieces.map((p, i) => {
      if (i !== main) return EditorSelection.range(p.from, p.to);
      const atStart = Math.abs(p.from - head.pos) <= Math.abs(p.to - head.pos);
      const [from, to] = atStart ? [p.to, p.from] : [p.from, p.to];
      return EditorSelection.range(
        from,
        to,
        undefined,
        undefined,
        to === head.pos ? head.assoc : undefined,
      );
    });
    selection = EditorSelection.create(ranges, main);
  }
  sweeps.set(view, { anchor, head, selection, layout: layoutOf(view), goal });
  return selection;
}

// --- The mouse ---------------------------------------------------------------------

/**
 * The place under the mouse. Beside the text of a line, in the room on
 * either side of it, it is the end of the line on that side of the screen:
 * the editor itself goes by the direction of the whole view there, and took
 * the START of a left-aligned Arabic line for a point on its left.
 */
function caretAt(view: EditorView, event: MouseEvent): Caret {
  const found = view.posAndSideAtCoords({ x: event.clientX, y: event.clientY }, false);
  const caret: Caret = { pos: found.pos, assoc: side(found.assoc, 1) };
  const block = view.lineBlockAt(found.pos);
  const y = event.clientY - view.documentTop;
  if (y < block.top || y > block.bottom) return caret;
  const row = rowAt(view, caret.pos, caret.assoc);
  const text = extentOf(view, row);
  if (!text) return caret;
  const onLeft = event.clientX < text.left - 0.5;
  if (!onLeft && event.clientX <= text.right + 0.5) return caret;
  return edgePlace(view, row, row.rtl ? onLeft : !onLeft);
}

const mouse = EditorView.mouseSelectionStyle.of((view, event) => {
  if (event.button !== 0) return null;
  if (event.detail === 1) {
    let anchor: Caret | undefined;
    return {
      get(current, extend) {
        const head = caretAt(view, current);
        // The first call is for the press itself. With Shift the selection
        // that is there is carried on from its other end.
        anchor ??= extend ? currentEnds(view).anchor : head;
        return sweep(view, anchor, head);
      },
      update(update) {
        if (update.docChanged && anchor) {
          anchor = { pos: update.changes.mapPos(anchor.pos), assoc: anchor.assoc };
        }
      },
    };
  }
  if (event.detail >= 3) {
    // The line, from its first character to its last, without the line
    // break: the highlight does not run on to the next line.
    const lineAt = (e: MouseEvent) =>
      view.state.doc.lineAt(view.posAtCoords({ x: e.clientX, y: e.clientY }, false));
    const start = lineAt(event);
    let from = start.from;
    let to = start.to;
    return {
      get(current) {
        const line = lineAt(current);
        const a = Math.min(from, line.from);
        const b = Math.max(to, line.to);
        return EditorSelection.create([
          line.from < from ? EditorSelection.range(b, a) : EditorSelection.range(a, b),
        ]);
      },
      update(update) {
        if (!update.docChanged) return;
        from = update.changes.mapPos(from);
        to = update.changes.mapPos(to, 1);
      },
    };
  }
  // A double click: words, the editor's own way.
  return null;
});

// --- Shift and the movement keys ---------------------------------------------------

type Move = (view: EditorView, from: SelectionRange) => SelectionRange;

/** Moves the far end of the selection as the caret would move, and selects up to it. */
function extend(move: Move) {
  return (view: EditorView): boolean => {
    const ends = currentEnds(view);
    // Up and Down keep to the place across the line they started from.
    const from = EditorSelection.cursor(ends.head.pos, ends.head.assoc, undefined, ends.goal);
    const moved = move(view, from);
    const head: Caret = {
      pos: moved.head,
      assoc: side(moved.assoc, moved.head > from.head ? -1 : 1),
    };
    const selection = sweep(view, ends.anchor, head, moved.goalColumn);
    if (selection.eq(view.state.selection, true)) return true;
    view.dispatch({
      selection,
      scrollIntoView: true,
      userEvent: 'select',
      annotations: [swept.of(true), placed.of(true)],
    });
    return true;
  };
}

const vertical =
  (forward: boolean, page: boolean): Move =>
  (view, from) =>
    view.moveVertically(
      from,
      forward,
      page
        ? Math.max(view.defaultLineHeight, view.scrollDOM.clientHeight - 2 * view.defaultLineHeight)
        : undefined,
    );

const byWord =
  (left: boolean): Move =>
  (view, from) =>
    view.moveByGroup(from, (view.textDirectionAt(from.head) === Direction.LTR) !== left);

const keys: KeyBinding[] = [
  { key: 'Shift-ArrowLeft', run: extend((view, from) => stepOnScreen(view, from, true)) },
  { key: 'Shift-ArrowRight', run: extend((view, from) => stepOnScreen(view, from, false)) },
  { key: 'Shift-ArrowUp', run: extend(vertical(false, false)) },
  { key: 'Shift-ArrowDown', run: extend(vertical(true, false)) },
  { key: 'Shift-PageUp', run: extend(vertical(false, true)) },
  { key: 'Shift-PageDown', run: extend(vertical(true, true)) },
  { key: 'Shift-Home', run: extend((view, from) => lineEdgeHead(view, from, false)) },
  { key: 'Shift-End', run: extend((view, from) => lineEdgeHead(view, from, true)) },
  { key: 'Mod-Shift-ArrowLeft', run: extend(byWord(true)) },
  { key: 'Mod-Shift-ArrowRight', run: extend(byWord(false)) },
  { key: 'Mod-Shift-Home', run: extend(() => EditorSelection.cursor(0, 1)) },
  {
    key: 'Mod-Shift-End',
    run: extend((view) => EditorSelection.cursor(view.state.doc.length, -1)),
  },
];

// --- One selection, however many pieces ----------------------------------------------

/**
 * The edit that removes every piece of the selection and writes `text` once,
 * in the piece the caret stands at.
 */
function replacePieces(state: EditorState, text: string, userEvent?: string): TransactionSpec {
  const selection = state.selection;
  const main = selection.main;
  const insert = state.toText(text);
  let before = 0;
  for (const range of selection.ranges) {
    if (range !== main && range.to <= main.from) before += range.to - range.from;
  }
  return {
    changes: selection.ranges.map((range) =>
      range === main
        ? { from: range.from, to: range.to, insert }
        : { from: range.from, to: range.to },
    ),
    selection: EditorSelection.cursor(main.from - before + insert.length, -1),
    scrollIntoView: true,
    annotations: swept.of(true),
    ...(userEvent ? { userEvent } : {}),
  };
}

/**
 * Typing or Enter over a selection of several pieces: the editor would write
 * the text once per piece. All the pieces are removed and the text is written
 * once, in the piece the caret stands at.
 */
function writeOnce(tr: Transaction): TransactionSpec | undefined {
  const selection = tr.startState.selection;
  const inserted: string[] = [];
  let matches = true;
  let index = 0;
  // One by one: two pieces that touch are still two edits.
  tr.changes.iterChanges((fromA, toA, _fromB, _toB, text) => {
    const range = selection.ranges[index++];
    if (!range || range.from !== fromA || range.to !== toA) matches = false;
    inserted.push(text.toString());
  }, true);
  if (!matches || index !== selection.ranges.length) return undefined;
  if (inserted.every((text) => text.length === 0)) return undefined;
  // The same text in every piece is that text, once. Different texts are the
  // lines of one text dealt out, one to each piece: put together again. (A
  // paste never comes this way: see `pasteOnce`.)
  const same = inserted.every((text) => text === inserted[0]);
  const text = same ? (inserted[0] as string) : inserted.join(tr.startState.lineBreak);
  return replacePieces(tr.startState, text, tr.annotation(Transaction.userEvent));
}

/**
 * A paste over a selection of several pieces is written here, once.
 *
 * Left to the editor, a paste of as many lines as there are pieces is dealt
 * out, one line to each piece, and the edit that reaches `writeOnce` no
 * longer says what was pasted: "-" pasted over two pieces and "-
-" pasted
 * over them are the same edit, and a line break alone is an edit that writes
 * nothing. So the text is taken from the paste itself.
 */
const pasteOnce = EditorView.domEventHandlers({
  paste(event, view) {
    const { state } = view;
    const data = event.clipboardData;
    if (state.selection.ranges.length <= 1 || state.readOnly || !data) return false;
    let text = data.getData('text/plain') || data.getData('text/uri-list');
    for (const filter of state.facet(EditorView.clipboardInputFilter)) text = filter(text, state);
    event.preventDefault();
    view.dispatch(replacePieces(state, text, 'input.paste'));
    return true;
  },
});

const oneSelection = EditorState.transactionFilter.of((tr) => {
  if (tr.docChanged && tr.startState.selection.ranges.length > 1 && !tr.annotation(swept)) {
    const once = writeOnce(tr);
    if (once) return [once];
  }
  const selection = tr.newSelection;
  if (selection.ranges.length <= 1) return tr;
  // A transaction that touches neither the text nor the selection (a setting,
  // a note of the editor to itself) leaves the pieces as they are.
  if (!tr.docChanged && !tr.selection) return tr;
  // Several ranges are one selection only when a sweep made them: by the
  // mouse (the editor sends that itself) or by the keys above.
  if (!tr.docChanged && (tr.annotation(swept) || tr.isUserEvent('select.pointer'))) return tr;
  const main = selection.main;
  return [tr, { selection: EditorSelection.cursor(main.head, main.assoc), sequential: true }];
});

/** A selection of several pieces cannot be dragged: only one piece would move. */
const noDragOfPieces = EditorView.domEventHandlers({
  dragstart(event, view) {
    if (view.state.selection.ranges.length <= 1) return false;
    event.preventDefault();
    return true;
  },
});

/** Selection by the mouse and by Shift with the movement keys. Must come before the caret's keys. */
export const sweepSelection: Extension = [
  EditorState.allowMultipleSelections.of(true),
  EditorView.clickAddsSelectionRange.of(() => false),
  mouse,
  Prec.high(keymap.of(keys)),
  oneSelection,
  pasteOnce,
  noDragOfPieces,
  selectionLayer(sweptEnds),
];

/** Every piece of the selection, in the order of the text, and the text they hold. */
export function selectedPieces(state: EditorState): { from: number; to: number }[] {
  return state.selection.ranges.filter((r) => !r.empty).map((r) => ({ from: r.from, to: r.to }));
}
