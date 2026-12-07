// Errors and warnings shown in the text (decision D-041): a faint
// tint on the exact characters, red for an error, amber for a warning, and a
// sign beside the line number (× for an error, ! for a warning), so colour
// never carries the meaning alone. No underline: the design guide never
// underlines Arabic.
//
// The words stay out of the way: what is wrong, and a
// "Fix" when there is one, are written beside the line only on the line the
// caret is on. A file with several mistakes therefore stays quiet.
//
// Display only: nothing here changes the text (decision D-008). A fix changes
// it when the user chooses that fix, and only then.

import {
  Facet,
  RangeSet,
  StateEffect,
  StateField,
  type EditorState,
  type Extension,
} from '@codemirror/state';
import {
  Decoration,
  EditorView,
  GutterMarker,
  WidgetType,
  gutter,
  type DecorationSet,
} from '@codemirror/view';
import type { Flag } from '@rasf/core';
import type { FlagNote } from './types.ts';

export const setDiagnostics = StateEffect.define<readonly Flag[]>();

/** How the words beside a line are made, and what choosing "Fix" does. */
export interface FlagNotes {
  describe(flag: Flag): FlagNote | undefined;
  apply(flag: Flag): void;
}

/** Without it, no words are written beside a line. */
export const flagNotes = Facet.define<FlagNotes | undefined, FlagNotes | undefined>({
  combine: (values) => values.find((value) => value !== undefined),
});

/** One mark per flag, so a mark knows which flag it stands for. */
const markFor = (flag: Flag) =>
  Decoration.mark({ class: `rasf-diag rasf-diag-${flag.severity}`, flag });

class Sign extends GutterMarker {
  constructor(readonly severity: Flag['severity']) {
    super();
  }

  override eq(other: GutterMarker): boolean {
    return other instanceof Sign && other.severity === this.severity;
  }

  override toDOM(): Node {
    const sign = document.createElement('span');
    sign.className = `rasf-diag-sign rasf-diag-sign-${this.severity}`;
    sign.textContent = this.severity === 'error' ? '×' : '!';
    sign.setAttribute('aria-hidden', 'true');
    return sign;
  }
}

const signs = { error: new Sign('error'), warning: new Sign('warning') };

interface Shown {
  readonly marks: DecorationSet;
  readonly signs: RangeSet<GutterMarker>;
}

function build(
  flags: readonly Flag[],
  view: { doc: { length: number; lineAt(pos: number): { from: number } } },
): Shown {
  const length = view.doc.length;
  const visible = flags.filter((f) => f.from < f.to && f.from >= 0 && f.to <= length);
  const byLine = new Map<number, Flag['severity']>();
  for (const flag of visible) {
    const line = view.doc.lineAt(flag.from).from;
    if (byLine.get(line) !== 'error') byLine.set(line, flag.severity);
  }
  return {
    marks: Decoration.set(
      visible.map((f) => markFor(f).range(f.from, f.to)),
      true,
    ),
    signs: RangeSet.of(
      [...byLine].map(([line, severity]) => signs[severity].range(line)),
      true,
    ),
  };
}

const diagnosticsField = StateField.define<Shown>({
  create: () => ({ marks: Decoration.none, signs: RangeSet.empty }),
  update(shown, tr) {
    let next: Shown = tr.docChanged
      ? { marks: shown.marks.map(tr.changes), signs: shown.signs.map(tr.changes) }
      : shown;
    for (const effect of tr.effects) {
      if (effect.is(setDiagnostics)) next = build(effect.value, tr.state);
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field, (shown) => shown.marks),
});

// --- The words beside the caret's line ---------------------------------------

interface NoteItem {
  readonly flag: Flag;
  readonly note: FlagNote;
}

class Note extends WidgetType {
  constructor(
    readonly items: readonly NoteItem[],
    readonly more: number,
    readonly notes: FlagNotes,
  ) {
    super();
  }

  override eq(other: Note): boolean {
    return (
      other.more === this.more &&
      other.items.length === this.items.length &&
      other.items.every((item, index) => {
        const mine = this.items[index];
        return (
          mine !== undefined &&
          item.flag === mine.flag &&
          item.note.text === mine.note.text &&
          item.note.fix === mine.note.fix
        );
      })
    );
  }

  override toDOM(): HTMLElement {
    const holder = document.createElement('span');
    holder.className = 'rasf-diag-note';
    // The words are the window's: they read in the window's direction.
    holder.dir = document.documentElement.dir || 'ltr';
    this.items.forEach(({ flag, note }, index) => {
      if (index > 0) holder.append(' · ');
      const words = document.createElement('span');
      words.className = `rasf-diag-words rasf-diag-words-${flag.severity}`;
      words.textContent = note.text;
      holder.append(words);
      if (note.fix !== undefined) {
        const fix = document.createElement('button');
        fix.type = 'button';
        fix.className = 'rasf-diag-fix';
        fix.tabIndex = -1;
        fix.textContent = note.fix;
        if (note.fixHint) fix.title = note.fixHint;
        // On press, before the editor moves the caret to the click.
        fix.addEventListener('mousedown', (event) => {
          event.preventDefault();
          event.stopPropagation();
          this.notes.apply(flag);
        });
        holder.append(' ', fix);
      }
    });
    if (this.more > 0) holder.append(` +${String(this.more)}`);
    return holder;
  }

  override ignoreEvent(): boolean {
    return true;
  }
}

/** At most this many flags are written out beside one line; the rest are counted. */
const NOTE_LIMIT = 2;

const noteDecorations = EditorView.decorations.compute(
  [diagnosticsField, 'selection', 'doc', flagNotes],
  (state) => {
    const notes = state.facet(flagNotes);
    if (!notes) return Decoration.none;
    const line = state.doc.lineAt(state.selection.main.head);
    const items: NoteItem[] = [];
    let more = 0;
    for (const flag of flagsOnCaretLine(state)) {
      const note = notes.describe(flag);
      if (!note) continue;
      if (items.length < NOTE_LIMIT) items.push({ flag, note });
      else more++;
    }
    if (items.length === 0) return Decoration.none;
    return Decoration.set([
      Decoration.widget({ widget: new Note(items, more, notes), side: 1 }).range(line.to),
    ]);
  },
);

/**
 * The flags that start on the line the caret is on, in order. A flag whose
 * characters have moved or changed since it was found is left out: its fix
 * would land in the wrong place (the flags are found again a moment after a change).
 */
export function flagsOnCaretLine(state: EditorState): Flag[] {
  const line = state.doc.lineAt(state.selection.main.head);
  const out: Flag[] = [];
  state.field(diagnosticsField).marks.between(line.from, line.to, (from, to, mark) => {
    const flag = (mark.spec as { flag?: Flag }).flag;
    if (flag && from >= line.from && from === flag.from && to === flag.to) out.push(flag);
  });
  return out;
}

/**
 * Whether a flag's characters are still where they were found. A list of
 * flags kept outside the editor can be a moment old; a fix from it must not
 * land on other text. A flag that covers no characters has no mark to check
 * and counts as in place.
 */
export function flagInPlace(state: EditorState, flag: Flag): boolean {
  if (flag.from < 0 || flag.to > state.doc.length || flag.from > flag.to) return false;
  if (flag.from === flag.to) return true;
  let found = false;
  state.field(diagnosticsField).marks.between(flag.from, flag.to, (from, to, mark) => {
    const marked = (mark.spec as { flag?: Flag }).flag;
    if (marked && from === flag.from && to === flag.to && marked.code === flag.code) {
      found = true;
      return false;
    }
    return undefined;
  });
  return found;
}

/** The marks, the column of signs beside the line numbers, and the words beside the caret's line. */
export const diagnostics: Extension = [
  diagnosticsField,
  noteDecorations,
  gutter({
    class: 'rasf-diag-gutter',
    // One sign per line on screen. A line that has something collapsed in it
    // stands for every line it hides, so it shows the worst sign among them:
    // collapsing never hides that something is wrong.
    lineMarker(view, line) {
      let worst: Sign | null = null;
      view.state.field(diagnosticsField).signs.between(line.from, line.to, (_from, _to, sign) => {
        if (!(sign instanceof Sign)) return;
        if (!worst || sign.severity === 'error') worst = sign;
      });
      return worst;
    },
    lineMarkerChange: (update) =>
      update.startState.field(diagnosticsField) !== update.state.field(diagnosticsField),
  }),
];
