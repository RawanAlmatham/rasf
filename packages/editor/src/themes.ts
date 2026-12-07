// The colour themes, as data (decisions D-025 and D-045, docs/design.md).
//
// A theme is a plain object: no code, no editor types. The editor turns one
// into styling (theme.ts); an app uses the same object to colour its window
// and to draw a theme picker. Adding a theme is adding an entry here.
//
// Five families, each light and dark:
//   rasf     the default: the colours of the app icon (deep navy, blues, amber)
//   paper    a sheet of paper: warm, quiet
//   khuzama  lavender: the purple of the flower, the green of its stem
//   sadu     Sadu weaving: red, black, white, with orange and green
//   diriyah  the mud houses of Najd: the wall, its white crowns, the palms

export type ThemeScheme = 'light' | 'dark';

export type ThemeFamily = 'rasf' | 'paper' | 'khuzama' | 'sadu' | 'diriyah';

export interface EditorTheme {
  /** Stable name, for settings: family, a dash, scheme. */
  readonly id: string;
  readonly family: ThemeFamily;
  readonly scheme: ThemeScheme;
  /** The window around the editor: the strip, the status bar. */
  readonly window: {
    readonly background: string;
    readonly text: string;
    readonly muted: string;
    readonly line: string;
    readonly hover: string;
    /**
     * The accent on the window's own background: the line under the active
     * tab and mode. The editor's accent, made stronger where the window's
     * background needs it.
     */
    readonly accent: string;
    /**
     * Words and icons of the strip and the status bar that are not the
     * active one: a step quieter than the text, and always easy to read
     * (at least 5.5 to 1). Worked out from the text and the background.
     */
    readonly soft: string;
    /**
     * A narrow ornament under the strip, for a family that has one (the
     * woven band of Sadu, the white crowns of Diriyah): a small picture,
     * repeated along the window.
     * Written as SVG, drawn by the app as a background.
     */
    readonly band?: { readonly svg: string; readonly width: number; readonly height: number };
    /**
     * A texture of the frame, for a family that has one (the mud plaster of
     * Diriyah): a small picture, repeated over the strip, the row of tabs and
     * the status bar. Never over the file. Written as SVG, like the band.
     */
    readonly texture?: { readonly svg: string; readonly width: number; readonly height: number };
  };
  /** The editing surface. */
  readonly editor: {
    readonly background: string;
    /** Content: the text a person reads. */
    readonly text: string;
    /** Secondary text. */
    readonly muted: string;
    /** Line numbers and other faint marks. */
    readonly faint: string;
    readonly line: string;
    /** The one accent: caret, focus, the active tab and mode. */
    readonly accent: string;
    readonly onAccent: string;
    readonly activeLine: string;
    /** Behind a bracket and its partner when the caret is next to one of them. */
    readonly bracketMatch: string;
    readonly selection: string;
    readonly match: string;
    readonly currentMatch: string;
    /** Something added or in order (a line that is only on disk, in Compare). */
    readonly added: string;
  };
  /**
   * Text colours by role. Every kind of token has a colour of its own, clear
   * against the background (decision D-045): none of them steps back.
   */
  readonly syntax: {
    /** Brackets, commas, colons, angle brackets. */
    readonly punctuation: string;
    /** Keys in JSON and YAML. */
    readonly key: string;
    /**
     * Text values: what is between quotes. The text colour in every theme as
     * designed (most of an Arabic file is such text); a
     * user may give it a colour of its own in Settings.
     */
    readonly string: string;
    /** Numbers and escapes. */
    readonly number: string;
    /** true, false, null. */
    readonly literal: string;
    /** Tag names in XML; anchors and tags in YAML. */
    readonly tag: string;
    /** Attribute names in XML. */
    readonly attribute: string;
    /** Headings in Markdown. */
    readonly heading: string;
    /** Links, and emphasis in right-to-left text. */
    readonly link: string;
    /** Inline code. */
    readonly code: string;
    readonly comment: string;
    readonly invalid: string;
  };
}

/** The kinds of token a user may give a colour of their own, in the order Settings shows them. */
export const TOKEN_ROLES = [
  'key',
  'string',
  'number',
  'literal',
  'tag',
  'attribute',
  'comment',
  'punctuation',
] as const;

export type TokenRole = (typeof TOKEN_ROLES)[number];

/** A user's own colours, as `#rrggbb`: only the kinds they changed. */
export type TokenColours = Readonly<Partial<Record<TokenRole, string>>>;

/** Which theme to show: one family, in a fixed scheme or following the system. */
export interface ThemeChoice {
  readonly family: ThemeFamily;
  readonly scheme: ThemeScheme | 'system';
  /**
   * The user's own colours for kinds of token, by theme id ("rasf-light"):
   * each theme keeps its own, so a colour picked on a light background is
   * never used on a dark one (decision D-045).
   */
  readonly colours?: Readonly<Record<string, TokenColours>>;
  /**
   * Line numbers and comments too at a contrast of at least 4.5 to 1 with
   * the background (WCAG AA), and every other colour at 7 to 1 where the
   * theme allows. Default: the theme as designed.
   */
  readonly moreContrast?: boolean;
}

/** A theme as it is written below: the colours a designer chose. */
type DesignedTheme = Omit<EditorTheme, 'window'> & {
  readonly window: Omit<EditorTheme['window'], 'accent' | 'soft'> & {
    /** The accent on the window, when it is not the editor's (a light file in a dark frame). */
    readonly accent?: string;
  };
};

export const DEFAULT_THEME_CHOICE: ThemeChoice = { family: 'rasf', scheme: 'system' };

// --- Rasf: the colours of the app icon ------------------------------------------
//
// The icon is two arrows, teal and amber, on a ground of very dark teal. The
// palette that goes with it: the ground #0B2027, the teal #2DD4BF, the
// amber #F5C76B, and for the interface #F2F8F6, #D9E5E3, #0F766E, #064E4B.
// Light: the frame is the icon's ground, the file nearly white with a breath
// of mint, the accent the deep teal. Dark: the icon's ground itself, with
// its two bright colours.

const rasfLight: DesignedTheme = {
  id: 'rasf-light',
  family: 'rasf',
  scheme: 'light',
  window: {
    background: '#0b2027',
    text: '#e8f3f1',
    muted: '#9bb5b6',
    line: '#173640',
    hover: 'rgba(232, 243, 241, 0.12)',
    accent: '#2dd4bf',
  },
  editor: {
    background: '#f8fcfb',
    text: '#0b2027',
    muted: '#4a6268',
    faint: '#9db3b3',
    line: '#d9e5e3',
    accent: '#0f766e',
    onAccent: '#ffffff',
    activeLine: 'rgba(15, 118, 110, 0.06)',
    bracketMatch: '#c8ebe5',
    selection: 'rgba(45, 212, 191, 0.3)',
    match: '#fbe3a6',
    currentMatch: '#f5c76b',
    added: '#0f766e',
  },
  syntax: {
    punctuation: '#4a6268',
    key: '#0f766e',
    string: '#0b2027',
    number: '#b45309',
    literal: '#6d3fc9',
    tag: '#0f766e',
    attribute: '#8a6100',
    heading: '#0f766e',
    link: '#0e6f92',
    code: '#b45309',
    comment: '#5d787b',
    invalid: '#d1281f',
  },
};

const rasfDark: DesignedTheme = {
  id: 'rasf-dark',
  family: 'rasf',
  scheme: 'dark',
  window: {
    background: '#07181e',
    text: '#e8f3f1',
    muted: '#8fabac',
    line: '#143039',
    hover: 'rgba(232, 243, 241, 0.1)',
  },
  editor: {
    background: '#0b2027',
    text: '#e8f3f1',
    muted: '#9bb5b6',
    faint: '#4f6b70',
    line: '#173640',
    accent: '#2dd4bf',
    onAccent: '#06231f',
    activeLine: 'rgba(45, 212, 191, 0.08)',
    bracketMatch: '#15474a',
    selection: 'rgba(45, 212, 191, 0.26)',
    match: '#6b5410',
    currentMatch: '#a17c12',
    added: '#2dd4bf',
  },
  syntax: {
    punctuation: '#9bb5b6',
    key: '#2dd4bf',
    string: '#e8f3f1',
    number: '#ff9e7a',
    literal: '#c4b5fd',
    tag: '#2dd4bf',
    attribute: '#f5c76b',
    heading: '#2dd4bf',
    link: '#7dd3fc',
    code: '#ff9e7a',
    comment: '#7f9b9d',
    invalid: '#ff8177',
  },
};

// --- Paper: a sheet of paper -------------------------------------------------------

const paperLight: DesignedTheme = {
  id: 'paper-light',
  family: 'paper',
  scheme: 'light',
  window: {
    background: '#f3ede1',
    text: '#231f1a',
    muted: '#7b7163',
    line: '#ded4c1',
    hover: 'rgba(35, 31, 26, 0.07)',
  },
  editor: {
    background: '#fbf8f1',
    text: '#231f1a',
    muted: '#736a5c',
    faint: '#b9ae9c',
    line: '#e4dbca',
    accent: '#bc3f21',
    onAccent: '#fff8f0',
    activeLine: 'rgba(35, 31, 26, 0.045)',
    bracketMatch: '#eadfca',
    selection: 'rgba(188, 63, 33, 0.18)',
    match: '#f4dc97',
    currentMatch: '#f0b95b',
    added: '#2b6166',
  },
  syntax: {
    punctuation: '#6f6657',
    key: '#17686f',
    string: '#231f1a',
    number: '#b0500c',
    literal: '#9b2f6a',
    tag: '#b33a1a',
    attribute: '#17686f',
    heading: '#17686f',
    link: '#b33a1a',
    code: '#b0500c',
    comment: '#787055',
    invalid: '#c62828',
  },
};

const paperDark: DesignedTheme = {
  id: 'paper-dark',
  family: 'paper',
  scheme: 'dark',
  window: {
    background: '#171411',
    text: '#ede4d3',
    muted: '#9a8f81',
    line: '#2d2822',
    hover: 'rgba(237, 228, 211, 0.08)',
  },
  editor: {
    background: '#1d1a16',
    text: '#ede4d3',
    muted: '#a2978a',
    faint: '#5e554a',
    line: '#2f2a24',
    accent: '#ee7f5e',
    onAccent: '#1d1a16',
    activeLine: 'rgba(237, 228, 211, 0.045)',
    bracketMatch: '#3a342c',
    selection: 'rgba(238, 127, 94, 0.26)',
    match: '#5f4b1b',
    currentMatch: '#8a6a1e',
    added: '#86bec0',
  },
  syntax: {
    punctuation: '#a89d8f',
    key: '#86c6c8',
    string: '#ede4d3',
    number: '#e8b866',
    literal: '#e0a0bd',
    tag: '#f09a7c',
    attribute: '#86c6c8',
    heading: '#86c6c8',
    link: '#f09a7c',
    code: '#e8b866',
    comment: '#948a78',
    invalid: '#ff7b72',
  },
};

// --- Khuzama: lavender -----------------------------------------------------------------

const khuzamaLight: DesignedTheme = {
  id: 'khuzama-light',
  family: 'khuzama',
  scheme: 'light',
  window: {
    background: '#ede4f8',
    text: '#261d3d',
    muted: '#6b5f88',
    line: '#d8cbec',
    hover: 'rgba(38, 29, 61, 0.08)',
  },
  editor: {
    background: '#fcfaff',
    text: '#261d3d',
    muted: '#6a5f85',
    faint: '#b3a8ca',
    line: '#e5dbf3',
    accent: '#7243b8',
    onAccent: '#ffffff',
    activeLine: 'rgba(114, 67, 184, 0.055)',
    bracketMatch: '#e2d2fa',
    selection: 'rgba(114, 67, 184, 0.2)',
    match: '#f6e08f',
    currentMatch: '#f0bd4f',
    added: '#2c7548',
  },
  syntax: {
    punctuation: '#6a5f85',
    key: '#6f35c9',
    string: '#261d3d',
    number: '#c02a78',
    literal: '#b0500c',
    tag: '#6f35c9',
    attribute: '#1b6fb0',
    heading: '#6f35c9',
    link: '#1b6fb0',
    code: '#c02a78',
    comment: '#786e91',
    invalid: '#c8281f',
  },
};

const khuzamaDark: DesignedTheme = {
  id: 'khuzama-dark',
  family: 'khuzama',
  scheme: 'dark',
  window: {
    background: '#140e20',
    text: '#ece6f8',
    muted: '#9d91ba',
    line: '#2a2140',
    hover: 'rgba(236, 230, 248, 0.09)',
  },
  editor: {
    background: '#1b1529',
    text: '#ece6f8',
    muted: '#aba0c6',
    faint: '#63597e',
    line: '#2f2646',
    accent: '#b99cf4',
    onAccent: '#1a0f33',
    activeLine: 'rgba(185, 156, 244, 0.075)',
    bracketMatch: '#3c2f5e',
    selection: 'rgba(185, 156, 244, 0.28)',
    match: '#5c4b17',
    currentMatch: '#8c6e1c',
    added: '#8fd9a6',
  },
  syntax: {
    punctuation: '#aba0c6',
    key: '#c6abff',
    string: '#ece6f8',
    number: '#f5a3c5',
    literal: '#ffc07a',
    tag: '#c6abff',
    attribute: '#88c8f2',
    heading: '#c6abff',
    link: '#88c8f2',
    code: '#f5a3c5',
    comment: '#8f84ab',
    invalid: '#ff8177',
  },
};

// --- Sadu: the weaving -------------------------------------------------------------------
//
// Al Sadu is woven in red, black, white and the beige and brown of undyed
// wool, in narrow bands of geometric shapes. The frame is the black of the
// tent cloth, the file the beige of wool, the accent the red; a narrow woven
// band runs under the strip.

const SADU_BAND = {
  width: 24,
  height: 7,
  svg:
    '<rect width="24" height="7" fill="#a61c17"/>' +
    '<path d="M0 7L6 0L12 7z" fill="#17110e"/>' +
    '<path d="M12 7L18 0L24 7z" fill="#f1e4cd"/>' +
    '<path d="M4.4 7L6 5.1L7.6 7zM16.4 7L18 5.1L19.6 7z" fill="#a61c17"/>',
};

const saduLight: DesignedTheme = {
  id: 'sadu-light',
  family: 'sadu',
  scheme: 'light',
  window: {
    background: '#17110e',
    text: '#f1e4cd',
    muted: '#b9a88e',
    line: '#2e2420',
    hover: 'rgba(241, 228, 205, 0.12)',
    band: SADU_BAND,
  },
  editor: {
    background: '#f3e8d5',
    text: '#17110e',
    muted: '#5f5244',
    faint: '#a8977d',
    line: '#dccdb2',
    accent: '#a61c17',
    onAccent: '#fbf1df',
    activeLine: 'rgba(166, 28, 23, 0.06)',
    bracketMatch: '#e6d2b0',
    selection: 'rgba(166, 28, 23, 0.18)',
    match: '#f0cf7e',
    currentMatch: '#e5a53a',
    added: '#3c5a2c',
  },
  syntax: {
    punctuation: '#5f5244',
    key: '#a61c17',
    string: '#17110e',
    number: '#9a4a0c',
    literal: '#3c5a2c',
    tag: '#a61c17',
    attribute: '#7a4a1c',
    heading: '#a61c17',
    link: '#7a4a1c',
    code: '#9a4a0c',
    comment: '#716351',
    invalid: '#c8102e',
  },
};

const saduDark: DesignedTheme = {
  id: 'sadu-dark',
  family: 'sadu',
  scheme: 'dark',
  window: {
    background: '#0c0908',
    text: '#efe2cb',
    muted: '#a39480',
    line: '#261d19',
    hover: 'rgba(239, 226, 203, 0.1)',
    band: SADU_BAND,
  },
  editor: {
    background: '#161110',
    text: '#efe2cb',
    muted: '#b3a48e',
    faint: '#65574a',
    line: '#2c221d',
    accent: '#e5493a',
    onAccent: '#1a0b08',
    activeLine: 'rgba(229, 73, 58, 0.08)',
    bracketMatch: '#3b2a23',
    selection: 'rgba(229, 73, 58, 0.28)',
    match: '#5e4812',
    currentMatch: '#8f6a14',
    added: '#a9c98f',
  },
  syntax: {
    punctuation: '#b3a48e',
    key: '#ff7f6b',
    string: '#efe2cb',
    number: '#ffad5c',
    literal: '#a9c98f',
    tag: '#ff7f6b',
    attribute: '#dcb98c',
    heading: '#ff7f6b',
    link: '#dcb98c',
    code: '#ffad5c',
    comment: '#978877',
    invalid: '#ff6b81',
  },
};

// --- Diriyah: the mud houses of Najd ------------------------------------------------------
//
// From two pictures: the old houses of Najd, built of mud
// brick, and a mud citadel in full sun. Walls the colour of the earth they
// were made from, crowned along the roofline with stepped merlons painted
// white with gypsum; small triangular openings; painted doors; palms behind.
// The frame is the mud wall, plastered with mud and chopped straw, and under
// the strip runs the row of white crowns, as on the edge of a roof. The file
// is the white of the gypsum. The accent is the green of the palms; keys
// take the colour of baked clay, and the blue of the painted doors is the
// second colour. By night: the same wall in the dark, the crowns pale, the
// accent the light of a lamp. It took the place of Desert (decision D-068);
// the deeper wall, the larger crowns and the plaster are decision D-070.

/** The stepped crowns of a Najdi roofline, side by side, in `white`. The wall shows between them. */
const crowns = (white: string): NonNullable<EditorTheme['window']['band']> => ({
  width: 36,
  height: 18,
  svg: `<path d="M2 18v-4h4v-4h4V6h4V2h8v4h4v4h4v4h4v4z" fill="${white}"/>`,
});

/**
 * Mud plaster with chopped straw, as a wall looks from near: short strokes
 * every way, most of them `pale`, and a few grains in `deep`. One tile, the
 * same every time: the places come from a small generator with a fixed
 * start, so the texture is data like the rest of a theme. `strength` scales
 * how much it shows.
 */
function strawPlaster(
  pale: string,
  deep: string,
  strength: number,
): NonNullable<EditorTheme['window']['texture']> {
  const size = 160;
  let seed = 20261206;
  const next = (): number => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const at = (): string => (next() * size).toFixed(1);
  const shapes: string[] = [];
  for (let i = 0; i < 150; i++) {
    const x = at();
    const y = at();
    const angle = next() * Math.PI;
    const length = 4 + next() * 9;
    const dx = (Math.cos(angle) * length).toFixed(1);
    const dy = (Math.sin(angle) * length).toFixed(1);
    const colour = next() < 0.75 ? pale : deep;
    const width = (0.7 + next() * 0.6).toFixed(2);
    const opacity = ((0.16 + next() * 0.2) * strength).toFixed(2);
    shapes.push(
      `<path d="M${x} ${y}l${dx} ${dy}" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" opacity="${opacity}"/>`,
    );
  }
  for (let i = 0; i < 120; i++) {
    shapes.push(
      `<circle cx="${at()}" cy="${at()}" r="0.7" fill="${deep}" opacity="${(0.16 * strength).toFixed(2)}"/>`,
    );
  }
  return { width: size, height: size, svg: shapes.join('') };
}

const diriyahLight: DesignedTheme = {
  id: 'diriyah-light',
  family: 'diriyah',
  scheme: 'light',
  window: {
    background: '#b5804a',
    text: '#1a0e06',
    muted: '#4a3323',
    line: '#a06c38',
    hover: 'rgba(26, 14, 6, 0.12)',
    band: crowns('#faf4e8'),
    texture: strawPlaster('#f3d9b0', '#5a3515', 1),
  },
  editor: {
    background: '#faf4e8',
    text: '#2c1d12',
    muted: '#6f5a45',
    faint: '#b3a088',
    line: '#e7dac4',
    accent: '#2f6a3f',
    onAccent: '#fffaf0',
    activeLine: 'rgba(120, 84, 40, 0.07)',
    bracketMatch: '#ead9bb',
    selection: 'rgba(176, 128, 66, 0.26)',
    match: '#f6d98e',
    currentMatch: '#e9b24a',
    added: '#3d6b2e',
  },
  syntax: {
    punctuation: '#6f5a45',
    key: '#9a4a22',
    string: '#2c1d12',
    number: '#1f6a7a',
    literal: '#3d6b2e',
    tag: '#9a4a22',
    attribute: '#8a5a12',
    heading: '#9a4a22',
    link: '#1f6a7a',
    code: '#8a5a12',
    comment: '#7b6753',
    invalid: '#c8102e',
  },
};

const diriyahDark: DesignedTheme = {
  id: 'diriyah-dark',
  family: 'diriyah',
  scheme: 'dark',
  window: {
    background: '#2b1d12',
    text: '#f1e3ca',
    muted: '#b7a184',
    line: '#3d2b1c',
    hover: 'rgba(241, 227, 202, 0.1)',
    band: crowns('#e9dcc3'),
    texture: strawPlaster('#e9dcc3', '#0f0905', 0.5),
  },
  editor: {
    background: '#1c140e',
    text: '#f1e3ca',
    muted: '#b7a184',
    faint: '#6f5c47',
    line: '#33251a',
    accent: '#e0b062',
    onAccent: '#23160c',
    activeLine: 'rgba(224, 176, 98, 0.08)',
    bracketMatch: '#46331f',
    selection: 'rgba(224, 176, 98, 0.26)',
    match: '#5f4712',
    currentMatch: '#8e6a18',
    added: '#a9c37a',
  },
  syntax: {
    punctuation: '#b7a184',
    key: '#e3a276',
    string: '#f1e3ca',
    number: '#7fc4cf',
    literal: '#a9c37a',
    tag: '#e3a276',
    attribute: '#d9b45f',
    heading: '#e3a276',
    link: '#7fc4cf',
    code: '#d9b45f',
    comment: '#9a876f',
    invalid: '#ff7b72',
  },
};

// --- Contrast ------------------------------------------------------------------
//
// Three promises, all checked by tests (test/look.test.ts):
//
// 1. In every theme the interface can be read: the window's own text, the
//    text on an accent button and the accent line on the window all have
//    enough contrast.
// 2. Every colour of the file's text has at least 4.5 to 1 with its
//    background (WCAG AA): no kind of token is dim (decision D-045). Line
//    numbers are marks, not text, and may be fainter.
// 3. With "more contrast" line numbers reach 4.5 to 1 too, and every colour
//    of the file's text reaches 7 to 1 (WCAG AAA).
//
// Where a designed colour falls a little short it is adjusted here, by the
// smallest step that is enough.

const TEXT = 4.5;
const SOFT = 5.5;
const STRONG = 7;
const SHAPE = 3;

const rgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((value) => {
    const v = value / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The contrast ratio of two `#rrggbb` colours, from 1 to 21 (WCAG 2). */
export function contrastRatio(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

function mix(from: string, to: string, amount: number): string {
  const a = rgb(from);
  const b = rgb(to);
  return `#${a
    .map((value, i) =>
      Math.round(value + ((b[i] ?? value) - value) * amount)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/** `colour`, moved towards `towards` just far enough to reach `target` against `background`. */
function strengthen(colour: string, background: string, towards: string, target: number): string {
  for (let step = 0; step <= 40; step++) {
    const mixed = mix(colour, towards, step / 40);
    if (contrastRatio(mixed, background) >= target) return mixed;
  }
  return towards;
}

/** A colour for text on `background`: the designed one if it can be read, else the better of two. */
function readableOn(background: string, designed: string, dark: string, light: string): string {
  if (contrastRatio(designed, background) >= TEXT) return designed;
  const [best] = [dark, light, '#000000', '#ffffff'].sort(
    (a, b) => contrastRatio(b, background) - contrastRatio(a, background),
  ) as [string];
  return [dark, light].find((c) => contrastRatio(c, background) >= TEXT) ?? best;
}

type Syntax = EditorTheme['syntax'];

/** Every colour of the file's text, brought to `target` against the editor's background. */
function readable(syntax: Syntax, editor: DesignedTheme['editor'], target: number): Syntax {
  const out: Record<string, string> = {};
  for (const [role, colour] of Object.entries(syntax)) {
    out[role] = strengthen(colour, editor.background, editor.text, target);
  }
  return out as unknown as Syntax;
}

/** Promises 1 and 2: the interface and the file can be read in the theme as designed. */
function finish(theme: DesignedTheme): EditorTheme {
  const { window, editor } = theme;
  const [dark, light] =
    luminance(editor.text) < luminance(editor.background)
      ? [editor.text, editor.background]
      : [editor.background, editor.text];
  return {
    ...theme,
    window: {
      ...window,
      muted: strengthen(window.muted, window.background, window.text, TEXT),
      accent: strengthen(window.accent ?? editor.accent, window.background, window.text, SHAPE),
      soft: strengthen(
        mix(window.text, window.background, 0.22),
        window.background,
        window.text,
        SOFT,
      ),
    },
    editor: {
      ...editor,
      muted: strengthen(editor.muted, editor.background, editor.text, TEXT),
      onAccent: readableOn(editor.accent, editor.onAccent, dark, light),
    },
    syntax: readable(theme.syntax, editor, TEXT),
  };
}

/** Promise 3: the same theme with line numbers readable and the text stronger still. */
function withMoreContrast(theme: EditorTheme): EditorTheme {
  const { window, editor } = theme;
  const accent = strengthen(editor.accent, editor.background, editor.text, TEXT);
  const [dark, light] =
    luminance(editor.text) < luminance(editor.background)
      ? [editor.text, editor.background]
      : [editor.background, editor.text];
  return {
    ...theme,
    id: `${theme.id}-contrast`,
    window: {
      ...window,
      accent: strengthen(accent, window.background, window.text, TEXT),
    },
    editor: {
      ...editor,
      faint: strengthen(editor.faint, editor.background, editor.text, TEXT),
      accent,
      onAccent: readableOn(accent, editor.onAccent, dark, light),
    },
    syntax: readable(theme.syntax, editor, STRONG),
  };
}

/** Every theme, in the order of the theme picker: light ones first. */
export const themes: readonly EditorTheme[] = [
  rasfLight,
  paperLight,
  khuzamaLight,
  saduLight,
  diriyahLight,
  rasfDark,
  paperDark,
  khuzamaDark,
  saduDark,
  diriyahDark,
].map(finish);

const contrastThemes: readonly EditorTheme[] = themes.map(withMoreContrast);

/** The families, in the order of the theme picker. Rasf is the default. */
export const themeFamilies: readonly ThemeFamily[] = [
  'rasf',
  'paper',
  'khuzama',
  'sadu',
  'diriyah',
];

/** The theme for a choice, given the system's scheme. */
export function resolveTheme(choice: ThemeChoice, system: ThemeScheme): EditorTheme {
  const scheme = choice.scheme === 'system' ? system : choice.scheme;
  const list = choice.moreContrast ? contrastThemes : themes;
  const found =
    list.find((t) => t.family === choice.family && t.scheme === scheme) ??
    list.find((t) => t.family === DEFAULT_THEME_CHOICE.family && t.scheme === scheme) ??
    list[0];
  if (!found) throw new Error('There are no themes');
  return found;
}

const HEX = /^#[0-9a-f]{6}$/;

/**
 * The user's own colours to draw with for a choice, on the theme it resolves
 * to. Anything that is not a plain `#rrggbb` colour is left out. With "more
 * contrast" a colour that would be hard to read is strengthened, as the
 * theme's own colours are.
 */
export function tokenColours(choice: ThemeChoice, system: ThemeScheme): TokenColours {
  const theme = resolveTheme(choice, system);
  const own = choice.colours?.[`${theme.family}-${theme.scheme}`];
  if (!own) return {};
  const out: Partial<Record<TokenRole, string>> = {};
  for (const role of TOKEN_ROLES) {
    const colour = own[role]?.toLowerCase();
    if (!colour || !HEX.test(colour)) continue;
    out[role] = choice.moreContrast
      ? strengthen(colour, theme.editor.background, theme.editor.text, STRONG)
      : colour;
  }
  return out;
}
