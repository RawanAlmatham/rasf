import { defineConfig } from 'vite';

// Builds src/inject.ts into one self-contained script, dist/inject.js, which
// the Rust side embeds and runs in the window before the page (see
// src-tauri/src/lib.rs). The page itself is apps/web's built site.
export default defineConfig({
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
    lib: {
      entry: 'src/inject.ts',
      formats: ['iife'],
      name: 'rasfDesktop',
      fileName: () => 'inject.js',
    },
  },
});
