import { parser } from '@lezer/json';
import {
  combineFlags,
  errorsLeft,
  lineEnd,
  mergeRanges,
  pairQuotes,
  suspectFlags,
  syntaxErrors,
  textRanges,
} from './flags.ts';
import type { ContentRule, FormatModule, TextLike } from './format.ts';
import type { Flag, FlagCode } from '@rasf/core';
import type { SyntaxNode, Tree } from '@lezer/common';

// A JSON string, as a value or as a key: the text between the quotes is
// content. Escape sequences (\n, \", \u0627) are kept left to right.
const string: ContentRule = {
  kind: 'content',
  open: ['"'],
  close: ['"'],
  escapes: /\\(?:u[0-9a-fA-F]{4}|.)/g,
};

/**
 * Where the string that starts `line` ends: the index of its closing quote,
 * or -1 when the line has none. A quote after a backslash does not close it.
 */
function closingQuote(line: string): number {
  for (let i = 1; i < line.length; i++) {
    const ch = line.charAt(i);
    if (ch === '\\') i++;
    else if (ch === '"') return i;
  }
  return -1;
}

const VALUES = new Set(['Object', 'Array', 'String', 'Number', 'True', 'False', 'Null']);
const isItem = (node: SyntaxNode | null): boolean =>
  node !== null && (VALUES.has(node.name) || node.name === 'Property');

/**
 * What is missing at a place where the parser found something missing, when
 * that can be said: a comma between two items of a list or of an object, or
 * nothing at all, because a second value starts where the file should end.
 * By the place the error is marked at (see `syntaxErrors`).
 */
function missingKinds(tree: Tree, text: TextLike): Map<number, FlagCode> {
  const kinds = new Map<number, FlagCode>();
  tree.iterate({
    enter(node) {
      if (!node.type.isError) return undefined;
      if (node.from < node.to) return false;
      const here = node.node;
      if (isItem(here.prevSibling) && isItem(here.nextSibling)) {
        const next = text.slice(node.from, node.from + 1);
        const at = next === '' || next === '\n' ? Math.max(0, node.from - 1) : node.from;
        const inside = here.parent?.name === 'Array' || here.parent?.name === 'Object';
        kinds.set(at, inside ? 'missing-comma' : 'extra-value');
      }
      return false;
    },
  });
  return kinds;
}

/** Says what is missing, where it is known. */
function named(flags: Flag[], tree: Tree, text: TextLike): Flag[] {
  if (!flags.some((flag) => flag.code === 'syntax-missing')) return flags;
  const kinds = missingKinds(tree, text);
  return flags.map((flag) => {
    const code = flag.code === 'syntax-missing' ? kinds.get(flag.from) : undefined;
    return code ? { ...flag, code } : flag;
  });
}

export const json: FormatModule = {
  id: 'json',
  name: 'JSON',
  extensions: ['.json'],
  parser,
  lineDirection: 'ltr',
  westernDigits: 'outside-content',
  folds: { Object: 'inside', Array: 'inside' },
  // Every value is a field; a key is not (it has another node name). Inside
  // a text value a quote, a backslash and a line break are written as their
  // escapes, so that typing can never end the string or break it. A number,
  // true, false and null are fields as they are written. A key with nothing
  // after its colon has an empty field there.
  fields: {
    String: { write: { '"': { '"': '\\"', '\\': '\\\\', '\n': '\\n', '\r': '', '\t': '\\t' } } },
    Number: { whole: true, write: { '': { '\n': ' ', '\r': '' } } },
    True: { whole: true, write: { '': { '\n': ' ', '\r': '' } } },
    False: { whole: true, write: { '': { '\n': ' ', '\r': '' } } },
    Null: { whole: true, write: { '': { '\n': ' ', '\r': '' } } },
    Property: { emptyAfter: { child: ':' } },
  },
  nodes: {
    String: string,
    PropertyName: string,
    // A string that is not finished yet (no closing quote) is an error
    // node, or several: the parser makes one per word. Its content is the
    // rest of the line (a JSON string cannot hold a line break), so the text
    // does not jump when the closing quote is typed.
    '⚠': { ...string, openRequired: true, toLineEnd: true },
  },
  pairs: ['{}', '[]', '""'],
  // Warnings: an Arabic comma, Arabic-Indic digits, Arabic punctuation or a
  // typographic quote outside a string; inside strings they are
  // ordinary text. Errors: what the parser did not expect.
  check(tree, text) {
    if (!tree) return [];
    const ranges = textRanges(
      tree,
      (node) => node.name === 'String' || node.name === 'PropertyName',
    );
    // A string whose closing quote is not typed yet: the parser splits it
    // into one error node per word, but all of it, up to the end of its
    // line, is text (a JSON string cannot hold a line break). A string that
    // is closed but stands where the parser did not expect one (after an
    // Arabic comma, say) is text up to its closing quote only: what follows
    // it on the line is still checked.
    tree.iterate({
      enter(node) {
        if (node.name !== '⚠' || text.slice(node.from, node.from + 1) !== '"') return;
        const end = text.lineAt ? text.lineAt(node.from).to : lineEnd(text, node.from);
        const closed = closingQuote(text.slice(node.from, end));
        ranges.push(node.from, closed === -1 ? end : node.from + closed + 1);
      },
    });
    const warnings = pairQuotes(text, suspectFlags(text, mergeRanges(ranges)));
    const flags = combineFlags(
      text,
      warnings,
      errorsLeft(parser, text, warnings, syntaxErrors(tree, text)),
    );
    return named(flags, tree, text);
  },
};
