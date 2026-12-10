import { defineConfig } from 'vite';

// Builds the extension itself, dist/extension.cjs, which VS Code loads with
// require(). The VS Code API is provided by VS Code and stays out.
export default defineConfig({
  build: {
    target: 'node20',
    outDir: 'dist',
    emptyOutDir: false,
    ssr: 'src/extension.ts',
    rollupOptions: {
      external: ['vscode'],
      output: {
        format: 'cjs',
        entryFileNames: 'extension.cjs',
      },
    },
  },
});
