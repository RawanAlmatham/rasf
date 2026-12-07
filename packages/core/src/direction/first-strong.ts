// Base direction of a piece of text, from its first strong character.
//
// This is the "first strong" rule of the Unicode Bidirectional Algorithm
// (UAX #9, rules P2 and P3), which is also what dir="auto" does in a browser:
// the first letter that has a direction decides. Digits, punctuation, spaces
// and symbols are skipped because they have no direction of their own.
//
// Rasf decides the direction of every content region with this one function
// and then tells the screen, so the browser and the caret logic always agree.
//
// Simplification: "strong" is decided from the character's script block and
// its general category (letter or not), not from the full Unicode bidi-class
// table. They differ only for rare characters (for example spacing marks and
// a few symbols count as strong left-to-right in Unicode and are skipped here).

export type Direction = 'ltr' | 'rtl';

/** A stretch of text to ignore, as offsets into the text given alongside it. */
export interface SkipRange {
  readonly from: number;
  readonly to: number;
}

const LRM = 0x200e;
const RLM = 0x200f;
const ALM = 0x061c;
const LRI = 0x2066;
const FSI = 0x2068;
const PDI = 0x2069;

// Candidates: every letter, the three direction marks, the isolate controls
// (their content must be skipped), and right-to-left punctuation that Unicode
// classes as strong (Hebrew maqaf and sof pasuq, Arabic semicolon, question
// mark and full stop, Syriac punctuation).
const CANDIDATE = /[\p{L}‎‏؜⁦-⁩־׀׃׆׳״؛؝-؟٭۔܀-܍]/gu;

/** True for a code point in a right-to-left script block. */
function inRtlBlock(cp: number): boolean {
  return (
    (cp >= 0x0590 && cp <= 0x08ff) || // Hebrew, Arabic, Syriac, Thaana, NKo, Samaritan, Mandaic, Arabic Extended
    (cp >= 0xfb1d && cp <= 0xfdff) || // Hebrew and Arabic presentation forms A
    (cp >= 0xfe70 && cp <= 0xfefc) || // Arabic presentation forms B
    (cp >= 0x10800 && cp <= 0x10fff) || // historic right-to-left scripts
    (cp >= 0x1e800 && cp <= 0x1efff) // Mende Kikakui, Adlam, Arabic mathematical symbols
  );
}

/**
 * True for a UTF-16 code unit in a right-to-left script block of the basic
 * plane: letters, and also the digits, marks and punctuation of those scripts.
 */
export function isRtlCodeUnit(unit: number): boolean {
  return (
    (unit >= 0x0590 && unit <= 0x08ff) ||
    (unit >= 0xfb1d && unit <= 0xfdff) ||
    (unit >= 0xfe70 && unit <= 0xfefc)
  );
}

/**
 * Direction of the first strong character in `text`, or undefined when there
 * is none (only digits, punctuation, spaces or symbols).
 *
 * `skip` lists stretches to ignore, sorted and not overlapping; Rasf passes
 * the technical pieces inside content (escape sequences, URLs, inline code).
 * Text between an isolate control (U+2066 to U+2068) and its closing U+2069 is
 * ignored too, as the Unicode rule requires.
 */
export function firstStrongDirection(
  text: string,
  skip: readonly SkipRange[] = [],
): Direction | undefined {
  CANDIDATE.lastIndex = 0;
  let depth = 0;
  let next = 0;
  for (let match = CANDIDATE.exec(text); match; match = CANDIDATE.exec(text)) {
    const index = match.index;
    while (next < skip.length && (skip[next] as SkipRange).to <= index) next++;
    const range = skip[next];
    if (range && range.from <= index) {
      CANDIDATE.lastIndex = Math.max(range.to, CANDIDATE.lastIndex);
      continue;
    }
    const cp = text.codePointAt(index) as number;
    if (cp >= LRI && cp <= FSI) {
      depth++;
    } else if (cp === PDI) {
      if (depth > 0) depth--;
    } else if (depth === 0) {
      if (cp === LRM) return 'ltr';
      if (cp === RLM || cp === ALM) return 'rtl';
      return inRtlBlock(cp) ? 'rtl' : 'ltr';
    }
  }
  return undefined;
}

/** Like firstStrongDirection, with a fallback for text that has no strong character. */
export function directionOf(
  text: string,
  skip: readonly SkipRange[] = [],
  fallback: Direction = 'ltr',
): Direction {
  return firstStrongDirection(text, skip) ?? fallback;
}
