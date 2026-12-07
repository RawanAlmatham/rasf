// The direction model: what a region is, the three modes, and how a mode
// turns the natural direction of a piece of text into the one shown.
//
// This file and its neighbours are the one place that decides direction.
// Formats say which parts of a file are content; the editor draws the result.
// Nothing here knows about a format, a browser or an editor.

import type { Direction } from './first-strong.ts';
import type { Side } from './natural.ts';

/**
 * How direction is shown for a document (decision D-022). Display only: the
 * mode is never written to the file.
 *
 * A piece of content always reads in its own order (natural.ts). The mode
 * says which side of the window lines start from (decision D-051):
 *
 * - `auto`: each line of text starts from the side of its own order;
 *   structure (JSON, XML, YAML) starts from the left. The default.
 * - `left`: every line starts from the left.
 * - `right`: every line starts from the right, and structure is mirrored.
 */
export type DirectionMode = 'auto' | 'left' | 'right';

/** The modes in the order they are shown: Left on the left, Right on the right. */
export const DIRECTION_MODES: readonly DirectionMode[] = ['left', 'auto', 'right'];

/**
 * - `content`: one line of a piece of content (a JSON string, an XML text, a
 *   Markdown paragraph, a line of plain text). An island with a direction.
 * - `unit`: a left-to-right island inside content, or inside structure in
 *   Right mode: an escape with the technical text touching it, a URL, inline
 *   code, a tag, a path, or a technical token such as a date. Or, with `rtl`,
 *   a right-to-left name inside such a unit: a folder of a path, an Arabic
 *   tag name, the value of an attribute.
 * - `part`: a piece of syntax inside a unit (one escape or entity). It has no
 *   layout of its own; it is listed so it can be coloured. Always `ltr`.
 */
export type RegionKind = 'content' | 'unit' | 'part';

/** A stretch of one line with a kind and a resolved direction. */
export interface Region {
  readonly from: number;
  readonly to: number;
  readonly kind: RegionKind;
  readonly direction: Direction;
  /**
   * For a right-to-left unit: it is what an element holds between its two
   * tags (decision D-062). Unlike a name, it takes what is typed at its two
   * ends, as a piece of content does.
   */
  readonly inner?: boolean;
}

/**
 * A range of whole lines that are laid out in one direction and start from
 * one side of the window.
 *
 * - `direction`: the direction the lines run in. In plain text it is the
 *   order the line reads in. In Markdown it is the direction of the side:
 *   the marker of a heading, an item or a quote is the first thing of its
 *   line on that side, and the text after it keeps its own order as a piece
 *   of content (decision D-064).
 * - `side`: the side the lines start from. Where it is not the side of
 *   `direction` the lines are moved there and nothing in them is reordered
 *   (a line of plain text in Left or Right, a code block in Right).
 * - `order`: the order the text of the block reads in, given only when it is
 *   not `direction`. For those who draw the text themselves (the preview).
 */
export interface Block {
  readonly from: number;
  readonly to: number;
  readonly direction: Direction;
  readonly side: Side;
  readonly order?: Direction;
}

/** A stretch of text, as offsets. */
export interface Span {
  readonly from: number;
  readonly to: number;
}

/** The direction a line starts from when no block says otherwise. */
export function baseDirection(mode: DirectionMode): Direction {
  return mode === 'right' ? 'rtl' : 'ltr';
}
