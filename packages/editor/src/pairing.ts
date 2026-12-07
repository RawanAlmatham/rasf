// Brackets and quotes (decision D-033).
//
// Two things, both about typing and neither about the file as it is stored:
//
// 1. Matching: the partner of the bracket next to the caret is marked, for
//    brackets of the structure and for brackets inside text.
// 2. Pairing: typing an opening bracket or quote IN THE STRUCTURE of a data
//    file also adds the closing one. Inside text nothing is ever added: a
//    sentence gets exactly the characters that were typed, in the order they
//    were typed (decision D-017).
//
// A closing character that was added this way can be typed over, and is
// removed together with its opening one by Backspace. One that the user
// typed is never touched.

import { bracketMatching, syntaxTree } from '@codemirror/language';
import {
  EditorSelection,
  Facet,
  Prec,
  StateEffect,
  StateField,
  type EditorState,
  type Extension,
  type Transaction,
} from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import type { FormatModule } from '@rasf/formats';

/** Whether a closing bracket or quote is added in the structure (a setting; default yes). */
export const pairingEnabled = Facet.define<boolean, boolean>({
  combine: (values) => values[0] ?? true,
});

/** Brackets that are matched, in the structure and inside text. */
const MATCHED = '()[]{}«»';

/** Positions of closing characters that pairing added and the user has not passed yet. */
const added = StateEffect.define<number>();
const addedField = StateField.define<readonly number[]>({
  create: () => [],
  update(value, tr: Transaction) {
    let next = value;
    if (tr.docChanged && next.length > 0) {
      next = next
        .map((pos) => tr.changes.mapPos(pos, 1, 1 /* MapMode.TrackDel */))
        .filter((pos): pos is number => pos !== null);
    }
    for (const effect of tr.effects) {
      if (effect.is(added)) next = [...next, effect.value];
    }
    if (next.length > 0 && (tr.selection || tr.docChanged)) {
      // Once the caret leaves the pair, the closing character is the user's.
      const { head, empty } = tr.newSelection.main;
      const line = tr.newDoc.lineAt(head);
      next = empty ? next.filter((pos) => pos >= head && pos <= line.to) : [];
    }
    return next;
  },
});

/** True if `pos` is in the structure of the file: not inside any text. */
function inStructure(state: EditorState, format: FormatModule, pos: number): boolean {
  let within = (format.pairInside ?? []).length === 0;
  for (let node = syntaxTree(state).resolveInner(pos, -1); ;) {
    const rule = format.nodes[node.name];
    if (rule?.kind === 'content') {
      const delimited = (rule.open?.length ?? 0) > 0 || (rule.close?.length ?? 0) > 0;
      // Inside the quotes of a string; at either end of text with no quotes.
      if (delimited ? node.from < pos && pos < node.to : node.from <= pos && pos <= node.to) {
        return false;
      }
      // A string that is not closed yet runs to the end of its line.
      if (rule.toLineEnd && node.from < pos) return false;
    }
    if (format.pairInside?.includes(node.name) && node.from < pos && pos < node.to) within = true;
    if (!node.parent) break;
    node = node.parent;
  }
  return within;
}

/** What may follow a new pair: the end of the line, a space, or more structure. */
const MAY_FOLLOW = /^$|[\s,:;=>)\]}]/;

function pairingFor(format: FormatModule): Extension {
  const pairs = format.pairs ?? [];
  if (pairs.length === 0) return [];
  const closeOf = new Map(pairs.map((pair) => [pair.charAt(0), pair.charAt(1)]));
  const closers = new Set(pairs.map((pair) => pair.charAt(1)));

  const onInput = EditorView.inputHandler.of((view, from, to, text) => {
    if (text.length !== 1 || view.composing || view.state.readOnly) return false;
    const state = view.state;
    const main = state.selection.main;
    if (!main.empty || from !== main.head || to !== main.head) return false;
    const next = state.doc.sliceString(from, from + 1);

    // Typing over a closing character that pairing added.
    if (closers.has(text) && next === text && state.field(addedField).includes(from)) {
      view.dispatch({
        selection: EditorSelection.cursor(from + 1),
        scrollIntoView: true,
        userEvent: 'input.type',
      });
      return true;
    }

    if (!state.facet(pairingEnabled)) return false;
    const close = closeOf.get(text);
    if (close === undefined || !MAY_FOLLOW.test(next)) return false;
    if (!inStructure(state, format, from)) return false;
    // A quote right after a letter or digit closes or continues something; leave it.
    if (close === text && /[\p{L}\p{N}]/u.test(state.doc.sliceString(from - 1, from))) {
      return false;
    }
    view.dispatch({
      changes: { from, insert: text + close },
      selection: EditorSelection.cursor(from + 1),
      effects: added.of(from + 1),
      scrollIntoView: true,
      userEvent: 'input.type',
    });
    return true;
  });

  // Backspace between an opening character and the closing one pairing added.
  const onBackspace = keymap.of([
    {
      key: 'Backspace',
      run(view) {
        const state = view.state;
        const { head, empty } = state.selection.main;
        if (!empty || head === 0 || !state.field(addedField).includes(head)) return false;
        const before = state.doc.sliceString(head - 1, head);
        if (closeOf.get(before) !== state.doc.sliceString(head, head + 1)) return false;
        view.dispatch({
          changes: { from: head - 1, to: head + 1 },
          scrollIntoView: true,
          userEvent: 'delete.backward',
        });
        return true;
      },
    },
  ]);

  return [addedField, onInput, Prec.high(onBackspace)];
}

/** Bracket matching and, for formats that ask for it, pairing in the structure. */
export function brackets(format: FormatModule): Extension {
  return [bracketMatching({ brackets: MATCHED }), pairingFor(format)];
}
