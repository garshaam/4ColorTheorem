import { defineConfig } from 'vite';

export default defineConfig({
  root: 'client',
  publicDir: false,
  server: {
    port: 5189,
    strictPort: true,
    proxy: {
      '/health': 'http://127.0.0.1:9002',
      '/ws': {
        target: 'ws://127.0.0.1:9002',
        ws: true,
      },
    },
  },
  preview: {
    port: 4189,
    strictPort: true,
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
  },
});
