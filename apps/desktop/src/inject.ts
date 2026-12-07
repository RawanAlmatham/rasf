// Runs in the desktop window before the page's own scripts (Tauri
// initialization script, see src-tauri/src/lib.rs). The page is the same
// built site as apps/web; this script only gives it a desktop host and ties
// the window to it:
//
//   - window.rasfHost: the page uses it instead of the browser host
//   - the window title follows the page title (file name, unsaved marker)
//   - closing the window: the page asks about unsaved files (one question for
//     all of them); if the page could not start, the system's question is used
//   - the Rust side is told when the page is ready (start-time measurement)

import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { ask } from '@tauri-apps/plugin-dialog';
import { DesktopHost } from './desktop-host.ts';
import { messagesFor } from './locales.ts';

interface PageHook {
  readonly ready: Promise<void>;
}

const host = new DesktopHost();
(window as unknown as { rasfHost: DesktopHost }).rasfHost = host;

document.addEventListener('DOMContentLoaded', () => {
  const appWindow = getCurrentWindow();

  const title = document.querySelector('title');
  const syncTitle = (): void => void appWindow.setTitle(document.title).catch(() => undefined);
  if (title) {
    new MutationObserver(syncTitle).observe(title, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  }
  syncTitle();

  let closing = false;
  void appWindow.onCloseRequested(async (event) => {
    event.preventDefault();
    if (closing) return;
    closing = true;
    try {
      const handler = host.closeHandler;
      let leave: boolean;
      if (handler) {
        leave = await handler();
      } else if (host.unsaved) {
        const messages = messagesFor(host.getLanguage());
        leave = await ask(messages.closeWithUnsaved, {
          title: messages.appName,
          kind: 'warning',
          okLabel: messages.closeWithoutSaving,
          cancelLabel: messages.keepOpen,
        });
      } else {
        leave = true;
      }
      if (leave) await invoke('close_window');
    } finally {
      closing = false;
    }
  });

  // main.ts has run by now (module scripts run before DOMContentLoaded).
  const hook = (window as unknown as { rasf?: PageHook }).rasf;
  void (hook?.ready ?? Promise.resolve()).catch(() => undefined).then(() => invoke('page_ready'));
});
