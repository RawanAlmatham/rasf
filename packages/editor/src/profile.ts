// Keeps the file profile (encoding, byte-order mark, the ending of every
// line) next to the text inside the editor state, and keeps the per-line
// endings in step with every edit (decision D-012).
//
// CodeMirror holds the text with "\n" only. The profile is what lets us write
// the same bytes back.
//
// Undo and redo. An edit that inserts a line break gives it the
// ending of its line (D-012). Undoing the deletion of a line break would do
// the same, and in a file with mixed endings that is not always the ending
// the break had. So every transaction that changes the profile leaves the
// profile it started from in the history; undo puts that exact profile back
// after the text, and redo the one after it. Explicit conversions (encoding,
// line endings) go through the same path, so they undo like any edit.

import { invertedEffects } from '@codemirror/commands';
import { StateEffect, StateField, type Extension, type Transaction } from '@codemirror/state';
import { newFileProfile, spliceLineEndings, type FileProfile } from '@rasf/core';

/** Replaces the profile (an explicit conversion, or undo and redo). */
export const setProfile = StateEffect.define<FileProfile>();

function applyChanges(profile: FileProfile, tr: Transaction): FileProfile {
  let endings = profile.lineEndings;
  // What new breaks become when the text has none left to follow.
  let fallback = profile.newLineEnding;
  let changed = false;
  tr.changes.iterChanges((fromA, toA, fromB, _toB, inserted) => {
    const removedBreaks =
      tr.startState.doc.lineAt(toA).number - tr.startState.doc.lineAt(fromA).number;
    const insertedBreaks = inserted.lines - 1;
    if (removedBreaks === 0 && insertedBreaks === 0) return;
    // Changes come in document order, so the endings of everything before
    // this change are already final: its line number in the new document is
    // its index in the list we are building.
    const fromLine = tr.newDoc.lineAt(fromB).number - 1;
    const before = endings;
    endings = spliceLineEndings(endings, fromLine, removedBreaks, insertedBreaks, fallback);
    const last = before[before.length - 1];
    if (endings.length === 0 && last) fallback = last.ending;
    changed = true;
  });
  if (!changed) return profile;
  return fallback === undefined
    ? { ...profile, lineEndings: endings }
    : { ...profile, lineEndings: endings, newLineEnding: fallback };
}

export const profileField = StateField.define<FileProfile>({
  create: () => newFileProfile(),
  update(profile, tr) {
    let next = tr.docChanged ? applyChanges(profile, tr) : profile;
    // When the history joins several edits into one undo step, it lists the
    // oldest profile last, so the last one wins.
    for (const effect of tr.effects) if (effect.is(setProfile)) next = effect.value;
    return next;
  },
});

/** The profile field together with its place in the undo history. */
export function profileState(profile: FileProfile): Extension {
  return [
    profileField.init(() => profile),
    invertedEffects.of((tr) => {
      const before = tr.startState.field(profileField);
      return before === tr.state.field(profileField) ? [] : [setProfile.of(before)];
    }),
  ];
}
