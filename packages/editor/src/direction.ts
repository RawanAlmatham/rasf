// Shows the direction regions of a format on screen.
//
// Nothing here changes the document (decision D-008). A region becomes a
// <span dir="..."> around text that is already there; the browser then lays
// that span out as an island with its own direction. No direction characters
// are inserted anywhere.
//
// Three things must agree on every region's direction, or the caret would
// move differently from what the eye sees:
//   1. our rule (the direction engine in @rasf/core),
//   2. the browser's layout (told through the dir attribute),
//   3. CodeMirror's own model of visual order, used for arrow keys and for
//      drawing the selection (told through bidiIsolate).
// So the direction is decided once, by the engine, and given to both.
//
// Only the lines on screen are worked out, again on every edit, scroll and
// change of mode.

import {
  ensureSyntaxTree,
  forceParsing,
  syntaxTree,
  syntaxTreeAvailable,
} from '@codemirror/language';
import { Facet, Prec, type Extension, type Range } from '@codemirror/state';
import {
  Decoration,
  Direction,
  EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';
import { baseDirection, sideOf, type DirectionMode, type Side, type SideRule } from '@rasf/core';
import {
  findBlocks,
  findFields,
  findRegions,
  type Field,
  type FormatModule,
  type TextLike,
} from '@rasf/formats';
import type { Tree } from '@lezer/common';
import { fieldsView } from './fields.ts';

/** The direction mode of the document (decision D-022). */
export const directionMode = Facet.define<DirectionMode, DirectionMode>({
  combine: (values) => values[0] ?? 'auto',
});

/** What decides the side of a line in Auto mode (a setting, decision D-059). */
export const sideRule = Facet.define<SideRule, SideRule>({
  combine: (values) => values[0] ?? 'order',
});

/**
 * Everything a mode sets: the mode itself, and the direction the editor and
 * its lines start from. In Right mode the whole editor is right to left, so
 * the line numbers move to the right as well.
 */
export function directionModeSetting(mode: DirectionMode): Extension {
  const dir = baseDirection(mode);
  return [
    directionMode.of(mode),
    EditorView.editorAttributes.of({ dir }),
    EditorView.contentAttributes.of({ dir }),
  ];
}

/**
 * The island decorations of the direction display, for other parts of the
 * editor that need to know where the regions on screen are (the caret).
 * A content mark carries `region: 'content'` and its direction; a unit
 * carries `region: 'unit'`.
 */
export const regionMarks = Facet.define<(view: EditorView) => DecorationSet>();

/** The side a line on screen starts from, by where the line begins in the text. */
const lineSides = Facet.define<(view: EditorView, lineFrom: number) => Side | undefined>();

/**
 * The side of the window the line at `pos` starts from: its own in Auto, the
 * one Left or Right moved it to. For a line that is not drawn now, the side
 * of the direction it runs in.
 */
export function lineSide(view: EditorView, pos: number): Side {
  const from = view.state.doc.lineAt(pos).from;
  for (const get of view.state.facet(lineSides)) {
    const side = get(view, from);
    if (side) return side;
  }
  return view.textDirectionAt(pos) === Direction.RTL ? 'right' : 'left';
}

// `inclusive`: a letter typed at either end of a piece of content joins it
// at once, before the regions are worked out again.
const contentMark = {
  ltr: Decoration.mark({
    class: 'rasf-content',
    attributes: { dir: 'ltr' },
    bidiIsolate: Direction.LTR,
    inclusive: true,
    region: 'content',
    direction: 'ltr',
  }),
  rtl: Decoration.mark({
    class: 'rasf-content',
    attributes: { dir: 'rtl' },
    bidiIsolate: Direction.RTL,
    inclusive: true,
    region: 'content',
    direction: 'rtl',
  }),
};

/**
 * A unit: an island that runs left to right, or a right-to-left name inside
 * one (a folder of a path, an Arabic tag name).
 */
const unitMark = {
  ltr: Decoration.mark({
    class: 'rasf-inline',
    attributes: { dir: 'ltr' },
    bidiIsolate: Direction.LTR,
    region: 'unit',
    direction: 'ltr',
  }),
  rtl: Decoration.mark({
    class: 'rasf-inline',
    attributes: { dir: 'rtl' },
    bidiIsolate: Direction.RTL,
    region: 'unit',
    direction: 'rtl',
  }),
};

/**
 * What an element holds between its two tags, when it reads right to left:
 * an island inside the element's unit. For the caret it is a piece of
 * content (`nested`: it stands inside a unit, not in the line): what is typed
 * at its two ends joins it.
 */
const innerMark = Decoration.mark({
  class: 'rasf-inline',
  attributes: { dir: 'rtl' },
  bidiIsolate: Direction.RTL,
  inclusive: true,
  region: 'content',
  direction: 'rtl',
  nested: true,
});

// The Fields view (decision D-069). A field is drawn as a frame
// around its text. Where its text is exactly one island (a piece of content,
// an Arabic name inside a tag, the text of an element), the frame is that
// island with one more class: its direction, the caret and what is typed at
// its two ends are the island's, and nothing is decided twice. Elsewhere (a
// number, a piece of text between two tags of a sentence) the frame is a mark
// of its own inside the island that holds it, and its text reads as that
// island does. `on`: the caret is in the field.
const framed = new Map<Decoration, { off: Decoration; on: Decoration }>();
function withFrame(mark: Decoration, on: boolean): Decoration {
  let pair = framed.get(mark);
  if (!pair) {
    const spec = mark.spec as { class: string } & Record<string, unknown>;
    pair = {
      off: Decoration.mark({ ...spec, class: `${spec.class} rasf-field` }),
      on: Decoration.mark({ ...spec, class: `${spec.class} rasf-field rasf-field-on` }),
    };
    framed.set(mark, pair);
  }
  return on ? pair.on : pair.off;
}

/** A frame that is no island: around a number, or around text inside an island. */
const plainField = {
  off: Decoration.mark({ class: 'rasf-field', inclusive: true }),
  on: Decoration.mark({ class: 'rasf-field rasf-field-on', inclusive: true }),
};

/** The quotes around a value in the Fields view: there, and quiet. */
const fieldQuote = Decoration.mark({ class: 'rasf-field-quote' });

/**
 * An empty value in the Fields view: an empty box, drawn as two halves around
 * the place where its text will be, so that the caret stands inside the box.
 * On screen only: nothing is in the document there.
 */
class EmptyField extends WidgetType {
  constructor(
    readonly half: 'start' | 'end',
    readonly on: boolean,
  ) {
    super();
  }

  override eq(other: EmptyField): boolean {
    return other.half === this.half && other.on === this.on;
  }

  override toDOM(): HTMLElement {
    const span = document.createElement('span');
    span.className = `rasf-field-empty rasf-field-empty-${this.half}${this.on ? ' rasf-field-on' : ''}`;
    span.setAttribute('aria-hidden', 'true');
    return span;
  }

  override ignoreEvent(): boolean {
    return false;
  }
}

const emptyField = (half: 'start' | 'end', on: boolean): Decoration =>
  Decoration.widget({ widget: new EmptyField(half, on), side: half === 'start' ? -1 : 1 });
const emptyFields = {
  off: [emptyField('start', false), emptyField('end', false)] as const,
  on: [emptyField('start', true), emptyField('end', true)] as const,
};

/** An escape or entity inside a unit: colour only, no direction of its own. */
const partMark = Decoration.mark({ class: 'rasf-escape' });

// A line that reads against the editor's own direction says so; a line that
// starts from the other side than its reading order is moved there. The two
// are separate: moving a line never changes the order it reads in.
const lineMark = {
  rtl: Decoration.line({ class: 'rasf-line-rtl', attributes: { dir: 'rtl' } }),
  ltr: Decoration.line({ class: 'rasf-line-ltr', attributes: { dir: 'ltr' } }),
};
const sideMark = {
  left: Decoration.line({ class: 'rasf-side-left' }),
  right: Decoration.line({ class: 'rasf-side-right' }),
};

// Space on the leading side of every line (baseLook), in pixels.
const LINE_PADDING = 8;
// How much of a line is read to find its indentation.
const INDENT_SCAN = 256;

/**
 * A wrapped line keeps its indentation: its later rows start under its first
 * character, not at the edge. Done with styling only (a hanging indent); no
 * line break is ever put in the text.
 */
const indentMarks = new Map<number, Decoration>();
function indentMark(pixels: number): Decoration {
  let mark = indentMarks.get(pixels);
  if (!mark) {
    mark = Decoration.line({
      attributes: {
        style: `text-indent: -${pixels}px; padding-inline-start: ${LINE_PADDING + pixels}px`,
      },
    });
    indentMarks.set(pixels, mark);
  }
  return mark;
}

/**
 * A line of structure that was moved to a side shows its indentation on that
 * side: the room is added there, in place of the white space that now stands
 * on the far side of the line.
 */
const sideIndentMarks = new Map<string, Decoration>();
function sideIndentMark(side: 'left' | 'right', pixels: number): Decoration {
  const key = `${side}:${String(pixels)}`;
  let mark = sideIndentMarks.get(key);
  if (!mark) {
    mark = Decoration.line({
      attributes: { style: `padding-${side}: ${String(LINE_PADDING + pixels)}px` },
    });
    sideIndentMarks.set(key, mark);
  }
  return mark;
}

/** Width of the white space at the start of a line, in columns. */
function indentColumns(start: string, tabSize: number): number {
  let columns = 0;
  for (let i = 0; i < start.length; i++) {
    const ch = start.charCodeAt(i);
    if (ch === 32) columns++;
    else if (ch === 9) columns += tabSize - (columns % tabSize);
    else break;
  }
  return columns;
}

// How drawing and parsing share the time (docs/m0/speed.md).
//
// The regions come from the syntax tree, and the parser can be behind: after
// a jump far into a large file it needs seconds to get there, and in a huge
// Markdown file every key press costs it tens of milliseconds.
//
// - When lines have just come on screen (open, scroll, jump), drawing waits
//   up to WAIT_ON_SHOW for the parser, so the lines usually appear with their
//   regions instead of changing direction a moment later.
// - A key press waits only WAIT_ON_KEY. If the parser is not there by then,
//   the regions already on screen are kept and moved with the edit, and are
//   worked out again when the parser arrives. Typing is never held up, and
//   nothing flickers.
// - Between key presses the parser is run in short slices until it has
//   reached the end of the screen. CodeMirror's own background parsing does
//   only a little at a time.
const WAIT_ON_SHOW = 50;
const WAIT_ON_KEY = 8;
/** A view change this soon after an edit is its echo (new line heights), not a scroll. */
const EDIT_ECHO = 400;
const PARSE_SLICE = 20;
/** Pause before the first slice after an edit, so the key is painted first. */
const PARSE_AFTER_EDIT = 100;
/** Pause between slices, so input is handled. */
const PARSE_PAUSE = 12;

/**
 * The syntax tree, parsed to the end of what is on screen if that takes no
 * more than `wait` milliseconds; otherwise the tree as far as it is known.
 */
function treeFor(view: EditorView, wait: number): Tree {
  const upto = view.viewport.to;
  if (wait <= 0 && !syntaxTreeAvailable(view.state, upto)) return syntaxTree(view.state);
  return ensureSyntaxTree(view.state, upto, Math.max(1, wait)) ?? syntaxTree(view.state);
}

/** Runs the parser between key presses until it has reached the end of the screen. */
const parseAhead = ViewPlugin.fromClass(
  class {
    timer: ReturnType<typeof setTimeout> | undefined;

    constructor(readonly view: EditorView) {
      this.schedule(0);
    }

    update(update: ViewUpdate): void {
      if (update.docChanged) {
        // Start the wait again: no slice while keys are coming in.
        if (this.timer !== undefined) clearTimeout(this.timer);
        this.timer = undefined;
        this.schedule(PARSE_AFTER_EDIT);
      } else if (update.viewportChanged) {
        this.schedule(PARSE_PAUSE);
      }
    }

    schedule(delay: number): void {
      if (this.timer !== undefined) return;
      if (syntaxTreeAvailable(this.view.state, this.view.viewport.to)) return;
      this.timer = setTimeout(() => {
        this.timer = undefined;
        // When the parser has reached the screen this redraws the regions.
        if (!forceParsing(this.view, this.view.viewport.to, PARSE_SLICE)) {
          this.schedule(PARSE_PAUSE);
        }
      }, delay);
    }

    destroy(): void {
      if (this.timer !== undefined) clearTimeout(this.timer);
    }
  },
);

/** The extension that displays `format`'s regions and line directions. */
export function directionDisplay(format: FormatModule): Extension {
  const hasParser = format.parser !== undefined;
  // In plain text the line is the content: its direction is the line's.
  const lineIsContent = format.lineDirection === 'line';
  const hasFields = format.fields !== undefined;

  const plugin = ViewPlugin.fromClass(
    class {
      isolates: DecorationSet = Decoration.none;
      others: DecorationSet = Decoration.none;
      /** The side each line on screen starts from. */
      sides = new Map<number, Side>();
      tree: Tree;
      mode: DirectionMode;
      rule: SideRule;
      charWidth: number;
      /** True while the regions on screen are older than the text (the parser is behind). */
      stale = false;
      lastEdit = 0;
      /** The Fields view: whether it is on, the fields on screen, and the one the caret is in. */
      fieldsOn: boolean;
      fields: Field[] = [];
      active = -1;

      constructor(view: EditorView) {
        this.tree = treeFor(view, WAIT_ON_SHOW);
        this.mode = view.state.facet(directionMode);
        this.rule = view.state.facet(sideRule);
        this.charWidth = view.defaultCharacterWidth;
        this.fieldsOn = hasFields && view.state.facet(fieldsView);
        this.build(view);
      }

      update(update: ViewUpdate): void {
        const view = update.view;
        const now = Date.now();
        if (update.docChanged) this.lastEdit = now;
        const afterEdit = update.docChanged || now - this.lastEdit < EDIT_ECHO;
        const wait = afterEdit
          ? update.docChanged
            ? WAIT_ON_KEY
            : 0
          : update.viewportChanged
            ? WAIT_ON_SHOW
            : 0;
        const tree = treeFor(view, wait);
        const mode = view.state.facet(directionMode);
        const charWidth = view.defaultCharacterWidth;
        const rule = view.state.facet(sideRule);
        const fieldsOn = hasFields && view.state.facet(fieldsView);
        const forced =
          mode !== this.mode ||
          rule !== this.rule ||
          charWidth !== this.charWidth ||
          fieldsOn !== this.fieldsOn ||
          // The caret went into another field, or out of them.
          (fieldsOn &&
            update.selectionSet &&
            !update.docChanged &&
            this.activeAt(view.state.selection.main.head) !== this.active);
        const ready = !hasParser || syntaxTreeAvailable(view.state, view.viewport.to);

        // The parser is behind and this is an edit or its echo: keep what is
        // on screen, moved with the edit. It is worked out again when the
        // parser arrives (parseAhead then sends an update).
        if (!ready && !forced && afterEdit && (update.docChanged || this.stale)) {
          if (update.docChanged) {
            this.isolates = this.isolates.map(update.changes);
            this.others = this.others.map(update.changes);
          }
          this.stale = true;
          return;
        }

        if (
          update.docChanged ||
          update.viewportChanged ||
          tree !== this.tree ||
          forced ||
          this.stale
        ) {
          this.tree = tree;
          this.mode = mode;
          this.rule = rule;
          this.charWidth = charWidth;
          this.fieldsOn = fieldsOn;
          this.stale = false;
          this.build(view);
        }
      }

      /** Where the field on screen that holds `head` starts, or -1. */
      activeAt(head: number): number {
        for (const field of this.fields) {
          if (field.from > head) break;
          if (head <= field.to) return field.from;
        }
        return -1;
      }

      build(view: EditorView): void {
        const doc = view.state.doc;
        const text: TextLike = {
          length: doc.length,
          slice: (from, to) => doc.sliceString(from, to),
          lineAt: (position) => doc.lineAt(position),
        };
        const tree = hasParser ? this.tree : undefined;
        const base = baseDirection(this.mode);
        const tabSize = view.state.tabSize;
        const isolates: Range<Decoration>[] = [];
        const others: Range<Decoration>[] = [];
        const lineDirections = new Map<number, 'ltr' | 'rtl'>();
        const lineSides = new Map<number, 'left' | 'right'>();
        const sides = new Map<number, Side>();

        const head = view.state.selection.main.head;
        const allFields: Field[] = [];

        for (const { from, to } of view.visibleRanges) {
          // The islands of this stretch, by their two ends: a field whose
          // text is exactly an island takes its frame from it.
          const islands = new Map<string, number>();
          const island = (mark: Decoration, a: number, b: number): void => {
            islands.set(`${String(a)}:${String(b)}`, isolates.length);
            isolates.push(mark.range(a, b));
          };
          for (const region of findRegions(format, tree, text, from, to, this.mode)) {
            if (region.kind === 'part') {
              others.push(partMark.range(region.from, region.to));
            } else if (region.kind === 'unit') {
              island(region.inner ? innerMark : unitMark[region.direction], region.from, region.to);
            } else if (!lineIsContent) {
              island(contentMark[region.direction], region.from, region.to);
            }
          }

          // The Fields view: every value is a box, line by line.
          const fields = this.fieldsOn ? findFields(format, tree, text, from, to) : [];
          for (const field of fields) {
            allFields.push(field);
            const on = field.from <= head && head <= field.to;
            if (field.outer.from < field.from) {
              others.push(fieldQuote.range(field.outer.from, field.from));
              if (field.to < field.outer.to) {
                others.push(fieldQuote.range(field.to, field.outer.to));
              }
            }
            if (field.from === field.to) {
              if (field.from < from || field.from > to) continue;
              const [start, end] = emptyFields[on ? 'on' : 'off'];
              others.push(start.range(field.from), end.range(field.from));
              continue;
            }
            const quoted = field.outer.from < field.from;
            for (let pos = Math.max(field.from, from); pos <= Math.min(field.to, to);) {
              const line = doc.lineAt(pos);
              let a = Math.max(field.from, line.from);
              const b = Math.min(field.to, line.to);
              const piece = doc.sliceString(a, b);
              // The white space a line starts with is its indentation: outside the box.
              if (a === line.from) a += piece.length - piece.trimStart().length;
              // A blank line of a longer text has no box; a value of spaces in quotes has one.
              if (a < b && (quoted || piece.trim().length > 0)) {
                const at = islands.get(`${String(a)}:${String(b)}`);
                const same = at === undefined ? undefined : isolates[at];
                if (at !== undefined && same) {
                  isolates[at] = withFrame(same.value, on).range(a, b);
                } else {
                  isolates.push(plainField[on ? 'on' : 'off'].range(a, b));
                }
              }
              pos = line.to + 1;
            }
          }

          // Lines whose direction differs from the editor's get their own.
          // Where blocks overlap, the later one decides (code inside a list).
          const blocks = findBlocks(format, tree, text, from, to, this.mode, this.rule);
          for (const block of blocks) {
            const end = Math.min(block.to, to);
            for (let pos = Math.max(block.from, from); pos <= end;) {
              const line = doc.lineAt(pos);
              lineDirections.set(line.from, block.direction);
              lineSides.set(line.from, block.side);
              pos = line.to + 1;
            }
          }

          for (let pos = from; pos <= to;) {
            const line = doc.lineAt(pos);
            const direction = lineDirections.get(line.from);
            if (direction && direction !== base) {
              others.push(lineMark[direction].range(line.from));
            }
            const side = lineSides.get(line.from);
            const moved = side !== undefined && side !== sideOf(direction ?? base);
            sides.set(line.from, side ?? sideOf(direction ?? base));
            if (moved) others.push(sideMark[side].range(line.from));
            const start = doc.sliceString(line.from, Math.min(line.to, line.from + INDENT_SCAN));
            const columns = indentColumns(start, tabSize);
            // A moved line has its indentation on its far side, where a
            // hanging indent would push the text away from the edge. In a
            // format where indentation is structure it is shown on the side
            // the line was moved to.
            if (columns > 0 && columns < start.length) {
              const pixels = Math.round(columns * this.charWidth * 100) / 100;
              if (!moved) others.push(indentMark(pixels).range(line.from));
              else if (!lineIsContent) others.push(sideIndentMark(side, pixels).range(line.from));
            }
            pos = line.to + 1;
          }
        }
        this.isolates = Decoration.set(isolates, true);
        this.others = Decoration.set(others, true);
        this.sides = sides;
        this.fields = allFields;
        this.active = this.activeAt(head);
      }
    },
    {
      provide: (self) => {
        const isolates = (view: EditorView): DecorationSet =>
          view.plugin(self)?.isolates ?? Decoration.none;
        const others = (view: EditorView): DecorationSet =>
          view.plugin(self)?.others ?? Decoration.none;
        return [
          // "Outer" so that colouring happens inside a region and never
          // splits it: two halves of one island would swap places on screen.
          EditorView.outerDecorations.of(isolates),
          Prec.lowest(EditorView.bidiIsolatedRanges.of(isolates)),
          EditorView.decorations.of(others),
          regionMarks.of(isolates),
          lineSides.of((view, from) => view.plugin(self)?.sides.get(from)),
        ];
      },
    },
  );

  return [
    plugin,
    hasParser ? parseAhead : [],
    // Lines can differ in direction from the editor in Markdown and plain
    // text, and where Right moves lines that still read left to right (XML).
    // CodeMirror must then read each line's direction instead of assuming
    // one for all.
    EditorView.perLineTextDirection.of(
      format.lineDirection !== 'ltr' || format.rightMode === 'moved',
    ),
  ];
}
