// Turns a digit into the wanted kind as it is typed (decision D-055).
//
// Typing only: a paste, a drop and what is already in the file are never
// touched. Where a format needs Western digits (a number in JSON, the inside
// of an XML tag) a digit is left as the keyboard gives it, so that the switch
// for Arabic-Indic digits cannot break a file.

import { syntaxTree } from '@codemirror/language';
import { EditorSelection, Facet, type EditorState, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { typedDigits, type TypedDigits } from '@rasf/core';
import type { FormatModule } from '@rasf/formats';

/** Which digits typing gives (a setting; the keyboard's own by default). */
export const typedDigitsWanted = Facet.define<TypedDigits, TypedDigits>({
  combine: (values) => values[0] ?? 'keyboard',
});

/** True if `pos` is inside a piece of content of the format: between the quotes of a string, in a text. */
function inContent(state: EditorState, format: FormatModule, pos: number): boolean {
  for (let node = syntaxTree(state).resolveInner(pos, -1); ; node = node.parent) {
    const rule = format.nodes[node.name];
    // A name (of a tag, of an attribute) is not text.
    if (rule?.kind === 'content' && !rule.rtlOnly) {
      const delimited = (rule.open?.length ?? 0) > 0 || (rule.close?.length ?? 0) > 0;
      if (delimited ? node.from < pos && pos < node.to : node.from <= pos && pos <= node.to) {
        return true;
      }
      // A string that is not closed yet runs to the end of its line.
      if (rule.toLineEnd && node.from < pos) return true;
    }
    if (!node.parent) return false;
  }
}

/** True if `pos` is between the "<" and the ">" of a tag. */
function inTag(state: EditorState, pos: number): boolean {
  const line = state.doc.lineAt(pos);
  const before = state.sliceDoc(Math.max(line.from, pos - 2000), pos);
  return before.lastIndexOf('<') > before.lastIndexOf('>');
}

/** True if an Arabic-Indic digit may be written at `pos`. */
function arabicAllowed(state: EditorState, format: FormatModule, pos: number): boolean {
  if (format.westernDigits === 'outside-content') return inContent(state, format, pos);
  if (format.westernDigits === 'in-tags')
    return inContent(state, format, pos) || !inTag(state, pos);
  return true;
}

/** The extension that applies the wanted digits to what is typed in a file of `format`. */
export function digitsFor(format: FormatModule): Extension {
  return EditorView.inputHandler.of((view, from, to, text) => {
    const state = view.state;
    const wanted = state.facet(typedDigitsWanted);
    if (wanted === 'keyboard' || view.composing || state.readOnly) return false;
    const changed = typedDigits(text, wanted);
    if (changed === text) return false;
    if (wanted === 'arabic' && !arabicAllowed(state, format, from)) return false;
    const main = state.selection.main;
    view.dispatch(
      from === main.from && to === main.to
        ? state.update(state.replaceSelection(changed), {
            userEvent: 'input.type',
            scrollIntoView: true,
          })
        : state.update({
            changes: { from, to, insert: changed },
            selection: EditorSelection.cursor(from + changed.length),
            userEvent: 'input.type',
            scrollIntoView: true,
          }),
    );
    return true;
  });
}
