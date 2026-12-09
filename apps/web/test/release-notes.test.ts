// Reading the notes of a new version for the panel in About (D-093).

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { notePieces, readReleaseNotes } from '../src/app/release-notes.ts';

const text = (pieces: { text: string }[] | undefined): string =>
  (pieces ?? []).map((piece) => piece.text).join('');

describe('release notes', () => {
  const notes = readFileSync(
    new URL('../../../docs/releases/1.0.0-beta.3.md', import.meta.url),
    'utf8',
  );

  it('reads the summary and the changes of the window language', () => {
    const ar = readReleaseNotes(notes, 'ar');
    expect(text(ar?.summary)).toMatch(/^النسخة التجريبية الثالثة من رصف/);
    expect(ar?.items.length).toBeGreaterThan(2);
    expect(ar?.items.every((item) => /[؀-ۿ]/.test(text(item)))).toBe(true);

    const en = readReleaseNotes(notes, 'en');
    expect(text(en?.summary)).toMatch(/^The third test version of Rasf/);
    expect(text(en?.items[0])).toMatch(/^macOS no longer says Rasf/);
    // The list ends at the next section.
    expect(en?.items.some((item) => /[؀-ۿ]/.test(text(item)))).toBe(false);
  });

  it('a link, or nothing, is not notes', () => {
    expect(readReleaseNotes('https://github.com/qunaieer/rasf/releases/tag/v1.0.0', 'en')).toBe(
      undefined,
    );
    expect(readReleaseNotes(undefined, 'ar')).toBe(undefined);
    expect(readReleaseNotes('', 'ar')).toBe(undefined);
  });

  it('keeps bold and code as marks, and a link as its words', () => {
    expect(notePieces('**Bold** then `code` and [words](https://x.test) end')).toEqual([
      { text: 'Bold', kind: 'bold' },
      { text: ' then ', kind: 'text' },
      { text: 'code', kind: 'code' },
      { text: ' and words end', kind: 'text' },
    ]);
  });
});
