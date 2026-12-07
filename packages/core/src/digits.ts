// The digits that typing gives (decision D-055).
//
// An Arabic keyboard gives Western digits (0 to 9) on some systems and
// Arabic-Indic digits (٠ to ٩) on others, and changing that in the system is
// awkward. The editor can turn a digit into the wanted kind as it is typed.
// It never changes a digit that is already in the file, and never one that
// is pasted.

/** Which digits typing gives: as the keyboard sends them, always Western, always Arabic-Indic. */
export type TypedDigits = 'keyboard' | 'western' | 'arabic';

/** The three choices, in the order they are shown: Western on the left, Arabic-Indic on the right. */
export const TYPED_DIGITS: readonly TypedDigits[] = ['western', 'keyboard', 'arabic'];

const WESTERN_ZERO = 0x30;
const ARABIC_INDIC_ZERO = 0x0660;
const PERSIAN_ZERO = 0x06f0;

/**
 * `text` with its digits in the wanted kind. Only the ten digits change: a
 * decimal separator, a percent sign and every other character stay as typed.
 * Persian digits (۰ to ۹) count as Arabic-Indic ones when Western digits are
 * wanted, and are left alone when Arabic-Indic ones are.
 */
export function typedDigits(text: string, digits: TypedDigits): string {
  if (digits === 'keyboard') return text;
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (digits === 'arabic') {
      out +=
        code >= WESTERN_ZERO && code <= WESTERN_ZERO + 9
          ? String.fromCharCode(code - WESTERN_ZERO + ARABIC_INDIC_ZERO)
          : text.charAt(i);
    } else if (code >= ARABIC_INDIC_ZERO && code <= ARABIC_INDIC_ZERO + 9) {
      out += String.fromCharCode(code - ARABIC_INDIC_ZERO + WESTERN_ZERO);
    } else if (code >= PERSIAN_ZERO && code <= PERSIAN_ZERO + 9) {
      out += String.fromCharCode(code - PERSIAN_ZERO + WESTERN_ZERO);
    } else {
      out += text.charAt(i);
    }
  }
  return out;
}
