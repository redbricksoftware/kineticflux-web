import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import path from 'node:path';
import type { ProxyOptions, Plugin } from 'vite';
import type { IncomingMessage } from 'node:http';
import { assertSecureSseBase, deriveSseGatewayOrigin, deriveApiOrigin } from './src/config/viteEnvGuard.ts';

// SECURITY (audit web-M4): the MSW service worker (`public/mockServiceWorker.js`)
// is shipped only when VITE_USE_MOCKS=true. In a real prod build the file
// would otherwise be served at /mockServiceWorker.js — a footgun for
// extension/MITM-driven worker registration and a structural-info leak via
// hardcoded mock users. Strip it post-build unless mocks are explicitly on.
function dropMockServiceWorkerPlugin(useMocks: boolean): Plugin {
  return {
    name: 'kf-drop-msw-worker',
    apply: 'build',
    closeBundle() {
      if (useMocks) return;
      const target = path.resolve(import.meta.dirname, 'dist', 'mockServiceWorker.js');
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

// A chunk that only some routes need gets into the first load by one static import, or by a shared
// dependency that the bundler puts into it, and nothing else shows it (web-062-01, web-062-02).
function keepOutOfFirstLoadPlugin(names: string[]): Plugin {
  return {
    name: 'kf-first-load',
    apply: 'build',
    generateBundle(_options, bundle) {
      const parent = new Map<string, string | null>();
      const visit = (file: string, from: string | null) => {
        const chunk = bundle[file];
        if (chunk?.type !== 'chunk' || parent.has(file)) return;
        parent.set(file, from);
        chunk.imports.forEach((imp) => visit(imp, file));
      };
      for (const chunk of Object.values(bundle)) if (chunk.type === 'chunk' && chunk.isEntry) visit(chunk.fileName, null);
      const chainOf = (file: string): string => {
        const parts: string[] = [];
        let cur: string | null | undefined = file;
        while (cur) {
          parts.unshift(cur);
          cur = parent.get(cur);
        }
        return parts.join(' -> ');
      };
      const wrong = [...parent.keys()].filter((file) => {
        const chunk = bundle[file];
        return chunk?.type === 'chunk' && names.includes(chunk.name);
      });
      if (wrong.length > 0) this.error(`Every visitor would load ${wrong.map(chainOf).join('; ')} before the first page shows`);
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

/** Mock mode: answer API requests that no mock took with 501 instead of the SPA page. */
function refuseUnmockedApiPlugin(enabled: boolean): Plugin {
  return {
    name: 'refuse-unmocked-api',
    configureServer(server) {
      if (!enabled) return;
      server.middlewares.use((req, res, next) => {
        const isPage = req.method === 'GET' && (req.headers.accept ?? '').includes('text/html');
        if (isPage || !/^\/(auth|admin|organizations|templates|categories|connectors|platform)(\/|\?|$)/.test(req.url ?? '')) return next();
        res.statusCode = 501;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ message: `No mock for ${req.method} ${req.url}` }));
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // Vite does NOT populate process.env from .env files — read via loadEnv so the
  // security checks below actually see .env-configured values (#79/#80/#19/#96).
  const env = loadEnv(mode, process.cwd()); // default 'VITE_' prefix

  // SECURITY: refuse a cleartext effective SSE base in a production build — the
  // EventSource carries bearer tokens. Checks the same base the SSE hooks use.
  assertSecureSseBase(env, mode);

  // Dev connect-src origins (derived, not hard-coded, so a non-default API port
  // or gateway origin stays self-consistent). #96
  const sseGatewayOrigin = deriveSseGatewayOrigin(env);
  const apiOrigin = deriveApiOrigin(env);

  return {
  plugins: [react(), tailwindcss(), refuseUnmockedApiPlugin(env.VITE_USE_MOCKS === 'true'), dropMockServiceWorkerPlugin(env.VITE_USE_MOCKS === 'true'), serveManualDirIndexPlugin(), keepOutOfFirstLoadPlugin(['vendor-charts', 'vendor-zxcvbn', 'vendor-xyflow', 'vendor-d3', 'vendor-yaml'])],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        // PERF (code-review T0.3): split the heaviest vendor trees into their
        // own chunks so they are only fetched by the routes that use them
        // instead of bloating the first-paint entry chunk.
        //
        // The order counts. A group also takes the dependencies of its modules that no
        // group before it has, so what they share comes first: with React in the group of
        // the charts, every page loaded the charts (web-062-01). `manualChunks` is one
        // single group for the bundler and cannot say this.
        codeSplitting: {
          groups: [
            { name: 'vendor-react', test: /[\\/]node_modules[\\/](react|react-dom|scheduler|use-sync-external-store|zustand)[\\/]/ },
            // Shared by the charts and the xyflow canvas.
            { name: 'vendor-d3', test: /[\\/]node_modules[\\/]d3-/ },
            // Canvas: xyflow + its dagre auto-layout dep.
            { name: 'vendor-xyflow', test: /[\\/]node_modules[\\/](@xyflow[\\/]react|(@dagrejs[\\/])?dagre(-d3)?)[\\/]/ },
            // Dashboards/usage only.
            { name: 'vendor-charts', test: /[\\/]node_modules[\\/]@tanstack[\\/]charts[\\/]/ },
            // Password strength with its dictionaries: only pages with a new password.
            { name: 'vendor-zxcvbn', test: /[\\/]node_modules[\\/]@zxcvbn-ts[\\/]/ },
            // YAML import/export: template + flow YAML round-trips.
            { name: 'vendor-yaml', test: /[\\/]node_modules[\\/]js-yaml[\\/]/ },
          ],
        },
      },
    },
    // Keep a meaningful budget. The largest legitimate post-split chunk is
    // `vendor-zxcvbn` (~1.7 MB — the zxcvbn password-strength language
    // dictionaries, now isolated to their own chunk instead of bloating the
    // entry). Set the warning just above it so the known-large isolated vendor
    // doesn't false-alarm. It is not part of the first load
    // (keepOutOfFirstLoadPlugin); only the pages with a new password have it.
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
        `connect-src 'self' ws: ${apiOrigin}${sseGatewayOrigin ? ` ${sseGatewayOrigin}` : ''}`,
        "frame-ancestors 'none'",
        "object-src 'none'",
        "base-uri 'self'",
      ].join('; '),
      'X-Frame-Options': 'DENY',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin',
    },
    // Proxy API routes to svc in dev when VITE_USE_MOCKS is not 'true' so the
    // FE can hit real APIs at relative paths (avoids CORS and matches the mock-
    // mode URL shape exactly). In mock mode there is no proxy: a request without
    // a mock must not reach whatever API happens to run on this machine.
    proxy: env.VITE_USE_MOCKS === 'true' ? undefined : {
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
