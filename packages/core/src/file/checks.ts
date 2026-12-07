// Checks and explicit conversions on top of the file profile.
//
// Nothing here changes a file by itself. Converting the encoding or the line
// endings is always the user's explicit action (decision D-029); these
// functions only build the new profile or report what would go wrong.

import { BOMS, type Encoding } from './encoding.ts';
import { countLineBreaks, type LineEnding, type LineEndings } from './line-endings.ts';
import type { FileProfile } from './file.ts';
import { windows1256HighHalf } from './windows-1256.ts';

export { firstInvalidUtf8 } from './utf8.ts';

const WINDOWS_1256 = new Set<number>(windows1256HighHalf);

function isHigh(unit: number): boolean {
  return unit >= 0xd800 && unit <= 0xdbff;
}
function isLow(unit: number): boolean {
  return unit >= 0xdc00 && unit <= 0xdfff;
}

/**
 * Positions (UTF-16 offsets into `text`) of the characters that cannot be
 * written in `encoding`, at most `limit` of them. Empty when the whole text
 * can be written.
 */
export function findUnencodable(text: string, encoding: Encoding, limit = 100): number[] {
  const found: number[] = [];
  if (encoding === 'utf-16le' || encoding === 'utf-16be') return found;
  for (let i = 0; i < text.length && found.length < limit; i++) {
    const unit = text.charCodeAt(i);
    if (unit < 0x80) continue;
    const pair = isHigh(unit) && isLow(text.charCodeAt(i + 1));
    if (encoding === 'utf-8') {
      if (pair) i++;
      else if (isHigh(unit) || isLow(unit)) found.push(i);
      continue;
    }
    // Windows-1256: one byte per character, from its table only.
    if (!WINDOWS_1256.has(unit)) found.push(i);
    if (pair) i++;
  }
  return found;
}

/** Whether `encoding` can start with a byte-order mark. */
export function hasBom(encoding: Encoding): boolean {
  return BOMS[encoding] !== undefined;
}

/**
 * The profile for writing the same text in another encoding. The line
 * endings stay. Throws RangeError when a byte-order mark is asked for an
 * encoding that has none. Check the text with findUnencodable first.
 */
export function convertEncoding(
  profile: FileProfile,
  encoding: Encoding,
  bom: boolean,
): FileProfile {
  if (bom && !hasBom(encoding)) throw new RangeError(`${encoding} has no byte-order mark`);
  if (profile.encoding === encoding && profile.bom === bom) return profile;
  return { ...profile, encoding, bom };
}

/** The profile with every line break written as `ending`. */
export function convertLineEndings(profile: FileProfile, ending: LineEnding): FileProfile {
  const count = countLineBreaks(profile.lineEndings);
  if (lineEndingKind(profile.lineEndings) === ending) return profile;
  // With no line breaks yet, the choice still holds for the ones typed later.
  return { ...profile, lineEndings: count === 0 ? [] : [{ ending, count }], newLineEnding: ending };
}

/** The one ending all line breaks use, 'mixed', or undefined when there are no line breaks. */
export function lineEndingKind(endings: LineEndings): LineEnding | 'mixed' | undefined {
  const first = endings[0];
  if (!first) return undefined;
  return endings.every((run) => run.ending === first.ending) ? first.ending : 'mixed';
}

/** Two profiles write the same text to the same bytes. */
export function sameProfile(a: FileProfile, b: FileProfile): boolean {
  if (a === b) return true;
  if (a.encoding !== b.encoding || a.bom !== b.bom) return false;
  if (a.lineEndings.length !== b.lineEndings.length) return false;
  return a.lineEndings.every((run, i) => {
    const other = b.lineEndings[i];
    return other !== undefined && other.ending === run.ending && other.count === run.count;
  });
}

// --- The XML declaration ---------------------------------------------------

/** What an XML file's declaration says about its encoding, when it says something wrong. */
export interface XmlEncodingIssue {
  /**
   * - `mismatch`: the declaration names another encoding than the one the
   *   file is written in.
   * - `undeclared`: there is no encoding in the declaration (or no
   *   declaration), so XML tools take the file as UTF-8 or UTF-16, but it is
   *   written in another encoding.
   */
  readonly kind: 'mismatch' | 'undeclared';
  /** The encoding name as written in the declaration. */
  readonly declared?: string;
  /** Where the name is in the text (for `undeclared`: the declaration, or 0 to 0). */
  readonly from: number;
  readonly to: number;
}

const DECLARATION = /^<\?xml[\s][^>]*?\?>/;
const ENCODING_ATTRIBUTE = /\sencoding\s*=\s*(["'])([^"']*)\1/;

const NAMES: Readonly<Record<Encoding, readonly string[]>> = {
  'utf-8': ['utf-8', 'utf8'],
  'utf-16le': ['utf-16', 'utf16', 'utf-16le', 'utf16le'],
  'utf-16be': ['utf-16', 'utf16', 'utf-16be', 'utf16be'],
  'windows-1256': ['windows-1256', 'cp1256', 'x-cp1256'],
};

/** Whether an encoding name, as written in a declaration, names this encoding. */
export function encodingNameMatches(name: string, encoding: Encoding): boolean {
  return NAMES[encoding].includes(name.trim().toLowerCase());
}

/**
 * Compares the XML declaration at the start of `text` with the encoding the
 * file is really written in. Undefined when they agree.
 */
export function checkXmlEncoding(text: string, encoding: Encoding): XmlEncodingIssue | undefined {
  const declaration = DECLARATION.exec(text.slice(0, 512));
  const attribute = declaration ? ENCODING_ATTRIBUTE.exec(declaration[0]) : null;
  if (!declaration || !attribute) {
    // Without a declared encoding, XML is UTF-8 or UTF-16.
    if (encoding !== 'windows-1256') return undefined;
    return { kind: 'undeclared', from: 0, to: declaration ? declaration[0].length : 0 };
  }
  const declared = attribute[2] as string;
  if (encodingNameMatches(declared, encoding)) return undefined;
  const from = attribute.index + attribute[0].length - 1 - declared.length;
  return { kind: 'mismatch', declared, from, to: from + declared.length };
}
