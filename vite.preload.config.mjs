import { defineConfig } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, 'src/shared'),
    },
  },
  build: {
    outDir: '.vite/preload',
    emptyOutDir: false,
    rollupOptions: {
      input: path.resolve(__dirname, 'src/preload/index.ts'),
      external: ['electron'],
      output: {
        entryFileNames: 'preload.js',
        format: 'cjs',
      },
    },
    minify: false,
  },
});
