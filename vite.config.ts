import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    // Proxy API routes to svc in dev when VITE_USE_MOCKS is not 'true' so the
    // FE can hit real APIs at relative paths (avoids CORS and matches the mock-
    // mode URL shape exactly). MSW intercepts before the proxy when enabled.
    proxy: {
      '/auth': 'http://localhost:3000',
      '/admin': 'http://localhost:3000',
      '/organizations': 'http://localhost:3000',
      '/roles': 'http://localhost:3000',
      '/permissions': 'http://localhost:3000',
    },
  },
});
