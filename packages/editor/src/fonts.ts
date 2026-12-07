// Fonts are inputs: the app says which font to use for Arabic and
// which for Latin text and code, each with its own size, and may hand over
// the font files it ships. No CodeMirror type here: this file only writes CSS.
//
// How the two fonts share one line: the Arabic font is declared under a
// private name that covers only the Arabic code ranges, and is put first in
// the font list. The browser then takes Arabic letters from it and everything
// else from the Latin font. `size-adjust` on that declaration scales Arabic
// to its own size, because Arabic letters look smaller than Latin ones at the
// same nominal size.

/** One font file, or one system font, for one weight. */
export interface FontSource {
  /** A CSS `src` value: `url(...) format("woff2")` or `local("Name")`. */
  readonly src: string;
  /** CSS font weight: 400, 700, or a range such as "100 900". Default 400. */
  readonly weight?: number | string;
  /** Default normal. */
  readonly style?: 'normal' | 'italic';
}

export interface FontChoice {
  /** The font's family name. Without `sources`, a font installed on the system. */
  readonly family: string;
  /** Size in CSS pixels. */
  readonly size: number;
  /** The font files, when the app ships the font. */
  readonly sources?: readonly FontSource[];
}

export interface EditorFonts {
  /** For Arabic letters, digits and marks. */
  readonly arabic: FontChoice;
  /** For Latin text and code. Its size is the base size of the editor. */
  readonly latin: FontChoice;
}

/** The fonts of the design guide. An app that ships them passes their files as `sources`. */
export const DEFAULT_FONTS: EditorFonts = {
  arabic: { family: 'IBM Plex Sans Arabic', size: 16 },
  latin: { family: 'Geist Mono', size: 15 },
};

const ARABIC_RANGES = 'U+0600-06FF, U+0750-077F, U+0870-08FF, U+FB50-FDFF, U+FE70-FEFF';

// Used when the chosen Arabic font is not there: the first one the system has.
const ARABIC_FALLBACKS = [
  'Segoe UI',
  'SF Arabic',
  'Geeza Pro',
  'Noto Sans Arabic',
  'Noto Naskh Arabic',
  'DejaVu Sans',
];

const LATIN_FALLBACKS =
  '"Cascadia Mono", Consolas, "SF Mono", Menlo, "DejaVu Sans Mono", "Liberation Mono", monospace';

/** A family name made safe to put between quotes in CSS. */
const clean = (family: string): string => family.replace(/["\\;{}<>\n\r]/g, '').trim();

const quoted = (family: string): string => `"${clean(family)}"`;

function faces(alias: string, sources: readonly FontSource[], extra: string): string {
  return sources
    .map(
      (source) =>
        `@font-face { font-family: "${alias}"; src: ${source.src}; font-weight: ${source.weight ?? 400}; font-style: ${source.style ?? 'normal'}; ${extra}}`,
    )
    .join('\n');
}

export interface FontStyle {
  /** The `@font-face` rules. They must go in a style sheet of the document. */
  readonly css: string;
  /** The `font-family` value for the editor's text. */
  readonly family: string;
  /** The base font size, in pixels. */
  readonly size: number;
  /**
   * One entry per declared font file: a CSS font shorthand and a character it
   * covers, for loading the file before it is first needed.
   */
  readonly faces: readonly { readonly font: string; readonly text: string }[];
}

/**
 * The CSS for a pair of fonts. `id` makes the private font names unique, so
 * two editors with different fonts can share a page.
 */
export function fontStyle(fonts: EditorFonts, id: string): FontStyle {
  const arabicAlias = `rasf-arabic-${id}`;
  const latinAlias = `rasf-latin-${id}`;
  const scale = Math.round((fonts.arabic.size / fonts.latin.size) * 1000) / 10;

  const arabicSources: readonly FontSource[] =
    fonts.arabic.sources && fonts.arabic.sources.length > 0
      ? fonts.arabic.sources
      : [
          {
            src: [fonts.arabic.family, ...ARABIC_FALLBACKS]
              .map((name) => `local(${quoted(name)})`)
              .join(', '),
            weight: '100 900',
          },
        ];
  const rules = [
    faces(arabicAlias, arabicSources, `unicode-range: ${ARABIC_RANGES}; size-adjust: ${scale}%; `),
  ];

  let latin = quoted(fonts.latin.family);
  if (fonts.latin.sources && fonts.latin.sources.length > 0) {
    rules.push(faces(latinAlias, fonts.latin.sources, ''));
    latin = `"${latinAlias}", ${latin}`;
  }

  const face = (alias: string, source: FontSource, text: string) => ({
    font: `${source.style ?? 'normal'} ${String(source.weight ?? 400).split(' ')[0]} 16px "${alias}"`,
    text,
  });
  return {
    faces: [
      ...arabicSources.map((source) => face(arabicAlias, source, 'ب')),
      ...(fonts.latin.sources ?? []).map((source) => face(latinAlias, source, 'a')),
    ],
    css: rules.join('\n'),
    family: `"${arabicAlias}", ${latin}, ${LATIN_FALLBACKS}`,
    size: fonts.latin.size,
  };
}
