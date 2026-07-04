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

// DEV PARITY: Vite's dev `servePublicMiddleware` only serves explicit file
// paths it indexed under `public/` — it has `public/manual/index.html` but not
// the bare directory `/manual/`. A request to `/manual/` therefore misses the
// public-files set and falls through to the SPA fallback (React Router → 404).
// Production static hosts (nginx `try_files $uri $uri/`, S3/CloudFront index
// documents) resolve `/manual/` → `manual/index.html` automatically, and the
// generated manual links to itself as `/manual/`. Rewrite the bare directory
// request to its index in dev so the link works and dev matches prod.
function serveManualDirIndexPlugin(): Plugin {
  return {
    name: 'kf-manual-dir-index',
    apply: 'serve',
    configureServer(server) {
      // Added directly (not returned) so it runs BEFORE Vite's internal
      // servePublicMiddleware — the rewritten URL then hits the public serve.
      server.middlewares.use((req, _res, next) => {
        if (req.url) {
          const qIndex = req.url.indexOf('?');
          const pathname = qIndex === -1 ? req.url : req.url.slice(0, qIndex);
          const query = qIndex === -1 ? '' : req.url.slice(qIndex);
          if (pathname === '/manual' || pathname === '/manual/') {
            req.url = '/manual/index.html' + query;
          }
        }
        next();
      });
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

  // web-01-F7: include the SSE gateway origin in dev connect-src so SSE works
  // when VITE_SSE_GATEWAY_URL is configured on a distinct origin (e.g. a local
  // dev instance on a different port). Without this entry the browser blocks the
  // EventSource connection with a CSP violation. The prod CSP must include the
  // gateway origin too — see the deployment runbook (docs/security-audit/).
  const sseGatewayOrigin = (() => {
    const raw = process.env.VITE_SSE_GATEWAY_URL ?? '';
    if (!raw) return '';
    try {
      const { origin } = new URL(raw);
      // Same origin as the Vite dev server is already covered by 'self'.
      return origin === 'http://localhost:5173' ? '' : origin;
    } catch {
      return '';
    }
  })();

  return {
  plugins: [react(), tailwindcss(), dropMockServiceWorkerPlugin(), serveManualDirIndexPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        // PERF (code-review T0.3): split the heaviest vendor trees into their
        // own chunks so they are only fetched by the routes that use them
        // (canvas, charts, password-strength signup, jwt decode, yaml import)
        // instead of bloating the first-paint entry chunk. Vite 8 is
        // rolldown-based but honors the classic function-form `manualChunks`
        // via its Rollup-compat layer — verified empirically by confirming
        // each chunk below actually emits into dist/assets/.
        manualChunks(id: string) {
          if (!id.includes('node_modules')) return undefined;
          // Canvas: xyflow + its dagre auto-layout dep. Only /flows/:id and
          // the platform flow viewer pull this.
          if (id.includes('@xyflow/react') || id.includes('/dagre/') || id.includes('/dagre-d3')) {
            return 'vendor-xyflow';
          }
          // Charts: recharts (+ its d3 transitive subtree). Dashboards/usage.
          if (id.includes('/recharts/') || id.includes('/victory-vendor/') || id.includes('/d3-')) {
            return 'vendor-recharts';
          }
          // Password-strength: zxcvbn core + its language dictionaries are
          // large and only needed on signup/reset password fields.
          if (id.includes('@zxcvbn-ts')) {
            return 'vendor-zxcvbn';
          }
          // JWT decode (jose) — auth bootstrap only.
          if (id.includes('/jose/')) {
            return 'vendor-jose';
          }
          // YAML import/export — template + flow YAML round-trips only.
          if (id.includes('/js-yaml/')) {
            return 'vendor-yaml';
          }
          return undefined;
        },
      },
    },
    // Keep a meaningful budget. The largest legitimate post-split chunk is
    // `vendor-zxcvbn` (~1.7 MB — the zxcvbn password-strength language
    // dictionaries, now isolated to their own chunk instead of bloating the
    // entry). Set the warning just above it so the known-large isolated vendor
    // doesn't false-alarm, while any NEW bloat past this point still surfaces
    // as a regression. (Follow-up: dynamic-import zxcvbn inside
    // PasswordStrengthField to defer it off the eager login path — out of
    // scope for this routes/vite-config task.)
    chunkSizeWarningLimit: 1800,
  },
  server: {
    // SECURITY (audit web-M1, web-M2): apply CSP + clickjacking headers in
    // dev so the dev surface matches what the CDN must emit in prod. The
    // canonical PRODUCTION policy is committed at
    // deploy/response-headers-policy.json (see deploy/production-csp.md;
    // WEB-SEC-008) — this dev variant mirrors its shape but must stay looser
    // (script-src 'unsafe-inline' for HMR, ws:/localhost in connect-src).
    headers: {
      'Content-Security-Policy': [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline'", // Vite injects HMR scripts inline in dev
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com",
        "img-src 'self' data: blob:",
        `connect-src 'self' ws: http://localhost:3000${sseGatewayOrigin ? ` ${sseGatewayOrigin}` : ''}`,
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
