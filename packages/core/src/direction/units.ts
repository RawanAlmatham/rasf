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
 * - It does not go on across white space after punctuation: in `(95%) ok`
 *   the bracket ends it.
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
function growUnit(
  piece: string,
  seed: Span,
  seeds: readonly Span[],
  walls: readonly Span[] = [],
): Span {
  const inWall = (index: number): boolean => walls.some((s) => index >= s.from && index < s.to);
  const inSeed = (index: number): boolean =>
    seeds.some((s) => index >= s.from && index < s.to) || inWall(index);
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

  let from = seed.from;
  let to = seed.to;
  for (;;) {
    while (to < piece.length && free(to)) to++;
    let next = to;
    while (next < piece.length && isSpace(piece.charAt(next))) next++;
    if (next === to || next >= piece.length || !word(next) || closes(to - 1)) break;
    to = next;
  }
  for (;;) {
    while (from > 0 && free(from - 1)) from--;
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
  while (from < seed.from && !LETTER_OR_DIGIT.test(piece.charAt(from))) from++;
  while (to > seed.to && !LETTER_OR_DIGIT.test(piece.charAt(to - 1))) to--;
  return { from, to };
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
  for (const span of tags) {
    const body = text.slice(span.from, span.to);
    const match = TAG_NAME.exec(body);
    if (!match || body.endsWith('/>')) continue;
    const name = match[2] as string;
    if (match[1] === '') {
      open.push({ name, span });
      continue;
    }
    // The nearest opening tag of this name; the ones opened after it were never closed.
    let at = open.length - 1;
    while (at >= 0 && (open[at] as { name: string }).name !== name) at--;
    if (at < 0) continue;
    const start = (open[at] as { span: Span }).span;
    open.length = at;
    out.push({ from: start.from, to: span.to, inner: { from: start.to, to: span.from } });
  }
  return out.sort((x, y) => x.from - y.from || y.to - x.to);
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
 * @param elements elements the format knows of (XML), as document positions;
 *                the elements among the tags written in the text are found here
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
    const all = [
      ...given,
      ...pairTags(piece, tags).filter((e) => !given.some((g) => g.from === e.from)),
    ];
    all.sort((x, y) => x.from - y.from || y.to - x.to);
    let end = -1;
    for (const element of all) {
      if (element.from < end) continue;
      outer.push(element);
      end = element.to;
    }
  }
  const within = (s: Span): boolean =>
    outer.some((e) => s.from >= e.inner.from && s.to <= e.inner.to);
  const inElement = (s: Span): boolean => outer.some((e) => s.from < e.to && e.from < s.to);
  // What is between the tags of an element is left to that element.
  const parts = outer.length === 0 ? allParts : allParts.filter((s) => !within(s));
  // In text read from the right a range is read from the right too: its two
  // numbers are units of their own and the hyphen stays with the sentence.
  const ranges = rtl
    ? findRanges(piece).filter(
        (r) => !parts.some((p) => r.from < p.to && p.from < r.to) && !inElement(r),
      )
    : [];
  const fixed = ranges.flatMap((r) => r.parts);
  // In text read from the right a number with its sign is no unit either:
  // the sign is drawn on the right of the digits (decision D-057).
  const tokens = findTokens(piece, rtl).flatMap((t) => {
    if (parts.some((p) => t.from < p.to && p.from < t.to)) return [];
    if (inElement(t)) return [];
    if (ranges.some((r) => t.from < r.to && r.from < t.to)) return [];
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
  const inWall = (span: Span): boolean => walls.some((w) => span.from < w.to && w.from < span.to);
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
    ...mergeSpans(seeds.map((seed) => growUnit(piece, seed, taken, walls))),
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
        for (const path of paths) {
          if (path.to <= at || path.from >= to) continue;
          if (path.from > at) names(path.from, false);
          names(Math.min(path.to, to), true);
        }
        if (at < to) names(to, false);
      };
      // The names of the tags; what an element holds is worked out by itself.
      for (const element of outer) {
        if (element.to <= unit.from || element.from >= unit.to) continue;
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
  const inline = parts
    .filter((s) => s.from >= start && s.to <= end)
    .map((s) => ({ from: s.from + offset, to: s.to + offset }));
  const skip = inline.map((s) => ({ from: s.from - offset - start, to: s.to - offset - start }));
  const rtl = readingOrder(text, skip) === 'rtl';
  const units = findUnits(text, start + offset, inline, rtl, elements);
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
