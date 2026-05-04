import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import type { ProxyOptions } from 'vite';
import type { IncomingMessage } from 'node:http';

// Proxies a backend prefix to svc in dev, but lets browser HTML navigations
// fall through to Vite's SPA fallback so SPA routes like `/admin/templates`
// keep working when the same prefix is also used by backend routes (e.g.
// the `/admin/users` SPA page coexists with the `/admin/users` API).
//
// Page navigations send `Accept: text/html,...`; axios/fetch send
// `Accept: application/json,*/*` — the heuristic is reliable in dev.
const apiProxy = (target: string): ProxyOptions => ({
  target,
  bypass: (req: IncomingMessage) => {
    const accept = req.headers.accept ?? '';
    if (req.method === 'GET' && accept.includes('text/html')) {
      return req.url; // serve via Vite (SPA shell)
    }
    return undefined; // proxy to target
  },
});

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
      '/auth': apiProxy('http://localhost:3000'),
      '/admin': apiProxy('http://localhost:3000'),
      '/organizations': apiProxy('http://localhost:3000'),
      '/roles': apiProxy('http://localhost:3000'),
      '/permissions': apiProxy('http://localhost:3000'),
      '/templates': apiProxy('http://localhost:3000'),
      '/categories': apiProxy('http://localhost:3000'),
    },
  },
});
