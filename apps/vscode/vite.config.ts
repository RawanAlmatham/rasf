import { defineConfig } from 'vite';

// Builds the page shown inside a Rasf tab of VS Code: dist/webview/main.js,
// main.css and the font files. The extension loads them by these names.
export default defineConfig({
  // Relative, so the fonts load from wherever VS Code serves the page.
  base: './',
  build: {
    target: 'es2022',
    outDir: 'dist/webview',
    emptyOutDir: true,
    cssCodeSplit: false,
    rollupOptions: {
      input: 'src/webview/main.ts',
      output: {
        entryFileNames: 'main.js',
        assetFileNames: (asset) =>
          asset.names[0]?.endsWith('.css') ? 'main.css' : '[name][extname]',
      },
    },
  },
});
