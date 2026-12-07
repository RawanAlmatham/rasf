// The characters that cannot be seen, or that look like another one, by name.
// The scenario files are built from these, so no such character is ever typed
// into a source file, where an editor or a tool could lose or change it.

// Direction marks
export const LRM = '‎'; // left-to-right mark
export const RLM = '‏'; // right-to-left mark
export const ALM = '؜'; // Arabic letter mark
// Embeddings and overrides, and what closes them
export const LRE = '‪';
export const RLE = '‫';
export const PDF = '‬';
export const LRO = '‭';
export const RLO = '‮';
// Isolates, and what closes them
export const LRI = '⁦';
export const RLI = '⁧';
export const FSI = '⁨';
export const PDI = '⁩';
// Joiners and other characters without width
export const ZWSP = '​'; // zero-width space
export const ZWNJ = '‌'; // zero-width non-joiner
export const ZWJ = '‍'; // zero-width joiner
export const WJ = '⁠'; // word joiner
export const SHY = '­'; // soft hyphen
export const BOM = '﻿'; // byte-order mark; inside a text, a zero-width no-break space
// Spaces that are not the space
export const NBSP = ' '; // no-break space
export const NNBSP = ' '; // narrow no-break space
// Line breaks that are not LF or CR
export const LS = ' '; // line separator
export const PS = ' '; // paragraph separator

// Arabic marks (harakat), for text that must hold them in a known order
export const FATHATAN = 'ً';
export const DAMMATAN = 'ٌ';
export const KASRATAN = 'ٍ';
export const FATHA = 'َ';
export const DAMMA = 'ُ';
export const KASRA = 'ِ';
export const SHADDA = 'ّ';
export const SUKUN = 'ْ';
export const MADDAH_ABOVE = 'ٓ';
export const HAMZA_ABOVE = 'ٔ';
export const HAMZA_BELOW = 'ٕ';
export const DAGGER_ALEF = 'ٰ';
export const TATWEEL = 'ـ';

// Letters that look alike
export const ARABIC_YEH = 'ي'; // ي
export const FARSI_YEH = 'ی'; // ی  Persian and Urdu; no dots at the end of a word
export const ALEF_MAKSURA = 'ى'; // ى
export const ARABIC_KAF = 'ك'; // ك
export const KEHEH = 'ک'; // ک  Persian and Urdu
export const ARABIC_HEH = 'ه'; // ه
export const TEH_MARBUTA = 'ة'; // ة
export const HEH_GOAL = 'ہ'; // ہ  Urdu

/** Text from code points, for the rare case with no name above. */
export const cp = (...points) => String.fromCodePoint(...points);
