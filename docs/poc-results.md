# Proof-of-concept results (milestone M0)

**Verdict: M0 passed. Go.** Decided at the end of M0.

CodeMirror 6 (D-002) and Tauri 2 (D-004) are confirmed. The central idea works: syntax stays left to right, each piece of content follows its own direction, and nothing is added to the file.

## The six checks, per engine

"Browser" columns are the automated Playwright runs (84 tests per engine). "Window" columns are the real Tauri desktop window.

| Check | Chromium (Windows, Linux) | WebKit (macOS, Linux, Windows) | Firefox (Windows, Linux) | Window on Windows (WebView2) | Window on macOS and Linux (WebKit) |
|---|---|---|---|---|---|
| 1. Reading: Arabic content right to left, syntax left to right, four formats | Pass | Pass | Pass | Pass (hand review) | Drawn correctly in screenshots; hand review before release |
| 2. Shaping: letters joined across colour boundaries and with diacritics | Pass | Pass | Pass | Pass (hand review) | Same as above |
| 3. Caret and selection: arrows, click, selection, delete at direction boundaries | Pass | Pass, one known gap (keys with no pause, TYPE-08) | Pass | Pass (hand review) | Hand review before release |
| 4. Round trip: open then save gives identical bytes | Pass, all 44 fixtures | Pass, all 44 fixtures | Pass, all 44 fixtures | Pass (same page and code) | Pass (same page and code) |
| 5. Engines: checks 1 to 3 hold on Chromium and WebKit, and in the real window | Pass | Pass | Pass (extra) | Pass | Builds and runs; review before release (D-021) |
| 6. Speed: 1 MB and 10 MB files open and type without noticeable delay | Pass, two weak points | Not measured | Not measured | Pass, two weak points | Not measured |

Check 5 is met in the narrower form chosen in D-021: browser engines are tested automatically on every push; the real window is reviewed by hand on Windows now, and on Linux and macOS before release.

## Evidence

| Check | Where |
|---|---|
| 1, 2 | [m0/direction-proof.md](m0/direction-proof.md), screenshots in [m0/screenshots/](m0/screenshots/) |
| 3 | [m0/caret-behaviour.md](m0/caret-behaviour.md) (the expected behaviour, test by test), [m0/browser-results.md](m0/browser-results.md) (results per engine and system) |
| 4 | `packages/core/test/file.test.ts`, `packages/editor/test/profile.test.ts`, `e2e/files.spec.ts` |
| 5 | [m0/desktop-results.md](m0/desktop-results.md), [m0/desktop-review.md](m0/desktop-review.md) |
| 6 | [m0/speed.md](m0/speed.md) |

## Numbers

| What | Result | Target |
|---|---|---|
| Unit tests | All pass | |
| Browser tests | 84 per engine pass on seven engine and system pairs; 1 skipped on WebKit | |
| Installer size | 1.3 MB (Windows), 1.7 MB (macOS), 1.9 MB (Linux .deb) | Under 15 MB |
| Start time | 0.4 to 1.0 s | Under 2 s |
| Open a 1 MB file | 16 to 37 ms | Under 1 s |
| Open a 10 MB file | 51 to 73 ms | Under 5 s |
| Typing delay, 1 MB and 10 MB files | Under 50 ms almost everywhere | Under 50 ms |

## What the proof of concept changed

| Finding | What we do about it |
|---|---|
| CodeMirror's own direction logic had eight gaps that made the caret jump or stick in ordinary Arabic content (a ninth was found and fixed later). | We carry a small checked patch (D-018) and report the gaps to the CodeMirror project. |
| An escape or entity next to Latin text read out of order. | They now form one left-to-right unit (D-015). |
| Dates, phone numbers and some bracketed numbers inside Arabic text show reordered. This is standard Unicode behaviour, the same in every browser. | Fix on screen in the direction engine, token by token, with a decision on each kind. |
| One very long line (a 1 MB minified file) types slowly; 10 MB files type slowly on a slow processor. Region isolation is not the cause. | Speed tasks in the editor adapter. |
| Home and End, and which side the caret takes where two directions meet, are not yet what a user expects. | Caret issue. The "Fields" view removes the problem inside a field. |
| On WebKit, keys that arrive with no pause while a line flips direction can land at the line start. | Check in the real windows. Later accepted as it is (D-082): it does not happen at the speed a person types. |

## Risks that stay open

| Risk | Watched by |
|---|---|
| A WebKit problem that the browser tests miss would show only at a milestone checkpoint or before release. | Desktop workflow run by hand at the end of each milestone (D-021); the review of the macOS and Linux windows before release |
| We maintain a patch against CodeMirror until the fixes are accepted upstream. | The patch script fails the install if CodeMirror changes; the arrow-key tests fail without the fixes |
| Input methods and keyboard switching are not covered by automated tests. | Hand review of the real windows |

## What comes next

Milestone M1 (editing core).
