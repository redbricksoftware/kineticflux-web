import { defineConfig } from 'vitest/config';
import path from 'node:path';

// Vitest config kept separate from vite.config.ts because vitest@3 bundles its
// own (older) Vite which has incompatible Plugin types with our installed
// Vite 8. Vitest reads the project's plugins from vite.config.ts at runtime;
// we only need to declare test-specific config here. Plugins are NOT repeated
// — vitest auto-loads them.
export default defineConfig({
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: true,
    exclude: ['e2e/**', 'node_modules/**', 'dist/**'],
  },
});
