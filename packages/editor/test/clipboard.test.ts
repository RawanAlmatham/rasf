import { EditorState } from '@codemirror/state';
import { CR, CRLF, LF, compressLineEndings, type LineEnding } from '@rasf/core';
import { describe, expect, it } from 'vitest';
import { sliceWithEndings } from '../src/clipboard.ts';
import { profileState } from '../src/profile.ts';

const stateWith = (text: string, ...endings: LineEnding[]) =>
  EditorState.create({
    doc: text,
    extensions: profileState({
      encoding: 'utf-8',
      bom: false,
      lineEndings: compressLineEndings(endings),
      trailingNewline: false,
    }),
  });

describe('copied text keeps the file line endings (D-030)', () => {
  it('writes each line break with its own ending in a mixed file', () => {
    const state = stateWith('a\nب\nc\nد', CRLF, LF, CR);
    expect(sliceWithEndings(state, 0, state.doc.length)).toBe('a\r\nب\nc\rد');
    expect(sliceWithEndings(state, 2, 5)).toBe('ب\nc');
    expect(sliceWithEndings(state, 5, 7)).toBe('\rد');
    expect(sliceWithEndings(state, 0, 1)).toBe('a');
  });

  it('uses the one ending of a file that has one', () => {
    const state = stateWith('سطر\nسطر\n', CRLF, CRLF);
    expect(sliceWithEndings(state, 0, state.doc.length)).toBe('سطر\r\nسطر\r\n');
    expect(sliceWithEndings(stateWith('a\nb', LF), 0, 3)).toBe('a\nb');
  });
});
