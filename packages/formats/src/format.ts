// What a format module is.
//
// A format is a plug-in: a parser plus a table that says, for the parser's
// node names, which parts of a file are content (natural-language text) and
// which are syntax (structure). Everything Rasf does with direction follows
// from that table; adding a format touches no other package (decision D-007).

import type { Parser, Tree } from '@lezer/common';
import type { Flag } from '@rasf/core';

// A node is one of two things:
// - `content`: text a person reads (a JSON string, an XML text node, a
//   Markdown paragraph). Shown as its own island with its own direction.
// - `syntax`: structure (brackets, tags, keys' punctuation). It follows the
//   line it is on.
// What a region and a block are is defined once, in @rasf/core.

export interface ContentRule {
  readonly kind: 'content';
  /**
   * Delimiters that may start the node and are not part of the content (an
   * opening quote, a comment marker). The first one that matches is used.
   */
  readonly open?: readonly string[];
  /**
   * The node is content only if it starts with one of the `open` delimiters.
   * For error nodes, which can hold anything: a string whose closing quote
   * has not been typed yet is still content.
   */
  readonly openRequired?: boolean;
  /** Delimiters that may end the node, likewise. */
  readonly close?: readonly string[];
  /**
   * Escape sequences inside the content, for parsers that do not give them
   * their own node. Must have the `g` flag. Each match is kept left to right
   * as one unit.
   */
  readonly escapes?: RegExp;
  /**
   * For a name (an XML tag or attribute name): it is a region only when it is
   * right to left. A Latin name reads the same either way and needs no island.
   */
  readonly rtlOnly?: boolean;
  /**
   * For an error node that starts with an opening delimiter (a string whose
   * closing quote is not typed yet): the content is the rest of the line,
   * whatever nodes the parser made of it.
   */
  readonly toLineEnd?: boolean;
}

export interface SyntaxRule {
  readonly kind: 'syntax';
  /**
   * True for syntax that sits inside content without interrupting it: an
   * escape sequence, an entity, a URL, inline code. It stays in the flow of
   * the content, as a left-to-right unit. Without this flag, syntax inside a
   * content node is cut out of the content (a quote mark on a continuation
   * line, for example).
   */
  readonly inline?: boolean;
}

/**
 * A node with content of its own that can sit inside a sentence of its
 * parent: an XML element. When it is complete, on one line, and next to text
 * of its parent on that line, it travels in that sentence: its tags become
 * left-to-right units and its text is part of the sentence, so
 * `نص <b>مهم</b> جدا` reads as one sentence. Otherwise it is looked into on
 * its own.
 */
export interface NestedRule {
  readonly kind: 'nested';
  /** Names of its child nodes that are tags (opening, closing, self-closing). */
  readonly tags: readonly string[];
}

/** A node whose inside is another format (YAML front matter in Markdown). */
export interface EmbeddedRule {
  readonly kind: 'embedded';
  readonly format: FormatModule;
}

export type NodeRule = ContentRule | SyntaxRule | NestedRule | EmbeddedRule;

/**
 * A value a person edits, for the Fields view (decision D-069):
 * there it is drawn as a box, and it is the only place where typing happens.
 * Every value is one, whatever it holds. A node is a value when it has a rule
 * here: a content node (see the node table) gives what is between its
 * delimiters, or its text up to the tags around it.
 */
export interface FieldRule {
  /** Not a field inside one of these nodes (a YAML key). */
  readonly notIn?: readonly string[];
  /**
   * For a value that is not content (a JSON number, true, false, null): the
   * whole node is the field.
   */
  readonly whole?: boolean;
  /**
   * What cannot be written as it is inside the value, and what is written in
   * its place, by the delimiter the value opens with ('' for none): a quote
   * typed inside a JSON string is written as its escape.
   */
  readonly write?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /**
   * For a node that holds content between two tags (an XML element), the
   * names of those tags: with nothing between them, the place between them
   * is an empty field.
   */
  readonly emptyBetween?: readonly [string, string];
  /**
   * For a node that holds a key and its value (a JSON property, a YAML
   * pair): when nothing follows its child `child` (the colon), the place
   * after it is an empty field. `lead` is written before the first text
   * typed there when no white space stands before it (YAML needs a space
   * after the colon). With `lineEnd`, only when the rest of the line is blank.
   */
  readonly emptyAfter?: {
    readonly child: string;
    readonly lead?: string;
    readonly lineEnd?: boolean;
  };
}

/** Node name -> rule. A node that is not listed is treated like its parent; the root is syntax. */
export type NodeTable = Readonly<Record<string, NodeRule>>;

export type FormatId = 'json' | 'xml' | 'yaml' | 'markdown' | 'text';

export interface FormatModule {
  readonly id: FormatId;
  /** Name to show the user. */
  readonly name: string;
  /** File name endings, lower case, with the dot. */
  readonly extensions: readonly string[];
  /** The parser. Absent for plain text. */
  readonly parser?: Parser;
  readonly nodes: NodeTable;
  /**
   * How each line gets its base direction:
   * - `ltr`: every line is left to right (data formats: the structure rules).
   * - `block`: every top-level block takes the direction of its first content
   *   that has one (Markdown: a paragraph, a whole list, a whole table).
   * - `line`: every line takes the direction of its own first strong
   *   character (plain text).
   */
  readonly lineDirection: 'ltr' | 'block' | 'line';
  /**
   * For `ltr` formats: what Right mode does with the structure.
   * - `mirrored` (the default): the lines run right to left, so brackets,
   *   keys and indentation are on the right (JSON, YAML).
   * - `moved`: every line reads as in Auto and starts from the right, its
   *   indentation on the right (XML: a tag reads one way only, decision D-062).
   */
  readonly rightMode?: 'mirrored' | 'moved';
  /**
   * For `block` formats: names of blocks whose lines start from the left in
   * Auto and in Left mode, wherever they are (code, front matter). Inside a
   * right-to-left list, a code block still reads left to right. In Right
   * mode they start from the right (decision D-064).
   */
  readonly plainBlocks?: readonly string[];
  /**
   * For `block` formats: the plain blocks whose structure is mirrored in
   * Right mode, as a file of their format is (YAML front matter). The other
   * plain blocks are moved to the right as they are (code).
   */
  readonly mirroredBlocks?: readonly string[];
  /**
   * The values a person edits, by node name, for the Fields view.
   * Absent: the format has no such view (Markdown, plain text).
   */
  readonly fields?: Readonly<Record<string, FieldRule>>;
  /**
   * What can be collapsed on screen, by node name:
   *   'inside'  what is between the node's first and last child: brackets,
   *             or the opening and closing tag of an element
   *   'rest'    everything after the node's first line: what is under a key,
   *             the lines of a list item, a block of code
   *   'section' what follows a heading, up to the next heading of the same
   *             level or a higher one (the node's name ends in its level)
   */
  readonly folds?: Readonly<Record<string, 'inside' | 'rest' | 'section'>>;
  /**
   * Opening and closing characters that are paired while typing in the
   * structure of the file: typing the first adds the second (decision D-033).
   * Each entry is two characters, such as `{}` or `""`. Nothing is ever
   * paired inside content. Absent: no pairing (Markdown, plain text).
   */
  readonly pairs?: readonly string[];
  /**
   * With `pairs`: pairing happens only inside these nodes (XML: inside a
   * tag, where a quote starts an attribute value).
   */
  readonly pairInside?: readonly string[];
  /**
   * Where the format needs Western digits, so that a switch for typing
   * Arabic-Indic digits leaves them alone (decision D-055): everywhere
   * outside content (JSON, where a digit outside a string is a number), or
   * inside tags (XML). Not given: nowhere.
   */
  readonly westernDigits?: 'outside-content' | 'in-tags';
  /**
   * Lets go of anything the parser still holds from the last document it
   * read. Called after a document is closed or replaced, so that a large file
   * does not stay in memory. Only needed by parsers that keep such a
   * reference.
   */
  readonly release?: () => void;
  /**
   * Finds flags: things that are probably mistakes, such as an Arabic comma
   * where the format expects a comma. Reports them only; nothing is ever
   * changed. `tree` is the parse of the whole text (undefined for plain text).
   */
  readonly check?: (tree: Tree | undefined, text: TextLike) => Flag[];
}

/** The text of a document, however it is stored. A string is one. */
export interface TextLike {
  readonly length: number;
  slice(from: number, to: number): string;
  /**
   * Start and end of the line that holds a position, when the text keeps a
   * line index. Without it, line ends are found by reading the text, which
   * is slow on a very long line.
   */
  lineAt?(position: number): { readonly from: number; readonly to: number };
}
