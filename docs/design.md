# Design guide

How Rasf looks and sounds. Chosen from four mockups (decisions D-025 and D-026). Every screen built from now on follows this guide; a change to it is a changed decision.

![The window, light](images/window-json.png)

![The window, Arabic and dark](images/window-markdown-arabic.png)

The window as built: [the file](images/window-json.png), [Arabic and dark, with the Markdown preview](images/window-markdown-arabic.png). Pictures of the other parts of the window and of the ten themes are taken by `bash apps/desktop/scripts/ci-screenshots.sh tmp/window` after `npm run desktop:build`.

## The idea: Paper

The window is a sheet of paper with a thin strip on top and the row of tabs under it. The file is the only thing that has weight. Everything else is a fine line or a small word.

1. **Content is ink, structure is pencil.** The text a person reads is drawn in the full text colour. Quotes, brackets, tags and punctuation step back in a muted colour. Names (keys, tags, attributes) carry a quiet colour of their own.
2. **Nothing is boxed.** No panels, no cards, no filled buttons in the window frame. Areas are separated by one hairline.
3. **One accent.** A single warm red marks where you are: the active tab, the active direction mode, the caret, the focused field. It is never used for decoration.
4. **The direction switch is always in sight.** It is the control that makes Rasf what it is, so it is written out in words, in the strip, next to the window buttons.

## Layout of the window

From top to bottom:

| Part | Height | Holds |
|---|---|---|
| Strip | 46 px | The app icon in the corner and the tools beside it (Open, Save, Find, Preview for Markdown, Fields for JSON, YAML and XML, Settings, and "…" for the rest); at the other end the direction switch (Left, Auto, Right), the typing-language switch (English, by the caret, Arabic), the digits switch and the window buttons |
| Tabs | 40 px | The open files, and "+" for a new one. Nothing else (decision D-054) |
| Editor | the rest | The file. Line numbers in a gutter. The find bar opens as one more thin row at the top of the editor |
| Status bar | 34 px | Format, encoding, line endings on one side; the direction mode, the keyboard language, line and column on the other |

- **The icon** sits in the leading corner of the strip (left in English, right in Arabic), 30 px, with no app name beside it. The window title shows the file name.
- **Tabs** are plain file names. The active one has the text colour and a 2 px accent line under it. A file with unsaved changes shows an accent dot where its close button would be.
- **The three switches** (the side of the lines, the typing language, the digits) are three groups of one build (decision D-067): a soft block with a sign that says what the group is about, then three choices of one size, the middle one "Auto". The choices keep their places in both interface languages: the word on the left means "from the left". The choice made has the full colour of the text on a lighter ground, and no line under it. In a narrow window a group folds into one button that opens a menu.
- **The strip is the title bar** (decision D-035). On Windows the window has no system frame: the strip can be dragged, and it ends with the three window buttons. On macOS the title bar is hidden and the system's three buttons sit over the strip's left end (decision D-087); Linux keeps its frame. This was asked for after the first hand review: one row, as in VS Code. The tabs are now a second row under it (decision D-054); the strip is still the title bar.
- **Tabs keep their width.** They are never squeezed. When they do not fit, an arrow appears at each end of the row and moves through them; the wheel does too, and the tab of the file in front is always brought into view. An arrow is faint while there is nothing more that way.
- **Tools** are icons only, 21 px, each with a tooltip and a keyboard shortcut. A fine line separates them from the direction switch.
- **Other actions** have two homes (decision D-035). The fifth tool, "…", opens a **small menu**: New file, Save as, Close tab, the encoding and line-ending actions, the switch for hidden direction marks, the shortcut list. Ctrl+Shift+P opens the **command box**: a field and the list of every action with its shortcut; a few letters, in English or Arabic, narrow the list. The entries of the menu that have many choices (encodings, line endings) open the command box on those choices, so the menu never grows a second level.
- **The strip and the status bar are easy on the eyes** (a later change, between options A and B): taller than at first (they were 46 and 28 px), with words about a tenth larger than the rest of the window. (With two rows on top, the strip is 46 px again and the tabs 40 px; the words kept their size.) Words and icons that are not the active one are a step quieter than the text and never faint: at least 5.5 to 1 in every theme.
- **The status bar** is quiet words. The encoding and the line endings are buttons that open their actions in the command box. Three things appear only when they are true: "Unsaved"; a note in the accent colour when the file holds hidden direction characters (a click shows or hides them); and the number of flags (a click lists them above the bar). A small sign shows the language of the keyboard, Arabic or English, once a letter has been typed.
- **Settings** is a window in the middle of the app (decision D-073): the list of its sections on the side, each with a small sign; the options of one section beside it, in even rows; and at the far side a live example, a real editor that follows every choice. Corners are rounded a little (5 to 7 px), never into pills: a few choices are joined buttons in one frame, the chosen one filled with the accent. Themes are five tiles in a row, each a small picture of a window in the family's colours; the chosen one has an accent edge. A colour is one swatch on the line of its kind; pressed, it opens a small palette, where the chosen colour has an accent ring and a dashed square with a plus is "another colour". A setting about direction has an example under it that shows what it does. Help and About Rasf are the last two entries of the list (decision D-074). The list of keyboard shortcuts is still a page in place of the file. **The empty window** shows the icon, one sentence, two buttons and the recent files, aligned to the leading side; each recent file is a row between hairlines, its name at the start and its folder, small and in the code face, at the far end.
- **The Fields view** (decision D-069), for JSON, YAML and XML: every value is a box in its place, as wide as its text, with a hairline edge and the faintest tint; the quotes around it are fainter. The box the caret is in has the accent as its edge and a soft ring. An empty value is an empty box. Nothing else on the line moves.
- **Find** is a row, not a dialog, and a compact one. The field holds three small switches at its end, each a sign that is quiet when off and the accent colour when on: Aa (match case), “w” (whole word), .* (pattern). After the count and the two arrows come two words in rounded edges: **Arabic letters**, which opens a small menu of switches (diacritics, alef forms, hamza forms, teh marbuta and alef maksura, tatweel, attached prefixes), each with the letters it is about, and says how many are on ("Arabic letters · 2"); and **Replace**, which opens a second row with its field and two buttons. A field with no match has a red edge.
- **Errors and warnings** (decision D-041; option C). In the text: a faint tint on the exact characters (red for an error, amber for a warning) and a sign beside the line number (×, !), always. The words, and "Fix" in the accent colour when there is a fix, are written small and muted after the end of the line the caret is on, and nowhere else, so a file with several mistakes stays quiet. The list above the status bar has the shape of the other lists: a small heading with a close button, then one row per thing between hairlines: its sign, its place (muted), its words, and "Fix" as an accent word at the far end.
- **The offer after a paste** (decision D-042) is one row above the status bar: "The pasted text has", then each kind found as a word in a rounded edge with a small tick box (ticked: the accent colour), then the main button "Clean", and a close button at the far end. "Fit to JSON" or "Fit to XML" joins the row when it applies.
- **Compare** (decision D-039) is a page: its title, one line that counts what differs, "Keep mine" (main) and "Reload", then two columns with small headings, line against line. A line only in the user's version has a red tint and a minus sign; a line only on disk has a tint in the colour of keys and a plus sign; the words that differ inside a replaced line are tinted more strongly; an empty place facing a line that is on one side only is hatched. Unchanged stretches are folded into one muted line that counts them.
- **The Markdown preview** (decision D-044). A page beside the source, separated from it by one hairline: a centred column, at most 43 rem wide, in the interface serif with Arabic in the user's Arabic font, one size larger than the source. Headings are semibold, the second level with a hairline under it; code sits on a faint tint, with the language named small in its corner; a quote has a faint line on its starting side; a table has hairlines between rows and none around; a link is the accent colour, underlined. Emphasis gets a faint underline and Arabic is never slanted. A picture that is not shown is a small dashed box with its description, its address and "Show picture". A faint 2 px accent bar in the margin, set apart from the text, marks the block the caret is in (D-089). In a narrow window (760 px or less) the preview goes under the source.
- **Folding** (decision D-047). A small arrow, a corner drawn with two edges, stands between the line number and the text of every line that opens something: pointing down while open, towards the start of the line when collapsed. Always visible, in the muted colour; the accent on hover. A collapsed stretch is a small "…" in a rounded box in the accent colour on a faint tint of it.
- **Invisible characters** (decision D-043). Shown, each is a small tag with its short name in the colour of numbers, or a small sign if the user prefers; one that can mislead is red with a tint. The card that explains one is a small sheet with a hairline edge (red when the character is dangerous) and its actions as accent words, not buttons. The list sits above the status bar: a small heading, the switch, and one row per kind between hairlines.
- **A question** (closing a file with unsaved changes) is a small sheet in the middle of the window, with the answer that loses nothing as the main button. A question about several files (restoring after a crash, closing the window) lists them under its text, one row per file between hairlines: the name at the start, the folder or "never saved" at the far end.
- **A notice** is a row under the strip with an accent edge. A read-only file is said once there, with "Save as…" and "Dismiss"; after that the status bar keeps the word "Read-only" beside the line endings.
- In the Arabic interface the whole window is mirrored, except the editor (the file has its own direction rules) and the direction switch.

## Colours

Themes are data (decision D-045). Five families ship, each light and dark: **Rasf** (the default: the dark ground, the teal and the amber of the app icon), **Paper**, **Khuzama** (lavender), **Sadu** (the red, black and beige of the weaving, with a narrow woven band under the strip) and **Diriyah** (the mud houses of Najd: a frame the colour of the mud wall with the texture of mud plaster and straw, the white stepped crowns of the roofline under the strip, the green of the palms as the accent; decisions D-068 and D-070). "As the system" picks the light or dark version. The values for all ten are in `packages/editor/src/themes.ts`. Rasf is:

| Role | Rasf light | Rasf dark |
|---|---|---|
| Window (strip, status bar) | `#0b2027` | `#07181e` |
| Editor background | `#f8fcfb` | `#0b2027` |
| Text (content, and text values) | `#0b2027` | `#e8f3f1` |
| Secondary text | `#4a6268` | `#9bb5b6` |
| Line numbers, faint marks | `#9db3b3` | `#4f6b70` |
| Hairlines | `#d9e5e3` | `#173640` |
| Accent | `#0f766e` (`#2dd4bf` on the frame) | `#2dd4bf` |
| Punctuation | `#4a6268` | `#9bb5b6` |
| Keys, tag names, headings | `#0f766e` | `#2dd4bf` |
| Numbers, escapes, inline code | `#b45309` | `#ff9e7a` |
| true, false, null | `#6d3fc9` | `#c4b5fd` |
| Attribute names | `#8a6100` | `#f5c76b` |
| Comments | `#5d787b` | `#7f9b9d` |
| Search match / current match | `#fbe3a6` / `#f5c76b` | `#6b5410` / `#a17c12` |

Rules:

- **Every kind of token has its own clear colour** (decision D-045): keys, numbers, the words true and false, tag names, attribute names, comments and punctuation each reach 4.5 to 1 on the editor background. Nothing in the file's text is dim. Line numbers are marks, not text, and are fainter.
- **Text values are in the plain text colour:** most of an Arabic file is text between quotes, and it reads as ordinary text. A user who wants them coloured changes it in Settings.
- **A user's own colours** for the kinds of token belong to one theme: each theme keeps its own.
- The interface itself (tabs, status bar, menus, pages, button labels) always has at least 4.5 to 1. The code adjusts a designed colour by the smallest step that is enough, so the tables here show the designed values.
- "More contrast" (a switch in Settings, and on by itself when the system asks) raises line numbers to 4.5 to 1 and every colour of the file's text to 7 to 1 (decision D-037, [accessibility.md](accessibility.md)).
- Colour never carries meaning alone: an error also has a mark or a message.
- No gradients inside the window. One soft shadow is allowed, under a sheet that lies over the file.
- A theme may have one small ornament under the strip (Sadu's woven band). It never carries meaning.

## Type

| Use | Font | Default size |
|---|---|---|
| Arabic text in the file | IBM Plex Sans Arabic | 16 px |
| Latin text and code in the file | Geist Mono | 15 px |
| Interface, Latin | Source Serif 4 | 14 px |
| Interface, Arabic | Noto Naskh Arabic | 15 px |

- The Arabic font and the Latin font are separate settings, each with its own size, because Arabic letters look smaller than Latin ones at the same size.
- Line height in the editor is 1.85, so Arabic marks above and below the letters never touch the next line.
- **Arabic is never letter-spaced, never set in capitals style, never slanted and never underlined.** Emphasis in Arabic is a colour or a heavier weight.
- Numbers in the interface (line, column, counts) use the digits of the interface language setting; the file's own digits are never changed.

### Fonts shipped with the app

All are under the SIL Open Font License 1.1, which allows bundling. Sizes are the WOFF2 files for two weights (regular and bold), from the `@fontsource` packages, version 5.3.

| Font | For | Size |
|---|---|---|
| IBM Plex Sans Arabic | Arabic (default) | 87 KB |
| Noto Naskh Arabic | Arabic, and the Arabic interface | 106 KB |
| Readex Pro | Arabic | 20 KB |
| Noto Kufi Arabic | Arabic | 88 KB |
| Vazirmatn | Arabic | 43 KB |
| Noto Sans Arabic | Arabic | 99 KB |
| Geist Mono | Latin (default), and key names in the interface | 20 KB |
| IBM Plex Mono | Latin | 30 KB |
| JetBrains Mono | Latin | 43 KB |
| Red Hat Mono | Latin | 20 KB |
| Source Serif 4 | The interface | 42 KB |

About 0.6 MB in all, against an installer of 1.3 to 1.9 MB and a limit of 15 MB. The app loads nothing from the internet: fonts are files inside it. A user can also type the name of any font installed on their system.

## Spacing and shape

- Everything sits on a 4 px grid. Common steps: 4, 8, 12, 16, 24, 44.
- Corner radius is 3 px for the few things that have corners (fields, buttons, theme cards). The window frame follows the system.
- Lines are 1 px in the hairline colour. The accent line under the active tab and mode is 2 px.
- A control is at least 28 px high and 32 px wide, so it can be hit with a mouse and seen when focused.
- The focus ring is a 1 px accent border with a soft 3 px accent halo. It is always visible when moving with the keyboard.

## Icons

- Line icons on a 20 px grid, drawn at 18 px, 1.5 px stroke, round ends and joins, in the secondary text colour; the text colour on hover.
- Only for the five tools, the window buttons, close, new tab, and next and previous in the find row. Nothing else gets an icon.
- The direction switch uses words, not icons. (The other three designs used line-alignment icons; one of them is now the sign of its group, decision D-067.)
- **The app icon** (decision D-049) is two arrows turning into each other, teal `#2DD4BF` and amber `#F5C76B`, on a ground of very dark teal `#0B2027`. It comes as two vector drawings in `assets/icon`: on its ground, and the arrows alone; `npm run icon` makes every other file from them. It keeps its own colours in every theme. In the corner of the strip it is 30 px: the arrows alone where the frame is dark, and on their ground where the frame is light (Paper, Khuzama and Diriyah, light). The taskbar, the installer, the browser tab and the empty window always show it on its ground.

## Wording

- Plain and short. A button says what it does with one verb: Open, Save, Find. No "please", no exclamation marks, no jokes.
- Sentence case in English. Natural modern Arabic, written for Arabic readers, not translated word for word.
- Say what happened and what to do next: "This file is not valid UTF-8. Open it as Windows-1256?" Never a code or a stack trace.
- Never say the app did something to the file unless it did. Display changes are called "on screen only".
- The same thing has the same name everywhere: Left, Auto, Right; Find; Settings. In Arabic too: يسار، تلقائي، يمين؛ بحث؛ الإعدادات. The whole text in both languages is [wording.md](wording.md) (decision D-038).

## What Rasf deliberately does not have

- A menu bar, a side panel, a file tree, an activity bar, a minimap or breadcrumbs.
- More than one toolbar row, palettes that stay open over the file, or toolbars that can be customised.
- Pop-up messages for things that went well. Saving is shown by the dot on the tab going away.
- Wizards, tours, tips of the day, accounts, or anything that needs the internet.
- Animations longer than a blink (150 ms), and none at all when the system asks for reduced motion.
