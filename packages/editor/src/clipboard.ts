// Copy and cut put the text on the clipboard exactly as stored (decision
// D-030): in logical order, as everywhere, and with each line break
// written with the ending it has in the file (LF, CRLF or CR), not the "\n"
// the editor keeps in memory.
//
// Paste inserts what it receives. Nothing is cleaned or normalised; the line
// breaks in it take the ending of the line they go into, like any inserted
// line break (decision D-012).

import { EditorView } from '@codemirror/view';
import { lineEndingKind, LF, type LineEnding, type LineEndings } from '@rasf/core';
import type { EditorState, Extension } from '@codemirror/state';
import { profileField } from './profile.ts';

/** The endings of line breaks `first`, `first + 1`, ... in order. */
function* endingsFrom(endings: LineEndings, first: number): Generator<LineEnding> {
  let start = 0;
  for (const run of endings) {
    const end = start + run.count;
    for (let i = Math.max(first, start); i < end; i++) yield run.ending;
    start = end;
  }
}

/** The text between two positions with the file's own line endings. */
export function sliceWithEndings(state: EditorState, from: number, to: number): string {
  const text = state.sliceDoc(from, to);
  const { lineEndings } = state.field(profileField);
  const kind = lineEndingKind(lineEndings);
  if (kind === undefined || kind === LF || !text.includes('\n')) return text;
  if (kind !== 'mixed') return text.split('\n').join(kind);
  const lines = text.split('\n');
  const endings = endingsFrom(lineEndings, state.doc.lineAt(from).number - 1);
  const parts: string[] = [];
  lines.forEach((line, i) => {
    parts.push(line);
    if (i < lines.length - 1) parts.push(endings.next().value ?? LF);
  });
  return parts.join('');
}

export const clipboard: Extension = EditorView.clipboardOutputFilter.of((text, state) => {
  const ranges = state.selection.ranges.filter((range) => !range.empty);
  // A copy with nothing selected copies whole lines without their break.
  if (ranges.length === 0) return text;
  // Only rewrite the text CodeMirror built from the selection (a drag may
  // carry something else).
  const plain = ranges.map((r) => state.sliceDoc(r.from, r.to)).join(state.lineBreak);
  if (plain !== text) return text;
  // A selection can be several pieces of the text (selection.ts). They are
  // one selection: its pieces follow each other in the order they are read,
  // with nothing put between them.
  return ranges.map((r) => sliceWithEndings(state, r.from, r.to)).join('');
});
