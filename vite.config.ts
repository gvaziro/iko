import { defineConfig } from 'vitest/config';

export default defineConfig({
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  build: { target: 'es2022', chunkSizeWarningLimit: 800 },
  test: { testTimeout: 60000 },
  server: { proxy: { '/api': 'http://127.0.0.1:8090' } },
});
