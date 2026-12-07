# M0: per-region direction

Result: **the central idea works.** Syntax stays left to right, each piece of content follows its own direction, and nothing is added to the file.

Reviewed on Chromium (Windows). WebKit and Firefox were added later: the same structure checks pass there (`e2e/display.spec.ts`), and their screenshots are in the folders next to `chromium-win32`. Caret behaviour is in [caret-behaviour.md](caret-behaviour.md).

## How it works

1. **The format module** (`packages/formats`) has a parser and a table that says which syntax nodes are content and which are syntax.
2. **`findRegions`** turns the syntax tree into regions: one per line of each content node, with a direction.
3. **The editor** (`packages/editor`) wraps each region in a `<span dir="rtl">` or `<span dir="ltr">`. The browser lays that span out as an island. The same direction is given to CodeMirror's caret logic, so what the eye sees and where the arrow keys go always agree.

The document text is never touched. A test opens every fixture through CodeMirror and saves it: the bytes are identical.

## The rules

| Rule | Example |
|---|---|
| A content region takes the direction of its first strong character (a letter). Digits, punctuation and spaces do not count. No letter: left to right. | `"123 عربي"` is right to left |
| One content node has one direction, even over several lines. | A YAML block or a Markdown paragraph does not flip line by line |
| Quotes and comment markers stay outside the region. | The opening quote is always on the left |
| Indentation stays outside the region. | YAML and XML structure is not disturbed |
| Escapes, entities, URLs and inline code inside content are ignored when choosing the direction. | `"\n مرحبا"` is right to left |
| An escape or entity and the left-to-right text around it form one unit: the characters touching it, and Latin words or numbers after a space. Arabic letters, another escape after a space, and outer punctuation end the unit. | `&lt;div&gt;` and `C:\\Users\\Admin` read in written order |
| XML text and the entities next to it form one region. | `القيمة &lt;اسم&gt;` reads as one sentence |
| JSON, XML, YAML: every line is left to right. | |
| Markdown: each top-level block (paragraph, whole list, whole table, quote) takes the direction of its first content that has one. Code blocks are left to right. | List markers and table columns line up |
| Plain text: each line follows its own first strong character. | |
| A JSON string with no closing quote yet is already content. | Text does not jump while typing |

These rules are decision D-015 (proposed, to confirm after M0).

## M0 check 1: reading

Arabic content reads right to left and syntax stays left to right.

| Format | Screenshot | Result |
|---|---|---|
| JSON | [reading-json.png](screenshots/chromium-win32/reading-json.png), [reading-json-escapes.png](screenshots/chromium-win32/reading-json-escapes.png) | Pass |
| XML | [reading-xml.png](screenshots/chromium-win32/reading-xml.png) | Pass |
| YAML | [reading-yaml.png](screenshots/chromium-win32/reading-yaml.png) | Pass |
| Markdown | [reading-markdown.png](screenshots/chromium-win32/reading-markdown.png) | Pass |
| The 100 mixed lines | [reading-mixed-catalogue.png](screenshots/chromium-win32/reading-mixed-catalogue.png) | Pass, with the notes below |

## M0 check 2: shaping

Letters stay joined across colour boundaries and with diacritics.

| Case | Screenshot | Result |
|---|---|---|
| A highlight that starts and ends inside a word, through diacritics, and through a Lam-Alef pair | [shaping-across-colour-boundaries.png](screenshots/chromium-win32/shaping-across-colour-boundaries.png) | Pass |
| Diacritics, Lam-Alef, Tatweel, joiners, presentation forms, decomposed letters, emoji | `shaping-*.png` in the same folder | Pass |

Syntax colouring never splits a word: colours change at token boundaries, and regions wrap the colouring, not the other way round.

## Things the reviewer will notice

These are how the Unicode standard orders mixed text. Every browser and editor shows the same. They are not caused by Rasf, but Rasf can fix them on screen with the mechanism above, without changing the file. Proposed for the direction engine.

| What is in the file | What is shown inside Arabic text | Why |
|---|---|---|
| `2026-12-01` | `01-12-2026` | After an Arabic letter, each group of digits is ordered right to left |
| `+966 50 123 4567` | `4567 123 50 966+` | Same |
| `95%` | `%95` | The percent sign follows the Arabic direction |

**Proposal for the direction engine:** treat dates, phone numbers, versions and similar tokens as left-to-right units inside content, the same way escapes and URLs already are. Each kind needs its own decision, because a list of separate numbers (`1 2 3`) should keep reading right to left.

## Other findings

- **Direction characters already in a file** (such as U+200F) are shown as visible markers and do not change the layout: the reader sees what is in the file. They are never removed or added. This is decision D-016 (proposed). See [direction-controls.png](screenshots/chromium-win32/direction-controls.png).
- **Mixed content in XML** (`text <b>bold</b> text`): each piece of text is its own region, and the pieces sit left to right in file order. A sentence broken by inline tags therefore reads piece by piece. A decision for the XML module.
- **Italic Arabic:** emphasis is italic in left-to-right text and a colour in right-to-left text, because slanted Arabic is hard to read.
- **Fonts:** Arabic letters use a system Arabic font (Segoe UI, Geeza Pro, Noto) mapped onto the Arabic ranges; code uses a monospaced font. No font is shipped. Font choice is a design decision for M2.
- **CodeMirror has a built-in `bidiIsolates` extension.** It isolates whole nodes including their quotes and lets the browser guess the direction. We use our own because we need the quotes outside, one rule for the direction, and Markdown line direction.

## Open technical points

| Point | Where it goes |
|---|---|
| Undo of a deleted line break in a file with mixed line endings gives the break the ending of its line, which may differ from the original. Bytes stay valid; only that one ending can change. | File layer or undo |
| Very long single lines: CodeMirror draws only part of the line, so regions are computed for that part only. | Speed, direction engine |
| CodeMirror's own direction logic needed eight fixes to agree with the browser (decision D-018). | See [caret-behaviour.md](caret-behaviour.md) |
| The direction of a content node is searched in its first 65,536 characters. | Direction engine |
