// Left-to-right units inside a piece of content.
//
// A unit is an island that always runs left to right: an escape, entity, URL
// or inline code together with the technical text touching it, or a technical
// token such as a date (tokens.ts). Without units each escape would be an
// island of its own and the islands would be laid out right to left around
// the words between them.

import type { Direction } from './first-strong.ts';
import { isRtlCodeUnit } from './first-strong.ts';
import type { Region, Span } from './model.ts';
import { readingOrder } from './natural.ts';
import {
  findPaths,
  findRanges,
  findTags,
  findTokens,
  hasRtl,
  isSignedNumber,
  mergeSpans,
  withoutSign,
} from './tokens.ts';

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
const LATIN_LETTER = /\p{L}/u;
const CLOSING = /[)\]}"'»”’.,;:!?]/;
const OPENING = /[([{"'«“‘]/;

const isSpace = (ch: string): boolean => /\s/.test(ch);
const isRtl = (ch: string): boolean => isRtlCodeUnit(ch.charCodeAt(0));

/**
 * Grows a seed (a piece of inline syntax, or a token) into a unit: the
 * left-to-right text it belongs to.
 *
 * - It takes the characters touching it on both sides, up to white space or
 *   a right-to-left character.
 * - It goes on across white space when a Latin word or a number follows, as
 *   the Unicode rules would for a Latin word: `+966 50 123 4567` is one unit.
 *   Backwards it does the same for Latin words, and for numbers that follow
 *   a Latin word (`Python 3.12 \n`).
 * - It does not go on across white space after closing punctuation, or back
 *   across it before opening punctuation: in `(95%) ok` the bracket ends it.
 * - It never grows into another seed: two escapes or two tokens with a space
 *   between them are two things in the sentence, in sentence order.
 * - It never takes a character of a `wall`: a tag or an element, which is
 *   always a unit by itself.
 * - Punctuation left at the outer ends is given back, so a full stop after
 *   the unit still belongs to the sentence.
 *
 *   "قال \"Hello\"."               the unit is \"Hello\"
 *   "افتح C:\\Users\\Admin"        the unit is C:\\Users\\Admin
 *   "استخدم &lt;div&gt;"           the unit is &lt;div&gt;
 *   "السعودية\nProject Management" the unit is \nProject Management
 *   "بنسبة (95%)."                 the unit is 95%
 */
function unitGrower(
  piece: string,
  seeds: readonly Span[],
  walls: readonly Span[] = [],
): (seed: Span) => Span {
  const length = piece.length;
  // What stands at each place: part of a seed, part of a wall.
  const SEED = 1;
  const WALL = 2;
  const taken = new Uint8Array(length);
  for (const seed of seeds) taken.fill(SEED, Math.max(0, seed.from), Math.max(0, seed.to));
  for (const wall of walls) {
    for (let i = Math.max(0, wall.from); i < wall.to && i < length; i++) {
      taken[i] = (taken[i] as number) | WALL;
    }
  }
  const inWall = (index: number): boolean => ((taken[index] ?? 0) & WALL) !== 0;
  const inSeed = (index: number): boolean => (taken[index] ?? 0) !== 0;
  const free = (index: number): boolean => {
    const ch = piece.charAt(index);
    return !isSpace(ch) && !isRtl(ch) && !inWall(index);
  };
  const word = (index: number): boolean => {
    const ch = piece.charAt(index);
    return LETTER_OR_DIGIT.test(ch) && !isRtl(ch) && !inSeed(index);
  };
  // Closing punctuation ends a phrase and opening punctuation starts one: the
  // bracket in "95%) ok" ends the unit. An operator does not: "x >= 10".
  const closes = (index: number): boolean => !inSeed(index) && CLOSING.test(piece.charAt(index));
  const opens = (index: number): boolean => !inSeed(index) && OPENING.test(piece.charAt(index));

  // How far a unit grows depends only on the place it grows from, not on the
  // seed. A line can hold thousands of seeds that touch each other (escapes
  // between letters, with no space), and each used to read the whole of that
  // stretch again. So what was read is kept: the two ends of a stretch of
  // free characters for every place in it (plus one; 0 is "not read yet"),
  // and where the growth from a place ends.
  const stretchEnd = new Int32Array(length + 1);
  const stretchStart = new Int32Array(length + 1);
  const endFrom = new Map<number, number>();
  const startFrom = new Map<number, number>();

  /** The end of the free characters that start at `index`. */
  const freeEnd = (index: number): number => {
    let end = index;
    let read = index;
    for (; end < length; end++, read++) {
      const known = stretchEnd[end] as number;
      if (known !== 0) {
        end = known - 1;
        break;
      }
      if (!free(end)) break;
    }
    for (let i = index; i < read; i++) stretchEnd[i] = end + 1;
    return end;
  };
  /** The start of the free characters that end at `index`. */
  const freeStart = (index: number): number => {
    let start = index;
    let read = index;
    for (; start > 0; start--, read--) {
      const known = stretchStart[start - 1] as number;
      if (known !== 0) {
        start = known - 1;
        break;
      }
      if (!free(start - 1)) break;
    }
    for (let i = read; i < index; i++) stretchStart[i] = start + 1;
    return start;
  };

  /** Where a unit that reaches `index` ends: on through the words after it. */
  const growForward = (index: number): number => {
    const passed: number[] = [];
    let to = index;
    for (;;) {
      to = freeEnd(to);
      const known = endFrom.get(to);
      if (known !== undefined) {
        to = known;
        break;
      }
      passed.push(to);
      let next = to;
      while (next < length && isSpace(piece.charAt(next))) next++;
      if (next === to || next >= length || !word(next) || closes(to - 1)) break;
      to = next;
    }
    for (const place of passed) endFrom.set(place, to);
    return to;
  };
  /** Where a unit that starts at `index` begins: back through the words before it. */
  const growBack = (index: number): number => {
    const passed: number[] = [];
    let from = index;
    for (;;) {
      from = freeStart(from);
      const known = startFrom.get(from);
      if (known !== undefined) {
        from = known;
        break;
      }
      passed.push(from);
      if (opens(from)) break;
      // Look back over words separated by white space. Numbers on the way are
      // taken only if a Latin word is reached behind them.
      let reach = from;
      let cursor = from;
      for (;;) {
        let end = cursor;
        while (end > 0 && isSpace(piece.charAt(end - 1))) end--;
        if (end === cursor || end === 0 || !word(end - 1)) break;
        let start = end;
        let letter = false;
        while (start > 0 && free(start - 1) && !inSeed(start - 1)) {
          start--;
          const ch = piece.charAt(start);
          if (LATIN_LETTER.test(ch)) letter = true;
        }
        cursor = start;
        if (letter) reach = start;
      }
      if (reach === from) break;
      from = reach;
    }
    for (const place of passed) startFrom.set(place, from);
    return from;
  };

  // Punctuation at the outer ends is given back, up to the seed itself. For
  // each end reached: how far it was read, and the letter or digit found.
  const firstWord = new Map<number, { read: number; found: boolean }>();
  const lastWord = new Map<number, { read: number; found: boolean }>();
  const isWord = (index: number): boolean => LETTER_OR_DIGIT.test(piece.charAt(index));

  return (seed) => {
    const start = growBack(seed.from);
    const end = growForward(seed.to);
    let head = firstWord.get(start);
    if (!head) firstWord.set(start, (head = { read: start, found: false }));
    while (!head.found && head.read < seed.from) {
      if (isWord(head.read)) head.found = true;
      else head.read++;
    }
    let tail = lastWord.get(end);
    if (!tail) lastWord.set(end, (tail = { read: end, found: false }));
    while (!tail.found && tail.read > seed.to) {
      if (isWord(tail.read - 1)) tail.found = true;
      else tail.read--;
    }
    return { from: Math.min(head.read, seed.from), to: Math.max(tail.read, seed.to) };
  };
}

// What ends one name inside a unit: a part of a path, the name of a tag, an attribute.
const NAME_END = /[\s/\\?&=#<>]/;
// In a path a name may hold spaces: only the separators end it.
const PATH_NAME_END = /[/\\?&=#<>]/;
const ANY_LETTER = /\p{L}/u;

/**
 * The right-to-left names inside a unit, as offsets into its text.
 *
 * A unit runs left to right, but it can hold Arabic: the folders of a path,
 * the name of a tag, the value of an attribute. Each such name is an island
 * of its own, so that the names keep the order they were typed in:
 * /home/sara/مستندات/تقرير.pdf shows "مستندات" before "تقرير".
 *
 * A name goes from its first right-to-left character to its last, so
 * "رقم-الطلب" is one island. Names are separated by white space and by
 * / \ ? & = # < >; what is between two quotes is one name, spaces included.
 */
export function rtlIslands(text: string, path = false): Span[] {
  const out: Span[] = [];
  const end = path ? PATH_NAME_END : NAME_END;
  const island = (from: number, to: number): void => {
    let first = -1;
    let last = -1;
    let letter = false;
    for (let i = from; i < to; i++) {
      if (!isRtlCodeUnit(text.charCodeAt(i))) continue;
      if (first === -1) first = i;
      last = i;
      if (!letter && ANY_LETTER.test(text.charAt(i))) letter = true;
    }
    // Digits alone (a number in Arabic-Indic digits) need no island.
    if (first !== -1 && letter) out.push({ from: first, to: last + 1 });
  };
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    if (ch === '"' || ch === "'") {
      island(start, i);
      const close = text.indexOf(ch, i + 1);
      const end = close === -1 ? text.length : close;
      island(i + 1, end);
      i = end;
      start = end + 1;
    } else if (end.test(ch)) {
      island(start, i);
      start = i + 1;
    }
  }
  island(start, text.length);
  return out;
}

/**
 * An element written on one line: its opening tag, what it holds, and its
 * closing tag. `inner` is what is between the two tags.
 */
export interface ElementSpan extends Span {
  readonly inner: Span;
}

const TAG_NAME = /^<(\/?)([A-Za-z][A-Za-z0-9:._-]*)/;

/**
 * The elements among the tags written in a text: each opening tag with the
 * closing tag of the same name that ends it. A tag that closes itself
 * (`<br/>`), and a tag whose partner is not in the text, belong to no element.
 * Sorted by where they start; an element inside another comes after it.
 */
export function pairTags(text: string, tags: readonly Span[]): ElementSpan[] {
  const out: ElementSpan[] = [];
  const open: { name: string; span: Span }[] = [];
  // For each name, where its open tags are in `open`: a closing tag finds its
  // partner without reading through the tags of other names.
  const byName = new Map<string, number[]>();
  for (const span of tags) {
    const body = text.slice(span.from, span.to);
    const match = TAG_NAME.exec(body);
    if (!match || body.endsWith('/>')) continue;
    const name = match[2] as string;
    if (match[1] === '') {
      let places = byName.get(name);
      if (!places) byName.set(name, (places = []));
      places.push(open.length);
      open.push({ name, span });
      continue;
    }
    // The nearest opening tag of this name; the ones opened after it were never closed.
    const at = byName.get(name)?.pop();
    if (at === undefined) continue;
    const start = (open[at] as { span: Span }).span;
    for (let i = open.length - 1; i > at; i--)
      byName.get((open[i] as { name: string }).name)?.pop();
    open.length = at;
    out.push({ from: start.from, to: span.to, inner: { from: start.to, to: span.from } });
  }
  return out.sort((x, y) => x.from - y.from || y.to - x.to);
}

/**
 * In a sorted list of spans that do not overlap: the index of the first one
 * that ends after `pos`. A line can hold thousands of escapes, tokens or
 * elements, so one is never looked for by reading the whole list.
 */
function firstEndingAfter(spans: readonly Span[], pos: number): number {
  let low = 0;
  let high = spans.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if ((spans[mid] as Span).to > pos) high = mid;
    else low = mid + 1;
  }
  return low;
}

/** True if `span` shares a character with one of a sorted list of spans that do not overlap. */
function overlapsAny(spans: readonly Span[], span: Span): boolean {
  const next = spans[firstEndingAfter(spans, span.from)];
  return next !== undefined && next.from < span.to;
}

/** In a list of spans sorted by where they start: the index of the first that starts at `pos` or after it. */
function firstStartingFrom(spans: readonly Span[], pos: number): number {
  let low = 0;
  let high = spans.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if ((spans[mid] as Span).from >= pos) high = mid;
    else low = mid + 1;
  }
  return low;
}

/** True if the first letter or digit of the text is a left-to-right letter. */
function startsWithLatinLetter(text: string): boolean {
  const first = LETTER_OR_DIGIT.exec(text)?.[0];
  return first !== undefined && LATIN_LETTER.test(first) && !isRtl(first);
}

/**
 * The units inside one piece of content that sits on one line.
 *
 * @param piece   the text of the piece
 * @param offset  where the piece starts in the document
 * @param inline  inline syntax inside the piece (escapes, entities, URLs,
 *                inline code), as document positions, sorted, not overlapping
 * @param rtl     true when the piece is shown right to left
 * @param elements elements the format knows of (XML), as document positions,
 *                sorted by where they start; the elements among the tags
 *                written in the text are found here
 * @returns each unit followed by the pieces of inline syntax and the
 *          right-to-left names inside it
 *
 * In a piece shown left to right, a unit that starts with a Latin letter is
 * not made an island: it already reads as typed there, and as an island it
 * would stop being a letter for the text around it, so that the Arabic words
 * on its two sides would join and change places ("C++ و C# و F#"). Its parts
 * and the right-to-left names inside it are still listed.
 *
 * In a piece shown right to left, an element is one unit from its opening
 * tag to its closing tag (decision D-062): the two tags stand as they are
 * written, the opening one on the left, and what is between them is, when it
 * reads right to left, one island of its own with its own units.
 */
export function findUnits(
  piece: string,
  offset: number,
  inline: readonly Span[] = [],
  rtl = false,
  elements: readonly ElementSpan[] = [],
): Region[] {
  const allParts = inline.map((s) => ({ from: s.from - offset, to: s.to - offset }));
  const mixed = rtl || hasRtl(piece);
  const tags = mixed ? findTags(piece) : [];
  // The elements that are in no other element: those inside are found when
  // the inside of their element is worked out.
  const outer: ElementSpan[] = [];
  if (rtl) {
    const given = elements
      .map((e) => ({
        from: e.from - offset,
        to: e.to - offset,
        inner: { from: e.inner.from - offset, to: e.inner.to - offset },
      }))
      .filter((e) => e.from >= 0 && e.to <= piece.length);
    const known = new Set(given.map((g) => g.from));
    const all = [...given, ...pairTags(piece, tags).filter((e) => !known.has(e.from))];
    all.sort((x, y) => x.from - y.from || y.to - x.to);
    let end = -1;
    for (const element of all) {
      if (element.from < end) continue;
      outer.push(element);
      end = element.to;
    }
  }
  // Only the element that `s` starts in can hold it.
  const within = (s: Span): boolean => {
    const e = outer[firstEndingAfter(outer, s.from)];
    return e !== undefined && s.from >= e.inner.from && s.to <= e.inner.to;
  };
  const inElement = (s: Span): boolean => overlapsAny(outer, s);
  // What is between the tags of an element is left to that element.
  const parts = outer.length === 0 ? allParts : allParts.filter((s) => !within(s));
  // In text read from the right a range is read from the right too: its two
  // numbers are units of their own and the hyphen stays with the sentence.
  const ranges = rtl
    ? findRanges(piece).filter((r) => !overlapsAny(parts, r) && !inElement(r))
    : [];
  const fixed = ranges.flatMap((r) => r.parts);
  // In text read from the right a number with its sign is no unit either:
  // the sign is drawn on the right of the digits (decision D-057).
  const tokens = findTokens(piece, rtl).flatMap((t) => {
    if (overlapsAny(parts, t)) return [];
    if (inElement(t)) return [];
    if (overlapsAny(ranges, t)) return [];
    if (!rtl || !isSignedNumber(piece, t)) return [t];
    const rest = withoutSign(piece, t);
    return rest ? [rest] : [];
  });
  // Tags and paths are taken whole, with the escapes they hold.
  const paths = (mixed ? findPaths(piece) : []).filter((s) => !within(s));
  // In text read from the right a tag and an element are units by themselves:
  // nothing beside them joins them. Joined with the Latin text touching it, a
  // tag stood on the far side of that text, and changed sides when a space
  // was typed between the two ("9:00 AM<br/>"). So the pieces of a sentence
  // always stand in the order they are written in.
  const tagLike = (span: Span): boolean =>
    piece.charAt(span.from) === '<' && piece.charAt(span.to - 1) === '>';
  const walls: Span[] = rtl
    ? [
        ...outer,
        ...mergeSpans([...tags, ...parts.filter(tagLike)]).filter((span) => !inElement(span)),
      ].sort((x, y) => x.from - y.from)
    : [];
  const inWall = (span: Span): boolean => overlapsAny(walls, span);
  const whole = rtl ? paths.filter((span) => !inWall(span)) : [...tags, ...paths];
  const loose = rtl ? parts.filter((span) => !inWall(span)) : parts;
  const words = rtl ? tokens.filter((span) => !inWall(span)) : tokens;
  if (
    loose.length === 0 &&
    words.length === 0 &&
    whole.length === 0 &&
    fixed.length === 0 &&
    walls.length === 0
  ) {
    return [];
  }

  const seeds = mergeSpans([...loose, ...words, ...whole]);
  // No unit grows into a number of a range, and those numbers do not grow.
  const taken = fixed.length === 0 ? seeds : mergeSpans([...seeds, ...fixed]);
  const units = [
    ...mergeSpans(seeds.map(unitGrower(piece, taken, walls))),
    ...fixed,
    ...walls,
  ].sort((x, y) => x.from - y.from);
  const out: Region[] = [];
  let p = 0;
  for (const unit of units) {
    const text = piece.slice(unit.from, unit.to);
    if (rtl || !startsWithLatinLetter(text)) {
      out.push({ from: unit.from + offset, to: unit.to + offset, kind: 'unit', direction: 'ltr' });
    }
    const inside: Region[] = [];
    for (; p < parts.length && (parts[p] as Span).to <= unit.to; p++) {
      const part = parts[p] as Span;
      inside.push({
        from: part.from + offset,
        to: part.to + offset,
        kind: 'part',
        direction: 'ltr',
      });
    }
    if (hasRtl(text)) {
      // Inside a path a name may hold spaces; outside it (the names of a tag
      // that has a link in it) a space ends a name.
      let at = unit.from;
      const names = (to: number, path: boolean): void => {
        for (const name of rtlIslands(piece.slice(at, to), path)) {
          inside.push({
            from: at + name.from + offset,
            to: at + name.to + offset,
            kind: 'unit',
            direction: 'rtl',
          });
        }
        at = to;
      };
      const stretch = (to: number): void => {
        for (let i = firstEndingAfter(paths, at); i < paths.length; i++) {
          const path = paths[i] as Span;
          if (path.from >= to) break;
          if (path.from > at) names(path.from, false);
          names(Math.min(path.to, to), true);
        }
        if (at < to) names(to, false);
      };
      // The names of the tags; what an element holds is worked out by itself.
      for (let i = firstEndingAfter(outer, unit.from); i < outer.length; i++) {
        const element = outer[i] as ElementSpan;
        if (element.from >= unit.to) break;
        stretch(element.inner.from);
        inside.push(...insideElement(piece, offset, allParts, element, elements));
        at = element.inner.to;
      }
      stretch(unit.to);
    }
    out.push(...inside.sort((x, y) => x.from - y.from || y.to - x.to));
  }
  return out;
}

/**
 * What an element holds, between its two tags.
 *
 * - Text that reads right to left is one island, with its own units: a
 *   number, a placeholder, another element.
 * - Text that reads left to right, or has no letter, stays in the flow of the
 *   element, which runs left to right already.
 * - One element and nothing else (`<b><i>نص</i></b>`) needs no island of its
 *   own: its tags are part of the same left-to-right unit.
 */
function insideElement(
  piece: string,
  offset: number,
  parts: readonly Span[],
  element: ElementSpan,
  elements: readonly ElementSpan[],
): Region[] {
  // The spaces at its two ends are part of it: a space typed after its last
  // word must appear after that word, not on the far side of it.
  const { from: start, to: end } = element.inner;
  const text = piece.slice(start, end);
  if (text.trim().length === 0) return [];
  // The parts and the elements inside it follow each other in their lists.
  const inline: Span[] = [];
  for (let i = firstStartingFrom(parts, start); i < parts.length; i++) {
    const part = parts[i] as Span;
    if (part.to > end) break;
    inline.push({ from: part.from + offset, to: part.to + offset });
  }
  const inside: ElementSpan[] = [];
  for (let i = firstStartingFrom(elements, start + offset); i < elements.length; i++) {
    const other = elements[i] as ElementSpan;
    if (other.from >= end + offset) break;
    if (other.to <= end + offset) inside.push(other);
  }
  const skip = inline.map((s) => ({ from: s.from - offset - start, to: s.to - offset - start }));
  const rtl = readingOrder(text, skip) === 'rtl';
  const units = findUnits(text, start + offset, inline, rtl, inside);
  if (!rtl) return units;
  // The whole of it is one element: its tags are part of this same unit, and
  // only what it holds is listed.
  const first = units[0];
  if (
    first?.kind === 'unit' &&
    first.direction === 'ltr' &&
    first.from === start + offset &&
    first.to === end + offset
  ) {
    return units.slice(1);
  }
  return [
    { from: start + offset, to: end + offset, kind: 'unit', direction: 'rtl', inner: true },
    ...units,
  ];
}

/**
 * The regions of one piece of content that sits on one line: the content
 * region itself, then its units and their parts.
 */
export function contentRegions(
  piece: string,
  offset: number,
  direction: Direction,
  inline: readonly Span[] = [],
  elements: readonly ElementSpan[] = [],
): Region[] {
  const content: Region = { from: offset, to: offset + piece.length, kind: 'content', direction };
  return [content, ...findUnits(piece, offset, inline, direction === 'rtl', elements)];
}
