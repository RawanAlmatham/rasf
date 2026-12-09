// The notes of a new version, read for the panel in Settings > About (D-093).
//
// The notes are the release's Markdown file (docs/releasing.md): a summary
// line in English and one in Arabic, then a section for each language with
// the changes as a list. Only that much is read: the summary and the list
// items of the window's language. Nothing in it is ever turned into HTML;
// bold and code are kept as marks for the page to draw as text.

/** A piece of a line: plain text, bold, or code. */
export interface NotePiece {
  readonly text: string;
  readonly kind: 'text' | 'bold' | 'code';
}

export interface ReleaseNotes {
  /** The one-line summary, when there is one. */
  readonly summary: NotePiece[] | undefined;
  /** What changed, one entry per item of the list. */
  readonly items: NotePiece[][];
}

const ARABIC = /[؀-ۿ]/;

/** A line's bold and code marks, and links reduced to their words. */
export function notePieces(line: string): NotePiece[] {
  const pieces: NotePiece[] = [];
  // [words](address) keeps the words; a bare address stays as it is.
  const text = line.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  const pattern = /\*\*(.+?)\*\*|`([^`]+)`/g;
  let at = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > at) pieces.push({ text: text.slice(at, match.index), kind: 'text' });
    if (match[1] !== undefined) pieces.push({ text: match[1], kind: 'bold' });
    else pieces.push({ text: match[2] ?? '', kind: 'code' });
    at = match.index + match[0].length;
  }
  if (at < text.length) pieces.push({ text: text.slice(at), kind: 'text' });
  return pieces;
}

/**
 * The summary and the changes in one language, or undefined when the notes
 * are not such a file (a link, or nothing).
 */
export function readReleaseNotes(
  notes: string | undefined,
  language: 'ar' | 'en',
): ReleaseNotes | undefined {
  if (!notes || /^https?:\/\/\S+$/.test(notes.trim())) return undefined;
  const lines = notes.split(/\r?\n/);
  const heading = language === 'ar' ? /^##\s+العربية\s*$/ : /^##\s+English\s*$/;
  const start = lines.findIndex((line) => heading.test(line));
  const items: NotePiece[][] = [];
  if (start >= 0) {
    for (const line of lines.slice(start + 1)) {
      if (/^##\s/.test(line)) break;
      const item = /^\s*[-*]\s+(.*)$/.exec(line);
      if (item?.[1]) items.push(notePieces(item[1].trim()));
    }
  }
  // The summary: the first paragraph before the sections that opens in bold, in that language.
  const before = start >= 0 ? lines.slice(0, start) : lines;
  const first = before.find((line) => {
    const opening = /^\*\*(.+?)\*\*/.exec(line.trim());
    return opening?.[1] !== undefined && ARABIC.test(opening[1]) === (language === 'ar');
  });
  const summary = first ? (/^\*\*(.+?)\*\*/.exec(first.trim())?.[1] ?? undefined) : undefined;
  if (!summary && items.length === 0) return undefined;
  return { summary: summary ? notePieces(summary) : undefined, items };
}
