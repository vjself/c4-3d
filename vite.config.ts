import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In dev the app has no files of its own: run `c4-3d open <folder> --port 4173 --no-open` and Vite passes api/ to it.
// changeOrigin makes the Host header match the command's port, which it requires.
const api = process.env.C4_API ?? 'http://localhost:4173';

// "export" builds the whole app into one file that the c4-3d command copies, with the diagrams added.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react()],
  server: { proxy: { '/api': { target: api, changeOrigin: true } } },
  build: mode === 'export'
    ? { outDir: 'dist/export', cssCodeSplit: false, assetsInlineLimit: Infinity, chunkSizeWarningLimit: 4000, rolldownOptions: { output: { codeSplitting: false } } }
    : { outDir: 'dist/app', chunkSizeWarningLimit: 2000 },
}));
