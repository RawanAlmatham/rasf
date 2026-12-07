import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { history, isolateHistory, redo, redoDepth, undo, undoDepth } from '@codemirror/commands';
import { EditorState, type ChangeSpec, type Transaction } from '@codemirror/state';
import {
  CR,
  CRLF,
  LF,
  compressLineEndings,
  decodeFile,
  encodeFile,
  expandLineEndings,
  profileLineBreaks,
  type FileProfile,
  type LineEnding,
} from '@rasf/core';
import { describe, expect, it } from 'vitest';
import { profileField, profileState, setProfile } from '../src/profile.ts';

const fixturesDir = join(import.meta.dirname, '..', '..', '..', 'fixtures');
const manifest = JSON.parse(readFileSync(join(fixturesDir, 'manifest.json'), 'utf8')) as {
  fixtures: { path: string }[];
};
const read = (path: string) => new Uint8Array(readFileSync(join(fixturesDir, path)));

const stateFor = (text: string, profile: FileProfile) =>
  EditorState.create({ doc: text, extensions: [profileField.init(() => profile), history()] });

const profileWith = (...endings: LineEnding[]): FileProfile => ({
  encoding: 'utf-8',
  bom: false,
  lineEndings: compressLineEndings(endings),
  trailingNewline: false,
});

const endingsOf = (state: EditorState) => expandLineEndings(state.field(profileField).lineEndings);
const utf8 = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const save = (state: EditorState) =>
  utf8(encodeFile(state.doc.toString(), state.field(profileField)));

describe('text through CodeMirror', () => {
  it.each(manifest.fixtures.map((f) => f.path))('%s comes back byte for byte', (path) => {
    const bytes = read(path);
    const { text, profile } = decodeFile(bytes);
    const state = stateFor(text, profile);
    expect(state.doc.toString()).toBe(text);
    expect(state.doc.lines - 1).toBe(profileLineBreaks(profile));
    expect(encodeFile(state.doc.toString(), state.field(profileField))).toEqual(bytes);
  });

  it('splits lines exactly where core does: at CR, LF and CRLF only', () => {
    const odd = 'a b c\u0085d\u000Be\u000Cf';
    const state = EditorState.create({ doc: odd });
    expect(state.doc.lines).toBe(1);
    expect(state.doc.toString()).toBe(odd);
    expect(decodeFile(new TextEncoder().encode(odd)).profile.lineEndings).toEqual([]);
  });

  it('keeps the text when an edit and its undo cancel out', () => {
    const { text, profile } = decodeFile(read('json/content.json'));
    let state = stateFor(text, profile);
    state = state.update({ changes: { from: 10, insert: 'مرحبا' } }).state;
    state = state.update({ changes: { from: 10, to: 15 } }).state;
    expect(encodeFile(state.doc.toString(), state.field(profileField))).toEqual(
      read('json/content.json'),
    );
  });
});

describe('line endings follow edits (D-012)', () => {
  // Lines: a(CRLF) b(LF) c(CR) d
  const start = () => stateFor('a\nb\nc\nd', profileWith(CRLF, LF, CR));
  const edit = (state: EditorState, changes: ChangeSpec) => state.update({ changes }).state;

  it('gives a new line break the ending of the line where the edit starts', () => {
    expect(save(edit(start(), { from: 1, insert: '\nx' }))).toBe('a\r\nx\r\nb\nc\rd');
    expect(save(edit(start(), { from: 3, insert: '\n' }))).toBe('a\r\nb\n\nc\rd');
    expect(save(edit(start(), { from: 5, insert: '1\n2\n3' }))).toBe('a\r\nb\nc1\r2\r3\rd');
  });

  it('uses the ending of the line above on the last line, and LF in an empty file', () => {
    expect(save(edit(start(), { from: 7, insert: '\ne' }))).toBe('a\r\nb\nc\rd\re');
    const empty = stateFor('', profileWith());
    expect(save(edit(empty, { from: 0, insert: 'x\ny' }))).toBe('x\ny');
  });

  it('keeps a chosen ending in a file that has no line breaks yet', () => {
    const empty = stateFor('', { ...profileWith(), newLineEnding: CRLF });
    expect(save(edit(empty, { from: 0, insert: 'a\nb' }))).toBe('a\r\nb');
  });

  it('remembers the ending when every line break is deleted, for the next one typed', () => {
    const crlf = stateFor('a\nb', profileWith(CRLF));
    const joined = edit(crlf, { from: 1, to: 2 });
    expect(save(joined)).toBe('ab');
    expect(save(edit(joined, { from: 1, insert: '\n' }))).toBe('a\r\nb');
  });

  it('removes exactly the endings of the deleted breaks', () => {
    expect(save(edit(start(), { from: 1, to: 2 }))).toBe('ab\nc\rd');
    expect(save(edit(start(), { from: 3, to: 4 }))).toBe('a\r\nbc\rd');
    expect(save(edit(start(), { from: 0, to: 6 }))).toBe('d');
    expect(save(edit(start(), { from: 1, to: 6, insert: '\n' }))).toBe('a\r\nd');
  });

  it('handles several changes in one transaction', () => {
    const state = edit(start(), [
      { from: 0, insert: '0\n' },
      { from: 3, to: 4 },
      { from: 7, insert: '\n!' },
    ]);
    expect(state.doc.toString()).toBe('0\na\nbc\nd\n!');
    expect(save(state)).toBe('0\r\na\r\nbc\rd\r!');
  });

  it('never loses step with the text, whatever is edited or undone', () => {
    let seed = 12345;
    const random = (n: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed % n;
    };
    const pieces = ['', 'x', '\n', 'س\nص', '\n\n', 'abc', '\nعربي\n'];
    const endings: LineEnding[] = [LF, CRLF, CR];

    for (let round = 0; round < 40; round++) {
      const lines = Array.from({ length: 1 + random(8) }, (_, i) => `line${i}`);
      const initial = lines.slice(1).map(() => endings[random(3)] as LineEnding);
      let state = stateFor(lines.join('\n'), profileWith(...initial));

      for (let step = 0; step < 25; step++) {
        let tr: Transaction;
        if (random(5) === 0) {
          let undone: Transaction | undefined;
          undo({ state, dispatch: (t) => (undone = t) });
          if (!undone) continue;
          tr = undone;
        } else {
          const from = random(state.doc.length + 1);
          const to = Math.min(state.doc.length, from + random(6));
          tr = state.update({
            changes: { from, to, insert: pieces[random(pieces.length)] as string },
          });
        }
        const before = state;
        state = tr.state;

        // One recorded ending per line break, so saving always works.
        expect(endingsOf(state)).toHaveLength(state.doc.lines - 1);
        expect(() => save(state)).not.toThrow();

        // A line break the change did not touch keeps its ending.
        const oldText = before.doc.toString();
        const oldEndings = endingsOf(before);
        const newText = state.doc.toString();
        const newEndings = endingsOf(state);
        let oldIndex = 0;
        for (
          let p = oldText.indexOf('\n');
          p !== -1;
          p = oldText.indexOf('\n', p + 1), oldIndex++
        ) {
          if (tr.changes.touchesRange(p, p + 1)) continue;
          const mapped = tr.changes.mapPos(p, 1);
          expect(newText[mapped]).toBe('\n');
          const newIndex = newText.slice(0, mapped).split('\n').length - 1;
          expect(newEndings[newIndex], `round ${round} step ${step}`).toBe(oldEndings[oldIndex]);
        }
      }
    }
  });
});

// Undo and redo never damage the bytes (OP-023, OP-024, AC-05).
describe('undo and redo give back the exact bytes', () => {
  const withHistory = (text: string, profile: FileProfile) =>
    EditorState.create({ doc: text, extensions: [profileState(profile), history()] });
  const apply = (state: EditorState, spec: ChangeSpec) =>
    state.update({ changes: spec, annotations: isolateHistory.of('full') }).state;
  const step = (state: EditorState, command: typeof undo): EditorState => {
    let next = state;
    command({ state, dispatch: (tr) => (next = tr.state) });
    return next;
  };
  const bytes = (state: EditorState) => encodeFile(state.doc.toString(), state.field(profileField));

  it('restores the ending of a deleted line break in a mixed file', () => {
    // "a\r\nb\nc\rd": joining b and c removes an LF that sits between CRLF and CR lines.
    let state = withHistory('a\nb\nc\nd', profileWith(CRLF, LF, CR));
    state = apply(state, { from: 3, to: 4 });
    expect(save(state)).toBe('a\r\nbc\rd');
    state = step(state, undo);
    expect(save(state)).toBe('a\r\nb\nc\rd');
    state = step(state, redo);
    expect(save(state)).toBe('a\r\nbc\rd');
  });

  it('restores endings removed by a deletion over several lines', () => {
    let state = withHistory('a\nb\nc\nd\ne', profileWith(CR, LF, CRLF, LF));
    state = apply(state, { from: 1, to: 7, insert: '\n' });
    state = step(state, undo);
    expect(save(state)).toBe('a\rb\nc\r\nd\ne');
  });

  it('undoes and redoes conversions', () => {
    let state = withHistory('a\nb', profileWith(CRLF));
    const converted = { ...state.field(profileField), encoding: 'utf-16le' as const, bom: true };
    state = state.update({
      effects: setProfile.of(converted),
      annotations: isolateHistory.of('full'),
    }).state;
    expect(state.field(profileField)).toBe(converted);
    state = step(state, undo);
    expect(state.field(profileField).encoding).toBe('utf-8');
    state = step(state, redo);
    expect(state.field(profileField)).toBe(converted);
  });

  it.each(manifest.fixtures.map((f) => f.path))(
    '%s: any edits, all undone, save to the original bytes',
    (path) => {
      const original = read(path);
      const { text, profile } = decodeFile(original);
      let seed = path.length * 7 + 3;
      const random = (n: number) => {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        return n === 0 ? 0 : seed % n;
      };
      const pieces = ['', 'x', '\n', 'س\nص', '\n\n', '\r\n'];
      let state = withHistory(text, profile);
      for (let i = 0; i < 30; i++) {
        // Never between the two halves of an emoji.
        const whole = (pos: number) =>
          /[\uDC00-\uDFFF]/.test(state.sliceDoc(pos, pos + 1)) ? pos - 1 : pos;
        const from = whole(random(state.doc.length + 1));
        const to = whole(Math.min(state.doc.length, from + random(8)));
        // Joined into one undo step now and then, as fast typing is.
        const isolate = random(3) > 0;
        state = state.update({
          changes: { from, to, insert: pieces[random(pieces.length)] as string },
          ...(isolate ? { annotations: isolateHistory.of('full') } : {}),
        }).state;
      }
      const edited = bytes(state);
      while (undoDepth(state) > 0) state = step(state, undo);
      expect(state.doc.toString()).toBe(text);
      expect(bytes(state)).toEqual(original);
      while (redoDepth(state) > 0) state = step(state, redo);
      expect(bytes(state)).toEqual(edited);
    },
  );
});
