// The Fields view (decision D-069): every value a person edits is
// a box in its place, and typing happens inside a box only.
//
// What is a field comes from the format (@rasf/formats, `findFields`). This
// file holds what the view does with the keyboard: where typing is taken,
// how a quote typed inside a value is written, and the keys that go from one
// field to the next. The boxes themselves are drawn with the regions, in
// direction.ts, because a box is a piece of content with a frame.
//
// Nothing here changes the document on its own (decision D-008): the view is
// on screen only. What the user types is the user's edit.

import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import {
  EditorSelection,
  EditorState,
  Facet,
  Prec,
  Transaction,
  type Extension,
  type TransactionSpec,
} from '@codemirror/state';
import { EditorView, keymap, type Command } from '@codemirror/view';
import { findFields, type Field, type FormatModule, type TextLike } from '@rasf/formats';

/** Whether the document is shown as fields. Only a format with fields has the view. */
export const fieldsView = Facet.define<boolean, boolean>({
  combine: (values) => values[0] ?? false,
});

/** Told when something was typed or pasted outside every field, and so was not written. */
export const fieldsRefused = Facet.define<() => void>();

/** How long the parser may take to reach a place before a key is answered. */
const PARSE_WAIT = 100;
/** How far around the caret the next field is looked for, step by step. */
const SEARCH_STEPS = [2_000, 40_000, Infinity];
/** The longest field whose white space at the two ends is measured. */
const TRIM_SCAN = 20_000;

const textOf = (state: EditorState): TextLike => ({
  length: state.doc.length,
  slice: (from, to) => state.doc.sliceString(from, to),
  lineAt: (position) => state.doc.lineAt(position),
});

/** The fields of `state` that touch [from, to]. */
export function fieldsIn(
  state: EditorState,
  format: FormatModule,
  from: number,
  to: number,
  wait = PARSE_WAIT,
): Field[] {
  if (!format.fields) return [];
  const tree = ensureSyntaxTree(state, Math.min(state.doc.length, to), wait) ?? syntaxTree(state);
  return findFields(format, tree, textOf(state), from, to);
}

/** The field that holds everything from `from` to `to`, its two ends included. */
export function fieldAround(
  state: EditorState,
  format: FormatModule,
  from: number,
  to = from,
): Field | undefined {
  // From the start of the line: a value without quotes ends, for the parser,
  // at its last letter, and the white space typed after it is still its own.
  const start = state.doc.lineAt(from).from;
  const end = state.doc.lineAt(to).to;
  return fieldsIn(state, format, start, end).find((field) => field.from <= from && to <= field.to);
}

/**
 * What of a field is selected when the keyboard arrives in it: its text. In
 * a value without quotes, not the white space at its two ends (the line
 * breaks and the indentation around the text of an element).
 */
function textRange(state: EditorState, field: Field): { from: number; to: number } {
  const quoted = field.outer.from < field.from;
  if (quoted || field.to - field.from > TRIM_SCAN) return { from: field.from, to: field.to };
  const body = state.doc.sliceString(field.from, field.to);
  const start = body.length - body.trimStart().length;
  const end = body.trimEnd().length;
  return start >= end
    ? { from: field.from, to: field.to }
    : { from: field.from + start, to: field.from + end };
}

/** The field after (or before) what is selected now. */
function neighbour(state: EditorState, format: FormatModule, forward: boolean): Field | undefined {
  const { from, to, head } = state.selection.main;
  const here = fieldAround(state, format, from, to);
  const length = state.doc.length;
  for (const step of SEARCH_STEPS) {
    if (forward) {
      const start = here ? here.to : head;
      const end = Math.min(length, start + step);
      const found = fieldsIn(state, format, start, end, PARSE_WAIT * 3).find((field) =>
        here ? field.from > here.to : field.from >= head,
      );
      if (found) return found;
      if (end === length) return undefined;
    } else {
      const end = here ? here.from : head;
      const start = Math.max(0, end - step);
      const found = fieldsIn(state, format, start, end)
        .filter((field) => (here ? field.to < here.from : field.to <= head))
        .pop();
      if (found) return found;
      if (start === 0) return undefined;
    }
  }
  return undefined;
}

/** Tab, Shift+Tab, Enter: to the next or the previous field, its text selected. */
function go(format: FormatModule, forward: boolean): Command {
  return (view) => {
    if (!view.state.facet(fieldsView)) return false;
    const field = neighbour(view.state, format, forward);
    // At the last field the key does nothing; it never writes a tab.
    if (!field) return true;
    const { from, to } = textRange(view.state, field);
    view.dispatch({
      selection: EditorSelection.single(from, to),
      scrollIntoView: true,
      userEvent: 'select',
    });
    return true;
  };
}

/**
 * Home and End inside a field: the start and the end of its text on this
 * line, as in a plain field. Pressed again there, the key goes on to the edge
 * of the line (the caret's own rule).
 */
function edge(format: FormatModule, end: boolean, extend: boolean): Command {
  return (view) => {
    const state = view.state;
    if (!state.facet(fieldsView)) return false;
    const range = state.selection.main;
    const field = fieldAround(state, format, range.head);
    if (!field) return false;
    const line = state.doc.lineAt(range.head);
    const text = textRange(state, field);
    const indent = line.text.length - line.text.trimStart().length;
    const target = end
      ? Math.min(text.to, line.to)
      : Math.max(text.from, Math.min(line.from + indent, text.to));
    if (target === range.head && (extend || range.empty)) return false;
    view.dispatch({
      selection: extend
        ? EditorSelection.single(range.anchor, target)
        : EditorSelection.cursor(target, end ? -1 : 1),
      scrollIntoView: true,
      userEvent: 'select',
    });
    return true;
  };
}

/** Ctrl+A inside a field: its text. Pressed again, the whole file. */
function selectField(format: FormatModule): Command {
  return (view) => {
    const state = view.state;
    if (!state.facet(fieldsView)) return false;
    const range = state.selection.main;
    const field = fieldAround(state, format, range.from, range.to);
    if (!field) return false;
    const { from, to } = textRange(state, field);
    if (from === to || (range.from === from && range.to === to)) return false;
    view.dispatch({ selection: EditorSelection.single(from, to), userEvent: 'select' });
    return true;
  };
}

/** An edit that writes text: a key, a paste, a drop. */
const typed = (event: string | undefined): boolean =>
  event !== undefined &&
  (event === 'input' ||
    event.startsWith('input.type') ||
    event === 'input.paste' ||
    event === 'input.drop' ||
    event === 'input.indent' ||
    event === 'input.copyline');

/** An edit by the keyboard or the mouse, as against one made by a tool (replace, a fix, undo). */
const byHand = (event: string | undefined): boolean =>
  event !== undefined && (typed(event) || event.startsWith('delete.') || event.startsWith('move.'));

/** `text` with every character the field cannot hold written in its other form. */
function written(text: string, write: Readonly<Record<string, string>>): string {
  let out = '';
  for (const ch of text) out += write[ch] ?? ch;
  return out;
}

/**
 * Typing is taken inside a field only, and what would end the value there is
 * written in its escaped form.
 */
function guard(format: FormatModule): Extension {
  return EditorState.transactionFilter.of((tr) => {
    if (!tr.docChanged || !tr.startState.facet(fieldsView)) return tr;
    const event = tr.annotation(Transaction.userEvent);
    if (!byHand(event)) return tr;
    const state = tr.startState;
    interface Change {
      fromA: number;
      toA: number;
      fromB: number;
      toB: number;
      insert: string;
      field: Field;
    }
    const changes: Change[] = [];
    let inside = true;
    let adds = false;
    tr.changes.iterChanges((fromA, toA, fromB, toB, inserted) => {
      const field = inside ? fieldAround(state, format, fromA, toA) : undefined;
      if (inserted.length > 0) adds = true;
      if (!field) inside = false;
      else changes.push({ fromA, toA, fromB, toB, insert: inserted.toString(), field });
    });
    if (!inside) {
      // Not written. Said only for what adds text: Backspace at the start of
      // a field is not a mistake worth a word.
      if (adds) for (const tell of state.facet(fieldsRefused)) tell();
      return [];
    }
    // A text being composed by an input method is left as it comes.
    if (event?.startsWith('input.type.compose')) return tr;
    let rewritten = false;
    const next = changes.map((change) => {
      const { write, lead } = change.field;
      // The first text of a value that was not there: after what must stand before it.
      const led = lead !== undefined && change.insert.length > 0 ? lead : '';
      const insert = led + (write ? written(change.insert, write) : change.insert);
      if (insert !== change.insert) rewritten = true;
      return { ...change, escaped: insert, led };
    });
    if (!rewritten) return tr;
    const mine = state.changes(
      next.map((change) => ({ from: change.fromA, to: change.toA, insert: change.escaped })),
    );
    // Where a place of the edit as it came is in the edit as it is written.
    const place = (pos: number, assoc: number): number => {
      for (const change of next) {
        if (pos < change.fromB || pos > change.toB || change.insert.length === 0) continue;
        const write = change.field.write;
        const before = change.insert.slice(0, pos - change.fromB);
        if (before.length === 0) return mine.mapPos(change.fromA, -1);
        return (
          mine.mapPos(change.fromA, -1) +
          change.led.length +
          (write ? written(before, write) : before).length
        );
      }
      return mine.mapPos(tr.changes.invertedDesc.mapPos(pos, assoc), assoc);
    };
    const selection = tr.newSelection;
    const spec: TransactionSpec = {
      changes: mine,
      selection: EditorSelection.create(
        selection.ranges.map((range) =>
          EditorSelection.range(place(range.anchor, -1), place(range.head, -1)),
        ),
        selection.mainIndex,
      ),
      effects: tr.effects,
      scrollIntoView: tr.scrollIntoView,
      ...(event ? { userEvent: event } : {}),
    };
    return [spec];
  });
}

/** Firefox, and the engines built on it. */
const gecko = typeof navigator !== 'undefined' && /Gecko\/\d/.test(navigator.userAgent);

/**
 * Typing over the selected text of a field, on Firefox.
 *
 * The editor lets the browser write a typed letter and reads the result. With
 * the text of a box selected, as Tab leaves it, Firefox removes more than the
 * selection: the box goes, and with it everything before it on the line. The
 * guard then sees an edit that reaches outside the field and refuses it, so
 * nothing could be typed over a field chosen with Tab.
 *
 * Here the letter is written by the editor itself, over the selection, before
 * Firefox touches the page. It goes through the same handlers as any typed
 * text (the typing language, the digits, the pairs). A text being composed
 * by an input method is left to the browser.
 */
const typeOverSelection = EditorView.domEventHandlers({
  beforeinput(event, view) {
    if (!gecko || !view.state.facet(fieldsView)) return false;
    if (event.inputType !== 'insertText' || !event.data || event.isComposing || view.composing) {
      return false;
    }
    const selection = view.state.selection;
    if (selection.ranges.length > 1 || selection.main.empty) return false;
    const { from, to } = selection.main;
    const text = event.data;
    event.preventDefault();
    const write = () =>
      view.state.update({
        changes: { from, to, insert: text },
        selection: EditorSelection.cursor(from + text.length),
        scrollIntoView: true,
        userEvent: 'input.type',
      });
    for (const handler of view.state.facet(EditorView.inputHandler)) {
      if (handler(view, from, to, text, write)) return true;
    }
    view.dispatch(write());
    return true;
  },
});

/** Everything the Fields view does with the keyboard, for one format. */
export function fieldsSupport(format: FormatModule): Extension {
  if (!format.fields) return [];
  const next = go(format, true);
  const previous = go(format, false);
  return [
    guard(format),
    typeOverSelection,
    // Before the caret's own keys and the default ones.
    Prec.highest(
      keymap.of([
        { key: 'Tab', run: next, shift: previous },
        { key: 'Enter', run: next, shift: previous },
        { key: 'Mod-Enter', run: next },
        { key: 'Home', run: edge(format, false, false), shift: edge(format, false, true) },
        { key: 'End', run: edge(format, true, false), shift: edge(format, true, true) },
        { key: 'Mod-a', run: selectField(format) },
      ]),
    ),
    EditorView.editorAttributes.compute([fieldsView], (state) =>
      state.facet(fieldsView) ? { class: 'rasf-fields' } : {},
    ),
  ];
}
