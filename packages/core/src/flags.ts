// Flags: what is wrong with a file, or probably a mistake.
// A format module finds them; the app words them in the interface
// language from the code. Never fixed automatically (decision D-008): a flag
// may carry a fix, which is applied only when the user chooses it, and only
// to that place.
//
// - An error: the file does not follow the format's syntax (from the parser
//   used for direction, decision D-014).
// - A warning: valid or not, probably a mistake, most often a keyboard left
//   in Arabic (an Arabic comma where JSON needs a comma).

export type FlagCode =
  /** Errors: text the parser did not expect here. */
  | 'syntax-error'
  /** Errors: something is missing here (a closing bracket, quote or tag). */
  | 'syntax-missing'
  /** Errors: no comma between two items of a list or of an object. */
  | 'missing-comma'
  /** Errors: a second value where the format holds one (the top of a JSON file). */
  | 'extra-value'
  /** An Arabic comma (،) where the format expects a comma. */
  | 'arabic-comma'
  /** An Arabic semicolon (؛) or question mark (؟) outside text. */
  | 'arabic-punctuation'
  /** Arabic-Indic digits (٠-٩ or ۰-۹), or the Arabic decimal or thousands sign, outside text. */
  | 'arabic-digits'
  /** A typographic quote (“ ” « » ‘ ’) where the format expects a straight quote. */
  | 'typographic-quote'
  /** An invisible character between the tokens of a format that allows none there (JSON). */
  | 'invisible-character'
  /** A tab used for indentation where the format forbids it (YAML). */
  | 'tab-indentation'
  /** The XML declaration names another encoding than the file is written in. */
  | 'xml-encoding-mismatch'
  /** An XML file in a legacy encoding with no encoding in its declaration. */
  | 'xml-encoding-undeclared';

export type FlagSeverity = 'error' | 'warning';

/** One change of a fix: the text between `from` and `to` becomes `insert`. */
export interface FlagEdit {
  readonly from: number;
  readonly to: number;
  readonly insert: string;
}

export interface Flag {
  readonly code: FlagCode;
  readonly severity: FlagSeverity;
  /** Range in the text (UTF-16 offsets). */
  readonly from: number;
  readonly to: number;
  /** The characters found or the name declared, for the message. */
  readonly detail?: string;
  /** A fix the user may choose: these changes, at this place only. */
  readonly fix?: readonly FlagEdit[];
}

/** The most flags a document reports; past this the list says "and more". */
export const FLAG_LIMIT = 1000;

const ARABIC_INDIC_ZERO = 0x0660;
const PERSIAN_ZERO = 0x06f0;

/**
 * Arabic-Indic digits (both sets) as 0-9; the Arabic decimal sign (٫) as a
 * point; the Arabic thousands sign (٬) dropped, as a number in a data format
 * has none.
 */
export function westernDigits(text: string): string {
  let out = '';
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    if (code >= ARABIC_INDIC_ZERO && code <= ARABIC_INDIC_ZERO + 9) {
      out += String(code - ARABIC_INDIC_ZERO);
    } else if (code >= PERSIAN_ZERO && code <= PERSIAN_ZERO + 9) {
      out += String(code - PERSIAN_ZERO);
    } else if (ch === '٫') out += '.';
    else if (ch === '٬') out += '';
    else out += ch;
  }
  return out;
}
