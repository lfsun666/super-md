import { defineConfig } from 'vite';
import path from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, 'src/shared'),
    },
  },
  build: {
    rollupOptions: {
      external: [
        'electron',
        'simple-git',
        'chokidar',
        'electron-store',
        'fast-glob',
      ],
    },
    minify: false,
  },
});
