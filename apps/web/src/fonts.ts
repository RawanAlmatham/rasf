// The fonts of the design guide (docs/design.md), shipped inside the app so
// it looks the same on every system and loads nothing from the internet. All
// are under the SIL Open Font License 1.1.
//
// Six Arabic fonts and four Latin fonts for the text of a file, and the two
// interface fonts. A user may also name any font installed on the system;
// such a font has no files here and is taken from the system.

import geist400 from '@fontsource/geist-mono/files/geist-mono-latin-400-normal.woff2?url';
import geist700 from '@fontsource/geist-mono/files/geist-mono-latin-700-normal.woff2?url';
import plexMono400Italic from '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-italic.woff2?url';
import plexMono400 from '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2?url';
import plexMono700 from '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-700-normal.woff2?url';
import plexArabic400 from '@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-400-normal.woff2?url';
import plexArabic700 from '@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-700-normal.woff2?url';
import jetbrains400Italic from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-italic.woff2?url';
import jetbrains400 from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2?url';
import jetbrains700 from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2?url';
import kufi400 from '@fontsource/noto-kufi-arabic/files/noto-kufi-arabic-arabic-400-normal.woff2?url';
import kufi700 from '@fontsource/noto-kufi-arabic/files/noto-kufi-arabic-arabic-700-normal.woff2?url';
import naskh400 from '@fontsource/noto-naskh-arabic/files/noto-naskh-arabic-arabic-400-normal.woff2?url';
import naskh600 from '@fontsource/noto-naskh-arabic/files/noto-naskh-arabic-arabic-600-normal.woff2?url';
import naskh700 from '@fontsource/noto-naskh-arabic/files/noto-naskh-arabic-arabic-700-normal.woff2?url';
import notoSans400 from '@fontsource/noto-sans-arabic/files/noto-sans-arabic-arabic-400-normal.woff2?url';
import notoSans700 from '@fontsource/noto-sans-arabic/files/noto-sans-arabic-arabic-700-normal.woff2?url';
import readex400 from '@fontsource/readex-pro/files/readex-pro-arabic-400-normal.woff2?url';
import readex700 from '@fontsource/readex-pro/files/readex-pro-arabic-700-normal.woff2?url';
import redHat400Italic from '@fontsource/red-hat-mono/files/red-hat-mono-latin-400-italic.woff2?url';
import redHat400 from '@fontsource/red-hat-mono/files/red-hat-mono-latin-400-normal.woff2?url';
import redHat700 from '@fontsource/red-hat-mono/files/red-hat-mono-latin-700-normal.woff2?url';
import serif400 from '@fontsource/source-serif-4/files/source-serif-4-latin-400-normal.woff2?url';
import serif600 from '@fontsource/source-serif-4/files/source-serif-4-latin-600-normal.woff2?url';
import vazir400 from '@fontsource/vazirmatn/files/vazirmatn-arabic-400-normal.woff2?url';
import vazir700 from '@fontsource/vazirmatn/files/vazirmatn-arabic-700-normal.woff2?url';
import type { EditorFonts, FontChoice, FontSource } from '@rasf/editor';

const woff2 = (url: string): string => `url("${url}") format("woff2")`;

const pair = (regular: string, bold: string, italic?: string): FontSource[] => [
  { src: woff2(regular), weight: 400 },
  ...(italic ? [{ src: woff2(italic), weight: 400, style: 'italic' as const }] : []),
  { src: woff2(bold), weight: 700 },
];

export interface BundledFont {
  readonly family: string;
  readonly sources: readonly FontSource[];
}

/** The Arabic fonts offered in Settings, the default first. */
export const ARABIC_FONTS: readonly BundledFont[] = [
  { family: 'IBM Plex Sans Arabic', sources: pair(plexArabic400, plexArabic700) },
  { family: 'Noto Naskh Arabic', sources: pair(naskh400, naskh700) },
  { family: 'Readex Pro', sources: pair(readex400, readex700) },
  { family: 'Noto Kufi Arabic', sources: pair(kufi400, kufi700) },
  { family: 'Vazirmatn', sources: pair(vazir400, vazir700) },
  { family: 'Noto Sans Arabic', sources: pair(notoSans400, notoSans700) },
];

/** The Latin fonts offered in Settings, the default first. */
export const LATIN_FONTS: readonly BundledFont[] = [
  { family: 'Geist Mono', sources: pair(geist400, geist700) },
  { family: 'IBM Plex Mono', sources: pair(plexMono400, plexMono700, plexMono400Italic) },
  { family: 'JetBrains Mono', sources: pair(jetbrains400, jetbrains700, jetbrains400Italic) },
  { family: 'Red Hat Mono', sources: pair(redHat400, redHat700, redHat400Italic) },
];

function choice(fonts: readonly BundledFont[], family: string, size: number): FontChoice {
  const bundled = fonts.find((font) => font.family === family);
  // A name we do not ship: the editor takes that font from the system.
  return bundled ? { family, size, sources: bundled.sources } : { family, size };
}

/** The fonts for the text of a file, from their names and sizes. */
export function editorFonts(fonts: {
  readonly arabicFont: string;
  readonly arabicSize: number;
  readonly latinFont: string;
  readonly latinSize: number;
}): EditorFonts {
  return {
    arabic: choice(ARABIC_FONTS, fonts.arabicFont, fonts.arabicSize),
    latin: choice(LATIN_FONTS, fonts.latinFont, fonts.latinSize),
  };
}

/** The default pair (decision D-026). */
export const bundledFonts: EditorFonts = editorFonts({
  arabicFont: 'IBM Plex Sans Arabic',
  arabicSize: 16,
  latinFont: 'Geist Mono',
  latinSize: 15,
});

/** The name under which a bundled font can be used to show its own name in Settings. */
export const sampleFamily = (family: string): string => `Rasf sample ${family}`;

/**
 * Whether the device has a font of this name (D-092). A page cannot ask the
 * system; it can see that `text` is drawn wider or narrower in that font
 * than in each of two generic fonts it would otherwise fall back to.
 */
export function installedFont(family: string, text: string): boolean {
  const context = document.createElement('canvas').getContext('2d');
  if (!context) return true;
  const name = family.replace(/["\\]/g, '');
  const width = (font: string): number => {
    context.font = `40px ${font}`;
    return context.measureText(text).width;
  };
  return ['monospace', 'serif'].some(
    (generic) => width(`"${name}", ${generic}`) !== width(generic),
  );
}

interface LocalFont {
  readonly family: string;
}

/**
 * The names of the fonts installed on the device, where the system lets the
 * page see them (Chromium asks the user once); otherwise none, and the name
 * is typed.
 */
export async function listLocalFonts(): Promise<string[]> {
  const query = (window as { queryLocalFonts?: () => Promise<LocalFont[]> }).queryLocalFonts;
  if (!query) return [];
  try {
    const fonts = await query();
    return [...new Set(fonts.map((font) => font.family))].sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

const ARABIC_RANGES = 'U+0600-06FF, U+0750-077F, U+0870-08FF, U+FB50-FDFF, U+FE70-FEFF';

const face = (family: string, src: string, weight: number, extra = ''): string =>
  `@font-face { font-family: "${family}"; src: ${src}; font-weight: ${weight}; font-style: normal; font-display: swap; ${extra}}`;

/**
 * The `@font-face` rules of the window itself: the interface fonts (Source
 * Serif 4 for Latin, Noto Naskh Arabic for Arabic, IBM Plex Sans Arabic where
 * the engine draws Naskh badly), the font for key names,
 * and one face per bundled font for the font list in Settings. A browser
 * fetches a font file only when some text on screen needs it.
 */
export const windowFontCss: string = [
  face('Rasf Serif', woff2(serif400), 400),
  face('Rasf Serif', woff2(serif600), 600),
  face('Rasf Naskh', woff2(naskh400), 400, `unicode-range: ${ARABIC_RANGES}; `),
  face('Rasf Naskh', woff2(naskh600), 600, `unicode-range: ${ARABIC_RANGES}; `),
  // In place of the Naskh face where the engine draws it badly (D-088).
  face('Rasf Sans Arabic', woff2(plexArabic400), 400, `unicode-range: ${ARABIC_RANGES}; `),
  face('Rasf Sans Arabic', woff2(plexArabic700), 700, `unicode-range: ${ARABIC_RANGES}; `),
  face('Rasf Mono', woff2(geist400), 400),
  ...[...ARABIC_FONTS, ...LATIN_FONTS].map((font) =>
    face(sampleFamily(font.family), font.sources[0]?.src ?? '', 400),
  ),
].join('\n');

/** A family name made safe to put between quotes in CSS. */
const safeName = (family: string): string => family.replace(/["\\;{}<>\n\r]/g, '').trim();

/**
 * The fonts of the Markdown preview (decision D-044). A page reads better in
 * a text face than in the fixed-width face of the source: Arabic comes from
 * the user's Arabic font, everything else from the interface serif, and code
 * from the user's Latin font.
 *
 * The Arabic font is also declared as its own italic, so emphasis does not
 * slant Arabic letters (a slant the font was never drawn with).
 */
export function previewFonts(fonts: EditorFonts): {
  readonly css: string;
  readonly prose: string;
  readonly code: string;
} {
  const arabic: readonly FontSource[] = fonts.arabic.sources?.length
    ? fonts.arabic.sources
    : [{ src: `local("${safeName(fonts.arabic.family)}")`, weight: '100 900' }];
  const rules: string[] = [];
  for (const source of arabic) {
    for (const style of ['normal', 'italic']) {
      rules.push(
        `@font-face { font-family: "Rasf Preview Arabic"; src: ${source.src}; font-weight: ${String(source.weight ?? 400)}; font-style: ${style}; font-display: swap; unicode-range: ${ARABIC_RANGES}; size-adjust: 104%; }`,
      );
    }
  }
  for (const source of fonts.latin.sources ?? []) {
    rules.push(
      `@font-face { font-family: "Rasf Preview Code"; src: ${source.src}; font-weight: ${String(source.weight ?? 400)}; font-style: ${source.style ?? 'normal'}; font-display: swap; }`,
    );
  }
  const latin = `"${safeName(fonts.latin.family)}"`;
  return {
    css: rules.join('\n'),
    prose: '"Rasf Preview Arabic", "Rasf Serif", Georgia, "Times New Roman", serif',
    code: `"Rasf Preview Arabic", "Rasf Preview Code", ${latin}, Consolas, "SF Mono", Menlo, monospace`,
  };
}
