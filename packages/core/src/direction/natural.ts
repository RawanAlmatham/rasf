// The reading order of a piece of text, and the side its line starts from.
//
// Two different things (decision D-051):
//
// - The ORDER a text reads in: right to left for an Arabic sentence, left to
//   right for an English one. It comes from the text itself and from nothing
//   else; no switch changes it.
// - The SIDE of the window a line starts from. In Auto it follows from the
//   text; the Left and Right switches move every line to one side and leave
//   its order alone.
//
// A text reads right to left when it starts with a right-to-left letter, or
// when more of its words are right to left than left to right. An Arabic
// sentence that starts with a Latin word ("Windows هو النظام الأكثر
// استخداماً.") is still an Arabic sentence; the first letter alone would
// lay it out as English, with its words out of order and its full stop on
// the wrong side. The other way round the first letter is kept: an Arabic
// lead-in before a command ("نفّذ npm install --save") stays an Arabic line.
//
// A Latin name is not an English word (decision D-061): "iPhone 17 Pro
// الجديد" is an Arabic phrase about a product, however many words the name
// of the product has. A name is told by its shape alone, with no list of
// names: a Latin word that holds a capital letter or a digit. A word written
// in small letters only ("word", "means", "install") is an English word, and
// so is the capitalised word right before one ("Welcome to", "The word"): it
// starts or belongs to an English phrase.

import { firstStrongDirection, type Direction, type SkipRange } from './first-strong.ts';
import type { Span } from './model.ts';
import { findAddresses, findTags, mergeSpans } from './tokens.ts';

/** The side of the window a line starts from. */
export type Side = 'left' | 'right';

/** How much of a text is read to find its order. */
export const ORDER_SCAN_LIMIT = 4096;

// What stands for something else and is not a word of the sentence:
// {{count}}, {name}, ${value}, %d, %1$s, %@. Each part has a top length: a
// real placeholder is short, and with no limit a "%" before a long row of
// digits was read again for every way of splitting the row.
const PLACEHOLDER =
  /\$?\{\{?[A-Za-z0-9_.$#:,-]{1,60}\}?\}|%(?:[0-9]{1,3}\$)?[-+0#]{0,4}[0-9]{0,4}(?:\.[0-9]{1,4})?(?:l{0,2}[sdifuxXcegEG]|@)(?![\p{L}\p{N}])/gu;

const LETTER = /\p{L}/gu;
const WORD = /\S+/g;
// What makes a Latin word a name: a capital letter or a digit anywhere in it.
const NAME_SIGN = /[\p{Lu}\p{Lt}\p{Nd}]/u;

const LRM = 0x200e;
const RLM = 0x200f;
const ALM = 0x061c;

function inRtlBlock(cp: number): boolean {
  return (
    (cp >= 0x0590 && cp <= 0x08ff) ||
    (cp >= 0xfb1d && cp <= 0xfdff) ||
    (cp >= 0xfe70 && cp <= 0xfefc) ||
    (cp >= 0x10800 && cp <= 0x10fff) ||
    (cp >= 0x1e800 && cp <= 0x1efff)
  );
}

/**
 * The stretches of `text` that are not words of a sentence: placeholders,
 * tags, and addresses (links, paths, e-mail addresses). Sorted, not overlapping.
 */
export function technicalSpans(text: string): Span[] {
  const out: Span[] = [...findTags(text), ...findAddresses(text)];
  if (text.includes('{') || text.includes('%')) {
    PLACEHOLDER.lastIndex = 0;
    for (let m = PLACEHOLDER.exec(text); m; m = PLACEHOLDER.exec(text)) {
      out.push({ from: m.index, to: m.index + m[0].length });
    }
  }
  return out.length > 1 ? mergeSpans(out) : out;
}

const MARK_OR_LETTER = new RegExp(`[${String.fromCharCode(LRM, RLM, ALM)}]|\\p{L}`, 'gu');

/** The direction mark that stands before every letter of the text, if there is one. */
function leadingMark(text: string, ignored: readonly SkipRange[]): Direction | undefined {
  let next = 0;
  MARK_OR_LETTER.lastIndex = 0;
  for (let m = MARK_OR_LETTER.exec(text); m; m = MARK_OR_LETTER.exec(text)) {
    while (next < ignored.length && (ignored[next] as SkipRange).to <= m.index) next++;
    const range = ignored[next];
    if (range && range.from <= m.index) {
      MARK_OR_LETTER.lastIndex = Math.max(range.to, MARK_OR_LETTER.lastIndex);
      continue;
    }
    const unit = text.charCodeAt(m.index);
    if (unit === LRM) return 'ltr';
    if (unit === RLM || unit === ALM) return 'rtl';
    return undefined;
  }
  return undefined;
}

/**
 * The order a text reads in, or undefined when it has no letter.
 *
 * - A direction mark that stands before every letter decides: the writer
 *   said so (U+200E, U+200F, U+061C).
 * - A text whose first letter is right to left reads right to left.
 * - A text whose first letter is left to right has its words counted, a
 *   word being what stands between two white spaces, of the script of its
 *   first letter. More right-to-left words than left-to-right ones: right
 *   to left. Otherwise left to right.
 * - A left-to-right word that holds a capital letter or a digit is a name
 *   (iPhone, Pro, S25, PDF) and is not counted, unless the word right after
 *   it is a left-to-right word in small letters: then it is part of an
 *   English phrase ("Welcome to", "The word", "Arabic content").
 * - Numbers and signs are not words. Neither are placeholders, tags and
 *   addresses, nor what `skip` lists (escapes, entities, inline code).
 *
 * Only the first ORDER_SCAN_LIMIT characters are read.
 */
export function readingOrder(text: string, skip: readonly SkipRange[] = []): Direction | undefined {
  const head = text.length > ORDER_SCAN_LIMIT ? text.slice(0, ORDER_SCAN_LIMIT) : text;
  const technical = technicalSpans(head);
  const ignored: readonly SkipRange[] =
    technical.length === 0 ? skip : mergeSpans([...skip, ...technical]);
  const first = firstStrongDirection(head, ignored);
  if (first === undefined) return undefined;

  const mark = leadingMark(head, ignored);
  if (mark) return mark;
  if (first === 'rtl') return 'rtl';

  let rtl = 0;
  let ltr = 0;
  // Names met since the last word that was counted: they are English words
  // only if an English word in small letters comes right after them.
  let names = 0;
  let next = 0;
  WORD.lastIndex = 0;
  for (let word = WORD.exec(head); word; word = WORD.exec(head)) {
    const end = word.index + word[0].length;
    LETTER.lastIndex = word.index;
    for (let m = LETTER.exec(head); m && m.index < end; m = LETTER.exec(head)) {
      while (next < ignored.length && (ignored[next] as SkipRange).to <= m.index) next++;
      const range = ignored[next];
      if (range && range.from <= m.index) {
        if (range.to >= end) break;
        LETTER.lastIndex = Math.max(range.to, LETTER.lastIndex);
        continue;
      }
      if (inRtlBlock(head.codePointAt(m.index) as number)) {
        rtl++;
        names = 0;
      } else if (NAME_SIGN.test(word[0])) {
        names = 1;
      } else {
        ltr += 1 + names;
        names = 0;
      }
      break;
    }
  }
  return rtl > ltr ? 'rtl' : 'ltr';
}

/**
 * What decides the side a line starts from in Auto mode (a setting, decision D-059):
 * - `order`: the side its text reads from (the default);
 * - `start`: the right only when the line starts with a right-to-left letter,
 *   or with a number that such a letter follows; the left for everything else.
 */
export type SideRule = 'order' | 'start';

export const SIDE_RULES: readonly SideRule[] = ['order', 'start'];

// A right-to-left letter (the digits and signs of those scripts are not letters).
const RTL_LETTER = '(?=\\p{L})[\\u0590-\\u08ff\\ufb1d-\\ufdff\\ufe70-\\ufefc]';
const STARTS_RIGHT = new RegExp(
  `^\\s*(?:${RTL_LETTER}|[0-9٠-٩۰-۹][0-9٠-٩۰-۹.,:/٫٬%٪-]*\\s*${RTL_LETTER})`,
  'u',
);

/**
 * The side by the first character alone: right when the text starts with a
 * right-to-left letter, or with a number that such a letter follows; left for
 * everything else (a Latin letter, a sign, a bracket). The order the text
 * reads in is not asked: a line that reads from the right can start from
 * the left.
 */
export function startSide(text: string): Side {
  return STARTS_RIGHT.test(text) ? 'right' : 'left';
}

/** The side a text that reads in `order` starts from. */
export const sideOf = (order: Direction): Side => (order === 'rtl' ? 'right' : 'left');
