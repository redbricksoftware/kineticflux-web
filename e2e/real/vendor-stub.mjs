#!/usr/bin/env node
/**
 * Loopback vendor stub + minimal token-svc responder for real-stack browser tests.
 *
 * Listens on VENDOR_HOST, an address of this machine (see run.sh).
 *
 * Vendor endpoints (recorded in memory):
 *   GET  /health         -> 200 { ok: true } (not recorded)
 *   GET  /requests       -> 200 recorded requests (not recorded)
 *   POST /reset          -> 200 clears recorded requests (not recorded)
 *   ANY  /echo           -> 200 echoes method, headers, body
 *   ANY  /fail-503       -> 503 { error: 'upstream unavailable' }
 *   ANY  /slow/:ms       -> delays up to 60_000 ms; records closedEarly if client aborts
 *
 * Minimal token-svc stub (not recorded in /requests):
 *   /token-svc/v1/*      -> unconfigured/allow verdicts so svc boots cleanly without port 3001
 */
import http from 'node:http';
import { randomUUID } from 'node:crypto';

const HOST = process.env.VENDOR_HOST || '127.0.0.1';
const PORT = Number(process.env.VENDOR_PORT || '19090');
const MAX_SLOW_MS = 60_000;

/** @type {Array<Record<string, unknown>>} */
const recorded = [];

function sendJson(res, status, payload) {
  if (res.writableEnded || res.destroyed) return;
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 2 * 1024 * 1024) {
        reject(new Error('request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function parseMaybeJson(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function handleTokenSvc(req, res, pathname) {
  if (/^\/token-svc\/v1\/admin\/organizations\/[^/]+\/credit\/check$/.test(pathname)) {
    return sendJson(res, 200, { configured: false, canProceed: true });
  }
  if (/^\/token-svc\/v1\/admin\/organizations\/[^/]+\/credit\/reserve$/.test(pathname)) {
    return sendJson(res, 200, { configured: false, canProceed: true, reservationId: null });
  }
  if (/^\/token-svc\/v1\/admin\/organizations\/[^/]+\/credit\/(extend|consume|release)$/.test(pathname)) {
    return sendJson(res, 200, { ok: true });
  }
  if (pathname === '/token-svc/v1/admin/usage') {
    return sendJson(res, 200, { id: `stub-usage-${randomUUID()}` });
  }
  if (pathname === '/token-svc/v1/admin/meter-events') {
    return sendJson(res, 200, { id: `stub-meter-${randomUUID()}` });
  }
  if (pathname === '/token-svc/v1/admin/organizations' && req.method === 'POST') {
    return sendJson(res, 201, { id: randomUUID() });
  }
  if (/^\/token-svc\/v1\/admin\/organizations\/[^/]+\/webhooks$/.test(pathname) && req.method === 'PUT') {
    return sendJson(res, 200, { ok: true });
  }
  if (pathname.startsWith('/token-svc/v1/catalog/')) {
    return sendJson(res, 200, []);
  }
  return sendJson(res, 404, { code: 'NOT_FOUND', message: `No token-svc stub for ${req.method} ${pathname}` });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);
  const pathname = url.pathname;

  if (pathname.startsWith('/token-svc/')) {
    req.resume();
    return handleTokenSvc(req, res, pathname);
  }

  if (pathname === '/health' && req.method === 'GET') {
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/requests' && req.method === 'GET') {
    return sendJson(res, 200, recorded);
  }

  if (pathname === '/reset' && req.method === 'POST') {
    recorded.length = 0;
    return sendJson(res, 200, { ok: true });
  }

  let rawBody;
  try {
    rawBody = await readBody(req);
  } catch (err) {
    return sendJson(res, 413, { error: err instanceof Error ? err.message : 'body read failed' });
  }

  const parsedBody = parseMaybeJson(rawBody);

  if (pathname === '/echo') {
    const entry = {
      id: randomUUID(),
      method: req.method || 'GET',
      path: pathname + url.search,
      headers: req.headers,
      body: parsedBody,
      rawBody,
      receivedAt: new Date().toISOString(),
    };
    recorded.push(entry);
    return sendJson(res, 200, {
      ok: true,
      id: entry.id,
      method: entry.method,
      path: entry.path,
      headers: entry.headers,
      body: parsedBody,
    });
  }

  if (pathname === '/fail-503') {
    recorded.push({
      id: randomUUID(),
      method: req.method || 'GET',
      path: pathname + url.search,
      headers: req.headers,
      body: parsedBody,
      rawBody,
      receivedAt: new Date().toISOString(),
      status: 503,
    });
    return sendJson(res, 503, { error: 'upstream unavailable' });
  }

  const slowMatch = /^\/slow\/(\d+)$/.exec(pathname);
  if (slowMatch) {
    const requested = Number.parseInt(slowMatch[1], 10);
    const delayedMs = Math.max(0, Math.min(MAX_SLOW_MS, Number.isFinite(requested) ? requested : 0));
    const entry = {
      id: randomUUID(),
      method: req.method || 'GET',
      path: pathname + url.search,
      headers: req.headers,
      body: parsedBody,
      rawBody,
      startedAt: new Date().toISOString(),
      delayedMs,
      completed: false,
      closedEarly: false,
      closedAt: null,
    };
    recorded.push(entry);

    let finished = false;
    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      entry.completed = true;
      sendJson(res, 200, { ok: true, id: entry.id, delayedMs, body: parsedBody });
    }, delayedMs);

    const markClosed = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      entry.closedEarly = true;
      entry.closedAt = new Date().toISOString();
    };
    req.on('close', markClosed);
    res.on('close', () => {
      if (!res.writableEnded) markClosed();
    });
    return;
  }

  return sendJson(res, 404, { error: `Unknown vendor stub path: ${pathname}` });
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2_000).unref();
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

server.listen(PORT, HOST, () => {
  process.stdout.write(JSON.stringify({ msg: 'vendor_stub_ready', host: HOST, port: PORT }) + '\n');
});
