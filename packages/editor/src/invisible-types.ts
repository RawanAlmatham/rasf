// What the inspector of invisible characters says to an app (decision
// D-043). Plain data: no CodeMirror type may appear here, because
// these are part of the editor's public interface.

import type { InvisibleId, Misleading, MisleadingReason } from '@rasf/core';

/** How a shown invisible character is drawn: its short name, or a small sign. */
export type InvisibleStyle = 'tags' | 'signs';

/** The sign of each character in the "signs" style. Arrows point the way the character pushes. */
export const INVISIBLE_SIGNS: Readonly<Record<InvisibleId, string>> = {
  LRM: '→',
  RLM: '←',
  ALM: '↞',
  LRE: '↦',
  RLE: '↤',
  PDF: '⊣',
  LRO: '⇒',
  RLO: '⇐',
  LRI: '⇢',
  RLI: '⇠',
  FSI: '⇄',
  PDI: '⊢',
  ZWJ: '‿',
  ZWNJ: '¦',
  ZWSP: '·',
  WJ: '⁀',
  NBSP: '°',
  NNBSP: '˚',
  FIGSP: '⎵',
  BOM: '¤',
  SHY: '¬',
};

export interface InvisibleCount {
  readonly id: InvisibleId;
  readonly count: number;
  /**
   * For a joiner: every one of them is doing its ordinary work between
   * letters, so it is part of the spelling and nothing to worry about.
   */
  readonly normal: boolean;
}

export interface InvisibleSummary {
  /** How many invisible characters in all. */
  readonly total: number;
  /** How many of each, in the order of the table: the ones to look at come first. */
  readonly counts: readonly InvisibleCount[];
  /** The ones that can mislead a reader, in the order of the text (at most 1,000). */
  readonly misleading: readonly Misleading[];
}

/** What the character at a position is, if it is an invisible one. */
export interface InvisibleAt {
  readonly id: InvisibleId;
  readonly code: number;
  readonly from: number;
  /** Why it can mislead a reader, if it can. */
  readonly misleading: MisleadingReason | undefined;
  /** For a joiner: it is doing its ordinary work between letters. */
  readonly normal: boolean;
}
