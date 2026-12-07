# Speed with large files (M0 check 6)

**Verdict:** per-region direction stays fast on large files. On the reference machine, every 1 MB and 10 MB file opens in under 0.1 second, and typing responds in under 50 ms almost everywhere, in Chromium and in the real Tauri window. Two weak points remain, and neither is caused by region isolation: **one very long line** (a 1 MB minified file), and **10 MB files on a slow processor**. Details and mitigations are below.

## Update: flags

Flags (decision D-029) are worked out after a pause in typing: 0.3 s, plus 0.1 s per megabyte, at most 2.3 s. They never force a parse: they cover the part of the file the background parser has read (CodeMirror parses a large file a little ahead of the screen) and run again when it reads further. Measured with the browser's long-task timing, Chromium, 10 MB and 1 MB files:

| | Without flags | With flags |
|---|---|---|
| A key near the start, then a pause | no task over 50 ms | no task over 50 ms |
| A jump to the end of 10 MB JSON or YAML, full speed | 4 to 5 tasks of about 100 ms (CodeMirror's own parsing) | the same, plus one of 70 to 90 ms |
| The same, processor slowed 4x | about 22 tasks of 100 ms | the same, plus one of about 150 ms |

A check alone takes 6 to 10 ms for 1 MB and 50 to 85 ms for 10 MB (JSON and YAML, full speed). For files this size the price is one short pause after a jump, never while typing.

## Update: the editor adapter rebuilt

The two weak points below were looked at again when the editor adapter was rebuilt. Same machine, same files, same script; the new raw results are in [results/](results/) (`speed-chromium-headed-adapter.json`, `speed-chromium-headed-throttle4-adapter.json`, `speed-work-chromium*.json`).

| Typing, key press to the next frame | M0 | After the rebuild |
|---|---|---|
| 10 MB files, processor slowed 4x, median | 87–91 ms ❌ | 41–45 ms ✅ |
| 10 MB files, processor slowed 4x, 95th percentile | 184–191 ms ❌ | 48–55 ms (at the target) |
| 1 MB files, processor slowed 4x, 95th percentile | 27–37 ms ✅ | 45–47 ms ✅ |
| 10 MB JSON, XML, YAML, full speed, 95th percentile | 17–18 ms ✅ (YAML 158 ms on the first key) | 37–40 ms ✅ |
| 10 MB Markdown, full speed, 95th percentile | 34 ms ✅ | 54 ms (at the end of the file only) |
| 1 MB single line, full speed, median / 95th | 70 / 158 ms ❌ | 51 / 63 ms ❌ |
| 1 MB single line, processor slowed 4x, median | 798 ms ❌ | 151 ms ❌ |

**What was wrong with 10 MB files on a slow processor.** The cost depended on the place in the file because of the parser, not the drawing. After a jump far into a large file the parser needs seconds to get there, and our direction display waited up to 50 ms for it on every single update, on top of the 20 ms CodeMirror itself spends. Three changes (in `packages/editor/src/direction.ts`):

1. A key press waits at most 8 ms for the parser. Lines that have just come on screen (open, scroll, jump) still wait up to 50 ms, so they usually appear with their regions.
2. While the parser is behind, the regions on screen are kept and moved with the edit, and worked out again when the parser arrives. Nothing flickers and typing is not held up.
3. Between key presses the parser is run in short slices until it reaches the end of the screen, so it arrives in about a second instead of many.

The price: for the first keys right after a far jump, a key now takes two screen frames instead of one (the 37–47 ms figures above). After the parser has arrived, typing is back to one frame.

**What is left, and why.**

- **One very long line (1 MB on one line).** Our own work per key is small (the profile shows under 1 ms for regions and tokens). The time goes to the browser, which lays out the whole visible part of the wrapped line, about 22,000 characters, on every key. Not fixable from our side without giving up wrapping for such lines. The right answer for a minified file is a "format this file" command, which is an explicit change to the file and not part of version 1.
- **The end of a 10 MB Markdown file.** The Markdown parser's work per key grows with the position in the file (about 30 ms at the end of 10 MB on the fast machine), because it rebuilds the list of top-level blocks. It stays near the target and only for files of this size.

**A second way to measure.** `npm run speed:work` times the work for one key (script, style and layout) without waiting for a screen frame. It gives the same numbers headless, covered or in front. `npm run speed -- --headed` needs its window in front for the whole run: when the window is covered or the screen is locked, the system gives it one frame per second and every number becomes about 1,000 ms. That happened several times; such runs were thrown away.

| Work per key (`speed:work`) | Full speed | Processor slowed 4x |
|---|---|---|
| 1 MB files | 2–3 ms | 10–15 ms |
| 10 MB JSON, XML | 3–4 ms | 9–11 ms at the start of the file; 38–41 ms right after a far jump |
| 10 MB YAML, Markdown | 2 ms at the start; 31–35 ms right after a far jump | 36–40 ms |
| 1 MB single line | 15 ms | 72 ms |

"Right after a far jump" is the time while the parser is still on its way: 20 ms that CodeMirror spends on it per key, plus our 8 ms.

**Memory after a document is replaced** (`npm run speed:memory`). Measured again: JSON, YAML and Markdown documents were already released. Only XML was held: the XML tokenizer remembers the input of the last tag it read, and with it the whole document. A format can now say how to let go (`release` in its module); the editor calls it when a document is replaced or closed. After a 10 MB file of any format is replaced, the heap is back to 3–4 MB (2 MB when empty).

**Checked again** after the page became the window with tabs, a status bar and settings: the work per key is the same. Full speed: 2–4 ms in 1 MB files, 4–5 ms in 10 MB JSON and XML, 31–35 ms in 10 MB YAML and Markdown right after a far jump, 13 ms in the 1 MB single line. Slowed 4x: 12–20 ms, 37–41 ms and 72 ms. The window does its own work after a pause, never on a key: the count of hidden direction characters waits 0.15 s plus 0.1 s per megabyte.

## Targets and results (M0)

Targets set before M0.

| Target | Tauri window (WebView2) | Chromium, real window | Chromium, CPU slowed 4x |
|---|---|---|---|
| Open 1 MB in under 1 s | 21–37 ms ✅ | 16–29 ms ✅ | 55–83 ms ✅ |
| Open 10 MB in under 5 s | 62–73 ms ✅ | 51–71 ms ✅ | 199–250 ms ✅ |
| Typing under 50 ms, 1 MB files | 95th percentile 17–18 ms ✅ | 17–18 ms ✅ | 27–37 ms ✅ |
| Typing under 50 ms, 10 MB files | 17–34 ms ✅, except one first key (below) | same | median 87–91 ms ❌ |
| Typing under 50 ms, 1 MB single line | median 70 ms, 95th 158 ms ❌ | median 72 ms ❌ | median 798 ms ❌ |
| Scrolling | every jump drawn in 2 frames (34 ms); wheel scrolling at 60 frames per second, except the single line ✅ | same | jumps up to 0.3 s |

"Open" here means from `editor.load(bytes)` until the first screen is drawn and its content regions have their direction. Reading the file from disk is not included, and the full syntax tree keeps building in the background afterwards.

## Reference machine and method

- **Machine:** AMD Ryzen 9 9950X (16 cores), 157 GB memory, Windows 11 Pro 10.0.26200. This is a fast machine, so the runs with the processor slowed 4x (Chrome DevTools CPU throttling) stand in for an ordinary laptop.
- **Engines:** Chromium 159 in a real window (Playwright, drawing with the graphics card); the Tauri release build with WebView2 158. The window is 1100 x 800 in both.
- **Files:** `npm run fixtures:large` writes about 1 MB and 10 MB per format, filled with the mixed-content catalogue in real content positions, plus `long-line-1mb.json`, a minified JSON array on one line. They go to the system temp folder and are not committed. The same command always gives the same bytes.
- **Script:** `npm run speed -- --headed` (Chromium), `-- --headed --throttle 4`, `-- --target tauri`. The Tauri window is reached through WebView2's DevTools port. The raw results are in [results/](results/) (`speed-*.json`).
- **Open:** median of 3 opens.
- **Typing:** 10 characters, then Enter and Backspace, at the start, middle and end of the file, 60 ms apart. Each delay runs from the input event to just after the next frame.
- **Scrolling:** 10 jumps across the file (time until drawn), then 40 wheel steps (longest frame).
- **Memory:** JavaScript heap after garbage collection, compared with the empty editor just before each file. For Tauri, also the working set of all the app's processes.

**Headless Chromium is not usable for this.** It draws in software, which made typing in 10 MB files look 10 times slower than in a real window, and slowing the processor did not change it. All results above use real windows.

## Full results

### Tauri window (WebView2 158), Windows

| File | Lines | Open | Typing median | Typing 95th | Slowest key | Slowest scroll jump | Memory |
|---|---|---|---|---|---|---|---|
| large-1mb.json | 18,301 | 21 ms | 12 ms | 18 ms | 21 ms | 34 ms | +3 MB |
| large-10mb.json | 182,317 | 62 ms | 10 ms | 18 ms | 20 ms | 34 ms | +21 MB |
| large-1mb.xml | 14,588 | 29 ms | 10 ms | 17 ms | 19 ms | 34 ms | +2 MB |
| large-10mb.xml | 145,408 | 65 ms | 10 ms | 17 ms | 22 ms | 34 ms | +19 MB |
| large-1mb.yaml | 25,432 | 29 ms | 11 ms | 17 ms | 20 ms | 33 ms | +2 MB |
| large-10mb.yaml | 253,572 | 73 ms | 10 ms | 158 ms | 160 ms | 34 ms | +22 MB |
| large-1mb.md | 23,955 | 37 ms | 11 ms | 17 ms | 19 ms | 34 ms | +4 MB |
| large-10mb.md | 239,625 | 64 ms | 16 ms | 34 ms | 36 ms | 34 ms | +20 MB |
| long-line-1mb.json | 1 | 86 ms | 70 ms | 158 ms | 197 ms | 2,391 ms | +3 MB |

The app's processes grow by 20–30 MB with a 10 MB file open.

### Chromium 159, real window, processor slowed 4x

| File | Open | Typing median | Typing 95th | Slowest scroll jump |
|---|---|---|---|---|
| large-1mb.json | 55 ms | 20 ms | 28 ms | 73 ms |
| large-10mb.json | 250 ms | 91 ms | 191 ms | 291 ms |
| large-1mb.xml | 83 ms | 22 ms | 37 ms | 75 ms |
| large-10mb.xml | 210 ms | 91 ms | 189 ms | 234 ms |
| large-1mb.yaml | 81 ms | 18 ms | 28 ms | 45 ms |
| large-10mb.yaml | 205 ms | 87 ms | 184 ms | 243 ms |
| large-1mb.md | 55 ms | 22 ms | 27 ms | 56 ms |
| large-10mb.md | 199 ms | 89 ms | 186 ms | 223 ms |
| long-line-1mb.json | 297 ms | 798 ms | 2,257 ms | 320 ms |

Chromium at full speed gives nearly the same numbers as the Tauri window (see `results/speed-chromium-headed.json`).

## The weak points, and what causes them

### 1. One very long line

Typing in the middle of the 1 MB single line takes 70 ms (median) on the fast machine and about 0.8 s on a slow one. Jumping across the line while scrolling can take more than 2 seconds.

- CodeMirror draws only part of a long line, but with line wrapping on, that part is about 22,000 characters with 1,269 content regions. The browser lays out the whole wrapped paragraph again on every key press.
- **Region isolation is not the bottleneck.** An A/B test in the same window (typing every 150 ms): as shipped, median 27 ms; with isolation switched off, 23 ms; with wrapping switched off, 12–13 ms whether or not regions are isolated. Our own JavaScript takes about 7 ms per key.
- **Possible mitigations** (for the direction engine and the editor adapter; nothing was changed in M0): stop wrapping lines above a length limit, or draw such lines in visual chunks; isolate only the regions on visible screen rows; offer a formatted view for minified files.

### 2. 10 MB files on a slow processor

With the processor slowed 4x, typing in the middle or at the end of a 10 MB file takes about 90 ms (median); at the start of the file it stays under 50 ms. Waiting 20 seconds after opening changes nothing, so background parsing is not the cause. A profile of these key presses shows that most of the time goes to the browser's own style and layout work, and of the JavaScript, the largest part is CodeMirror's syntax highlighting walking the tree. Our direction code does not appear among the hot functions. To investigate in the editor adapter: why the cost depends on the position in the file, and whether highlighting can do less work per key.

### 3. One slow first key in the 10 MB YAML file

The first key pressed right after jumping to the end of the 10 MB YAML file takes 160 ms; every key after it takes under 20 ms. This is the parser catching up to the end of the file once. Not a concern.

## Memory

- A 1 MB file adds 2–4 MB of JavaScript heap; a 10 MB file adds 19–22 MB.
- **Memory is held after a file is replaced.** After a 10 MB file is replaced by an empty one, about 16 MB stays in the heap. Opening the same file again does not add more, so it is not a growing leak. Across the four formats, the baseline grew to about 74 MB, which matches one held document per format. The likely place is a per-format cache in the editor adapter.

## Start time and installer size

See [desktop-results.md](desktop-results.md).
