// Opening and saving: bytes <-> text plus a file profile.
//
// The profile records everything about the bytes that the text does not:
// encoding, byte-order mark, and the ending of every line. Text always uses
// "\n" as its only line break, which is what CodeMirror keeps in memory.
// Encoding the text with an unchanged profile gives back the original bytes.
//
// Encoding detection (decision D-013 in docs/decisions.md), when the caller
// does not force an encoding:
//   1. A UTF-8, UTF-16 LE or UTF-16 BE byte-order mark decides, if the rest of
//      the bytes is valid in that encoding.
//   2. Otherwise valid UTF-8 is UTF-8.
//   3. Otherwise Windows-1256 (legacy Arabic). It maps every byte, so any file
//      opens and saves back unchanged. The result says so (`fallback`), so
//      the user can be told and can pick another encoding.

import {
  BOMS,
  decodeBytes,
  detectBom,
  encodeText,
  tryDecodeUtf8,
  type Encoding,
} from './encoding.ts';
import {
  countLineBreaks,
  joinLineEndings,
  splitLineEndings,
  type LineEnding,
  type LineEndings,
} from './line-endings.ts';
import { firstInvalidUtf8 } from './utf8.ts';

export interface FileProfile {
  readonly encoding: Encoding;
  /** The file starts with a byte-order mark. */
  readonly bom: boolean;
  /** Ending of every line break in order (run-length encoded). */
  readonly lineEndings: LineEndings;
  /**
   * The last line ended with a line break when the file was read. For
   * information only: when saving, the text decides.
   */
  readonly trailingNewline: boolean;
  /**
   * The ending a new line break takes while the text has none to follow:
   * chosen by a conversion, or the last ending of a text whose breaks were
   * all removed. Without it, new breaks are LF.
   */
  readonly newLineEnding?: LineEnding;
}

export interface DecodedFile {
  /** The content with "\n" line breaks only. */
  readonly text: string;
  readonly profile: FileProfile;
  /**
   * Set when detection fell back to Windows-1256 because the bytes are not
   * valid UTF-8. Nothing is lost (every byte has a Windows-1256 character),
   * but the user is told, since the file may be in another encoding.
   */
  readonly fallback?: DecodeFallback;
}

export interface DecodeFallback {
  /** Offset of the first byte that is not valid UTF-8. */
  readonly invalidUtf8At: number;
  /** The file starts with this encoding's byte-order mark, but the rest is not valid in it. */
  readonly ignoredBom?: Encoding;
}

export interface DecodeOptions {
  /** Read the bytes in this encoding instead of detecting it. Throws DecodeError if they are invalid. */
  readonly encoding?: Encoding;
}

/** Profile for a new, empty file: UTF-8, no byte-order mark, no line breaks yet (new ones get LF). */
export function newFileProfile(): FileProfile {
  return { encoding: 'utf-8', bom: false, lineEndings: [], trailingNewline: false };
}

/** Turns file bytes into text plus the profile needed to write the same bytes back. */
export function decodeFile(bytes: Uint8Array, options: DecodeOptions = {}): DecodedFile {
  const { encoding, bom, raw, fallback } =
    options.encoding === undefined ? detect(bytes) : decodeForced(bytes, options.encoding);
  const { text, endings } = splitLineEndings(raw);
  const profile = { encoding, bom, lineEndings: endings, trailingNewline: text.endsWith('\n') };
  return fallback ? { text, profile, fallback } : { text, profile };
}

/**
 * Turns text plus profile back into file bytes. `text` must use "\n" only and
 * have one line break per recorded ending (see spliceLineEndings). Throws
 * EncodeError if the text cannot be written in the profile's encoding.
 */
export function encodeFile(text: string, profile: FileProfile): Uint8Array {
  const body = encodeText(joinLineEndings(text, profile.lineEndings), profile.encoding);
  const bom = profile.bom ? BOMS[profile.encoding] : undefined;
  if (profile.bom && !bom) {
    throw new RangeError(`${profile.encoding} has no byte-order mark`);
  }
  if (!bom) return body;
  const out = new Uint8Array(bom.length + body.length);
  out.set(bom, 0);
  out.set(body, bom.length);
  return out;
}

/** Number of line breaks a text must have to be encoded with this profile. */
export function profileLineBreaks(profile: FileProfile): number {
  return countLineBreaks(profile.lineEndings);
}

interface Decoded {
  encoding: Encoding;
  bom: boolean;
  raw: string;
  fallback?: DecodeFallback;
}

function detect(bytes: Uint8Array): Decoded {
  const bomEncoding = detectBom(bytes);
  if (bomEncoding) {
    const rest = bytes.subarray((BOMS[bomEncoding] as readonly number[]).length);
    try {
      return { encoding: bomEncoding, bom: true, raw: decodeBytes(rest, bomEncoding) };
    } catch {
      // The rest does not match the mark; fall through to the general rules.
    }
  }
  const utf8 = tryDecodeUtf8(bytes);
  if (utf8 !== undefined) return { encoding: 'utf-8', bom: false, raw: utf8 };
  const fallback: DecodeFallback = {
    invalidUtf8At: firstInvalidUtf8(bytes) ?? 0,
    ...(bomEncoding ? { ignoredBom: bomEncoding } : {}),
  };
  return {
    encoding: 'windows-1256',
    bom: false,
    raw: decodeBytes(bytes, 'windows-1256'),
    fallback,
  };
}

function decodeForced(bytes: Uint8Array, encoding: Encoding): Decoded {
  const bom = BOMS[encoding];
  const hasBom = bom !== undefined && detectBom(bytes) === encoding;
  const rest = hasBom ? bytes.subarray(bom.length) : bytes;
  return { encoding, bom: hasBom, raw: decodeBytes(rest, encoding) };
}
