// The rows a line is drawn in: one, or several when the line is wrapped.
// Shared by the selection (selection.ts) and by its drawing
// (selection-layer.ts), so that the two agree on what a row is.

import type { Line } from '@codemirror/state';
import { Direction, type EditorView, type Rect } from '@codemirror/view';

/**
 * Where a place is drawn: the edge of the character before it (-1) or after
 * it (1).
 *
 * Inside a word the two are the same place, and Chromium and Firefox say so
 * to a hundredth of a pixel. WebKit measures a letter of a joined word as a
 * box rounded outward to whole pixels, so the boxes of two neighbours overlap
 * and the one place comes out a pixel apart, depending on the side it is
 * asked from. A selection is what lies between two places on screen
 * (D-053), and that pixel was enough to leave a letter out of it, or to draw
 * its edge beside the caret.
 *
 * Here one place has one answer on every engine: asked from after, it gives
 * the answer from before when the two are within a pixel on the same row.
 * Where two directions meet the two sides are far apart, and each keeps its
 * own answer.
 */
export function coordsOf(view: EditorView, pos: number, assoc: -1 | 1): Rect | null {
  const own = view.coordsAtPos(pos, assoc);
  if (!own || assoc < 0) return own;
  const before = view.coordsAtPos(pos, -1);
  if (!before) return own;
  if (Math.abs(before.left - own.left) > 1.01 || Math.abs(before.top - own.top) >= 1) return own;
  return before;
}

/** One row on screen. */
export interface Row {
  /** The stretch of the text drawn on this row. Rows follow each other in the order of the text. */
  readonly from: number;
  readonly to: number;
  /** The top and the bottom of the row on screen: rows of one line touch, with no gap. */
  readonly top: number;
  readonly bottom: number;
  /** True if the line of this row reads right to left. */
  readonly rtl: boolean;
}

/** The rows of a line that is drawn now. */
export function rowsOfLine(view: EditorView, line: Line): Row[] {
  const rtl = view.textDirectionAt(line.from) === Direction.RTL;
  const block = view.lineBlockAt(line.from);
  const top = block.top + view.documentTop;
  const bottom = block.bottom + view.documentTop;
  const whole = [{ from: line.from, to: line.to, top, bottom, rtl }];
  if (!view.lineWrapping || line.length === 0) return whole;
  if (block.height < view.defaultLineHeight * 1.6) return whole;

  // Rows are stretches of the line in the order it is written. For each one,
  // look for the last position that is still drawn on it.
  const found: { from: number; to: number; top: number; bottom: number }[] = [];
  for (let from = line.from; found.length < 10_000;) {
    const here = coordsOf(view, from, 1);
    if (!here) return whole;
    const middle = (here.top + here.bottom) / 2;
    let lo = from;
    let hi = line.to;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      const rect = coordsOf(view, mid, -1);
      if (rect && rect.top <= middle && rect.bottom >= middle) lo = mid;
      else hi = mid - 1;
    }
    const to = Math.max(lo, Math.min(line.to, from + 1));
    found.push({ from, to, top: here.top, bottom: here.bottom });
    if (to >= line.to) break;
    from = to;
  }
  // Each row reaches half way to its neighbours; the first and the last
  // reach the edges of the line.
  return found.map((row, index) => {
    const before = found[index - 1];
    const after = found[index + 1];
    return {
      from: row.from,
      to: row.to,
      top: before ? (before.bottom + row.top) / 2 : top,
      bottom: after ? (row.bottom + after.top) / 2 : bottom,
      rtl,
    };
  });
}

/**
 * The row a place is on. Where one row ends and the next begins the position
 * is the same; `assoc` says which of the two characters the place belongs to.
 */
export function rowAt(view: EditorView, pos: number, assoc: -1 | 1): Row {
  const rows = rowsOfLine(view, view.state.doc.lineAt(pos));
  const index = rows.findIndex((row) => pos >= row.from && pos <= row.to);
  const row = rows[index === -1 ? 0 : index] as Row;
  const next = rows[index + 1];
  return assoc > 0 && pos === row.to && next ? next : row;
}

/**
 * The left and the right end of what is drawn of a row: of all of it, or of
 * the part from `from` to `to`. Undefined when the row is not drawn.
 */
export function extentOf(
  view: EditorView,
  row: Row,
  from = row.from,
  to = row.to,
): { left: number; right: number } | undefined {
  if (to <= from) {
    const x = (coordsOf(view, from, 1) ?? coordsOf(view, from, -1))?.left;
    return x === undefined ? undefined : { left: x, right: x };
  }
  const line = view.state.doc.lineAt(row.from);
  let left = Infinity;
  let right = -Infinity;
  for (const span of view.bidiSpans(line)) {
    const first = Math.max(from, line.from + span.from);
    const last = Math.min(to, line.from + span.to);
    if (first >= last) continue;
    for (const rect of [coordsOf(view, first, 1), coordsOf(view, last, -1)]) {
      if (!rect) continue;
      left = Math.min(left, rect.left);
      right = Math.max(right, rect.left);
    }
  }
  return left <= right ? { left, right } : undefined;
}

/**
 * The place at the start or at the end of a row, as the row reads: for a
 * line read from the right its start is on the right and its end on the
 * left, whatever the line starts or ends with. At the two ends of a line the
 * place belongs to the line itself and not to its first or last character,
 * so it is drawn at the very end of the line on screen even when the line
 * ends with a word of the other direction ("نظام 11 Windows").
 */
export function edgePlace(
  view: EditorView,
  row: Row,
  end: boolean,
): { pos: number; assoc: -1 | 1 } {
  const line = view.state.doc.lineAt(row.from);
  if (end) return { pos: row.to, assoc: row.to === line.to ? 1 : -1 };
  return { pos: row.from, assoc: row.from === line.from ? -1 : 1 };
}
