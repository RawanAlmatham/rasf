// The window's icons (docs/design.md): line icons on a 20 px grid, drawn at
// 18 px with a 1.5 px stroke. Only the tools, the window buttons, close and
// new tab get one. Trusted markup, written here and nowhere else.

import iconUrl from '../icon.svg?url';
import symbolUrl from '../symbol.svg?url';

const icon = (paths: string): string =>
  `<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">${paths}</svg>`;

export const ICONS = {
  open: icon(
    '<path d="M2.5 6v8.5A1.5 1.5 0 0 0 4 16h12a1.5 1.5 0 0 0 1.5-1.5V8A1.5 1.5 0 0 0 16 6.5h-6L8.3 4.5H4A1.5 1.5 0 0 0 2.5 6z"/>',
  ),
  save: icon(
    '<path d="M4.5 3.5h8.8l3.2 3.2V15a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 15V4.5a1 1 0 0 1 1-1z"/><path d="M7 3.5v3.7h5.5V3.5M6.5 16.5v-5h7v5"/>',
  ),
  find: icon('<circle cx="9" cy="9" r="5.2"/><path d="M13 13l4 4"/>'),
  settings: icon(
    '<path d="M3 6h7.5M15.5 6H17M3 14h1.5M9.5 14H17"/><circle cx="13" cy="6" r="2.3"/><circle cx="7" cy="14" r="2.3"/>',
  ),
  more: icon(
    '<circle class="dot" cx="4.5" cy="10" r="0.9"/><circle class="dot" cx="10" cy="10" r="0.9"/><circle class="dot" cx="15.5" cy="10" r="0.9"/>',
  ),
  preview: icon(
    '<rect x="2.5" y="4" width="15" height="12" rx="1.5"/><path d="M10 4v12M12.5 8h2.5M12.5 10.5h2.5M12.5 13h1.5"/>',
  ),
  // The signs of the cards of Help.
  file: icon(
    '<path d="M5.5 3h6l3.5 3.5V17h-9.5z"/><path d="M11.5 3v3.5H15M8 10.5l1.6 1.6L12.5 9"/>',
  ),
  eye: icon(
    '<path d="M2.5 10S5.5 5 10 5s7.5 5 7.5 5-3 5-7.5 5-7.5-5-7.5-5z"/><circle cx="10" cy="10" r="2.2"/>',
  ),
  selection: icon(
    '<rect x="3" y="6.5" width="9.5" height="7" rx="1"/><path d="M15 4v12M13.5 4h3M13.5 16h3"/>',
  ),
  caret: icon('<path d="M10 4v12M10 4h4l-1.5 1.8L14 7.5h-4"/>'),
  flag: icon('<path d="M10 3.5 17.5 16h-15z"/><path d="M10 8.5v3.5M10 14v.2"/>'),
  paste: icon(
    '<rect x="4.5" y="4.5" width="11" height="12.5" rx="1.5"/><path d="M7.5 4.5V3h5v1.5M7.5 9h5M7.5 12h3.5"/>',
  ),
  // The sections of the settings window.
  look: icon('<circle cx="10" cy="10" r="6.5"/><path d="M10 3.5v13M10 6.5a3.5 3.5 0 0 1 0 7"/>'),
  text: icon('<path d="M4 5.5h12M10 5.5v10M7.5 15.5h5"/>'),
  editing: icon('<path d="M4 16l1-4 8.5-8.5 3 3L8 15z"/>'),
  language: icon(
    '<circle cx="10" cy="10" r="6.5"/><path d="M3.5 10h13M10 3.5c2.3 2 2.3 11 0 13M10 3.5c-2.3 2-2.3 11 0 13"/>',
  ),
  help: icon(
    '<circle cx="10" cy="10" r="6.5"/><path d="M8 8a2 2 0 1 1 3 1.7c-.7.5-1 .9-1 1.8M10 13.8v.2"/>',
  ),
  about: icon('<circle cx="10" cy="10" r="6.5"/><path d="M10 9v4.5M10 6.5v.2"/>'),
  /** The Fields view: two boxes, one under the other. */
  fields: icon(
    '<rect x="2.5" y="3.5" width="15" height="5" rx="1.4"/><rect x="2.5" y="11.5" width="15" height="5" rx="1.4"/>',
  ),
  plus: icon('<path d="M10 4.5v11M4.5 10h11"/>'),
  // The signs of the strip's three switches: the side lines start
  // from, the keyboard, the digits.
  side: icon('<path d="M3.5 5h13M8.5 10h8M3.5 15h13"/>'),
  digits: icon('<path d="M8 3.5 6.5 16.5M13.5 3.5 12 16.5M3.5 7.5h13.5M3 12.5h13.5"/>'),
  keyboard: icon(
    '<rect x="2.5" y="5.5" width="15" height="9" rx="1.5"/><path d="M5.5 8.5h.01M8.5 8.5h.01M11.5 8.5h.01M14.5 8.5h.01M6 11.5h8"/>',
  ),
  close: icon('<path d="M5 5l10 10M15 5L5 15"/>'),
  /** Towards the start and towards the end of a row; mirrored in a right-to-left window. */
  back: icon('<path d="M12 5l-5 5 5 5"/>'),
  on: icon('<path d="M8 5l5 5-5 5"/>'),
  up: icon('<path d="M5 12.5l5-5 5 5"/>'),
  down: icon('<path d="M5 7.5l5 5 5-5"/>'),
  minimize: icon('<path d="M4 10h12"/>'),
  maximize: icon('<rect x="4.5" y="4.5" width="11" height="11"/>'),
  restore: icon('<rect x="4.5" y="7" width="8.5" height="8.5"/><path d="M7 7V4.5h8.5V13H13"/>'),
};

/**
 * The app icon: two arrows, teal and amber, from
 * two drawings, and `npm run icon` puts them here: the arrows alone, and the
 * arrows on the icon's own dark ground. It is a drawing, not a line
 * icon: it keeps its colours in every theme.
 */
const drawing = (kind: 'symbol' | 'ground', url: string): string =>
  `<img class="appicon appicon-${kind}" src="${url}" alt="" draggable="false" />`;

/** The two colours of the arrows, to tell whether they can be seen on a frame. */
export const ICON_COLOURS = ['#2dd4bf', '#f5c76b'] as const;

/**
 * In the corner of the strip: both drawings, of which the window shows one.
 * The arrows alone where the frame of the theme is dark enough to be their
 * ground; on their own ground where the frame is light and they would be
 * pale.
 */
export const APP_ICON = drawing('symbol', symbolUrl) + drawing('ground', iconUrl);

/** In the empty window, where it stands as the app's sign: always on its ground. */
export const APP_ICON_GROUND = drawing('ground', iconUrl);
