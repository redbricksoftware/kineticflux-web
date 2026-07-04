// Guard for WEB-SEC-008: the heap-access-token XSS mitigation
// (src/auth/authStore.ts) depends on a production CSP applied at the edge.
// That policy is committed at deploy/response-headers-policy.json (documented
// in deploy/production-csp.md). This test fails CI if the artifact goes
// missing, or if its script-src is ever loosened back toward 'unsafe-inline',
// so the control stays verifiable in-repo.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '../../..');
const policyJsonPath = path.join(repoRoot, 'deploy/response-headers-policy.json');
const policyDocPath = path.join(repoRoot, 'deploy/production-csp.md');
const authStorePath = path.join(repoRoot, 'src/auth/authStore.ts');

interface ResponseHeadersPolicyFile {
  ResponseHeadersPolicyConfig: {
    Name: string;
    SecurityHeadersConfig: {
      ContentSecurityPolicy: { Override: boolean; ContentSecurityPolicy: string };
      FrameOptions?: { Override: boolean; FrameOption: string };
      ContentTypeOptions?: { Override: boolean };
      StrictTransportSecurity?: { Override: boolean; AccessControlMaxAgeSec: number };
    };
  };
}

function parseCspDirectives(csp: string): Map<string, string[]> {
  const directives = new Map<string, string[]>();
  for (const segment of csp.split(';')) {
    const tokens = segment.trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;
    const [name, ...values] = tokens;
    if (!name) continue;
    directives.set(name.toLowerCase(), values);
  }
  return directives;
}

describe('production CSP deploy artifact (WEB-SEC-008)', () => {
  const raw = readFileSync(policyJsonPath, 'utf8');
  const policy = JSON.parse(raw) as ResponseHeadersPolicyFile;
  const security = policy.ResponseHeadersPolicyConfig.SecurityHeadersConfig;
  const csp = security.ContentSecurityPolicy.ContentSecurityPolicy;
  const directives = parseCspDirectives(csp);

  it('commits a non-trivial CloudFront response-headers policy', () => {
    expect(policy.ResponseHeadersPolicyConfig.Name).toBeTruthy();
    expect(security.ContentSecurityPolicy.Override).toBe(true);
    expect(csp.length).toBeGreaterThan(100);
    expect(directives.size).toBeGreaterThanOrEqual(10);
  });

  it('locks script-src to self with no inline/eval escape hatches', () => {
    const scriptSrc = directives.get('script-src');
    expect(scriptSrc).toBeDefined();
    expect(scriptSrc).toContain("'self'");
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(scriptSrc).not.toContain("'unsafe-eval'");
    expect(scriptSrc).not.toContain('*');
    expect(scriptSrc?.some((v) => v.startsWith('http:'))).toBe(false);
  });

  it('sets a deny-by-default baseline', () => {
    expect(directives.get('default-src')).toEqual(["'self'"]);
    expect(directives.get('object-src')).toEqual(["'none'"]);
    expect(directives.get('base-uri')).toEqual(["'self'"]);
    expect(directives.get('form-action')).toEqual(["'self'"]);
  });

  it('forbids embedding (clickjacking) via CSP and X-Frame-Options', () => {
    expect(directives.get('frame-ancestors')).toEqual(["'none'"]);
    expect(security.FrameOptions?.FrameOption).toBe('DENY');
  });

  it('allows the svc API and SSE-gateway origins in connect-src', () => {
    const connectSrc = directives.get('connect-src');
    expect(connectSrc).toBeDefined();
    expect(connectSrc).toContain("'self'");
    // At least one explicit HTTPS origin for the API/SSE split-origin case;
    // every non-keyword entry must be HTTPS.
    const origins = connectSrc?.filter((v) => !v.startsWith("'")) ?? [];
    expect(origins.length).toBeGreaterThanOrEqual(2);
    expect(origins.every((v) => v.startsWith('https://'))).toBe(true);
  });

  it('keeps the non-CSP hardening headers', () => {
    expect(security.ContentTypeOptions?.Override).toBe(true);
    expect(security.StrictTransportSecurity?.AccessControlMaxAgeSec).toBeGreaterThanOrEqual(
      31536000,
    );
  });

  it('is documented, and cross-referenced from the authStore token-model comment', () => {
    const doc = readFileSync(policyDocPath, 'utf8');
    expect(doc).toContain('response-headers-policy.json');
    expect(doc).toContain('script-src');

    const authStore = readFileSync(authStorePath, 'utf8');
    expect(authStore).toContain('deploy/production-csp.md');
  });
});
