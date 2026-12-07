// Draws the selection (decision D-053).
//
// The editor's own drawing of a selection takes one direction for the whole
// view. With lines of both directions in one file it went wrong where a
// selection runs past the end of a line: the room beside the text was
// highlighted on the wrong side, a stripe ran across the window between two
// rows, and a Latin word at the start of an Arabic line was drawn with no
// width at all (a double click on it selected it and showed nothing).
//
// Here every row is drawn by its own direction:
//   - the selected text of each stretch that runs one way, from edge to edge;
//   - when the selection goes on past the end of the row, the room from the
//     end of the text to the end side of the row (the left, in an Arabic
//     line); when it comes from before the row, the room on its start side;
//   - rows are as tall as the line, so that the rows of a selection touch.
// What is next to each other on a row is joined into one piece, so a
// selection that is whole on screen is drawn whole.

import { RangeSet, type Extension } from '@codemirror/state';
import {
  Decoration,
  Direction,
  EditorView,
  GutterMarker,
  RectangleMarker,
  ViewPlugin,
  gutterLineClass,
  layer,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';
import { coordsOf, extentOf, rowAt, rowsOfLine, type Row } from './rows.ts';

interface Box {
  readonly row: Row;
  left: number;
  right: number;
}

/** The pieces of one row that a range of the selection covers. */
function boxesOnRow(
  view: EditorView,
  row: Row,
  from: number,
  to: number,
  isLastRow: boolean,
  joined: { before: boolean; after: boolean },
  edges: { left: number; right: number },
  out: Box[],
): void {
  if (to < row.from || from > row.to) return;
  const a = Math.max(from, row.from);
  const b = Math.min(to, row.to);
  // The selection goes on past this row, or comes from before it: by this
  // range itself, or by another piece that starts or ends at the very place
  // where a wrapped line turns to its next row.
  const comesFromBefore = from < row.from || (from === row.from && joined.before);
  const goesOn = to > row.to || (to === row.to && joined.after);
  if (a === b) {
    // Only a position: something is drawn when the selection holds this
    // whole row (an empty line), or the line break at its end.
    const holdsBreak = goesOn && isLastRow && a === row.to;
    const holdsRow = comesFromBefore && goesOn;
    if (!holdsBreak && !holdsRow) return;
  }
  const line = view.state.doc.lineAt(row.from);
  for (const span of view.bidiSpans(line)) {
    const first = Math.max(a, line.from + span.from);
    const last = Math.min(b, line.from + span.to);
    if (first >= last) continue;
    const start = coordsOf(view, first, 1);
    const end = coordsOf(view, last, -1);
    if (!start || !end) continue;
    out.push({ row, left: Math.min(start.left, end.left), right: Math.max(start.left, end.left) });
  }
  const text = extentOf(view, row);
  if (!text) return;
  // The room beside the text: on the start side when the selection comes
  // from before this row, on the end side when it goes on after it.
  const startIsRight = row.rtl;
  if (comesFromBefore && a === row.from) {
    out.push(
      startIsRight
        ? { row, left: text.right, right: edges.right }
        : { row, left: edges.left, right: text.left },
    );
  }
  if (goesOn && b === row.to) {
    out.push(
      startIsRight
        ? { row, left: edges.left, right: text.left }
        : { row, left: text.right, right: edges.right },
    );
  }
}

/** Where a layer's own coordinates start (as the editor's own layers do it). */
function base(view: EditorView): { left: number; top: number } {
  const rect = view.scrollDOM.getBoundingClientRect();
  const left =
    view.textDirection === Direction.LTR
      ? rect.left
      : rect.right - view.scrollDOM.clientWidth * view.scaleX;
  return {
    left: left - view.scrollDOM.scrollLeft * view.scaleX,
    top: rect.top - view.scrollDOM.scrollTop * view.scaleY,
  };
}

/** The two ends of a selection that was made between two places on screen. */
export interface SweptEnds {
  readonly anchor: { readonly pos: number; readonly assoc: -1 | 1 };
  readonly head: { readonly pos: number; readonly assoc: -1 | 1 };
}

/**
 * The shape of a selection between two places on screen: on one row what is
 * between them; over several rows the first from its place to the row's end,
 * the rows between, and the last from its start to its place. Drawn from the
 * two places themselves, so it is one joined shape whatever pieces of the
 * text it holds. Undefined when an end is not drawn (scrolled far away).
 */
function sweptBoxes(
  view: EditorView,
  ends: SweptEnds,
  edges: { left: number; right: number },
): Box[] | undefined {
  const { from: seen, to: seenTo } = view.viewport;
  const places = [ends.anchor, ends.head];
  if (places.some((place) => place.pos < seen || place.pos > seenTo)) return undefined;
  const xA = coordsOf(view, ends.anchor.pos, ends.anchor.assoc)?.left;
  const xB = coordsOf(view, ends.head.pos, ends.head.assoc)?.left;
  if (xA === undefined || xB === undefined) return undefined;
  const rowA = rowAt(view, ends.anchor.pos, ends.anchor.assoc);
  const rowB = rowAt(view, ends.head.pos, ends.head.assoc);
  if (rowA.from === rowB.from) {
    return [{ row: rowA, left: Math.min(xA, xB), right: Math.max(xA, xB) }];
  }
  const [first, firstX, last, lastX] =
    rowA.from < rowB.from ? [rowA, xA, rowB, xB] : [rowB, xB, rowA, xA];
  const boxes: Box[] = [
    first.rtl
      ? { row: first, left: edges.left, right: firstX }
      : { row: first, left: firstX, right: edges.right },
  ];
  const doc = view.state.doc;
  for (let pos = first.from; pos <= last.from;) {
    const line = doc.lineAt(pos);
    for (const row of rowsOfLine(view, line)) {
      if (row.from > first.from && row.from < last.from) {
        boxes.push({ row, left: edges.left, right: edges.right });
      }
    }
    pos = line.to + 1;
  }
  boxes.push(
    last.rtl
      ? { row: last, left: lastX, right: edges.right }
      : { row: last, left: edges.left, right: lastX },
  );
  return boxes;
}

function markers(view: EditorView, swept: SweptEnds | undefined): RectangleMarker[] {
  const ranges = view.state.selection.ranges.filter((range) => !range.empty);
  if (ranges.length === 0) return [];
  const content = view.contentDOM.getBoundingClientRect();
  const edges = { left: content.left, right: content.right };
  const doc = view.state.doc;
  const boxes: Box[] = (swept && sweptBoxes(view, swept, edges)) ?? [];
  const drawn = boxes.length > 0;
  for (const visible of drawn ? [] : view.visibleRanges) {
    const touching = ranges.filter((r) => r.to >= visible.from && r.from <= visible.to);
    if (touching.length === 0) continue;
    const first = Math.max(visible.from, Math.min(...touching.map((r) => r.from)));
    const last = Math.min(visible.to, Math.max(...touching.map((r) => r.to)));
    for (let pos = first; pos <= last;) {
      const line = doc.lineAt(pos);
      const here = touching.filter((r) => r.to >= line.from && r.from <= line.to);
      if (here.length > 0) {
        const rows = rowsOfLine(view, line);
        rows.forEach((row, index) => {
          const last = index === rows.length - 1;
          // Where a wrapped line turns, two pieces of one selection can meet.
          const joined = {
            before: index > 0 && here.some((r) => r.to === row.from),
            after: !last && here.some((r) => r.from === row.to),
          };
          for (const range of here) {
            boxesOnRow(view, row, range.from, range.to, last, joined, edges, boxes);
          }
        });
      }
      pos = line.to + 1;
    }
  }

  // What touches on a row is one piece.
  boxes.sort((x, y) => x.row.from - y.row.from || x.left - y.left);
  const joined: Box[] = [];
  for (const box of boxes) {
    const before = joined[joined.length - 1];
    if (before && before.row.from === box.row.from && box.left <= before.right + 1) {
      before.right = Math.max(before.right, box.right);
    } else {
      joined.push({ ...box });
    }
  }
  const origin = base(view);
  return joined
    .filter((box) => box.right - box.left > 0.5)
    .map(
      (box) =>
        new RectangleMarker(
          'cm-selectionBackground rasf-selection',
          box.left - origin.left,
          box.row.top - origin.top,
          box.right - box.left,
          box.row.bottom - box.row.top,
        ),
    );
}

// --- The line the caret is on --------------------------------------------------

const activeLine = Decoration.line({ class: 'cm-activeLine' });

class ActiveGutterMarker extends GutterMarker {
  override elementClass = 'cm-activeLineGutter';
}
const activeGutter = new ActiveGutterMarker();

/**
 * Marks the line the caret is on, and its number. The editor's own marking
 * takes every range of the selection, so a selection of several pieces lit
 * several lines; there is one caret, and one line is its line.
 */
const caretLine = ViewPlugin.fromClass(
  class {
    line: DecorationSet;

    constructor(view: EditorView) {
      this.line = this.build(view);
    }

    update(update: ViewUpdate): void {
      if (update.docChanged || update.selectionSet) this.line = this.build(update.view);
    }

    build(view: EditorView): DecorationSet {
      const at = view.state.doc.lineAt(view.state.selection.main.head).from;
      return Decoration.set([activeLine.range(at)]);
    }
  },
  { decorations: (plugin) => plugin.line },
);

const caretLineGutter = gutterLineClass.compute(['selection'], (state) => {
  const at = state.doc.lineAt(state.selection.main.head).from;
  return RangeSet.of([activeGutter.range(at)]);
});

/** The line of the caret and its number, marked once. In place of the editor's own two. */
export const caretLineMarks: Extension = [caretLine, caretLineGutter];

/**
 * The layer that shows the selection, in place of the editor's own.
 * `swept` gives the two ends of the selection when it was made between two
 * places on screen and is still the one that was made.
 */
export const selectionLayer = (swept: (view: EditorView) => SweptEnds | undefined): Extension => [
  layer({
    above: false,
    class: 'rasf-selectionLayer',
    markers: (view) => markers(view, swept(view)),
    update: (update) =>
      update.docChanged ||
      update.selectionSet ||
      update.viewportChanged ||
      update.geometryChanged ||
      update.focusChanged,
  }),
  // The editor's own drawing of the selection is not shown; its caret is.
  EditorView.theme({ '.cm-selectionLayer': { display: 'none' } }),
];
