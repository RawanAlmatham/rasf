// Byte <-> string conversion for the encodings Rasf reads and writes. Every
// codec here is lossless for the bytes it accepts: decoding then encoding gives
// the same bytes back.
//
// Only TextDecoder and TextEncoder are used from the host. They exist in every
// browser, Node and Deno, and are reached through globalThis so this package
// needs no DOM or Node type definitions.

import { firstInvalidUtf8 } from './utf8.ts';
import { decodeWindows1256, encodeWindows1256 } from './windows-1256.ts';

export type Encoding = 'utf-8' | 'utf-16le' | 'utf-16be' | 'windows-1256';

export const ENCODINGS: readonly Encoding[] = ['utf-8', 'utf-16le', 'utf-16be', 'windows-1256'];

/** Byte-order mark for each encoding that has one. */
export const BOMS: Readonly<Partial<Record<Encoding, readonly number[]>>> = {
  'utf-8': [0xef, 0xbb, 0xbf],
  'utf-16le': [0xff, 0xfe],
  'utf-16be': [0xfe, 0xff],
};

/** Raised when bytes are not valid in the requested encoding. */
export class DecodeError extends Error {
  constructor(
    readonly encoding: Encoding,
    message: string,
    /** Offset of the first byte that does not fit, when known. */
    readonly byteOffset?: number,
  ) {
    super(message);
    this.name = 'DecodeError';
  }
}

/** Raised when text cannot be written in the requested encoding without loss. */
export class EncodeError extends Error {
  constructor(
    readonly encoding: Encoding,
    /** UTF-16 index in the text of the first character that cannot be written. */
    readonly index: number,
    message: string,
  ) {
    super(message);
    this.name = 'EncodeError';
  }
}

interface HostTextDecoder {
  decode(input: Uint8Array): string;
}
interface HostTextEncoder {
  encode(input: string): Uint8Array;
}
const host = globalThis as unknown as {
  TextDecoder: new (
    label: string,
    options: { fatal: boolean; ignoreBOM: boolean },
  ) => HostTextDecoder;
  TextEncoder: new () => HostTextEncoder;
};

let utf8Decoder: HostTextDecoder | undefined;
let utf8Encoder: HostTextEncoder | undefined;

/** Strict UTF-8: returns undefined for invalid bytes (overlong forms, surrogates, truncation). */
export function tryDecodeUtf8(bytes: Uint8Array): string | undefined {
  utf8Decoder ??= new host.TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  try {
    return utf8Decoder.decode(bytes);
  } catch {
    return undefined;
  }
}

/** UTF-16 code units read one by one, so unpaired surrogates survive. Length must be even. */
function decodeUtf16(bytes: Uint8Array, littleEndian: boolean): string {
  const chunks: string[] = [];
  const CHUNK = 0x4000;
  const unitCount = bytes.length >> 1;
  for (let start = 0; start < unitCount; start += CHUNK) {
    const end = Math.min(start + CHUNK, unitCount);
    const units = new Array<number>(end - start);
    for (let u = start; u < end; u++) {
      const a = bytes[u * 2] as number;
      const b = bytes[u * 2 + 1] as number;
      units[u - start] = littleEndian ? a | (b << 8) : (a << 8) | b;
    }
    chunks.push(String.fromCharCode(...units));
  }
  return chunks.join('');
}

function encodeUtf16(text: string, littleEndian: boolean): Uint8Array {
  const out = new Uint8Array(text.length * 2);
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    out[i * 2] = littleEndian ? unit & 0xff : unit >> 8;
    out[i * 2 + 1] = littleEndian ? unit >> 8 : unit & 0xff;
  }
  return out;
}

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

/** Decodes bytes (without byte-order mark) in the given encoding, or throws DecodeError. */
export function decodeBytes(bytes: Uint8Array, encoding: Encoding): string {
  switch (encoding) {
    case 'utf-8': {
      const text = tryDecodeUtf8(bytes);
      if (text === undefined) {
        const offset = firstInvalidUtf8(bytes);
        throw new DecodeError(encoding, `Byte ${offset} is not valid UTF-8`, offset);
      }
      return text;
    }
    case 'utf-16le':
    case 'utf-16be':
      if (bytes.length % 2 !== 0) {
        throw new DecodeError(encoding, 'UTF-16 needs an even number of bytes', bytes.length - 1);
      }
      return decodeUtf16(bytes, encoding === 'utf-16le');
    case 'windows-1256':
      return decodeWindows1256(bytes);
  }
}

/** Encodes text (without byte-order mark) in the given encoding, or throws EncodeError. */
export function encodeText(text: string, encoding: Encoding): Uint8Array {
  switch (encoding) {
    case 'utf-8': {
      const lone = LONE_SURROGATE.exec(text);
      if (lone) {
        throw new EncodeError(
          encoding,
          lone.index,
          'An unpaired surrogate cannot be written as UTF-8',
        );
      }
      utf8Encoder ??= new host.TextEncoder();
      return utf8Encoder.encode(text);
    }
    case 'utf-16le':
    case 'utf-16be':
      return encodeUtf16(text, encoding === 'utf-16le');
    case 'windows-1256': {
      const result = encodeWindows1256(text);
      if (result instanceof Uint8Array) return result;
      const ch = String.fromCodePoint(text.codePointAt(result.unencodableAt) as number);
      throw new EncodeError(
        encoding,
        result.unencodableAt,
        `U+${(ch.codePointAt(0) as number).toString(16).toUpperCase().padStart(4, '0')} cannot be written as Windows-1256`,
      );
    }
  }
}

/** Encoding whose byte-order mark starts `bytes`, if any. */
export function detectBom(bytes: Uint8Array): Encoding | undefined {
  for (const encoding of ENCODINGS) {
    const bom = BOMS[encoding];
    if (bom && bom.length <= bytes.length && bom.every((b, i) => bytes[i] === b)) return encoding;
  }
  return undefined;
}
