// Shared help for format checks:
//
// - Warnings for Arabic punctuation and digits typed where a data format
//   expects its own syntax. Such characters are fine inside text; outside it
//   they are almost always a keyboard left in Arabic, and the file will not
//   parse as intended. Each warning offers a fix; nothing is ever replaced
//   unless the user chooses it (decision D-029).
// - Errors from the parser that also gives direction (decision D-014).
// - One rule to keep the list short: on a line with a warning, the parser's
//   errors are left out (the warning says what is wrong); elsewhere only the
//   first error of each line is kept (one mistake, not its echoes).

import type { Parser, SyntaxNodeRef, Tree } from '@lezer/common';
import { FLAG_LIMIT, invisibleOf, invisiblePattern, westernDigits, type Flag } from '@rasf/core';
import type { TextLike } from './format.ts';

/**
 * Arabic-Indic digits (both sets) with the Arabic decimal and thousands
 * signs, as one run; the Arabic comma; the Arabic semicolon and question
 * mark; typographic quotes; one invisible character.
 */
const SUSPECT = new RegExp(`[٠-٩۰-۹٫٬]+|[،؛؟]|[“”„«»‘’]|${invisiblePattern()}`, 'gu');

/** A fix that puts `insert` in place of the range. */
export const swap = (from: number, to: number, insert: string) => [{ from, to, insert }];

/** The warning for one match of SUSPECT, with its fix. */
function flagFor(match: string, from: number): Flag {
  const to = from + match.length;
  const warning = { severity: 'warning', from, to } as const;
  if (match === '،') return { ...warning, code: 'arabic-comma', fix: swap(from, to, ',') };
  if (match === '؛') {
    return { ...warning, code: 'arabic-punctuation', detail: match, fix: swap(from, to, ';') };
  }
  if (match === '؟') return { ...warning, code: 'arabic-punctuation', detail: match };
  if (/^[“”„«»‘’]$/.test(match)) {
    return { ...warning, code: 'typographic-quote', detail: match, fix: swap(from, to, '"') };
  }
  // A space that is not the space becomes one; the others are taken away.
  const invisible = invisibleOf(match.codePointAt(0) ?? 0);
  if (invisible) {
    return {
      ...warning,
      code: 'invisible-character',
      detail: invisible.id,
      fix: swap(from, to, invisible.kind === 'no-break' ? ' ' : ''),
    };
  }
  return {
    ...warning,
    code: 'arabic-digits',
    detail: match,
    fix: swap(from, to, westernDigits(match)),
  };
}

/**
 * The ranges of text in a tree, as a flat sorted list [from, to, from, to, ...].
 * A node for which `isText` is true is taken whole; its children are not visited.
 */
export function textRanges(tree: Tree, isText: (node: SyntaxNodeRef) => boolean): number[] {
  const ranges: number[] = [];
  tree.iterate({
    enter(node) {
      if (!isText(node)) return undefined;
      if (node.from < node.to) ranges.push(node.from, node.to);
      return false;
    },
  });
  return ranges;
}

/** Sorts and joins overlapping ranges of a flat [from, to, ...] list. */
export function mergeRanges(ranges: readonly number[]): number[] {
  const pairs: [number, number][] = [];
  for (let i = 0; i < ranges.length; i += 2)
    pairs.push([ranges[i] as number, ranges[i + 1] as number]);
  pairs.sort((a, b) => a[0] - b[0]);
  const out: number[] = [];
  for (const [from, to] of pairs) {
    const last = out.length - 1;
    if (last > 0 && from <= (out[last] as number)) out[last] = Math.max(out[last] as number, to);
    else out.push(from, to);
  }
  return out;
}

/** End of the line that holds `position`, for texts without a line index. */
export function lineEnd(text: TextLike, position: number): number {
  const CHUNK = 4096;
  for (let from = position; from < text.length; from += CHUNK) {
    const at = text.slice(from, Math.min(text.length, from + CHUNK)).search(/[\r\n]/);
    if (at >= 0) return from + at;
  }
  return text.length;
}

/**
 * Flags the suspect characters outside the given text ranges. `accept` can
 * drop a match, for example one that is in a place where the format allows it.
 */
export function suspectFlags(
  text: TextLike,
  ranges: readonly number[],
  accept: (flag: Flag) => boolean = () => true,
): Flag[] {
  const flags: Flag[] = [];
  const source = text.slice(0, text.length);
  let range = 0;
  SUSPECT.lastIndex = 0;
  for (let match = SUSPECT.exec(source); match; match = SUSPECT.exec(source)) {
    const from = match.index;
    while (range < ranges.length && (ranges[range + 1] as number) <= from) range += 2;
    const inside = range < ranges.length && (ranges[range] as number) <= from;
    if (inside) continue;
    const flag = flagFor(match[0], from);
    if (!accept(flag)) continue;
    flags.push(flag);
    if (flags.length >= FLAG_LIMIT) break;
  }
  return flags;
}

/** How much of an unexpected text a message shows. */
const DETAIL_LENGTH = 24;

/**
 * The parser's errors, as error flags. An error node with text is text the
 * parser did not expect; an empty one is a place where something is missing.
 * `extra` names nodes that are errors without being error nodes (XML's
 * missing close tag).
 */
export function syntaxErrors(tree: Tree, text: TextLike, extra: readonly string[] = []): Flag[] {
  const flags: Flag[] = [];
  tree.iterate({
    enter(node) {
      if (flags.length >= FLAG_LIMIT) return false;
      if (!node.type.isError && !extra.includes(node.name)) return undefined;
      if (node.from < node.to) {
        const found = text.slice(node.from, Math.min(node.to, node.from + DETAIL_LENGTH * 2));
        const detail = found.trim().slice(0, DETAIL_LENGTH);
        flags.push({
          code: 'syntax-error',
          severity: 'error',
          from: node.from,
          to: node.to,
          detail,
        });
      } else {
        // An empty place: mark the character there, or the one before at a line end.
        const here = text.slice(node.from, node.from + 1);
        const at = here === '' || here === '\n' ? Math.max(0, node.from - 1) : node.from;
        flags.push({ code: 'syntax-missing', severity: 'error', from: at, to: at + 1 });
      }
      return false;
    },
  });
  return flags;
}

/** Start of the line that holds `position`. */
function lineStart(text: TextLike, position: number): number {
  if (text.lineAt) return text.lineAt(position).from;
  const CHUNK = 4096;
  for (let end = position; end > 0; end -= CHUNK) {
    const from = Math.max(0, end - CHUNK);
    const at = text.slice(from, end).lastIndexOf('\n');
    if (at >= 0) return from + at + 1;
  }
  return 0;
}

/**
 * Warnings and errors together, in text order: on a line with a warning
 * the errors are left out; elsewhere only the first error of each line.
 */
export function combineFlags(
  text: TextLike,
  warnings: readonly Flag[],
  errors: readonly Flag[],
): Flag[] {
  const warned = new Set(warnings.map((flag) => lineStart(text, flag.from)));
  const kept = new Map<number, Flag>();
  for (const error of errors) {
    const line = lineStart(text, error.from);
    if (warned.has(line)) continue;
    const before = kept.get(line);
    if (!before || error.from < before.from) kept.set(line, error);
  }
  return [...warnings, ...kept.values()]
    .sort((a, b) => a.from - b.from || a.to - b.to)
    .slice(0, FLAG_LIMIT);
}

/** Each opening typographic quote and the quote that closes it. */
const CLOSERS: Readonly<Record<string, string>> = { '«': '»', '“': '”', '‘': '’', '„': '“' };

/**
 * Pairs of typographic quotes used as string quotes: the opening and the
 * closing quote on the same line get one fix that changes both, because
 * fixing one alone would turn the rest of the line into a string.
 */
export function pairQuotes(text: TextLike, flags: readonly Flag[]): Flag[] {
  const out = [...flags];
  const quotes = out
    .map((flag, index) => ({ flag, index }))
    .filter(({ flag }) => flag.code === 'typographic-quote');
  const used = new Set<number>();
  for (const { flag, index } of quotes) {
    const closer = CLOSERS[flag.detail ?? ''];
    if (!closer || used.has(index)) continue;
    const line = lineStart(text, flag.from);
    const partner = quotes.find(
      (other) =>
        other.index > index &&
        !used.has(other.index) &&
        other.flag.detail === closer &&
        lineStart(text, other.flag.from) === line,
    );
    if (!partner) continue;
    const fix = [
      { from: flag.from, to: flag.to, insert: '"' },
      { from: partner.flag.from, to: partner.flag.to, insert: '"' },
    ];
    out[index] = { ...flag, fix };
    out[partner.index] = { ...partner.flag, fix };
    used.add(index).add(partner.index);
  }
  return out;
}

/**
 * Typographic quotes where the parser found something missing (XML reads the
 * rest of a broken tag as text, so they are not outside text any more), with
 * the quote that closes each on the same line.
 */
export function quotesAtErrors(text: TextLike, errors: readonly Flag[]): Flag[] {
  const flags: Flag[] = [];
  const seen = new Set<number>();
  for (const error of errors) {
    if (error.code !== 'syntax-missing' || seen.has(error.from)) continue;
    const at = error.from;
    seen.add(at);
    const open = text.slice(at, at + 1);
    const closer = CLOSERS[open];
    if (!closer) continue;
    const lineText = text.slice(at, Math.min(text.length, at + 4096)).split('\n')[0] ?? '';
    const end = lineText.indexOf(closer, 1);
    const quote = (from: number, detail: string): Flag => ({
      code: 'typographic-quote',
      severity: 'warning',
      from,
      to: from + 1,
      detail,
    });
    flags.push(quote(at, open));
    if (end > 0) flags.push(quote(at + end, closer));
  }
  return flags;
}

/** Up to this length a file is parsed a second time to find the errors its warnings cause. */
const ECHO_CHECK_LIMIT = 1_000_000;

/**
 * The parser's errors without the ones the warnings cause. An Arabic comma
 * in JSON also makes the parser stumble over the next key; once the
 * warnings' fixes are applied, such errors are gone. So the file is parsed
 * again with every fix applied (up to 1 MB), and only the errors that are
 * still there are kept, at their places in the real text.
 */
export function errorsLeft(
  parser: Parser,
  text: TextLike,
  warnings: readonly Flag[],
  errors: readonly Flag[],
  extra: readonly string[] = [],
): Flag[] {
  const edits = warnings
    .flatMap((flag) => flag.fix ?? [])
    .sort((a, b) => a.from - b.from)
    .filter((edit, i, all) => i === 0 || edit.from >= (all[i - 1]?.to ?? 0));
  if (edits.length === 0 || text.length > ECHO_CHECK_LIMIT) return [...errors];
  const source = text.slice(0, text.length);
  let fixed = '';
  let last = 0;
  for (const edit of edits) {
    fixed += source.slice(last, edit.from) + edit.insert;
    last = edit.to;
  }
  fixed += source.slice(last);
  // A position in the fixed text, back in the real one.
  const back = (position: number): number => {
    let shift = 0;
    for (const edit of edits) {
      const start = edit.from + shift;
      if (position < start) break;
      const end = start + edit.insert.length;
      if (position < end) return edit.from;
      shift += edit.insert.length - (edit.to - edit.from);
    }
    return position - shift;
  };
  return syntaxErrors(parser.parse(fixed), fixed, extra).map((error) => {
    const from = back(error.from);
    return { ...error, from, to: Math.max(from + 1, back(error.to)) };
  });
}
