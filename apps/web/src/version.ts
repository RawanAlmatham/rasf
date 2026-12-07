// The version the app shows in About. It comes from one place,
// the "version" of the workspace's package.json, which the desktop app's
// tauri.conf.json also reads (decision D-076); vite.config.ts puts it here.

declare const __RASF_VERSION__: string;

export const APP_VERSION: string = __RASF_VERSION__;
