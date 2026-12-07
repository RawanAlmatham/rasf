# The caret, selection and deletion

This is the reference for how the caret behaves in mixed-direction text, and for the regression tests. It replaces the arrow-key, Home and End and boundary parts of the M0 record ([m0/caret-behaviour.md](m0/caret-behaviour.md)); the deletion and typing tables there still hold as written.

The rules are decisions D-017 (moving, selecting, deleting), D-033 (brackets) and D-034 (where the caret stands, the flag, Home and End, the direction keys). The code is `packages/editor/src/caret.ts`. The tests are in `e2e/`; the ids here match the test names.

Tested on Windows and Chromium only for now (decision D-028).

## Words used here

- **Offset:** a position in the text, counted in characters from the start. Offset 0 is before the first character.
- **Caret:** the blinking line where typing goes.
- **Content:** the text a person reads: a JSON or YAML value, the text of an XML element, a Markdown paragraph.
- **Edge:** a place where content in one direction meets structure in the other, such as the quotes around an Arabic JSON value. One place on screen there belongs to two offsets.

## The rules

| Key | Rule |
|---|---|
| Left, Right | Move the caret one character **on screen** in the arrow's direction. Never backwards, never stuck, one stop per offset. |
| Ctrl + Left, Ctrl + Right | Same, word by word. Arabic words are words. |
| Up, Down, Page Up, Page Down | Keep the caret's place on screen. |
| Home, End | Home goes to the **edge of the line on the side its lines start from**, End to the other edge (D-058, D-063). On an Arabic line in Auto, Home is on the right; in Left mode it is on the left for every line. |
| Shift + any of these | Same movement; the other end of the selection stays where it was. |
| Click | The caret goes to the character edge nearest the pointer. |
| Double-click | Selects exactly one word, Arabic or English. |
| Backspace | Removes what comes **before the caret in the text**, whichever side that is on screen. One diacritic at a time. |
| Delete | Removes what comes **after the caret in the text**. A letter goes together with its diacritics. |
| Typing | Characters are stored in the order typed. The caret is drawn where the next character will appear. |
| Selection | Always one continuous stretch of the text, even when it shows as separate pieces on screen. |
| Ctrl + Right Shift, Ctrl + Left Shift | Switch the direction mode to Right or Left, as in Windows. |

## Where the caret stands at an edge (D-034)

Take `["عرب"]`. Just left of the Arabic word, next to the opening quote on screen, two offsets meet: offset 2 (after the opening quote, the *start* of the value) and offset 5 (after the last letter, the *end* of the value). In M0 the caret arriving from the left took offset 2, so a letter typed there appeared at the far, right end of the word.

Now the caret is always **inside the content**, at the offset whose typing lands where the caret is drawn:

- Arriving from the left, the caret takes offset 5. A typed letter appears right there, at the left end of the word, and Backspace removes the letter next to the caret.
- Arriving from the right, it takes offset 2, and a typed letter appears at the right end.
- The arrows still stop at the same places on screen, once each. Only the offset behind two of the stops changed.
- A click, a word movement and Up or Down follow the same rule.
- A position set by the program (search, go to line, undo) keeps its offset; only the side it is drawn on is chosen.
- A selection is untouched: Shift + arrow moves as before.

Content with both directions inside, such as `"نظام Project"`, has the same rule at its two ends, and every offset inside is still reached exactly once.

Where two pieces of content touch with nothing between them, neither side is "inside" both, and the caret is left as CodeMirror puts it.

## The flag

The caret carries a small flag at its top that points the way of the language the next letter will be typed in: left for Arabic, right for English (decision D-060, `packages/editor/src/typing.ts`):

- the typing-language switch, when it is on Arabic or on English;
- with the switch on "by the place of the caret": the language of the word the caret touches (the letter before it, else the letter after it);
- where the caret touches no word: the language of the keyboard as last seen, in a pressed key or as the desktop program reports it.

Only when none of these is known (no word at the caret and no key pressed since the window opened; a web page cannot read the keyboard language until a key is pressed) the flag follows the **text at the caret**, as it did before D-060:

1. the letter or digit the caret is attached to;
2. if that is a space, a quote or nothing, the piece of content around the caret;
3. otherwise the line, which in Left and Right mode is the mode.

Arabic-Indic digits count as numbers and point right.

An indicator of the keyboard language itself is an idea for the status bar.

## Home and End

- Home goes to the edge of the line on the side its lines start from, End to the other edge (decision D-063): the left edge in Left mode, the right edge in Right mode, the line's own side in Auto. In the text these are the two ends of the line; on a line that was not moved Home is offset 0 and End the last offset. On a line moved to the other side (an Arabic line in Left mode) Home is the last offset, which is the one drawn at that edge.
- The place is the line's, not that of its first or last character: it is drawn at the very edge even when the line starts or ends with a word of the other direction (decision D-058).
- On a YAML line that starts with an Arabic key, Home then `#` comments the line out.
- In a wrapped line they stop at the edge of the row first. Pressed again there, Home goes on to the first row of the line and End to its last row.
- Shift + Home and Shift + End select to the same places.

## The Windows direction keys

Ctrl + Right Shift switches to Right mode and Ctrl + Left Shift to Left mode, when the two keys are pressed and released with no other key between (so Ctrl + Shift + Z and the like do nothing to the mode). There is no key for Auto: that is in the direction switch.

Chromium also changes the `dir` attribute of the text on these keys, and from its context menu. That attribute belongs to the direction mode, so the editor puts it back at once.

## Deletion policy

Decided as proposed in the issue:

- **Backspace removes one code point,** so a single diacritic can be removed and the letter stays. An emoji goes whole.
- **Delete removes a whole character cluster:** a letter with its diacritics.
- Both follow the order of the text, never the screen. Only the intended bracket or quote is removed, except that Backspace right after a pair the editor added removes the pair (D-033).

The table of cases DEL-01 to DEL-17 is in the [M0 record](m0/caret-behaviour.md#backspace-and-delete).

## Keyboard language and input methods

- Switching the keyboard language does not move the caret or change the direction mode.
- Text composed with an input method goes in at the caret, and the caret stays where it was drawn.

Both are tested in Chromium by driving the browser's input-method interface. A real Windows input method and the Windows language keys are part of the hand review of the window.

## Arrow keys: reference cases

`forward` is the list of offsets when holding the arrow that moves forward along the line (Right on a left-to-right line, Left on a right-to-left line), from one end of the line to the other. `backward` is the way back.

| Id | Text | Forward | Backward |
|---|---|---|---|
| CB-01 | `abc عرب def` (plain text) | 0 1 2 3 4 6 5 7 8 9 10 11 | 11 10 9 8 7 5 6 7 3 2 1 0 |
| CB-02 | `مرحبا abc` (plain text, right-to-left line) | 0 1 2 3 4 5 6 8 7 9 | 9 7 8 9 5 4 3 2 1 0 |
| CB-03 | `["عرب"]` | 0 1 **5 4 3 2** 6 7 | 7 6 2 3 4 5 1 0 |
| CB-04 | `["عرب abc عرب"]` | 0 1 13 12 11 10 9 7 8 6 5 4 3 2 14 15 | 15 14 2 3 4 5 6 8 7 6 10 11 12 13 1 0 |
| CB-05 | `["abc عرب abc"]` | 0 … 6 8 7 9 … 15 | 15 … 9 7 8 9 5 … 0 |
| CB-06 | `{"مفتاح": "قيمة"}` | 0 1 7 6 5 4 3 2 8 9 10 15 14 13 12 11 16 17 | 17 16 11 12 13 14 15 10 9 8 2 3 4 5 6 7 1 0 |
| CB-07 | `["abc", "عرب", "def"]` | 0 … 8 12 11 10 9 13 … 21 | 21 … 13 9 10 11 12 8 … 0 |
| CB-08 | `["قال \"نعم\""]` (escapes) | 0 1 11 12 13 10 9 8 7 6 5 4 3 2 14 15 | 15 14 2 3 4 5 6 7 6 9 10 13 12 11 1 0 |
| CB-09 | `["عدد 123 و ١٢٣"]` (digits) | 0 1 12 13 14 15 11 10 9 7 8 6 5 4 3 2 16 17 | 17 16 2 3 4 5 6 8 7 6 10 11 15 14 13 12 1 0 |
| CB-10 | `["مُحَمَّد"]` (diacritics) | 0 1 10 9 6 4 2 11 12 | 12 11 2 4 6 9 10 1 0 |
| CB-11 | `<a t="عرب">نص &amp; نص</a>` | see `e2e/caret-cases.ts` | |
| CB-12 | `مفتاح: قيمة # تعليق` (YAML) | 5 4 3 2 1 0 6 11 10 9 8 7 12 13 19 18 17 16 15 14 | the same list reversed |
| CB-13 | `- بند [رابط](https://x.y) نهاية` (Markdown, right-to-left line) | 0 … 13 23 22 … 14 24 … 31 | see `e2e/caret-cases.ts` |
| CB-14 | `<p>نص <b>مهم</b> جدا</p>` (an element inside a sentence, D-062) | 0 1 2 20 19 18 17 16 7 8 12 11 10 9 13 14 15 6 5 4 3 21 22 23 24 | see `e2e/caret-cases.ts` |
| CB-15 | `["اضغط <b>حفظ</b> ثم"]` | see `e2e/caret-cases.ts` | |
| CB-16 | `اضغط <b>حفظ</b> ثم` (plain text, right-to-left line) | see `e2e/caret-cases.ts` | |
| CB-17 | `["<b>السلام عليكم</b>"]` (the value is one element) | see `e2e/caret-cases.ts` | |
| CB-18 | `<p>نص <b>مهم <i>جدا</i> هنا</b> ثم</p>` (an element inside an element) | see `e2e/caret-cases.ts` | |

How to read CB-03: the caret goes `[`, `"`, then stands left of the Arabic word at offset 5 (the end of the value), crosses its three letters from left to right on screen (offsets 4, 3), stands right of it at offset 2 (the start of the value), then `"`, `]`. In CB-10 a letter and its diacritics are one stop.

In CB-01, CB-02 and CB-05 the word of the other direction sits in the middle of the text, not at an edge of content, so CodeMirror's own steps are kept. There the way back lists some offsets twice and skips others, while the caret stops at the same places on screen.

**Beyond the cases:** the tests move the caret across every line of eight fixture files and of the 100 mixed lines, in Auto, Left and Right mode, and check that every offset is reached, that there is one stop per offset, that the caret never moves against the arrow, and that the way back stops at the same places.

## Word movement

| Id | Text | Ctrl+Right from the start stops at |
|---|---|---|
| CB-01 | `abc عرب def` | 3, 7, 11 |
| CB-03 | `["عرب"]` | 5, 2, 7 |
| CB-05 | `["abc عرب abc"]` | 2, 5, 9, 13, 15 |

## Selection

| Id | What | Expected |
|---|---|---|
| SEL-01 | `abc عرب def`, caret at 2, Shift+Right six times | Anchor stays 2; head goes 3, 4, 6, 5, 7, 8 |
| SEL-02 | `["عرب abc عرب"]`, caret at the left edge of the value, Shift+Right five times | The caret stands at offset 13 (the end of the value); the anchor stays there and the head goes 12, 11, 10, 9, 7: exactly the letters the caret passes |
| SEL-03 | Double-click a word in `["عرب abc"]` | Arabic word: 2 to 5. English word: 6 to 9 |
| SEL-04 | Drag from inside `abc` to inside `عرب` | Anchor and head are the two offsets under the pointer |
| SEL-05 | Shift+End, Shift+Home, select all | Anchor stays; head at line end or line start; all: 0 to the end |

## Where each operation is tested

The operations are the list OP-003 to OP-019 in the requirements.

| Operation | Tests |
|---|---|
| OP-003 Click | `click.spec.ts`; `caret.spec.ts` "a click next to the opening quote" |
| OP-004, OP-005 Left and Right | `arrows.spec.ts`: reference cases, whole files, the 100 mixed lines, three modes |
| OP-006 Word movement | `arrows.spec.ts` word movement |
| OP-007 Home and End | `caret.spec.ts` "Home and End"; `arrows.spec.ts` line boundaries |
| OP-008 to OP-010 Selection | `selection.spec.ts` SEL-01 to SEL-05 |
| OP-011, OP-012 Typing | `editing.spec.ts` TYPE-01 to TYPE-08; `caret.spec.ts` "the caret stands where typing lands" |
| OP-013 Switching keyboard | `caret.spec.ts` "input methods and keyboard switching" |
| OP-014 to OP-016 Brackets | `brackets.spec.ts`; `editing.spec.ts` TYPE-04, DEL-17 |
| OP-017 Editing a number | `caret.spec.ts` "numbers inside Arabic text"; CB-09 |
| OP-018, OP-019 Backspace and Delete | `editing.spec.ts` DEL-01 to DEL-17 |

## Known gaps

| # | What | Where it goes |
|---|---|---|
| 1 | **Other engines.** Verified on Chromium on Windows from day to day (D-028). WebKit and Firefox were brought level later: the same tests pass there, and what differs is listed, with its reason, in decision D-082. The M0 gap on WebKit with keys arriving with no pause (TYPE-08) is unchanged. | Hand review in the real macOS and Linux windows |
| 2 | **Lines of different direction.** At the right edge of a right-to-left line that follows a left-to-right line, Right goes to the line above, and Right again comes back. The arrows follow the screen, so this is kept. | Kept; revisit if it bothers in the hand review |
| 3 | **Keycap emoji** (`1️⃣`): the caret stops once inside it. | Low priority |
| 4 | **Hidden direction characters** in a file are caret stops, also when their markers are not shown. | The invisible-character inspector |
| 5 | **Ctrl + Shift + Z** is not redo on Windows builds of CodeMirror's keys (redo is Ctrl + Y). | Keyboard shortcuts |
| 6 | **A real Windows input method** cannot be driven by the test tool; only the browser's interface for it is. | Hand review of the window |
