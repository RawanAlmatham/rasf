// Invisible characters (decision D-043): the table of the ones a
// file may hold without showing them, and what can be said about each from
// the text alone.
//
// What each one is called and what it does, in words, is interface text and
// lives with the apps; this file gives each a short name to hang those words
// on. Plain functions over strings; characters are written as code points.

/** What an invisible character is for. */
export type InvisibleKind =
  /** A mark that nudges the direction of the text beside it. */
  | 'mark'
  /** Starts a stretch of text in one direction, to be closed by a pop. */
  | 'embedding'
  /** Forces the letters after it to be drawn in one direction, whatever they are. */
  | 'override'
  /** Starts a stretch of text kept apart from its surroundings, closed by a pop. */
  | 'isolate'
  /** Closes an embedding, an override or an isolate. */
  | 'pop'
  /** Makes two letters join, or keeps them apart. */
  | 'joiner'
  /** Takes no room and allows, or forbids, a line break. */
  | 'zero-width'
  /** A space that keeps the words beside it on one line. */
  | 'no-break'
  /** The byte-order mark, in the middle of a text. */
  | 'bom'
  /** A place where a word may be broken with a hyphen. */
  | 'soft-hyphen';

/** The short name of each one, as specialists write it. Also the key of its interface texts. */
export type InvisibleId =
  | 'ALM'
  | 'LRM'
  | 'RLM'
  | 'LRE'
  | 'RLE'
  | 'PDF'
  | 'LRO'
  | 'RLO'
  | 'LRI'
  | 'RLI'
  | 'FSI'
  | 'PDI'
  | 'ZWJ'
  | 'ZWNJ'
  | 'ZWSP'
  | 'WJ'
  | 'NBSP'
  | 'NNBSP'
  | 'FIGSP'
  | 'BOM'
  | 'SHY';

export interface InvisibleCharacter {
  readonly code: number;
  readonly id: InvisibleId;
  readonly kind: InvisibleKind;
  /** Takes no room on screen: the caret would seem to stand still when passing it. */
  readonly zeroWidth: boolean;
  /** One of the direction characters of the Unicode bidirectional algorithm. */
  readonly direction: boolean;
}

const entry = (
  code: number,
  id: InvisibleId,
  kind: InvisibleKind,
  zeroWidth = true,
): InvisibleCharacter => ({
  code,
  id,
  kind,
  zeroWidth,
  direction: ['mark', 'embedding', 'override', 'isolate', 'pop'].includes(kind),
});

/** Every invisible character Rasf knows, in the order the inspector lists them. */
export const INVISIBLE_CHARACTERS: readonly InvisibleCharacter[] = [
  entry(0x202e, 'RLO', 'override'),
  entry(0x202d, 'LRO', 'override'),
  entry(0x202b, 'RLE', 'embedding'),
  entry(0x202a, 'LRE', 'embedding'),
  entry(0x202c, 'PDF', 'pop'),
  entry(0x2067, 'RLI', 'isolate'),
  entry(0x2066, 'LRI', 'isolate'),
  entry(0x2068, 'FSI', 'isolate'),
  entry(0x2069, 'PDI', 'pop'),
  entry(0x200f, 'RLM', 'mark'),
  entry(0x200e, 'LRM', 'mark'),
  entry(0x061c, 'ALM', 'mark'),
  entry(0x200c, 'ZWNJ', 'joiner'),
  entry(0x200d, 'ZWJ', 'joiner'),
  entry(0x200b, 'ZWSP', 'zero-width'),
  entry(0x2060, 'WJ', 'zero-width'),
  entry(0x00a0, 'NBSP', 'no-break', false),
  entry(0x202f, 'NNBSP', 'no-break', false),
  entry(0x2007, 'FIGSP', 'no-break', false),
  entry(0xfeff, 'BOM', 'bom'),
  entry(0x00ad, 'SHY', 'soft-hyphen'),
];

const BY_CODE = new Map(INVISIBLE_CHARACTERS.map((character) => [character.code, character]));
const BY_ID = new Map(INVISIBLE_CHARACTERS.map((character) => [character.id, character]));

/** The invisible character with this code, or undefined for any other character. */
export function invisibleOf(code: number): InvisibleCharacter | undefined {
  // All of them are from U+00A0 to U+2069, except the byte-order mark.
  return code < 0x00a0 || (code > 0x2069 && code !== 0xfeff) ? undefined : BY_CODE.get(code);
}

export function invisibleById(id: InvisibleId): InvisibleCharacter {
  const found = BY_ID.get(id);
  if (!found) throw new RangeError(`Unknown invisible character: ${id}`);
  return found;
}

const hex = (code: number): string => `\\u{${code.toString(16)}}`;

/**
 * The source of a regular expression (with the `u` flag) that matches one
 * invisible character: all of them, or the ones `keep` chooses.
 */
export function invisiblePattern(
  keep: (character: InvisibleCharacter) => boolean = () => true,
): string {
  const codes = INVISIBLE_CHARACTERS.filter(keep).map((character) => hex(character.code));
  // A class that can match nothing, when nothing is chosen.
  return codes.length > 0 ? `[${codes.join('')}]` : '[^\\s\\S]';
}

/** Adds how many of each invisible character `text` holds to `counts`. */
export function countInvisible(text: string, counts: Map<InvisibleId, number>): void {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x00a0) continue;
    const character = invisibleOf(code);
    if (character) counts.set(character.id, (counts.get(character.id) ?? 0) + 1);
  }
}

/** Why a direction character can mislead a reader. */
export type MisleadingReason =
  /** An override: the letters after it are drawn in an order that is not theirs. */
  | 'override'
  /** An opener that is never closed on its line, or a closer with nothing to close. */
  | 'unbalanced';

export interface Misleading {
  /** Where the character is in the text. */
  readonly index: number;
  readonly id: InvisibleId;
  readonly reason: MisleadingReason;
}

/**
 * The direction characters in `text` that can make it read differently from
 * how it is stored: every override, and every embedding, isolate or pop that
 * has no partner on its line (the algorithm closes them all at the end of a
 * line, so "unbalanced" is always a sign of a leftover or a mistake).
 * `offset` is added to every index, for a text that is one piece of a larger one.
 */
export function findMisleading(text: string, offset = 0, limit = 1000): Misleading[] {
  const found: Misleading[] = [];
  /** Openers waiting for their pop: embeddings and overrides, then isolates. */
  let embeddings: Misleading[] = [];
  let isolates: Misleading[] = [];
  const endOfLine = (): void => {
    // An override is reported once, as an override.
    for (const open of [...embeddings, ...isolates]) {
      if (open.reason === 'unbalanced') found.push(open);
    }
    embeddings = [];
    isolates = [];
  };
  for (let i = 0; i < text.length && found.length < limit; i++) {
    const code = text.charCodeAt(i);
    if (code === 0x0a || code === 0x0d || code === 0x2029) {
      endOfLine();
      continue;
    }
    if (code < 0x202a || code > 0x2069) continue;
    const character = invisibleOf(code);
    if (!character) continue;
    const here = { index: offset + i, id: character.id };
    if (character.kind === 'override') {
      found.push({ ...here, reason: 'override' });
      embeddings.push({ ...here, reason: 'override' });
    } else if (character.kind === 'embedding') {
      embeddings.push({ ...here, reason: 'unbalanced' });
    } else if (character.kind === 'isolate') {
      isolates.push({ ...here, reason: 'unbalanced' });
    } else if (character.id === 'PDF') {
      if (!embeddings.pop()) found.push({ ...here, reason: 'unbalanced' });
    } else if (character.id === 'PDI') {
      if (!isolates.pop()) found.push({ ...here, reason: 'unbalanced' });
    }
  }
  endOfLine();
  return found.sort((a, b) => a.index - b.index).slice(0, limit);
}

const LETTER_OR_MARK = /[\p{L}\p{M}]/u;
const EMOJI_PART = /[\p{Extended_Pictographic}\p{Emoji_Modifier}]/u;

/** The whole character that ends just before `index`, or '' at the start. */
function characterBefore(text: string, index: number): string {
  if (index <= 0) return '';
  const last = text.charCodeAt(index - 1);
  const pair = last >= 0xdc00 && last <= 0xdfff && index > 1;
  return text.slice(index - (pair ? 2 : 1), index);
}

/** The whole character that starts at `index`, or '' at the end. */
function characterAt(text: string, index: number): string {
  const code = text.codePointAt(index);
  return code === undefined ? '' : String.fromCodePoint(code);
}

/**
 * True if the joiner at `index` is doing its ordinary work: a non-joiner
 * between two letters (as Persian spelling needs, and some Arabic abbreviations), or a joiner
 * between two letters or inside an emoji. Such a joiner is part of the
 * spelling and is explained as normal, never flagged.
 */
export function joinerInPlace(text: string, index: number): boolean {
  const code = text.charCodeAt(index);
  if (code !== 0x200c && code !== 0x200d) return false;
  const before = characterBefore(text, index);
  const after = characterAt(text, index + 1);
  const letters = LETTER_OR_MARK.test(before) && LETTER_OR_MARK.test(after);
  if (code === 0x200c) return letters;
  // The emoji before a joiner may end in a variation selector (U+FE0F).
  const emoji =
    before.charCodeAt(0) === 0xfe0f ? characterBefore(text, index - before.length) : before;
  return letters || (EMOJI_PART.test(emoji) && EMOJI_PART.test(after));
}
