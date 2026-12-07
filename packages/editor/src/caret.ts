// The caret in mixed-direction text (decision D-034).
//
// 1. Where the caret stands. Where a piece of content meets the structure
//    around it and the two run in different directions, one place on screen
//    belongs to two positions in the text: just left of an Arabic JSON value
//    is both "after the opening quote" and "after the last letter". The caret
//    is always drawn where the next typed character will appear, which for
//    content between quotes or tags is inside the content. Arrow keys still
//    move one step on screen each time; they pick the position inside.
// 2. A small flag on the caret points the way the text will grow.
// 3. Home and End go to the start and the end of the line on screen.
// 4. Ctrl + Right Shift and Ctrl + Left Shift switch the direction mode, as
//    in Windows.
//
// Selections are the work of selection.ts: what lies between two places on
// screen, which Shift with these same movements extends.

import {
  Annotation,
  EditorSelection,
  Facet,
  Prec,
  Transaction,
  type Extension,
  type SelectionRange,
} from '@codemirror/state';
import { Direction, EditorView, ViewPlugin, keymap, type ViewUpdate } from '@codemirror/view';
import { isRtlCodeUnit, type DirectionMode } from '@rasf/core';
import { deleteCharBackward, deleteCharForward } from '@codemirror/commands';
import { directionMode, lineSide, regionMarks } from './direction.ts';
import { coordsOf, edgePlace, rowAt, rowsOfLine, type Row } from './rows.ts';
import { typedLanguage } from './typing.ts';
import { invisiblesShown, isDirectionCharacterAt } from './invisible.ts';

/** Whether the direction flag is drawn on the caret (a setting; default yes). */
export const caretFlagShown = Facet.define<boolean, boolean>({
  combine: (values) => values[0] ?? true,
});

/**
 * True if the line at `pos` runs right to left. In Left and Right mode every
 * line runs one way; asking the mode keeps the answer right in the moment
 * after a switch, before the screen has been measured again.
 */
function lineIsRtl(view: EditorView, pos: number): boolean {
  if (!view.state.facet(EditorView.perLineTextDirection)) {
    return view.state.facet(directionMode) === 'right';
  }
  return view.textDirectionAt(pos) === Direction.RTL;
}

/**
 * True if the text just outside a piece of content, at its start (`atStart`)
 * or at its end, is drawn in another direction than the content. Only then
 * is that end a place where two directions meet. In a mirrored line (Right
 * mode) a Latin value between Latin names runs on with them, and its ends
 * are ordinary positions.
 */
function meetsOtherDirection(
  view: EditorView,
  from: number,
  to: number,
  direction: 'ltr' | 'rtl',
  atStart: boolean,
): boolean {
  const pos = atStart ? from : to;
  // Content that runs with its line is never such a place.
  if ((direction === 'rtl') === lineIsRtl(view, pos)) return false;
  const line = view.state.doc.lineAt(pos);
  const index = (atStart ? from - 1 : to) - line.from;
  if (index < 0 || index >= line.length) return true;
  for (const span of view.bidiSpans(line)) {
    if (span.from <= index && index < span.to) {
      return (span.dir === Direction.RTL) !== (direction === 'rtl');
    }
  }
  return true;
}

/** Marks a selection that this file has already put in its place. */
export const placed = Annotation.define<boolean>();

interface Edge {
  /** Start and end of the piece of content. */
  readonly from: number;
  readonly to: number;
  readonly direction: 'ltr' | 'rtl';
  /**
   * The content is what an element holds, inside the element's unit: what
   * surrounds it runs left to right whatever the line does.
   */
  readonly nested: boolean;
}

interface RegionSpec {
  region?: string;
  direction?: 'ltr' | 'rtl';
  nested?: boolean;
}

/**
 * The piece of content that starts or ends exactly at `pos` and runs against
 * the direction of its line, if there is one. Inside it and outside it the
 * same position is drawn in two different places.
 */
function edgeAt(view: EditorView, pos: number): Edge | undefined {
  let found: Edge | undefined;
  let count = 0;
  for (const marks of view.state.facet(regionMarks)) {
    marks(view).between(pos, pos, (from, to, value) => {
      const spec = value.spec as RegionSpec;
      if (spec.region !== 'content' || (from !== pos && to !== pos) || from === to) return;
      // What an element holds always meets its tags, which run the other way.
      if (
        !spec.nested &&
        !meetsOtherDirection(view, from, to, spec.direction ?? 'ltr', from === pos)
      ) {
        return;
      }
      count++;
      found = { from, to, direction: spec.direction ?? 'ltr', nested: spec.nested === true };
    });
  }
  // Two pieces meeting at one position: no side is the inside of both.
  return count === 1 ? found : undefined;
}

/**
 * Puts a caret on the inside of the content it touches.
 *
 * `onScreen` says the caret came from a movement on screen (an arrow, a
 * click): if it was drawn on the outside, the same place on screen is the
 * other end of the content, and the caret goes there. Otherwise the position
 * in the text is kept and only the side changes.
 */
function inside(view: EditorView, range: SelectionRange, onScreen: boolean): SelectionRange {
  if (!range.empty) return range;
  const edge = edgeAt(view, range.head);
  if (!edge) return range;
  const atStart = range.head === edge.from;
  const innerSide = atStart ? 1 : -1;
  if (range.assoc === innerSide) return range;
  if (onScreen && range.assoc !== 0) {
    const twin = sameSpotInside(view, edge, atStart);
    if (twin) return twin;
  }
  return EditorSelection.cursor(range.head, innerSide);
}

/**
 * The caret is drawn just outside a piece of content: before its start (in
 * the text) or after its end. The same place on screen, seen from inside, is
 * the edge of the content on that side of the screen, which is the edge of
 * whichever run of the content is drawn there: for Arabic that ends in a
 * Latin word it is the start of the Latin word, not the last character.
 */
function sameSpotInside(view: EditorView, edge: Edge, beforeStart: boolean): SelectionRange | null {
  const line = view.state.doc.lineAt(edge.from);
  if (edge.to > line.to) return null;
  const lineDirection = view.textDirectionAt(line.from);
  // What surrounds the content: its line, or for what an element holds, the
  // element's unit, which runs left to right.
  const direction = edge.nested ? Direction.LTR : lineDirection;
  // The runs of the content in the order they are drawn, from the start side
  // of what surrounds it.
  const runs = view
    .bidiSpans(line)
    .filter((run) => run.from + line.from >= edge.from && run.to + line.from <= edge.to);
  if (direction !== lineDirection) runs.reverse();
  const run = beforeStart ? runs[0] : runs[runs.length - 1];
  if (!run) return null;
  // The edge of that run on the side of the screen we want: for a run in the
  // line's own direction its end is on the line's end side.
  const atRunEnd = (run.dir === direction) === !beforeStart;
  const pos = line.from + (atRunEnd ? run.to : run.from);
  const assoc = pos === line.from + run.from ? 1 : -1;
  return EditorSelection.cursor(pos, assoc, run.level);
}

/** The piece of content that holds `pos` strictly inside it and runs against its line. */
function contentAround(view: EditorView, pos: number): Edge | undefined {
  let found: Edge | undefined;
  for (const marks of view.state.facet(regionMarks)) {
    marks(view).between(pos, pos, (from, to, value) => {
      const spec = value.spec as RegionSpec;
      if (spec.region !== 'content' || from >= pos || to <= pos) return;
      const direction = spec.direction ?? 'ltr';
      if (
        !spec.nested &&
        !meetsOtherDirection(view, from, to, direction, true) &&
        !meetsOtherDirection(view, from, to, direction, false)
      ) {
        return;
      }
      // The innermost piece that holds the position.
      if (found && !(from >= found.from && to <= found.to)) return;
      found = { from, to, direction: spec.direction ?? 'ltr', nested: spec.nested === true };
    });
  }
  return found;
}

/** True if two carets are drawn in the same place. */
function sameSpot(view: EditorView, a: SelectionRange, b: SelectionRange): boolean {
  const first = coordsOf(view, a.head, a.assoc < 0 ? -1 : 1);
  const second = coordsOf(view, b.head, b.assoc < 0 ? -1 : 1);
  if (!first || !second) return false;
  return Math.abs(first.left - second.left) < 1.5 && Math.abs(first.top - second.top) < 4;
}

/**
 * Keeps one stop per position inside content that has runs in both
 * directions. The two ends of the content are now drawn inside it, which can
 * take a place that the arrow keys used to give to another position: in
 * `"نظام Project"` the left edge is the start of "Project", and the end of
 * the string is drawn where "Project" meets the Arabic word. When the arrow
 * lands on such a place with the position that already has its own stop, the
 * end of the content takes it instead, so every position is still reached
 * exactly once.
 */
function inMiddle(view: EditorView, range: SelectionRange): SelectionRange {
  if (!range.empty) return range;
  const edge = contentAround(view, range.head);
  if (!edge) return range;
  const first = sameSpotInside(view, edge, true);
  const last = sameSpotInside(view, edge, false);
  let other: SelectionRange | undefined;
  if (first && range.head === first.head && range.assoc !== first.assoc && first.head !== edge.to) {
    other = EditorSelection.cursor(edge.to, -1);
  } else if (
    last &&
    range.head === last.head &&
    range.assoc !== last.assoc &&
    last.head !== edge.from
  ) {
    other = EditorSelection.cursor(edge.from, 1);
  }
  return other && sameSpot(view, other, range) ? other : range;
}

const sameCaret = (a: SelectionRange, b: SelectionRange): boolean =>
  a.empty && b.empty && a.head === b.head;

/** A caret that came from a step on screen, put where it belongs. */
const settle = (view: EditorView, range: SelectionRange): SelectionRange =>
  inMiddle(view, inside(view, range, true));

/**
 * True if everything between two positions is hidden direction characters.
 * Such a step did not move the caret on screen (decision D-043).
 */
function crossedOnlyHidden(view: EditorView, a: number, b: number): boolean {
  if (a === b || view.state.facet(invisiblesShown)) return false;
  const doc = view.state.doc;
  for (let pos = Math.min(a, b); pos < Math.max(a, b); pos++) {
    if (!isDirectionCharacterAt(doc, pos)) return false;
  }
  return true;
}

/**
 * Backspace and Delete next to hidden direction characters: the visible
 * character beyond them is removed and they stay. Nothing invisible is ever
 * removed without being asked; that is the inspector's work.
 */
function deletePastHidden(forward: boolean) {
  return (view: EditorView): boolean => {
    const state = view.state;
    if (state.facet(invisiblesShown) || state.readOnly) return false;
    const main = state.selection.main;
    if (!main.empty || state.selection.ranges.length > 1) return false;
    let pos = main.head;
    while (isDirectionCharacterAt(state.doc, forward ? pos : pos - 1)) pos += forward ? 1 : -1;
    if (pos === main.head) return false;
    view.dispatch({
      selection: EditorSelection.cursor(pos),
      annotations: [placed.of(true), Transaction.addToHistory.of(false)],
    });
    return forward ? deleteCharForward(view) : deleteCharBackward(view);
  };
}

/**
 * Where a caret stands after one step on screen to the left or to the right:
 * never against the arrow, never stuck.
 */
export function stepOnScreen(
  view: EditorView,
  range: SelectionRange,
  left: boolean,
): SelectionRange {
  const ltr = view.textDirectionAt(range.head) === Direction.LTR;
  const forward = left ? !ltr : ltr;
  const start = inside(view, range, false);
  let next = view.moveByChar(start, forward);
  let fixed = settle(view, next);
  // Another name for the place we are already in: go on.
  for (let i = 0; i < 3 && sameCaret(fixed, start) && !sameCaret(next, start); i++) {
    const further = view.moveByChar(next, forward);
    if (sameCaret(further, next)) break;
    next = further;
    fixed = settle(view, next);
  }
  // A hidden direction character takes no room: a step that crossed
  // nothing else did not move on screen. Go on to the next place.
  for (let i = 0; i < 16 && crossedOnlyHidden(view, start.head, fixed.head); i++) {
    const further = settle(view, view.moveByChar(fixed, forward));
    if (sameCaret(further, fixed)) break;
    fixed = further;
  }
  return fixed;
}

/**
 * The end of a selection on the arrow's side. A selection can be several
 * pieces of the text (selection.ts); on one row its end is the piece drawn
 * furthest that way, over several rows its first or last character.
 */
function collapseToSide(view: EditorView, left: boolean): SelectionRange {
  const { ranges, main } = view.state.selection;
  const first = ranges[0] as SelectionRange;
  const last = ranges[ranges.length - 1] as SelectionRange;
  const doc = view.state.doc;
  if (doc.lineAt(first.from).number === doc.lineAt(last.to).number) {
    let best: SelectionRange | undefined;
    let bestX = left ? Infinity : -Infinity;
    for (const range of ranges) {
      for (const [pos, assoc] of [
        [range.from, 1],
        [range.to, -1],
      ] as const) {
        const x = coordsOf(view, pos, assoc)?.left;
        if (x === undefined || (left ? x >= bestX : x <= bestX)) continue;
        bestX = x;
        best = EditorSelection.cursor(pos, assoc);
      }
    }
    if (best) return best;
  }
  const forward = (view.textDirectionAt(main.head) === Direction.LTR) !== left;
  return forward ? EditorSelection.cursor(last.to, -1) : EditorSelection.cursor(first.from, 1);
}

/** Left and Right: one step on screen. */
function moveOnScreen(left: boolean) {
  return (view: EditorView): boolean => {
    const selection = view.state.selection;
    const ranges = selection.ranges.some((range) => !range.empty)
      ? [collapseToSide(view, left)]
      : selection.ranges.map((range) => stepOnScreen(view, range, left));
    const next = EditorSelection.create(ranges, ranges.length === 1 ? 0 : selection.mainIndex);
    if (next.eq(selection, true)) return true;
    view.dispatch({
      selection: next,
      scrollIntoView: true,
      userEvent: 'select',
      annotations: placed.of(true),
    });
    return true;
  };
}

/**
 * Home and End: the two edges of the line on screen (decisions D-058 and
 * D-063). Home is the edge on the side the line starts from: the right for a
 * line on the right, the left for a line on the left, whatever order its
 * text reads in. End is the other edge. So in Left mode Home is always at
 * the left edge, and in Right mode at the right edge.
 *
 * In a wrapped line they stop at the edge of the row first; pressed again
 * there, Home goes on to the first row of the line and End to its last row.
 */
export function lineEdgeHead(
  view: EditorView,
  range: SelectionRange,
  end: boolean,
): SelectionRange {
  const row = rowAt(view, range.head, range.assoc < 0 ? -1 : 1);
  const right = (lineSide(view, range.head) === 'right') !== end;
  // That edge of a row as a place in the text: a row read from the right
  // starts on its right.
  const edge = (of: Row): { pos: number; assoc: -1 | 1 } => edgePlace(view, of, right !== of.rtl);
  let place = edge(row);
  if (place.pos === range.head) {
    const rows = rowsOfLine(view, view.state.doc.lineAt(range.head));
    const far = rows[end ? rows.length - 1 : 0];
    if (far && rows.length > 1) place = edge(far);
  }
  return EditorSelection.cursor(place.pos, place.assoc);
}

function lineEdge(end: boolean) {
  return (view: EditorView): boolean => {
    // A selection of several pieces is one selection: its caret moves.
    const selection = view.state.selection.asSingle();
    const ranges = selection.ranges.map((range) => lineEdgeHead(view, range, end));
    view.dispatch({
      selection: EditorSelection.create(ranges, selection.mainIndex),
      scrollIntoView: true,
      userEvent: 'select',
      annotations: placed.of(true),
    });
    return true;
  };
}

/** Up, Down, Page Up and Page Down keep their place on screen. */
function moveByLine(forward: boolean, page: boolean) {
  return (view: EditorView): boolean => {
    const selection = view.state.selection.asSingle();
    const distance = page
      ? Math.max(view.defaultLineHeight, view.scrollDOM.clientHeight - 2 * view.defaultLineHeight)
      : undefined;
    const ranges = selection.ranges.map((range) => {
      const start = range.empty ? range : EditorSelection.cursor(forward ? range.to : range.from);
      return inside(view, view.moveVertically(start, forward, distance), true);
    });
    const next = EditorSelection.create(ranges, selection.mainIndex);
    if (next.eq(selection, true)) return false;
    view.dispatch({
      selection: next,
      scrollIntoView: true,
      userEvent: 'select',
      annotations: placed.of(true),
    });
    return true;
  };
}

/**
 * Any other way a caret gets somewhere (a click, a word movement, typing,
 * deleting, a position set by the program): it is put on the inside too.
 */
const keepInside = EditorView.updateListener.of((update: ViewUpdate) => {
  if (update.transactions.some((tr) => tr.annotation(placed))) return;
  const view = update.view;
  const selection = view.state.selection;
  if (selection.ranges.every((range) => !range.empty)) return;
  // A click or a movement key puts the caret at a place on screen; anything
  // else (typing, deleting, a position set by the program) names a position
  // in the text.
  const onScreen = update.transactions.some((tr) => tr.isUserEvent('select'));
  const ranges = selection.ranges.map((range) =>
    onScreen ? settle(view, range) : inside(view, range, false),
  );
  if (ranges.every((range, i) => range.eq(selection.ranges[i] as SelectionRange, true))) return;
  view.dispatch({
    selection: EditorSelection.create(ranges, selection.mainIndex),
    annotations: [placed.of(true), Transaction.addToHistory.of(false)],
  });
});

// --- The flag: which way the text will grow ----------------------------------

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

/**
 * The way the flag on the caret points: the direction of the language that
 * typing will give (decision D-060), which the user needs to know before the
 * first letter. Where that is not known (no word at the caret, and no key
 * pressed yet), the direction of the text the caret is attached to.
 */
function growsRtl(view: EditorView): boolean {
  const language = typedLanguage(view);
  if (language) return language === 'ar';
  const { head, assoc } = view.state.selection.main;
  const doc = view.state.doc;
  const line = doc.lineAt(head);
  // The character the caret belongs to: the one before it, unless the caret
  // is attached to the one after it or stands at the start of the line.
  const before = head > line.from && !(assoc > 0 && head < line.to);
  const at = before ? head - 1 : head;
  const ch = at < line.to ? doc.sliceString(at, at + 1) : '';
  if (ch !== '' && LETTER_OR_DIGIT.test(ch)) {
    const unit = ch.charCodeAt(0);
    // Arabic-Indic digits are numbers: they run left to right like other digits.
    const digit = /\p{N}/u.test(ch);
    return isRtlCodeUnit(unit) && !digit;
  }
  // A space, a quote, an empty line: the direction of the island around the
  // caret, or of the line.
  let direction: 'ltr' | 'rtl' | undefined;
  let size = Infinity;
  for (const marks of view.state.facet(regionMarks)) {
    marks(view).between(head, head, (from, to, value) => {
      const spec = value.spec as { region?: string; direction?: 'ltr' | 'rtl' };
      if (!spec.region || to - from >= size) return;
      const within = assoc > 0 ? from <= head && head < to : from < head && head <= to;
      if (!within && !(from < head && head < to)) return;
      size = to - from;
      direction = spec.direction;
    });
  }
  if (direction) return direction === 'rtl';
  return lineIsRtl(view, head);
}

/** On the editor's element: "rtl" or "ltr", the way the flag points. */
const FLAG_ATTRIBUTE = 'data-rasf-caret';

const caretFlag = ViewPlugin.fromClass(
  class {
    /** What the attribute says now: "rtl", "ltr", or nothing when the flag is off. */
    shown: string | null = null;

    constructor(view: EditorView) {
      this.apply(view);
    }

    update(update: ViewUpdate): void {
      this.apply(update.view);
    }

    apply(view: EditorView): void {
      // The direction of a line is read from the screen, which is not
      // allowed while the editor is being built or updated: ask for it in
      // the next measuring pass.
      view.requestMeasure({
        key: this,
        read: () => (!view.state.facet(caretFlagShown) ? null : growsRtl(view) ? 'rtl' : 'ltr'),
        write: (value) => {
          if (value === this.shown) return;
          this.shown = value;
          // An attribute of our own: CodeMirror rewrites the editor's class
          // list whenever the focus or the theme changes, and a class added
          // here would be lost with it.
          if (value === null) view.dom.removeAttribute(FLAG_ATTRIBUTE);
          else view.dom.setAttribute(FLAG_ATTRIBUTE, value);
        },
      });
    }
  },
);

// --- Ctrl + Shift: the Windows keys for text direction -----------------------

/**
 * Ctrl + Right Shift asks for right to left, Ctrl + Left Shift for left to
 * right, when the two keys are pressed and released with no other key. The
 * browser may also change the `dir` attribute of the text on these keys (and
 * from its context menu); that attribute belongs to the direction mode, so
 * it is put back.
 */
function directionKeys(
  onMode: (mode: DirectionMode) => void,
  expected: () => 'ltr' | 'rtl',
): Extension {
  let shift: 'ShiftLeft' | 'ShiftRight' | undefined;
  let armed = false;
  const handlers = EditorView.domEventHandlers({
    keydown(event) {
      if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
        shift = event.code;
        armed = event.ctrlKey && !event.altKey && !event.metaKey;
      } else if (event.key === 'Control') {
        armed = event.shiftKey && !event.altKey && !event.metaKey && shift !== undefined;
      } else {
        armed = false;
      }
      return false;
    },
    keyup(event) {
      const wasArmed = armed;
      const which = shift;
      if (event.key === 'Shift') shift = undefined;
      if (event.key !== 'Shift' && event.key !== 'Control') return false;
      armed = false;
      if (wasArmed && which) onMode(which === 'ShiftRight' ? 'right' : 'left');
      return false;
    },
    blur() {
      armed = false;
      shift = undefined;
    },
  });

  const guard = ViewPlugin.fromClass(
    class {
      observer: MutationObserver;

      constructor(readonly view: EditorView) {
        this.observer = new MutationObserver(() => {
          const dir = expected();
          for (const element of [view.dom, view.contentDOM]) {
            if (element.getAttribute('dir') !== dir) element.setAttribute('dir', dir);
          }
        });
        for (const element of [view.dom, view.contentDOM]) {
          this.observer.observe(element, { attributes: true, attributeFilter: ['dir'] });
        }
      }

      destroy(): void {
        this.observer.disconnect();
      }
    },
  );
  // First in line: a key that another handler takes (Ctrl + Shift + Z) must
  // still be seen here, or it would not cancel the pair of keys.
  return [Prec.highest(handlers), guard];
}

export interface CaretOptions {
  /** Called when the user asks for a direction with Ctrl + Shift. */
  readonly onDirectionKeys: (mode: DirectionMode) => void;
  /** The direction the editor has now, from its mode. */
  readonly baseDirection: () => 'ltr' | 'rtl';
}

/** Caret behaviour. Must come before the default key bindings. */
export function caret(options: CaretOptions): Extension {
  return [
    Prec.high(
      keymap.of([
        { key: 'ArrowLeft', run: moveOnScreen(true) },
        { key: 'ArrowRight', run: moveOnScreen(false) },
        { key: 'ArrowUp', run: moveByLine(false, false) },
        { key: 'ArrowDown', run: moveByLine(true, false) },
        { key: 'PageUp', run: moveByLine(false, true) },
        { key: 'PageDown', run: moveByLine(true, true) },
        { key: 'Home', run: lineEdge(false) },
        { key: 'End', run: lineEdge(true) },
        { key: 'Backspace', run: deletePastHidden(false) },
        { key: 'Delete', run: deletePastHidden(true) },
      ]),
    ),
    keepInside,
    caretFlag,
    directionKeys(options.onDirectionKeys, options.baseDirection),
  ];
}
