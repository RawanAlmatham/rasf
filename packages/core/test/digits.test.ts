import { describe, expect, it } from 'vitest';
import { TYPED_DIGITS, typedDigits } from '../src/index.ts';

describe('typedDigits', () => {
  it('leaves the text alone when the keyboard decides', () => {
    expect(typedDigits('5 ٥ ۵', 'keyboard')).toBe('5 ٥ ۵');
  });

  it('turns Western digits into Arabic-Indic ones, and only the digits', () => {
    expect(typedDigits('0123456789', 'arabic')).toBe('٠١٢٣٤٥٦٧٨٩');
    expect(typedDigits('95.5% of 1,250 ۵', 'arabic')).toBe('٩٥.٥% of ١,٢٥٠ ۵');
  });

  it('turns Arabic-Indic and Persian digits into Western ones, and only the digits', () => {
    expect(typedDigits('٠١٢٣٤٥٦٧٨٩ ۰۱۲۳۴۵۶۷۸۹', 'western')).toBe('0123456789 0123456789');
    expect(typedDigits('٩٥٫٥٪', 'western')).toBe('95٫5٪');
  });

  it('lists the choices with Western on the left and Arabic-Indic on the right', () => {
    expect(TYPED_DIGITS).toEqual(['western', 'keyboard', 'arabic']);
  });
});
