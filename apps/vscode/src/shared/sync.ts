// What the extension and its page say to each other, and how one text
// becomes another. Plain TypeScript: no VS Code and no browser types, so that
// both sides and the tests share it.
//
// The file is VS Code's: its text document is the one copy that is saved, and
// its undo history is the one that Ctrl+Z walks. The page shows that text in
// Rasf and sends back each change the person makes there, as a range of lines
// and columns, so that VS Code keeps its own line endings and its own undo
// steps.
//
// Every message about the text carries the version of the document it was
// made from. A change made from an older version than the extension's is not
// applied: the page is sent the whole text again instead.

/** A place in the text: a line counted from 0 and a column in UTF-16 units. */
export interface LinePosition {
  readonly line: number;
  readonly character: number;
}

/** One stretch of the text replaced, by offsets into the text before the change. */
export interface TextChange {
  readonly from: number;
  readonly to: number;
  readonly insert: string;
}

export type DirectionMode = 'left' | 'auto' | 'right';

/** What the page can be asked to do from a VS Code command. */
export type PageCommand =
  | { readonly name: 'direction'; readonly mode: DirectionMode }
  | { readonly name: 'toggleFields' }
  | { readonly name: 'toggleInvisibles' };

/** From the extension to the page. */
export type ToPage =
  | {
      readonly type: 'init';
      readonly text: string;
      readonly version: number;
      readonly fileName: string;
      readonly language: 'en' | 'ar';
      readonly fontSize: number;
      readonly readOnly: boolean;
    }
  /** The text changed in VS Code (undo, another editor, a formatter), or a resync. */
  | { readonly type: 'text'; readonly text: string; readonly version: number }
  | { readonly type: 'command'; readonly command: PageCommand };

/** From the page to the extension. */
export type FromPage =
  | { readonly type: 'ready' }
  | {
      readonly type: 'edit';
      /** The version of the document the change was made from. */
      readonly version: number;
      readonly from: LinePosition;
      readonly to: LinePosition;
      readonly insert: string;
    };

/** Line breaks as the page holds them: VS Code may give "\r\n". */
export const toPageText = (text: string): string => text.replace(/\r\n?/g, '\n');

const isHigh = (code: number): boolean => code >= 0xd800 && code <= 0xdbff;
const isLow = (code: number): boolean => code >= 0xdc00 && code <= 0xdfff;

/**
 * The one stretch of `before` that is replaced to give `after`: what the two
 * share at the start and at the end is left out. Undefined when they are the
 * same. A letter written with two UTF-16 units is never cut in two.
 */
export function changeBetween(before: string, after: string): TextChange | undefined {
  if (before === after) return undefined;
  const shorter = Math.min(before.length, after.length);
  let start = 0;
  while (start < shorter && before.charCodeAt(start) === after.charCodeAt(start)) start++;
  let endBefore = before.length;
  let endAfter = after.length;
  while (
    endBefore > start &&
    endAfter > start &&
    before.charCodeAt(endBefore - 1) === after.charCodeAt(endAfter - 1)
  ) {
    endBefore--;
    endAfter--;
  }
  if (start > 0 && isHigh(before.charCodeAt(start - 1))) start--;
  if (endBefore < before.length && isLow(before.charCodeAt(endBefore))) {
    endBefore++;
    endAfter++;
  }
  // Moving the start back may pass the end of a stretch that became empty.
  endBefore = Math.max(endBefore, start);
  endAfter = Math.max(endAfter, start);
  return { from: start, to: endBefore, insert: after.slice(start, endAfter) };
}

/** The line and column of an offset into a text whose lines end with "\n". */
export function positionAt(text: string, offset: number): LinePosition {
  let line = 0;
  let lineStart = 0;
  for (let at = text.indexOf('\n'); at !== -1 && at < offset; at = text.indexOf('\n', at + 1)) {
    line++;
    lineStart = at + 1;
  }
  return { line, character: offset - lineStart };
}

/** The offset of a line and column in a text whose lines end with "\n". */
export function offsetAt(text: string, position: LinePosition): number {
  let lineStart = 0;
  for (let line = 0; line < position.line; line++) {
    const at = text.indexOf('\n', lineStart);
    if (at === -1) return text.length;
    lineStart = at + 1;
  }
  const lineEnd = text.indexOf('\n', lineStart);
  const end = lineEnd === -1 ? text.length : lineEnd;
  return Math.min(lineStart + position.character, end);
}

/** The change as the extension applies it: lines and columns in the text before it. */
export function editMessage(before: string, change: TextChange, version: number): FromPage {
  return {
    type: 'edit',
    version,
    from: positionAt(before, change.from),
    to: positionAt(before, change.to),
    insert: change.insert,
  };
}

/** Applies a change made of lines and columns to a text, as the extension's document would. */
export function applyEdit(
  text: string,
  edit: { readonly from: LinePosition; readonly to: LinePosition; readonly insert: string },
): string {
  return (
    text.slice(0, offsetAt(text, edit.from)) + edit.insert + text.slice(offsetAt(text, edit.to))
  );
}
