import { describe, expect, it } from 'vitest';
import {
  applyEdit,
  changeBetween,
  editMessage,
  offsetAt,
  positionAt,
  toPageText,
} from '../src/shared/sync.ts';

describe('changeBetween', () => {
  it('finds nothing when the texts are the same', () => {
    expect(changeBetween('نص', 'نص')).toBeUndefined();
  });

  it('is only the stretch that changed', () => {
    expect(changeBetween('{"a": "نص"}', '{"a": "نص جديد"}')).toEqual({
      from: 9,
      to: 9,
      insert: ' جديد',
    });
    expect(changeBetween('abcdef', 'abXef')).toEqual({ from: 2, to: 4, insert: 'X' });
    expect(changeBetween('abc', '')).toEqual({ from: 0, to: 3, insert: '' });
    expect(changeBetween('', 'abc')).toEqual({ from: 0, to: 0, insert: 'abc' });
  });

  it('does not cut a letter written with two units in two', () => {
    // Two emoji that share their first unit.
    const before = 'a😀b';
    const after = 'a😃b';
    const change = changeBetween(before, after);
    expect(change).toEqual({ from: 1, to: 3, insert: '😃' });
  });

  it('turns any text into any other', () => {
    const texts = ['', 'نص', 'نص\nسطر', 'a😀\nb', '😀😀', '{\n  "x": "عربي"\n}\n', '\n\n'];
    for (const before of texts) {
      for (const after of texts) {
        const change = changeBetween(before, after);
        const result = change
          ? before.slice(0, change.from) + change.insert + before.slice(change.to)
          : before;
        expect(result).toBe(after);
      }
    }
  });
});

describe('lines and columns', () => {
  const text = 'سطر أول\nsecond\n\nآخر';

  it('go both ways', () => {
    for (let offset = 0; offset <= text.length; offset++) {
      expect(offsetAt(text, positionAt(text, offset))).toBe(offset);
    }
    expect(positionAt(text, 0)).toEqual({ line: 0, character: 0 });
    expect(positionAt(text, 8)).toEqual({ line: 1, character: 0 });
    expect(positionAt(text, text.length)).toEqual({ line: 3, character: 3 });
  });

  it('a place past the end of a line or of the text stays inside it', () => {
    expect(offsetAt(text, { line: 0, character: 99 })).toBe(7);
    expect(offsetAt(text, { line: 9, character: 0 })).toBe(text.length);
  });

  it('an edit sent by the page gives the page text in the extension', () => {
    const before = '{\n  "a": "نص"\n}';
    const after = '{\n  "a": "نص",\n  "b": "ثاني"\n}';
    const change = changeBetween(before, after);
    if (!change) throw new Error('no change');
    const message = editMessage(before, change, 4);
    if (message.type !== 'edit') throw new Error('not an edit');
    expect(message.version).toBe(4);
    expect(applyEdit(before, message)).toBe(after);
  });
});

it('the page holds "\\n" line breaks whatever the file has', () => {
  expect(toPageText('a\r\nb\rc\nd')).toBe('a\nb\nc\nd');
});
