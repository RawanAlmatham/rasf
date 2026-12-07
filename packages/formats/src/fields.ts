// The values a person edits, for the Fields view (decision D-069).
//
// A field is one value of the file: a JSON string that is not a key, a JSON
// number, a YAML scalar that is not a key, the value of an XML attribute, a
// piece of text between two XML tags. Every value is a field, whatever it
// holds, and so is the place of a value that is not there yet (`"city": `,
// `<name></name>`). The format's module says which nodes are values (`fields`
// in format.ts); this file finds them in a syntax tree. Plain functions over
// text and positions, like the regions: no browser, no editor.

import type { SyntaxNode, Tree } from '@lezer/common';
import type { ContentRule, FormatModule, NodeTable, TextLike } from './format.ts';

/** One value a person edits. */
export interface Field {
  /**
   * The text itself: what is between the quotes of a value, a piece of text
   * between two tags. `from` equals `to` for an empty value. A value that
   * spans lines is one field.
   */
  readonly from: number;
  readonly to: number;
  /** The value with its delimiters (its quotes); the same as the text when it has none. */
  readonly outer: { readonly from: number; readonly to: number };
  /**
   * What cannot be written as it is inside this value, and what is written
   * in its place: a quote typed inside a JSON string is written as its escape.
   */
  readonly write?: Readonly<Record<string, string>>;
  /**
   * For an empty place: what is written before the first text typed there (a
   * space after the colon of a YAML key that has none).
   */
  readonly lead?: string;
}

/** How much of a value without quotes is read to see that it is not blank. */
const BLANK_SCAN = 4096;
/** How much white space after a value is looked at, to the end of its line. */
const TRAILING_SCAN = 256;
/** How many neighbours a piece of text may take on each side. */
const MAX_JOINED = 200;

const hasDelimiters = (rule: ContentRule): boolean =>
  (rule.open?.length ?? 0) > 0 || (rule.close?.length ?? 0) > 0;

function lineEndAt(text: TextLike, pos: number): number {
  if (text.lineAt) return text.lineAt(pos).to;
  for (let begin = pos; begin < text.length;) {
    const end = Math.min(text.length, begin + 1024);
    const index = text.slice(begin, end).indexOf('\n');
    if (index !== -1) return begin + index;
    begin = end;
  }
  return text.length;
}

const isBlank = (text: TextLike, from: number, to: number): boolean =>
  to - from <= BLANK_SCAN && text.slice(from, to).trim().length === 0;

function within(node: SyntaxNode, names: readonly string[]): boolean {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (names.includes(parent.name)) return true;
  }
  return false;
}

/** Where the white space on one line that starts at `pos` ends. */
function afterSpaces(text: TextLike, pos: number): number {
  const rest = text.slice(pos, Math.min(text.length, pos + TRAILING_SCAN));
  let i = 0;
  while (i < rest.length && (rest[i] === ' ' || rest[i] === '\t')) i++;
  return pos + i;
}

/**
 * The fields that touch [from, to], in document order. A format with no
 * `fields` table has none. `tree` is the format's syntax tree.
 */
export function findFields(
  format: FormatModule,
  tree: Tree | undefined,
  text: TextLike,
  from = 0,
  to: number = text.length,
): Field[] {
  const table = format.fields;
  if (!table || !tree) return [];
  const nodes: NodeTable = format.nodes;
  const out: Field[] = [];
  const add = (field: Field): void => {
    if (field.to >= from && field.from <= to) out.push(field);
  };

  /** True for a node that is part of a piece of text: text itself, or an entity inside it. */
  const joins = (node: SyntaxNode): boolean => {
    const rule = nodes[node.name];
    if (rule?.kind === 'syntax') return rule.inline === true;
    return (
      rule?.kind === 'content' &&
      !hasDelimiters(rule) &&
      !rule.rtlOnly &&
      table[node.name] !== undefined
    );
  };

  // A piece of text is given once, when the first of its nodes is met.
  let textUntil = -1;

  tree.iterate({
    from,
    to,
    enter(ref) {
      const rule = table[ref.name];
      if (!rule) return undefined;
      const node = ref.node;
      if (rule.notIn && within(node, rule.notIn)) return undefined;

      // Nothing between the two tags of an element: the place between them.
      if (rule.emptyBetween) {
        const first = node.firstChild;
        const last = node.lastChild;
        if (
          first &&
          last &&
          first.name === rule.emptyBetween[0] &&
          last.name === rule.emptyBetween[1] &&
          first.to === last.from &&
          last.to > last.from &&
          first.nextSibling?.from === last.from
        ) {
          add({ from: first.to, to: first.to, outer: { from: first.to, to: first.to } });
        }
        return undefined;
      }

      // A key with no value after it: the place where the value will be.
      if (rule.emptyAfter) {
        const { child, lead, lineEnd } = rule.emptyAfter;
        let mark: SyntaxNode | null = null;
        let followed = false;
        for (let c = node.firstChild; c; c = c.nextSibling) {
          if (c.name === child && !mark) mark = c;
          else if (mark && c.to > c.from) followed = true;
        }
        if (mark && !followed) {
          const place = afterSpaces(text, mark.to);
          const rest = lineEndAt(text, place);
          if (!lineEnd || text.slice(place, rest).trim().length === 0) {
            const before = text.slice(place - 1, place);
            const needsLead = lead !== undefined && before !== ' ' && before !== '\t';
            const write = rule.write?.[''];
            add({
              from: place,
              to: place,
              outer: { from: place, to: place },
              ...(write ? { write } : {}),
              ...(needsLead ? { lead } : {}),
            });
          }
        }
        return undefined;
      }

      // A value that is not text (a number, true, null): all of the node.
      if (rule.whole) {
        const write = rule.write?.[''];
        const outer = { from: node.from, to: node.to };
        add(write ? { from: node.from, to: node.to, outer, write } : { ...outer, outer });
        return false;
      }

      const content = nodes[ref.name];
      if (content?.kind !== 'content' || content.rtlOnly) return undefined;

      // A value in quotes: what is between them.
      if (hasDelimiters(content)) {
        const head = text.slice(node.from, Math.min(node.to, node.from + 16));
        const open = content.open?.find((d) => head.startsWith(d)) ?? '';
        const inner = node.from + open.length;
        const tail = text.slice(Math.max(inner, node.to - 16), node.to);
        const close = content.close?.find((d) => tail.endsWith(d)) ?? '';
        // Opened and not closed yet: still being typed, not a value.
        if (open === '' || close === '') return false;
        const write = rule.write?.[open];
        const range = { from: inner, to: node.to - close.length };
        const outer = { from: node.from, to: node.to };
        add(write ? { ...range, outer, write } : { ...range, outer });
        return false;
      }

      // Text without quotes: this node and the neighbours that belong to the
      // same piece (XML text with the entities inside it), up to the tags
      // around it. Blank text is the layout of the file, not a value.
      if (node.from < textUntil) return false;
      let first = node;
      for (let i = 0, p = first.prevSibling; i < MAX_JOINED && p; i++, p = first.prevSibling) {
        if (p.to !== first.from || !joins(p)) break;
        first = p;
      }
      let last = node;
      for (let i = 0, n = last.nextSibling; i < MAX_JOINED && n; i++, n = last.nextSibling) {
        if (n.from !== last.to || !joins(n)) break;
        last = n;
      }
      textUntil = last.to;
      if (isBlank(text, first.from, last.to)) return false;
      // A space typed after the last word of a value that ends its line is
      // still inside it (the regions follow the same rule).
      let end = last.to;
      const lineEnd = lineEndAt(text, end);
      if (
        lineEnd > end &&
        lineEnd <= end + TRAILING_SCAN &&
        text.slice(end, lineEnd).trim().length === 0
      ) {
        end = lineEnd;
      }
      const write = rule.write?.[''];
      const range = { from: first.from, to: end };
      add(write ? { ...range, outer: range, write } : { ...range, outer: range });
      return false;
    },
  });
  return out.sort((a, b) => a.from - b.from || a.to - b.to);
}
