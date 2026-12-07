// Invisible characters in the text (decisions D-016 and D-043).
//
// Hidden (the default): a direction character takes no room and has no
// effect on the layout around it; the regions decide every direction. The
// other invisible characters are left to do their ordinary work (a joiner
// joins, a no-break space is a space).
//
// Shown: every invisible character is replaced, on screen only, by a small
// marker: its short name as a tag, or a sign. A character that can mislead a
// reader (an override, an embedding or isolate with no partner) is marked as
// dangerous. Nothing here changes the text (decision D-008); removing is a
// separate action that the user asks for.

import { Facet, type EditorState, type Extension, type Text } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  MatchDecorator,
  ViewPlugin,
  WidgetType,
  highlightSpecialChars,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';
import {
  INVISIBLE_SIGNS,
  type InvisibleAt,
  type InvisibleCount,
  type InvisibleStyle,
  type InvisibleSummary,
} from './invisible-types.ts';
import {
  INVISIBLE_CHARACTERS,
  countInvisible,
  findMisleading,
  invisibleOf,
  invisiblePattern,
  joinerInPlace,
  type InvisibleCharacter,
  type InvisibleId,
  type Misleading,
} from '@rasf/core';

/** True while the markers are shown. While they are hidden, the caret passes over direction characters. */
export const invisiblesShown = Facet.define<boolean, boolean>({
  combine: (values) => values[0] ?? false,
});

/** The class of every shown marker; the app finds markers under the pointer by it. */
export const MARKER_CLASS = 'rasf-invisible';

const code = String.fromCodePoint;
const range = (from: number, to: number): string => `${code(from)}-${code(to)}`;

// CodeMirror's default list of special characters, without the invisible
// characters of our table (those are drawn here, or left alone when hidden).
const OTHER_SPECIAL = new RegExp(
  `[${range(0x00, 0x08)}${range(0x0a, 0x1f)}${range(0x7f, 0x9f)}` +
    `${code(0x2028)}${code(0x2029)}${range(0xfff9, 0xfffc)}]`,
  'gu',
);

class Marker extends WidgetType {
  constructor(
    readonly character: InvisibleCharacter,
    readonly style: InvisibleStyle | 'hidden',
    readonly danger: boolean,
  ) {
    super();
  }

  override eq(other: Marker): boolean {
    return (
      other.character === this.character &&
      other.style === this.style &&
      other.danger === this.danger
    );
  }

  override toDOM(): HTMLElement {
    const span = document.createElement('span');
    if (this.style === 'hidden') {
      span.className = 'rasf-direction-hidden';
      span.setAttribute('aria-hidden', 'true');
      return span;
    }
    const { id, kind, direction } = this.character;
    const hex = this.character.code.toString(16).toUpperCase().padStart(4, '0');
    span.className = [
      MARKER_CLASS,
      `${MARKER_CLASS}-${this.style === 'tags' ? 'tag' : 'sign'}`,
      `${MARKER_CLASS}-${kind}`,
      direction ? 'rasf-direction-mark' : '',
      this.danger ? `${MARKER_CLASS}-danger` : '',
    ]
      .filter(Boolean)
      .join(' ');
    span.textContent = this.style === 'tags' ? id : INVISIBLE_SIGNS[id];
    span.dataset['id'] = id;
    span.dataset['code'] = hex;
    // What the marker says, in words, is the app's (the card it shows); the
    // short name and the code are the same in every language.
    span.setAttribute('aria-label', `${id} U+${hex}`);
    return span;
  }

  override ignoreEvent(): boolean {
    return false;
  }
}

/** True if the direction character at `pos` can mislead: an override, or one with no partner on its line. */
function misleadsAt(doc: Text, pos: number): boolean {
  const line = doc.lineAt(pos);
  return findMisleading(line.text, line.from).some((found) => found.index === pos);
}

/**
 * How invisible characters are drawn. `show` is the one switch for all of
 * them; while it is off only direction characters are touched, and they are
 * made to take no room.
 */
export function invisibleMarkers(show: boolean, style: InvisibleStyle): Extension {
  const decorator = new MatchDecorator({
    regexp: new RegExp(
      invisiblePattern(show ? undefined : (character) => character.direction),
      'gu',
    ),
    decoration: (match, view, pos) => {
      const character = invisibleOf(match[0].codePointAt(0) ?? 0);
      if (!character) return null;
      const danger = show && character.direction && misleadsAt(view.state.doc, pos);
      return Decoration.replace({
        widget: new Marker(character, show ? style : 'hidden', danger),
      });
    },
  });
  const marks = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = decorator.createDeco(view);
      }
      update(update: ViewUpdate): void {
        this.decorations = decorator.updateDeco(update, this.decorations);
      }
    },
    { decorations: (plugin) => plugin.decorations },
  );
  return [marks, invisiblesShown.of(show), highlightSpecialChars({ specialChars: OTHER_SPECIAL })];
}

// --- What a document holds ----------------------------------------------------

const MISLEADING_LIMIT = 1000;
const ANY = new RegExp(invisiblePattern(), 'u');
const OPENER_OR_POP = new RegExp(
  invisiblePattern((character) => character.direction && character.kind !== 'mark'),
  'u',
);
const JOINER = new RegExp(
  invisiblePattern((character) => character.kind === 'joiner'),
  'gu',
);

/** Reads the whole document, line by line, without copying it into one string. */
export function summarizeInvisible(doc: Text): InvisibleSummary {
  const counts = new Map<InvisibleId, number>();
  const misplaced = new Set<InvisibleId>();
  const misleading: Misleading[] = [];
  let offset = 0;
  // A document gives its lines and its line breaks one after the other.
  for (const piece of doc.iter()) {
    if (ANY.test(piece)) {
      countInvisible(piece, counts);
      if (misleading.length < MISLEADING_LIMIT && OPENER_OR_POP.test(piece)) {
        misleading.push(...findMisleading(piece, offset, MISLEADING_LIMIT - misleading.length));
      }
      for (const match of piece.matchAll(JOINER)) {
        const id = invisibleOf(match[0].charCodeAt(0))?.id;
        if (id && !joinerInPlace(piece, match.index)) misplaced.add(id);
      }
    }
    offset += piece.length;
  }
  const list: InvisibleCount[] = [];
  let total = 0;
  for (const { id, kind } of INVISIBLE_CHARACTERS) {
    const count = counts.get(id);
    if (count === undefined) continue;
    total += count;
    list.push({ id, count, normal: kind === 'joiner' && !misplaced.has(id) });
  }
  return { total, counts: list, misleading };
}

export function invisibleAt(state: EditorState, pos: number): InvisibleAt | undefined {
  if (pos < 0 || pos >= state.doc.length) return undefined;
  const character = invisibleOf(state.doc.sliceString(pos, pos + 1).charCodeAt(0));
  if (!character) return undefined;
  const line = state.doc.lineAt(pos);
  const misleading = character.direction
    ? findMisleading(line.text, line.from).find((found) => found.index === pos)?.reason
    : undefined;
  return {
    id: character.id,
    code: character.code,
    from: pos,
    misleading,
    normal: character.kind === 'joiner' && joinerInPlace(line.text, pos - line.from),
  };
}

/** Positions of the invisible characters in [from, to) that `keep` chooses, in order. */
export function invisiblePositions(
  doc: Text,
  from: number,
  to: number,
  keep: (character: InvisibleCharacter) => boolean,
  limit = Infinity,
): number[] {
  const found: number[] = [];
  let offset = from;
  const cursor = doc.iterRange(from, to);
  for (cursor.next(); !cursor.done && found.length < limit; cursor.next()) {
    const piece = cursor.value;
    if (ANY.test(piece)) {
      for (let i = 0; i < piece.length && found.length < limit; i++) {
        const character = invisibleOf(piece.charCodeAt(i));
        if (character && keep(character)) found.push(offset + i);
      }
    }
    offset += piece.length;
  }
  return found;
}

/** True if the character at `pos` is a direction character, which is hidden when markers are off. */
export function isDirectionCharacterAt(doc: Text, pos: number): boolean {
  if (pos < 0 || pos >= doc.length) return false;
  return invisibleOf(doc.sliceString(pos, pos + 1).charCodeAt(0))?.direction === true;
}
