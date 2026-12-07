// Find and replace that understands Arabic writing.
//
// Plain functions over strings. The stored text is never changed: when an
// option asks to ignore diacritics or to treat letter forms as equal, the
// search runs on a folded copy and every match is mapped back to the
// original text, so a match always covers whole letters with their marks.
//
// Exact by default: every Arabic option is off until the user turns it on.
// Latin letters match without regard to case unless "match case" is on (as
// the simple find of decision D-035 did).

export interface SearchOptions {
  /** Latin upper and lower case are different. */
  readonly matchCase?: boolean;
  /** Only whole words: no letter, digit or mark right before or after. */
  readonly wholeWord?: boolean;
  /** With wholeWord: the word may carry attached Arabic prefixes (و ف ب ك ل ال). */
  readonly prefixes?: boolean;
  /** The query is a regular expression (JavaScript syntax). */
  readonly regex?: boolean;
  /** Harakat, tanween, shadda, sukun, dagger alef and Quranic marks are ignored. */
  readonly ignoreDiacritics?: boolean;
  /** Tatweel (ـ) is ignored. */
  readonly ignoreTatweel?: boolean;
  /** أ إ آ ٱ are the same as ا. */
  readonly alefForms?: boolean;
  /** ؤ is the same as و, and ئ the same as ي. */
  readonly hamzaForms?: boolean;
  /** ة is the same as ه, and ى the same as ي. */
  readonly tehYeh?: boolean;
}

/** A stretch of the original text. */
export interface TextRange {
  readonly from: number;
  readonly to: number;
}

export interface SearchMatch extends TextRange {
  /** The numbered groups of a regular expression, in the original text (for $1 in replace). */
  readonly groups?: readonly (TextRange | undefined)[];
  /** The named groups of a regular expression. */
  readonly named?: Readonly<Record<string, TextRange | undefined>>;
}

export type SearchResult =
  | {
      readonly matches: SearchMatch[];
      /** False when the limit was reached and there are more. */
      readonly complete: boolean;
    }
  | { readonly error: string };

/** The most matches one search returns. */
export const SEARCH_LIMIT = 5000;

const TATWEEL = 0x0640;
const ALEF = 0x0627;
const WAW = 0x0648;
const YEH = 0x064a;
const HEH = 0x0647;

/** Arabic diacritics: harakat and tanween, dagger alef, Quranic annotation marks. */
export function isArabicDiacritic(code: number): boolean {
  return (
    (code >= 0x064b && code <= 0x065f) ||
    code === 0x0670 ||
    (code >= 0x0610 && code <= 0x061a) ||
    (code >= 0x06d6 && code <= 0x06dc) ||
    (code >= 0x06df && code <= 0x06e4) ||
    code === 0x06e7 ||
    code === 0x06e8 ||
    (code >= 0x06ea && code <= 0x06ed)
  );
}

/** What a letter becomes under the options, or -1 when it is dropped. */
function foldCode(code: number, options: SearchOptions): number {
  if (code < 0x0610 || code > 0x06ed) return code;
  if (options.ignoreDiacritics && isArabicDiacritic(code)) return -1;
  if (options.ignoreTatweel && code === TATWEEL) return -1;
  if (options.alefForms && (code === 0x0622 || code === 0x0623 || code === 0x0625)) return ALEF;
  if (options.alefForms && (code === 0x0671 || code === 0x0672 || code === 0x0673)) return ALEF;
  if (options.hamzaForms && code === 0x0624) return WAW;
  if (options.hamzaForms && code === 0x0626) return YEH;
  if (options.tehYeh && code === 0x0629) return HEH;
  if (options.tehYeh && code === 0x0649) return YEH;
  return code;
}

function folds(options: SearchOptions): boolean {
  return Boolean(
    options.ignoreDiacritics ||
    options.ignoreTatweel ||
    options.alefForms ||
    options.hamzaForms ||
    options.tehYeh,
  );
}

/**
 * The text as the search sees it, and where each of its characters starts in
 * the original (undefined when nothing is folded: the same positions).
 */
export interface FoldedText {
  readonly text: string;
  readonly starts: Int32Array | undefined;
  readonly originalLength: number;
}

/** Folds a text under the options. Cheap to keep and reuse while the text does not change. */
export function foldText(text: string, options: SearchOptions): FoldedText {
  if (!folds(options)) return { text, starts: undefined, originalLength: text.length };
  const starts = new Int32Array(text.length);
  const chunks: string[] = [];
  const CHUNK = 0x4000;
  let units: number[] = [];
  let length = 0;
  for (let i = 0; i < text.length; i++) {
    const folded = foldCode(text.charCodeAt(i), options);
    if (folded < 0) continue;
    starts[length++] = i;
    units.push(folded);
    if (units.length === CHUNK) {
      chunks.push(String.fromCharCode(...units));
      units = [];
    }
  }
  chunks.push(String.fromCharCode(...units));
  return { text: chunks.join(''), starts: starts.subarray(0, length), originalLength: text.length };
}

/** A string folded the same way (a query or a pattern). */
function foldString(value: string, options: SearchOptions): string {
  if (!folds(options)) return value;
  let out = '';
  for (let i = 0; i < value.length; i++) {
    const folded = foldCode(value.charCodeAt(i), options);
    if (folded >= 0) out += String.fromCharCode(folded);
  }
  return out;
}

/** Where a position of the folded text is in the original text. */
function original(folded: FoldedText, position: number): number {
  const { starts } = folded;
  if (!starts) return position;
  return position < starts.length ? (starts[position] as number) : folded.originalLength;
}

const WORD_CHAR = `[\\p{L}\\p{M}\\p{N}_${String.fromCharCode(TATWEEL)}]`;
/** Optional و or ف, then optional ب ك ل, then optional ال; or و/ف with لل (ل + ال). */
const PREFIXES = '(?:[وف]?[بكل]?(?:ال)?|[وف]?لل)';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The regular expression a search runs, or an error message for a broken pattern. */
export function searchPattern(query: string, options: SearchOptions): RegExp | string {
  const core = options.regex ? foldString(query, options) : escapeRegex(foldString(query, options));
  let source = `(?<q>${core})`;
  if (options.wholeWord) {
    source = `(?<!${WORD_CHAR})${options.prefixes ? PREFIXES : ''}${source}(?!${WORD_CHAR})`;
  }
  try {
    return new RegExp(source, `dgu${options.matchCase ? '' : 'i'}`);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/**
 * Every match of `query` in the text (a string, or one folded before with
 * the same options), up to `limit`. A query that finds only empty matches
 * finds nothing.
 */
export function search(
  text: string | FoldedText,
  query: string,
  options: SearchOptions = {},
  limit = SEARCH_LIMIT,
): SearchResult {
  if (query === '') return { matches: [], complete: true };
  const pattern = searchPattern(query, options);
  if (typeof pattern === 'string') return { error: pattern };
  const folded = typeof text === 'string' ? foldText(text, options) : text;
  const matches: SearchMatch[] = [];
  const at = (range: readonly [number, number]): TextRange => ({
    from: original(folded, range[0]),
    to: original(folded, range[1]),
  });
  const maybe = (range: readonly [number, number] | undefined): TextRange | undefined =>
    range ? at(range) : undefined;
  pattern.lastIndex = 0;
  for (let found = pattern.exec(folded.text); found; found = pattern.exec(folded.text)) {
    const indices = found.indices;
    const q = indices?.groups?.['q'] ?? [found.index, found.index + found[0].length];
    if (q[0] === q[1]) {
      // An empty match: step on, so the search ends (by whole characters).
      const wide = (folded.text.codePointAt(found.index) ?? 0) > 0xffff;
      pattern.lastIndex = found.index + (wide ? 2 : 1);
      continue;
    }
    let extra: Pick<SearchMatch, 'groups' | 'named'> = {};
    if (options.regex && indices) {
      // Group 1 is our own (?<q>…): the user's groups start at 2.
      const groups = indices.slice(2).map(maybe);
      const named = Object.entries(indices.groups ?? {}).filter(([name]) => name !== 'q');
      extra = named.length
        ? { groups, named: Object.fromEntries(named.map(([name, r]) => [name, maybe(r)])) }
        : { groups };
    }
    matches.push({ ...at(q), ...extra });
    if (matches.length >= limit) return { matches, complete: false };
  }
  return { matches, complete: true };
}

/**
 * The text that replaces one match. With a regular expression, $1 to $99,
 * $<name>, $& (the whole match) and $$ work as in JavaScript; otherwise the
 * replacement is taken as it is.
 */
export function replacementFor(
  text: string,
  match: SearchMatch,
  replacement: string,
  regex: boolean,
): string {
  if (!regex) return replacement;
  const slice = (range: TextRange | undefined): string =>
    range ? text.slice(range.from, range.to) : '';
  return replacement.replace(
    // A group's name has no "<" in it: reading up to the next "<" keeps a row
    // of "$<" with no ">" from being read to its end once for each "$<".
    /\$(\$|&|<([^<>]*)>|(\d{1,2}))/g,
    (whole, what: string, name?: string, digits?: string) => {
      if (what === '$') return '$';
      if (what === '&') return slice(match);
      if (name !== undefined)
        return match.named && name in match.named ? slice(match.named[name]) : whole;
      const index = Number(digits);
      if (match.groups && index >= 1 && index <= match.groups.length)
        return slice(match.groups[index - 1]);
      return whole;
    },
  );
}
