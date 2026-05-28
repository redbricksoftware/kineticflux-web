import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import path from 'node:path';
import type { ProxyOptions, Plugin } from 'vite';
import type { IncomingMessage } from 'node:http';

// SECURITY (audit web-M4): the MSW service worker (`public/mockServiceWorker.js`)
// is shipped only when VITE_USE_MOCKS=true. In a real prod build the file
// would otherwise be served at /mockServiceWorker.js — a footgun for
// extension/MITM-driven worker registration and a structural-info leak via
// hardcoded mock users. Strip it post-build unless mocks are explicitly on.
function dropMockServiceWorkerPlugin(): Plugin {
  return {
    name: 'kf-drop-msw-worker',
    apply: 'build',
    closeBundle() {
      if (process.env.VITE_USE_MOCKS === 'true') return;
      const target = path.resolve(__dirname, 'dist', 'mockServiceWorker.js');
      if (fs.existsSync(target)) fs.rmSync(target, { force: true });
    },
  };
}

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

export default defineConfig(({ mode }) => {
  // SECURITY (W26 / web-findings MEDIUM-2): the SSE gateway receives bearer
  // tokens, so a cleartext URL would leak them. Refuse to produce a production
  // build when VITE_SSE_GATEWAY_URL is set to a non-https value.
  if (mode === 'production') {
    const sse = process.env.VITE_SSE_GATEWAY_URL ?? '';
    if (sse && !sse.startsWith('https://')) {
      throw new Error('VITE_SSE_GATEWAY_URL must be https:// in production');
    }
  }

  return {
  plugins: [react(), tailwindcss(), dropMockServiceWorkerPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    // SECURITY (audit web-M1, web-M2): apply CSP + clickjacking headers in
    // dev so the dev surface matches what the CDN/reverse-proxy must emit
    // in prod. The deployment runbook (docs/security-audit/) carries the
    // canonical prod policy; this dev config mirrors it for parity.
    headers: {
      'Content-Security-Policy': [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline'", // Vite injects HMR scripts inline in dev
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com",
        "img-src 'self' data: blob:",
        "connect-src 'self' ws: http://localhost:3000",
        "frame-ancestors 'none'",
        "object-src 'none'",
        "base-uri 'self'",
      ].join('; '),
      'X-Frame-Options': 'DENY',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    },
    // Proxy API routes to svc in dev when VITE_USE_MOCKS is not 'true' so the
    // FE can hit real APIs at relative paths (avoids CORS and matches the mock-
    // mode URL shape exactly). MSW intercepts before the proxy when enabled.
    proxy: {
      '/auth': apiProxy('http://localhost:3000'),
      '/admin': apiProxy('http://localhost:3000'),
      '/organizations': apiProxy('http://localhost:3000'),
      '/templates': apiProxy('http://localhost:3000'),
      '/categories': apiProxy('http://localhost:3000'),
      // Catalog endpoint hit by useCatalog() — without this, GET /connectors
      // hits the Vite SPA fallback and returns index.html, which the client
      // tries to use as the connector list (TypeError "filter is not a fn").
      '/connectors': apiProxy('http://localhost:3000'),
      // Platform admin API (event log, audit log, search, dashboard, etc.).
      // The SSE tail endpoint (/platform/event-log/stream) also lives under
      // this prefix; EventSource with withCredentials works through the Vite
      // proxy in dev.
      '/platform': apiProxy('http://localhost:3000'),
    },
  },
  };
});
