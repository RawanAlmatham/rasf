# M0: caret, selection and deletion in mixed-direction text

Result: **predictable on Chromium, WebKit and Firefox**, after fixing eight gaps in CodeMirror's direction logic (decision D-018; a ninth was fixed later). The three engines give the same text positions in every reference case. Four small gaps remain; they are listed at the end.

> **Update (decision D-034).** This file is the record of M0. The arrow-key tables, the selection table, Home and End and the side the caret takes at a boundary have changed: the current reference is [../caret.md](../caret.md). The Backspace, Delete, typing and file tables below still hold as written.

This file was the reference for later regression tests. The tests are in `e2e/`; the ids here match the test names. Results per engine: [browser-results.md](browser-results.md). Screenshots: [screenshots/](screenshots/).

Run them with `npm run test:e2e` (add `-- --project=webkit` for one engine).

## Words used here

- **Offset:** a position in the text, counted in characters from the start. Offset 0 is before the first character.
- **Caret:** the blinking line where typing goes.
- **Boundary:** a place where right-to-left text meets left-to-right text. One offset there can have two places on screen, and one place on screen can belong to two offsets.

## The rules (decision D-017)

| Key | Rule |
|---|---|
| Left, Right | Move the caret one character **on screen** in the arrow's direction. Never backwards, never stuck, one stop per character. |
| Shift + arrow | Same movement; the other end of the selection stays where it was. |
| Ctrl + arrow (Option on macOS) | Same, word by word. |
| Click | The caret goes to the character edge nearest the pointer. |
| Double-click | Selects exactly one word, Arabic or English. |
| Backspace | Removes what comes **before the caret in the text**, whichever side that is on screen. One diacritic at a time. |
| Delete | Removes what comes **after the caret in the text**. A letter goes together with its diacritics. |
| Typing | Characters are stored in the order typed. The caret is drawn where the next character will appear. |
| Selection | Always one continuous stretch of the text, even when it shows as separate pieces on screen. |

At a boundary, moving forward the caret takes the side of the surrounding text; moving back it takes the far edge of the run it has just crossed. So the way back lists some offsets twice and skips others, while the caret stops at exactly the same places on screen.

## Arrow keys: reference cases

`forward` is the list of offsets when holding the arrow that moves forward along the line (Right on a left-to-right line, Left on a right-to-left line), from the line's start to its end. `backward` is the way back.

| Id | Text | Forward | Backward |
|---|---|---|---|
| CB-01 | `abc عرب def` (plain text) | 0 1 2 3 4 **6 5** 7 8 9 10 11 | 11 10 9 8 7 5 6 7 3 2 1 0 |
| CB-02 | `مرحبا abc` (plain text, right-to-left line) | 0 1 2 3 4 5 6 **8 7** 9 | 9 7 8 9 5 4 3 2 1 0 |
| CB-03 | `["عرب"]` | 0 1 2 **4 3** 5 6 7 | 7 6 5 3 4 5 1 0 |
| CB-04 | `["عرب abc عرب"]` | 0 1 2 12 11 10 9 7 8 6 5 4 3 13 14 15 | 15 14 13 3 4 5 6 8 7 6 10 11 12 13 1 0 |
| CB-05 | `["abc عرب abc"]` | 0 … 6 **8 7** 9 … 15 | 15 … 9 7 8 9 5 … 0 |
| CB-06 | `{"مفتاح": "قيمة"}` | 0 1 2 6 5 4 3 7 8 9 10 11 14 13 12 15 16 17 | 17 16 15 12 13 14 15 10 9 8 7 3 4 5 6 7 1 0 |
| CB-07 | `["abc", "عرب", "def"]` | 0 … 9 **11 10** 12 … 21 | 21 … 12 10 11 12 8 … 0 |
| CB-08 | `["قال \"نعم\""]` (escapes) | 0 1 2 12 11 10 9 8 7 6 5 4 3 13 14 15 | 15 14 13 3 4 5 6 7 6 9 10 11 12 2 1 0 |
| CB-09 | `["عدد 123 و ١٢٣"]` (digits) | 0 1 2 13 14 12 11 10 9 7 8 6 5 4 3 15 16 17 | 17 16 15 3 4 5 6 8 7 6 10 11 12 14 13 2 1 0 |
| CB-10 | `["مُحَمَّد"]` (diacritics) | 0 1 2 9 6 4 10 11 12 | 12 11 10 4 6 9 10 1 0 |
| CB-11 | `<a t="عرب">نص &amp; نص</a>` | see `e2e/caret-cases.ts` | |
| CB-12 | `مفتاح: قيمة # تعليق` (YAML) | 0 4 3 2 1 5 6 7 10 9 8 11 12 13 14 18 17 16 15 19 | see `e2e/caret-cases.ts` |
| CB-13 | `- بند [رابط](https://x.y) نهاية` (Markdown, right-to-left line) | 0 … 13 23 22 … 14 24 … 31 | see `e2e/caret-cases.ts` |

How to read CB-03: the caret goes `[`, `"`, then stands left of the Arabic word (offset 2), crosses its three letters from left to right on screen (offsets 4, 3), stands right of it (offset 5), then `"`, `]`. In CB-10 a letter and its diacritics are one stop.

**Beyond the cases:** the tests also move the caret across every line of eight fixture files (JSON, XML, YAML, Markdown, escapes, diacritics, emoji, punctuation) and check, on each engine, that every character edge is reached, that there is one stop per character, that the caret never moves against the arrow, and that the way back stops at the same places.

## Word movement

| Id | Text | Ctrl+Right from the start stops at |
|---|---|---|
| CB-01 | `abc عرب def` | 3, 7, 11 |
| CB-03 | `["عرب"]` | 2, 5, 7 |
| CB-05 | `["abc عرب abc"]` | 2, 5, 9, 13, 15 |

## Selection

| Id | What | Expected |
|---|---|---|
| SEL-01 | `abc عرب def`, caret at 2, Shift+Right six times | Anchor stays 2; head goes 3, 4, 6, 5, 7, 8 |
| SEL-02 | `["عرب abc عرب"]`, caret at 2, Shift+Right five times | Anchor stays 2; head goes 12, 11, 10, 9, 7 |
| SEL-03 | Double-click a word in `["عرب abc"]` | Arabic word: 2 to 5. English word: 6 to 9 |
| SEL-04 | Drag from inside `abc` to inside `عرب` | Anchor and head are the two offsets under the pointer |
| SEL-05 | Shift+End, Shift+Home, select all | Anchor stays; head at line end or line start; all: 0 to the end |

## Backspace and Delete

`|` marks the caret.

| Id | Before | Key | After |
|---|---|---|---|
| DEL-01 | `abc |عرب def` | Backspace | `abc|عرب def` (the space) |
| DEL-02 | `abc |عرب def` | Delete | `abc |رب def` (first Arabic letter) |
| DEL-03 | `abc عرب| def` | Backspace | `abc عر| def` (last Arabic letter) |
| DEL-04 | `abc عرب| def` | Delete | `abc عرب|def` (the space) |
| DEL-05 | `["|عرب"]` | Backspace | `[|عرب"]` (the quote only) |
| DEL-06 | `["عرب|"]` | Backspace | `["عر|"]` |
| DEL-07 | `["عرب|"]` | Delete | `["عرب|]` (the quote only) |
| DEL-08 | `مُ|حَمَّد` | Backspace | `م|حَمَّد` (the damma only) |
| DEL-09 | `|مُحَمَّد` | Delete | `|حَمَّد` (letter and diacritic) |
| DEL-10 | `مُحَمَّ|د` | Backspace | `مُحَمَ|د` (the shadda only) |
| DEL-11 | `مُحَ|مَّد` | Delete | `مُحَ|د` (letter and both diacritics) |
| DEL-12 | `سلا|م` | Backspace | `سل|م` (the Alef only; the Lam stays) |
| DEL-13 | `تم 😀| ok` | Backspace | `تم | ok` (the whole emoji) |
| DEL-14 | `"a\n|b"` | Backspace | `"a\|b"` (one character of the escape) |
| DEL-15 | `ab[c ع]رب def` selected | Backspace | `ab|رب def` |
| DEL-16 | `عرب` / `|abc` on two lines | Backspace | `عرب|abc` |
| DEL-17 | `النظام |(Beta) متاح` | Delete | `النظام |Beta) متاح` (that bracket only) |

## Typing

| Id | What | Expected |
|---|---|---|
| TYPE-01 | Type Arabic, then English and digits, then Arabic into an empty JSON string | The text is exactly what was typed, in order; the caret is after it |
| TYPE-02 | Type letters, digits, brackets and a quote one by one | The caret advances by one each time |
| TYPE-03 | Type at each side of an Arabic word | The character goes in at the caret's offset |
| TYPE-04 | Type `(Beta) [تجربة] {x}` inside an Arabic string | Stored as typed; nothing is added (no automatic closing bracket yet) |
| TYPE-05 | Type `123 مرحبا Hello` into an empty Markdown file | The line turns right-to-left at the first Arabic letter and stays so; no invisible character is added |
| TYPE-06 | Type an Arabic JSON string | It is shown as content before the closing quote is typed, and does not move when it is |
| TYPE-07 | Undo and redo | The text returns exactly |
| TYPE-08 | Same as TYPE-05 with no pause between keys | Same result. **Fails on WebKit**, see below |

## Files (checked in a real browser)

- Every one of the 44 fixtures is saved byte for byte after being displayed.
- Typing a character and removing it leaves the bytes unchanged (UTF-8 with mark, UTF-16, Windows-1256, mixed line endings).
- Enter adds a line break with the ending of its line (D-012).
- Open with the file picker and save as a download give the right bytes; an unsaved mark shows in between.
- A character the file's encoding cannot hold stops the save with a message.

## What had to be fixed in CodeMirror

CodeMirror keeps its own model of the order of characters on screen. Arrow keys and the drawn caret follow that model, so where it differs from the browser the caret jumps. The tests found eight differences in M0, and a ninth later, when the 100 mixed lines joined the arrow-key tests, all in one file of `@codemirror/view` (`bidi.ts`, and one function in `editorview.ts`). `scripts/patch-dependencies.mjs` fixes them after every install and fails loudly if the code changes (decision D-018).

| # | Problem | Seen with |
|---|---|---|
| 1 | An isolated range next to Latin text inside Arabic content was dropped | `"افتح C:\\Users"` |
| 2 | Latin text containing an isolated range, inside Arabic content, was ordered piece by piece | same |
| 3 | In that case the ranges were passed on in the wrong order | same |
| 4 | Dashes, curly quotes, symbols and emoji were treated as Latin letters | `مكتمل — Ready`, `✅` |
| 5 | Digits in brackets did not count as right-to-left text (Unicode rule N0) | `مكتمل (95%)` |
| 6 | The dot inside a number after a Latin word stayed a "number" while the digits became Latin (rule W7) | `Python (3.12)` |
| 7 | The last strong letter before an isolated range was forgotten after it (rules W2, W7) | `x &gt;= 10` |
| 8 | At the end of a line the caret was placed by the last run of the text, not the outermost run on screen | A line ending in `عربي Python عربي` |
| 9 | The slash was treated as a neutral character instead of a separator inside numbers, so a fraction or a date after an Arabic word was split in two and its halves were reversed (rule W4). Found after M0 | `تم إنجاز 3/4 المشروع`, `٠١/١٢/٢٠٢٦` |

Problems 4, 5, 6, 8 and 9 affect any CodeMirror editor with Arabic text, not only Rasf. They should be reported to the CodeMirror project (not done yet).

## Open questions and known gaps

| # | What | Where it goes |
|---|---|---|
| 1 | **Home and End.** They go to the line's edge *on screen*. On a line that starts with an Arabic region (a YAML key), Home lands after the key in the text, so typing `#` there does not comment the line out. On a line that ends with an Arabic region, End lands at its start. Proposal: Home and End go to the start and end of the line *in the text*. | **Settled in D-034:** as proposed |
| 2 | **Lines of different direction.** At the right edge of a right-to-left line that follows a left-to-right line, Right goes to the line above, and Right again comes back: the caret bounces between the two. Same on all engines. | Caret work after M0 |
| 3 | **WebKit, keys with no pause.** When a letter flips a line from left-to-right to right-to-left, keys arriving in the same instant can land at the start of the line (TYPE-08). Not seen with a 25 ms pause between keys (TYPE-05). Must be checked in the real desktop window. | The desktop window (Tauri); caret work after M0 |
| 4 | **Keycap emoji** (`1️⃣`): the caret stops once inside it. **Flag emoji on WebKit:** the caret is drawn a few pixels apart going and coming back. | Caret work after M0, low priority |
| 5 | **Which side at a boundary.** Arriving from the left at an Arabic string, the caret stands next to the opening quote; a letter typed there appears at the far (right) end of the string. This is the classic boundary ambiguity. Proposal: show the side with a small flag on the caret, or prefer the inner side. | **Settled in D-034:** both |
| 6 | **Input methods** (composition, switching keyboards, OP-013) are not covered: the test tool cannot drive them. Manual check in the desktop window. | **Update:** tested in Chromium through its input-method interface; a real Windows input method stays a hand check |
| 7 | **Undo of a deleted line break** in a file with mixed line endings can change that one ending. | The file layer or undo |
