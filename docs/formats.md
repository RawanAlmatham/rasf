# How each format is shown

What Rasf treats as content and as structure in each format, and how direction follows from it. The general rules are decisions D-051 (reading order and the three modes, which replaced parts of D-015 and D-022) and D-027 (technical tokens); this file adds what is particular to a format. Everything here is on screen only: no format rule ever changes a file (D-008).

The rules are code in `packages/formats/src` (one small file per format, plus `regions.ts`) and are tested without a browser in `packages/formats/test`.

## XML

| Part of the file | Shown as |
|---|---|
| Text between tags | Content, with its own direction |
| An attribute value | Content (the quotes stay outside) |
| A comment, a CDATA section | Content (the markers stay outside) |
| An entity next to text (`&amp;`, `&#1575;`) | Part of that text, as a left-to-right unit |
| Tags, attribute names, `=`, the declaration | Structure, left to right |

**A sentence with tags inside it is one sentence** (decision D-031). In `<p>هذا نص <b>مهم</b> جدا</p>` the content of `<p>` is one region that reads right to left. **An element inside it is one left-to-right unit, drawn as it is written** (decision D-062): `<b>` on the left, `</b>` on the right, and the word between them an island that reads in its own order. The rule:

- An element joins the text of its parent when it is complete, sits on one line, and has text of the parent beside it on that line. It becomes one unit, from its opening tag to its closing tag; its text, when it reads right to left, is one island inside that unit with its own units (a date, a placeholder, another element). This goes through nested tags (`<b><i>…</i></b>`); a self-closing tag (`<br/>`) is a unit by itself.
- A tag or an element never joins what is beside it: the pieces of a sentence stand in the order they are written in, with or without spaces between them (`9:00 AM`, then `<br/>`).
- The sentence reads in the order of its words (decision D-051); the names of its tags are not words.
- Elements laid out one per line, or side by side with only spaces between them, stay separate: that is data, not a sentence.
- A sentence is what is on one line. On the next line a new one starts. One text node that runs over several lines still keeps one direction (D-015).
- A comment or a CDATA section inside text is not part of the sentence; it is content of its own.

**Arabic names.** An element or attribute name written in Arabic is shown as an island of its own, so its letters are never reordered with what is around it: `<عنصر خاصية="قيمة">`. A Latin name needs no island and gets none. Inside a sentence, where the whole element is one unit, every Arabic name and every Arabic attribute value in it is an island of its own too (decision D-050), so `<رابط عنوان="…">` keeps the order of its parts.

**Right mode.** Every line reads exactly as in Auto and starts from the right, its indentation on the right (decision D-062). Nothing is mirrored, unlike JSON and YAML: a tag reads one way only.

**The same for tags written in other text.** In a JSON or YAML value, in plain text, in a CDATA section and in a Markdown paragraph, `<b>كلمة</b>` inside text read from the right is one unit drawn as it is written. There the tags are found in the text itself: an opening tag with the closing tag of the same name on the same line.

**While typing.** A tag that is not finished does not change the direction of any other line. A sentence reads right to left before its closing tag is typed and does not move when it is typed. An inline tag that is opened but not yet closed already travels with the sentence on its line.

**Flags** (decision D-029): an encoding declaration that does not match the file's real encoding.

## Markdown

**The dialect** (decision D-032): CommonMark, plus the GitHub extensions (tables, task lists, strikethrough, links written as plain addresses), plus YAML front matter at the very top of the file. Not in it: footnotes, mathematics, definition lists, wiki links. Rasf shows and edits the source; a preview can be shown beside it (decisions D-044 and D-065), drawn from the same reading of the file, with each block on the same side as in the source, in one of three looks.

| Part of the file | Shown as |
|---|---|
| A paragraph, a heading, a table cell, the text of a list item or of a quote | Content, with its own direction |
| `#`, `-`, `1.`, `>`, `[ ]`, the bars of a table | Markers: structure |
| Inline code, an address, an HTML tag, an entity | A left-to-right unit inside its sentence |
| A code block (fenced or indented), an HTML block | Code: every line reads left to right, no content inside |
| Front matter | YAML, by the YAML rules |

**Which side a line starts from.** Each top-level block takes one side: in Auto from the reading order of its first text (decision D-051, or the setting of D-059), in Left the left, in Right the right.

- A paragraph, a heading or a quote starts from the right when its text is Arabic.
- **A whole list takes one side**, from its first item, so its markers line up. An English item in an Arabic list stays on the list's side and reads left to right in its place. (An option for "each list item on its own side" was removed, decision D-064.)
- **A whole table takes one side**, from its first cell. In an Arabic table the first column is on the right in every row; each cell still reads in its own direction.
- **Code and the front matter start from the left** in Auto and in Left, also inside an Arabic list or quote. **In Right they start from the right** (decision D-064): a code block is moved as it is, each line still reading left to right with its indentation on the right; the front matter is mirrored as a YAML file is.

**Where the markers sit.** A marker is the first thing of its line on the side the line starts from (decision D-064): `# عنوان` shows the `#` on the right of the title in Auto and in Right, and at the left edge in Left, with the title after it still reading from the right. The same for `-`, `1.`, `- [ ]` and `>`. The lines of a block run in the direction of its side, and the text after a marker is a piece of content with its own order; markers are never part of it, so they never move into the text.

**The end of a line.** White space after the text of a line belongs to that text, and the style sheet draws a mark of the line's own direction after every line that is not empty (on screen only, decision D-064). Without the two, a space typed after the last word of an Arabic text in a line that runs the other way appeared at the far end of the line.

**Front matter.** A block between two lines of three dashes at the very start of the file (the closing line may also be three dots). It is recognised only when its closing line is there, within the first 65,536 characters: typing the first `---` of a new header changes nothing in the document below it.

**Flags:** none yet for Markdown.

