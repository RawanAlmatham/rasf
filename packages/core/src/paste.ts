// Cleaning pasted text, on request (decision D-042).
//
// Paste always inserts exactly what was received (decision D-030). Text
// copied from Word, PDF, web pages or chat apps often brings characters the
// user did not mean to keep: hidden direction marks, no-break spaces, curly
// quotes, old presentation forms of Arabic letters, unusual line breaks. These
// functions find them and, only when the user asks, clean the ones chosen.
//
// Also on request: fitting pasted text to where it lands, as escapes in a
// JSON string or entities in XML text.
//
// Plain functions over strings; characters are named by their code points.

import { invisibleOf } from './invisible.ts';

export type PasteIssue =
  /** Direction marks, embeddings, overrides and isolates (U+200E/F, U+202A-E, U+2066-9, U+061C). */
  | 'direction-marks'
  /** Other invisible characters: zero-width space, word joiner, byte-order mark, soft hyphen. */
  | 'invisible'
  /** No-break, narrow no-break and figure spaces. */
  | 'nbsp'
  /** Curly quotes: “ ” „ ‘ ’ ‚ (Arabic « » are punctuation and are left alone). */
  | 'curly-quotes'
  /** Arabic presentation forms (U+FB50-FDFF, U+FE70-FEFC): old shapes of ordinary letters. */
  | 'presentation-forms'
  /** Line and paragraph separators, next line, vertical tab, form feed. */
  | 'line-breaks';

/** The order the offer lists them in. */
export const PASTE_ISSUES: readonly PasteIssue[] = [
  'direction-marks',
  'invisible',
  'nbsp',
  'curly-quotes',
  'presentation-forms',
  'line-breaks',
];

/** What a character is, for cleaning; undefined for an ordinary character. */
export function pasteIssueOf(code: number): PasteIssue | undefined {
  // The table of invisible characters is shared with the inspector.
  // Joiners are part of Arabic and Persian spelling and are never offered for cleaning.
  const invisible = invisibleOf(code);
  if (invisible) {
    if (invisible.direction) return 'direction-marks';
    if (invisible.kind === 'no-break') return 'nbsp';
    if (invisible.kind !== 'joiner') return 'invisible';
    return undefined;
  }
  if (code === 0x201c || code === 0x201d || code === 0x201e) return 'curly-quotes';
  if (code === 0x2018 || code === 0x2019 || code === 0x201a) return 'curly-quotes';
  if ((code >= 0xfb50 && code <= 0xfdff) || (code >= 0xfe70 && code <= 0xfefc)) {
    return 'presentation-forms';
  }
  if (code === 0x2028 || code === 0x2029 || code === 0x0085 || code === 0x000b || code === 0x000c) {
    return 'line-breaks';
  }
  return undefined;
}

/** What a pasted text holds that could be cleaned, with how many of each, in the offer's order. */
export function findPasteIssues(text: string): { issue: PasteIssue; count: number }[] {
  const counts = new Map<PasteIssue, number>();
  for (let i = 0; i < text.length; i++) {
    const issue = pasteIssueOf(text.charCodeAt(i));
    if (issue) counts.set(issue, (counts.get(issue) ?? 0) + 1);
  }
  return PASTE_ISSUES.filter((issue) => counts.has(issue)).map((issue) => ({
    issue,
    count: counts.get(issue) ?? 0,
  }));
}

/** Ticked when the offer opens: everything found except curly quotes, which are normal in prose. */
export function tickedByDefault(issue: PasteIssue): boolean {
  return issue !== 'curly-quotes';
}

/** The text with the chosen kinds cleaned; everything else exactly as it was. */
export function cleanPasted(text: string, chosen: ReadonlySet<PasteIssue>): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const issue = pasteIssueOf(code);
    if (!issue || !chosen.has(issue)) {
      out += text[i];
      continue;
    }
    switch (issue) {
      case 'direction-marks':
      case 'invisible':
        break;
      case 'nbsp':
        out += ' ';
        break;
      case 'curly-quotes':
        out += code >= 0x201c ? '"' : "'";
        break;
      case 'presentation-forms':
        // The ordinary letters the form stands for (ﻻ is ل then ا).
        out += String.fromCharCode(code).normalize('NFKC');
        break;
      case 'line-breaks':
        out += '\n';
        break;
    }
  }
  return out;
}

// --- Fitting pasted text to where it lands ------------------------------------

/** Where a paste landed, when fitting can help. */
export type PasteContext = 'json-string' | 'xml-text' | 'xml-attribute';

/** True when the text would break a JSON string: a quote, a backslash or a control character. */
export function needsJsonEscape(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 0x22 || code === 0x5c || code < 0x20) return true;
  }
  return false;
}

/** The text as the inside of a JSON string: quotes, backslashes and control characters escaped. */
export function escapeJsonString(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const ch = text[i] ?? '';
    if (code === 0x22) out += '\\"';
    else if (code === 0x5c) out += '\\\\';
    else if (code === 0x0a) out += '\\n';
    else if (code === 0x0d) out += '\\r';
    else if (code === 0x09) out += '\\t';
    else if (code < 0x20) out += `\\u${code.toString(16).padStart(4, '0')}`;
    else out += ch;
  }
  return out;
}

/** An entity or character reference starting at a position (&amp; &#1575; &#x627;). */
const ENTITY = /^&(?:#\d+|#x[0-9a-fA-F]+|[A-Za-z][A-Za-z0-9]*);/;

/** True when the text would break XML text (or an attribute value): & that starts no entity, <, >. */
export function needsXmlEscape(text: string, attribute = false): boolean {
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '<' || ch === '>') return true;
    if (ch === '&' && !ENTITY.test(text.slice(i, i + 12))) return true;
    if (attribute && (ch === '"' || ch === "'")) return true;
  }
  return false;
}

/** The text as XML text or an attribute value: & < > (and quotes in an attribute) as entities. */
export function escapeXml(text: string, attribute = false): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] ?? '';
    if (ch === '&' && !ENTITY.test(text.slice(i, i + 12))) out += '&amp;';
    else if (ch === '<') out += '&lt;';
    else if (ch === '>') out += '&gt;';
    else if (attribute && ch === '"') out += '&quot;';
    else if (attribute && ch === "'") out += '&apos;';
    else out += ch;
  }
  return out;
}

/** The text fitted to where it landed, or undefined when it needs nothing. */
export function fitPasted(text: string, context: PasteContext): string | undefined {
  if (context === 'json-string') return needsJsonEscape(text) ? escapeJsonString(text) : undefined;
  const attribute = context === 'xml-attribute';
  return needsXmlEscape(text, attribute) ? escapeXml(text, attribute) : undefined;
}
