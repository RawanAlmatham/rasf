# Desktop window results (M0 check 5)

The Tauri 2 app (`apps/desktop`) shows apps/web's built site in a native window, with native Open and Save dialogs (decision D-020, proposed). It builds and runs on all three systems.

| | Windows | macOS | Linux |
|---|---|---|---|
| Web engine | WebView2 158 (Chromium) | WKWebView (WebKit) | WebKitGTK 4.1 (WebKit) |
| Builds in CI | ✅ | ✅ (Apple silicon) | ✅ |
| Runs | ✅ on the test machine and in CI | ✅ in CI | ✅ in CI (virtual display) |
| Window drawn correctly | ✅ | ✅ [screenshots](screenshots/tauri-macos/) | ✅ [screenshots](screenshots/tauri-linux/) |
| Hand review of checks 1–3 | ✅ | before release (D-021) | before release (D-021) |

## Installer size

| System | Installer | Size | Program alone |
|---|---|---|---|
| Windows | NSIS `Rasf_0.1.0_x64-setup.exe` | **1.3 MB** (1,385,569 bytes) | 3.7 MB |
| macOS | `Rasf_0.1.0_aarch64.dmg` | **1.7 MB** (1,734,092 bytes) | 3.6 MB |
| Linux | `Rasf_0.1.0_amd64.deb` | **1.9 MB** (1,922,848 bytes) | 4.2 MB |
| Linux | `Rasf_0.1.0_amd64.AppImage` | 85.5 MB (carries its own WebKitGTK) | |

**Update, first release:** the Windows installer of `1.0.0-beta.1` is **2.9 MB** (3,004,137 bytes) and the program 5.9 MB. It grew with the updater (a TLS and HTTP client) and the licence texts; the other systems were built by a dry run of the Release workflow but not measured.

The proposed target (desktop installer under 15 MB) is met everywhere except the AppImage, which bundles the web engine; the .deb uses the system's.

## Start time

From launching the program until the page reports it is ready (editor created, sample list filled). `node apps/desktop/scripts/measure-start.mjs`; 6 runs each in CI.

| Where | First start | Later starts (median) |
|---|---|---|
| Test machine, Windows 11 (Ryzen 9 9950X) | 0.42 s inside the program; 7.5 s from launch on the very first run after a new build | **0.42 s** |
| CI, Windows | 0.69 s | 0.78 s |
| CI, macOS | 0.50 s | 0.66 s |
| CI, Linux (virtual display, software drawing) | 1.03 s | 0.85 s |

The proposed target (desktop start under 2 seconds) is met. On the test machine, the very first launch of a newly built program took 7.5 seconds, but the program's own clock started only 0.4 seconds before the page was ready. The rest happened before the program ran: most likely Windows checking a new, unsigned program. Later launches take 0.4 seconds. Signing (decision D-011) may shorten that first launch.

## What was found

- **Only one copy can run at a time.** Starting a second copy while one is open fails: WebView2's data folder is locked and Tauri stops with an error instead of opening a window. The usual fix is Tauri's single-instance plugin, which brings the open window forward (or opens the file there). For M2.
- **Linux needs a desktop session bus.** In a bare virtual display, WebKitGTK waited about 30 seconds for D-Bus before drawing. A normal Linux desktop has the bus; CI now starts one (`dbus-run-session`, `NO_AT_BRIDGE=1`, `WEBKIT_DISABLE_DMABUF_RENDERER=1`).
- **Saving replaces the file.** The Rust side writes a temporary file next to the target, then renames it over the target, so a failed save keeps the old content. File permissions are copied; other attributes (owner, hard links, extended attributes) are not. Safe writing in full came later.
- **The page needs no change to run on the desktop.** The same built site, the same patched CodeMirror and the same browser tests apply; only the host differs.
- Checked by hand on Windows. Linux and macOS (input methods, keyboard switching, TYPE-08 on WebKitGTK, native dialogs) are reviewed before release (decision D-021).
