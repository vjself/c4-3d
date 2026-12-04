import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    ssr: 'src/cli/main.ts', outDir: 'dist/cli', target: 'node22', emptyOutDir: true,
    rolldownOptions: { output: { entryFileNames: 'c4-3d.js', banner: '#!/usr/bin/env node' } },
  },
  ssr: { noExternal: true },
});
