// Technical tokens: pieces of text that must read in the order they were typed.
//
// The Unicode rules treat digits and symbols as weak: after an Arabic word, a
// date such as 2026-12-01 is laid out part by part from the right and shows
// as 01-12-2026; -15 shows as 15-, and .yaml with its dot on the wrong side.
// A token found here is shown as a left-to-right island, so it reads as typed
// (decision D-027). Only the screen changes; the text is untouched.
//
// The rule, in one sentence: a run of Latin letters, digits and ASCII symbols
// with no space in it is a token when the Unicode rules would move a piece of
// it, which is when it starts or ends with a symbol, or starts with a digit
// and is not a plain number.
//
//   2026-12-01   10-20   -15   +12   95%   $1,250.50   +966   .yaml   $HOME
//   \n   [0-9]+   1e-5   getUser(id)                         are tokens
//   2.15.3   1,250.50   10:30   3/4   192.168.1.100            are plain numbers
//   user_name   v2.5.json   ORD-2026-123   user@example.com    already read as typed
//
// Brackets and quotes around a run, and the full stop or comma after it,
// belong to the sentence and are left out. So does a symbol glued to an
// Arabic letter (the dot in التقرير.json): it joins two things and belongs
// to neither. A time followed by AM or PM is one token. Arabic-Indic digits
// are Arabic text and never part of a token.

import { isRtlCodeUnit } from './first-strong.ts';
import type { Span } from './model.ts';

const ALNUM = /[\p{L}\p{N}]/u;
const DIGIT = /[0-9]/;
// ASCII punctuation and symbols, currency signs, and a few signs used with numbers.
const SYMBOL = /[!-/:-@[-`{-~\p{Sc}−°‰×]/u;
const QUOTE = /["'`]/;
const SENTENCE_END = /[.,;:!?]/;
const PLAIN_NUMBER = /^[0-9]+(?:[.,:/][0-9]+)*$/;
const TIME =
  /(?<![\p{L}\p{N}.:])[0-9]{1,2}:[0-9]{2}(?::[0-9]{2})?[ \u00a0]?[AaPp][Mm](?![\p{L}\p{N}])/gu;
const SIGNED_PLAIN = /^[-+−][0-9][0-9.,]*%?$/;

/**
 * True if the token at `span` is a number with its sign and nothing more:
 * -5, +40, -15%, -1,250.50. In text read from the right such a number is not
 * made a unit: the sign is drawn on the right of the digits, where a reader
 * from the right meets it first (decision D-057). A plus that opens a phone
 * number (+966 50 123 4567) is not one: the groups after it make one unit.
 */
export function isSignedNumber(text: string, span: Span): boolean {
  const run = text.slice(span.from, span.to);
  if (!SIGNED_PLAIN.test(run)) return false;
  if (run.charAt(0) !== '+') return true;
  // A space (or a no-break space) and a digit after it: a phone number.
  const gap = text.charCodeAt(span.to);
  const digit = text.charAt(span.to + 1);
  return !((gap === 0x20 || gap === 0xa0) && digit >= '0' && digit <= '9');
}
const HAS_RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;

// A tag written inside text (a translation with <b> in it): from its "<" to
// its ">", with no right-to-left character inside.
const TAG = /<\/?[A-Za-z][A-Za-z0-9:._-]*(?:\s[^<>\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]*)?\/?>/g;

// A path or an address: a drive (C:\), a scheme (https://) or a root (/home/…)
// and everything up to the next white space, Arabic names included.
const PATH_BODY = '[^\\s<>"\'|]*';
const PATH = new RegExp(
  '(?<![\\p{L}\\p{N}])[A-Za-z]:[\\\\/]' +
    PATH_BODY +
    '|(?<![\\p{L}\\p{N}])[A-Za-z][A-Za-z0-9+.-]*://' +
    PATH_BODY +
    '|(?<![^\\s"\'(=:])/[^\\s/<>"\'|]+/' +
    PATH_BODY,
  'gu',
);
const PATH_TAIL = /[)\]}.,;:!?،؛؟»”’]+$/u;

const OPENERS = '([{<';
const CLOSERS = ')]}>';

/** True if the text has a character of a right-to-left script. */
export function hasRtl(text: string): boolean {
  return HAS_RTL.test(text);
}

const isAlnum = (ch: string): boolean => ALNUM.test(ch) && !isRtlCodeUnit(ch.charCodeAt(0));
const inRun = (ch: string): boolean => isAlnum(ch) || SYMBOL.test(ch);

/**
 * For each bracket in the run, the index of its partner, or -1 if it has none.
 * Other characters get undefined.
 */
function pairBrackets(run: string): (number | undefined)[] {
  const partner: (number | undefined)[] = new Array<number | undefined>(run.length).fill(undefined);
  const open: number[] = [];
  for (let i = 0; i < run.length; i++) {
    const ch = run.charAt(i);
    if (OPENERS.includes(ch)) {
      partner[i] = -1;
      open.push(i);
    } else if (CLOSERS.includes(ch)) {
      partner[i] = -1;
      const want = OPENERS.charAt(CLOSERS.indexOf(ch));
      for (let k = open.length - 1; k >= 0; k--) {
        const at = open[k] as number;
        if (run.charAt(at) === want) {
          partner[i] = at;
          partner[at] = i;
          open.length = k;
          break;
        }
      }
    }
  }
  return partner;
}

/**
 * Takes away what belongs to the sentence around a run: quotes, brackets that
 * wrap it or have no partner inside it, closing punctuation, and symbols
 * glued to a right-to-left character.
 */
function trimRun(
  text: string,
  from: number,
  to: number,
  gluedBefore: boolean,
  gluedAfter: boolean,
): Span {
  let a = from;
  let b = to;
  if (gluedBefore) while (a < b && !isAlnum(text.charAt(a))) a++;
  if (gluedAfter) while (b > a && !isAlnum(text.charAt(b - 1))) b--;
  for (let changed = true; changed && a < b;) {
    changed = false;
    const partner = pairBrackets(text.slice(a, b));
    const first = text.charAt(a);
    const last = text.charAt(b - 1);
    const firstPartner = partner[0];
    const lastPartner = partner[b - a - 1];
    if (QUOTE.test(first)) {
      a++;
      changed = true;
    } else if (firstPartner !== undefined && (CLOSERS.includes(first) || firstPartner === -1)) {
      a++;
      changed = true;
    } else if (firstPartner === b - a - 1 && b - a > 1) {
      a++;
      b--;
      changed = true;
    } else if (QUOTE.test(last) || SENTENCE_END.test(last)) {
      b--;
      changed = true;
    } else if (lastPartner !== undefined && (OPENERS.includes(last) || lastPartner === -1)) {
      b--;
      changed = true;
    }
  }
  return { from: a, to: b };
}

function isToken(run: string): boolean {
  let alnum = false;
  let symbol = false;
  for (const ch of run) {
    if (isAlnum(ch)) alnum = true;
    else symbol = true;
  }
  if (!alnum || !symbol) return false;
  const first = run.charAt(0);
  if (!isAlnum(first) || !isAlnum(run.charAt(run.length - 1))) return true;
  return DIGIT.test(first) && !PLAIN_NUMBER.test(run);
}

/**
 * The technical tokens in `text`, as offsets into it, sorted.
 *
 * Text with no right-to-left character needs none, because nothing in it can
 * be reordered: the result is empty unless `always` is set (for text that is
 * shown right to left whatever it holds, as in Right mode).
 */
export function findTokens(text: string, always = false): Span[] {
  if (!always && !hasRtl(text)) return [];
  const out: Span[] = [];
  const length = text.length;
  for (let i = 0; i < length;) {
    if (!inRun(text.charAt(i))) {
      i++;
      continue;
    }
    let end = i + 1;
    while (end < length && inRun(text.charAt(end))) end++;
    const gluedBefore = i > 0 && isRtlCodeUnit(text.charCodeAt(i - 1));
    const gluedAfter = end < length && isRtlCodeUnit(text.charCodeAt(end));
    const span = trimRun(text, i, end, gluedBefore, gluedAfter);
    if (span.to > span.from && isToken(text.slice(span.from, span.to))) out.push(span);
    i = end;
  }

  // A time with AM or PM is one token, space included.
  TIME.lastIndex = 0;
  let merged = false;
  for (let m = TIME.exec(text); m; m = TIME.exec(text)) {
    out.push({ from: m.index, to: m.index + m[0].length });
    merged = true;
  }
  return merged ? mergeSpans(out) : out;
}

/**
 * Tags written inside text, as offsets into `text`, sorted. A tag reads as
 * typed whatever is around it: "<b>", "</b>", "<a href=\"/help\">".
 */
export function findTags(text: string): Span[] {
  if (!text.includes('<')) return [];
  const out: Span[] = [];
  TAG.lastIndex = 0;
  for (let m = TAG.exec(text); m; m = TAG.exec(text)) {
    out.push({ from: m.index, to: m.index + m[0].length });
  }
  return out;
}

/**
 * Paths and addresses that hold a right-to-left name, as offsets into `text`,
 * sorted: C:\Users\سارة\ملف.txt, /home/sara/مستندات/a.pdf,
 * https://ar.wikipedia.org/wiki/اللغة_العربية. One with only Latin names
 * already reads as typed and is not listed. Closing punctuation at its end
 * belongs to the sentence.
 */
export function findPaths(text: string): Span[] {
  if (!hasRtl(text) || !/[\\/]/.test(text)) return [];
  const out: Span[] = [];
  PATH.lastIndex = 0;
  for (let m = PATH.exec(text); m; m = PATH.exec(text)) {
    if (m[0].length === 0) {
      PATH.lastIndex++;
      continue;
    }
    const to = pathSpanEnd(text, m.index, m[0]);
    if (to > PATH.lastIndex) PATH.lastIndex = to;
    if (hasRtl(text.slice(m.index, to))) out.push({ from: m.index, to });
  }
  return out;
}

// A path whose file name has spaces in it: after a folder, up to three more
// words and then an extension ("C:\Users\سارة\تقرير نهائي.docx").
const SPACED_NAME = /^(?: [^\s\\/<>"'|:*?]+){1,3}\.[A-Za-z0-9]{1,5}(?![\p{L}\p{N}])/u;
const HAS_EXTENSION = /\.[A-Za-z0-9]{1,5}$/;

/**
 * Where a path that was read up to `end` really ends. Nothing in the text
 * says where a path with a space in a name ends, so only one case is taken:
 * the last name read has no extension, and a few words later there is one.
 */
function pathEnd(text: string, from: number, end: number): number {
  const body = text.slice(from, end);
  if (body.includes('://')) return end;
  const name = body.slice(Math.max(body.lastIndexOf('/'), body.lastIndexOf('\\')) + 1);
  if (name.length === 0 || HAS_EXTENSION.test(name)) return end;
  const more = SPACED_NAME.exec(text.slice(end, end + 200));
  return more ? end + more[0].length : end;
}

/** The end of a path matched as `found` at `from`: without closing punctuation, with a spaced file name. */
function pathSpanEnd(text: string, from: number, found: string): number {
  const end = from + found.length;
  const extended = pathEnd(text, from, end);
  return extended > end ? extended : from + found.replace(PATH_TAIL, '').length;
}

const NUMBER = '[0-9]+(?:[.,:][0-9]+)*%?';
const RANGE = new RegExp(`(?<=^|[\\s("'«“])(${NUMBER})-(${NUMBER})(?=$|[\\s)"'»”.,;:!?،؛؟])`, 'gu');
const LEADING_ZERO = /^0[0-9]+$/;

/** A range: the whole of it, and its two numbers. */
export interface RangeSpan extends Span {
  readonly parts: readonly [Span, Span];
}

/**
 * Ranges in `text`: two numbers or two times joined by a hyphen, standing
 * alone (10-20, 8:00-16:00, 2024-2025, 10%-20%). In Arabic text a range is
 * read from the right, "from 10 to 20", so its two numbers are laid out in
 * sentence order and each reads as typed (decision D-052). A number written
 * with a leading zero is part of a date, a phone number or a code, not of a
 * range: 05-12 and 011-4567890 are not listed.
 */
export function findRanges(text: string): RangeSpan[] {
  if (!text.includes('-')) return [];
  const out: RangeSpan[] = [];
  RANGE.lastIndex = 0;
  for (let m = RANGE.exec(text); m; m = RANGE.exec(text)) {
    const first = m[1] as string;
    const second = m[2] as string;
    if (LEADING_ZERO.test(first) || LEADING_ZERO.test(second)) continue;
    const from = m.index;
    const mid = from + first.length;
    out.push({
      from,
      to: from + m[0].length,
      parts: [
        { from, to: mid },
        { from: mid + 1, to: mid + 1 + second.length },
      ],
    });
  }
  return out;
}

const MAIL_OR_WWW =
  /(?<![\p{L}\p{N}])(?:[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+|www\.[^\s<>"'|]+)/gu;

/**
 * Every address in `text`, with Latin names or not: links, paths and e-mail
 * addresses, as offsets, sorted. They are not words of the sentence around
 * them, so they do not count when its reading order is chosen.
 */
export function findAddresses(text: string): Span[] {
  const out: Span[] = [];
  if (/[\\/]/.test(text)) {
    PATH.lastIndex = 0;
    for (let m = PATH.exec(text); m; m = PATH.exec(text)) {
      if (m[0].length === 0) {
        PATH.lastIndex++;
        continue;
      }
      const to = pathSpanEnd(text, m.index, m[0]);
      if (to > PATH.lastIndex) PATH.lastIndex = to;
      out.push({ from: m.index, to });
    }
  }
  if (text.includes('@') || text.includes('www.')) {
    MAIL_OR_WWW.lastIndex = 0;
    for (let m = MAIL_OR_WWW.exec(text); m; m = MAIL_OR_WWW.exec(text)) {
      out.push({ from: m.index, to: m.index + m[0].replace(PATH_TAIL, '').length });
    }
  }
  return out.length > 1 ? mergeSpans(out) : out;
}

const SIGNED_NUMBER =
  /(?<![\p{L}\p{N}_.])(?:[-+][0-9]+(?:\.[0-9]+)?(?:[eE][-+]?[0-9]+)?|[0-9]+(?:\.[0-9]+)?[eE][-+][0-9]+)(?![\p{L}\p{N}_])/gu;

/**
 * Numbers with a sign or a signed exponent (-15, +3.5, 1e-5), as offsets into
 * `text`. For structure that is laid out right to left (Right mode), where the
 * sign would otherwise show on the wrong side of the digits.
 */
export function findSignedNumbers(text: string): Span[] {
  const out: Span[] = [];
  SIGNED_NUMBER.lastIndex = 0;
  for (let m = SIGNED_NUMBER.exec(text); m; m = SIGNED_NUMBER.exec(text)) {
    out.push({ from: m.index, to: m.index + m[0].length });
  }
  return out;
}

/**
 * What is left of a number with its sign once the sign is given to the
 * sentence, when that still needs a unit: "15%" of "-15%", so that the
 * percent sign stays after the digits as in "95%". Undefined for a plain
 * number ("5" of "-5"), which the Unicode rules lay out by themselves.
 */
export function withoutSign(text: string, span: Span): Span | undefined {
  const rest = { from: span.from + 1, to: span.to };
  return isToken(text.slice(rest.from, rest.to)) ? rest : undefined;
}

/** Sorts spans and joins the ones that touch or overlap. */
export function mergeSpans(spans: readonly Span[]): Span[] {
  const sorted = [...spans].sort((x, y) => x.from - y.from || x.to - y.to);
  const out: { from: number; to: number }[] = [];
  for (const span of sorted) {
    const last = out[out.length - 1];
    if (last && span.from <= last.to) last.to = Math.max(last.to, span.to);
    else out.push({ from: span.from, to: span.to });
  }
  return out;
}
