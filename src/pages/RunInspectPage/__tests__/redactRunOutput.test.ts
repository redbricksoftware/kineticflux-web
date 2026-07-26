import { describe, it, expect } from 'vitest';
import { redactRunPayload, redactToolPayload, redactRunText } from '../redactRunOutput';

const ANTHROPIC_KEY = 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789';
const SLACK_TOKEN = 'xoxb-1234567890abcdefghij';

// Fixed-length pure-hex fixtures for the reviewer's false-positive table —
// dashless UUID (32), git SHA-1 (40), SHA-256 / docker digest (64).
const HEX_32 = '0123456789abcdef0123456789abcdef';
const HEX_40 = '0123456789abcdef0123456789abcdef01234567';
const HEX_64 = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
// Not pure-hex (mixed case + base64 punctuation) — should still be a
// value-shape false positive class we accept on the value-scanning path,
// but is irrelevant on the key-only vertex-I/O path since that path never
// runs the value scan at all.
const BASE64_BLOB = 'QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVowMTIzNDU2Nzg5MDEyMzQ1Njc4OQ==';

describe('redactRunPayload — key-based ONLY (vertex I/O, component-authored keys)', () => {
  it('redacts a value stored under a sensitive key', () => {
    const out = redactRunPayload({ apiKey: 'sk_live_123', name: 'ok' }) as Record<string, unknown>;
    expect(out.apiKey).toBe('[redacted]');
    expect(out.name).toBe('ok');
  });

  it('a real secret STILL redacted when housed under a sensitive key name', () => {
    const out = redactRunPayload({ apiKey: ANTHROPIC_KEY }) as Record<string, unknown>;
    expect(out.apiKey).toBe('[redacted]');
  });

  it('does NOT redact a secret-shaped value under a non-sensitive key (WEB-SEC-005 over-redaction fix)', () => {
    const out = redactRunPayload({ config: ANTHROPIC_KEY, note: 'runs every morning' }) as Record<
      string,
      unknown
    >;
    expect(out.config).toBe(ANTHROPIC_KEY);
    expect(out.note).toBe('runs every morning');
  });

  it.each([
    ['dashless UUID (32-hex)', HEX_32],
    ['git SHA-1 (40-hex)', HEX_40],
    ['SHA-256 / docker digest (64-hex)', HEX_64],
    ['base64 blob', BASE64_BLOB],
  ])('does NOT redact a %s value under a non-sensitive key', (_label, value) => {
    const out = redactRunPayload({ digest: value }) as Record<string, unknown>;
    expect(out.digest).toBe(value);
  });

  it('keeps LLM usage counters and maxTokens visible on vertex I/O (W4.4 review #32)', () => {
    const out = redactRunPayload({
      maxTokens: 4096,
      result: { text: 'hi', inputTokens: 812, outputTokens: 96, apiKey: 'sk_live_x' },
    }) as { maxTokens: unknown; result: Record<string, unknown> };
    expect(out.maxTokens).toBe(4096);
    expect(out.result.inputTokens).toBe(812);
    expect(out.result.outputTokens).toBe(96);
    expect(out.result.apiKey).toBe('[redacted]');
  });

  it('recurses into nested objects and arrays, key-based only', () => {
    const out = redactRunPayload({
      result: { token: 'abc', items: [{ apiKey: 'shh' }, { note: ANTHROPIC_KEY }] },
    }) as { result: { token: unknown; items: Array<Record<string, unknown>> } };
    expect(out.result.token).toBe('[redacted]');
    expect(out.result.items[0]!.apiKey).toBe('[redacted]');
    // Value-shaped secret under an innocuous key survives on this path.
    expect(out.result.items[1]!.note).toBe(ANTHROPIC_KEY);
  });

  it('passes through non-object primitives unchanged', () => {
    expect(redactRunPayload(200)).toBe(200);
    expect(redactRunPayload(null)).toBeNull();
    expect(redactRunPayload(undefined)).toBeUndefined();
    expect(redactRunPayload('ok')).toBe('ok');
    // No value pass at all on this path — even a top-level secret-shaped
    // string is untouched (only object/array KEYS are ever inspected).
    expect(redactRunPayload(ANTHROPIC_KEY)).toBe(ANTHROPIC_KEY);
  });
});

describe('redactToolPayload — key-based AND value-shape (StepsTab tool blocks, vendor/LLM-controlled keys)', () => {
  it('redacts a value stored under a sensitive key', () => {
    const out = redactToolPayload({ apiKey: 'sk_live_123', name: 'ok' }) as Record<string, unknown>;
    expect(out.apiKey).toBe('[redacted]');
    expect(out.name).toBe('ok');
  });

  it('redacts a secret-shaped VALUE even under an innocuous key (value-based)', () => {
    const out = redactToolPayload({ config: ANTHROPIC_KEY, note: 'runs every morning' }) as Record<
      string,
      unknown
    >;
    expect(out.config).toBe('[redacted]');
    expect(out.note).toBe('runs every morning');
  });

  it('recurses into nested objects and arrays for both signals', () => {
    const out = redactToolPayload({
      result: { token: 'abc', items: [{ value: SLACK_TOKEN }, { value: 'plain' }] },
    }) as { result: { token: unknown; items: Array<{ value: unknown }> } };
    expect(out.result.token).toBe('[redacted]');
    expect(out.result.items[0]!.value).toBe('[redacted]');
    expect(out.result.items[1]!.value).toBe('plain');
  });

  it('does not flag a canonical (dashed) UUID as a secret', () => {
    const uuid = '018f4e2a-1b2c-7d3e-8f90-1a2b3c4d5e6f';
    const out = redactToolPayload({ connectionId: uuid }) as Record<string, unknown>;
    expect(out.connectionId).toBe(uuid);
  });

  it.each([
    ['dashless UUID (32-hex)', HEX_32],
    ['git SHA-1 (40-hex)', HEX_40],
    ['SHA-256 / docker digest (64-hex)', HEX_64],
  ])('does NOT redact a %s value under a non-sensitive key (local hex-digest exemption)', (_label, value) => {
    const out = redactToolPayload({ digest: value }) as Record<string, unknown>;
    expect(out.digest).toBe(value);
  });

  it('a real secret STILL redacted under a non-sensitive key even though hex digests are exempt', () => {
    const out = redactToolPayload({ note: ANTHROPIC_KEY }) as Record<string, unknown>;
    expect(out.note).toBe('[redacted]');
  });

  it('passes through non-object primitives unchanged', () => {
    expect(redactToolPayload(200)).toBe(200);
    expect(redactToolPayload(null)).toBeNull();
    expect(redactToolPayload(undefined)).toBeUndefined();
    expect(redactToolPayload('ok')).toBe('ok');
  });

  it('redacts a top-level secret-shaped string payload', () => {
    expect(redactToolPayload(ANTHROPIC_KEY)).toBe('[redacted]');
  });

  it('does not redact a top-level hex-digest string payload', () => {
    expect(redactToolPayload(HEX_64)).toBe(HEX_64);
  });
});

describe('redactRunText', () => {
  it('masks a secret-shaped token embedded in freeform text', () => {
    const out = redactRunText(`Using key ${ANTHROPIC_KEY} for this call.`);
    expect(out).not.toContain(ANTHROPIC_KEY);
    expect(out).toContain('[redacted]');
    expect(out).toContain('Using key');
    expect(out).toContain('for this call.');
  });

  it('masks a token even with adjacent punctuation', () => {
    const out = redactRunText(`token: ${SLACK_TOKEN}, done`);
    expect(out).not.toContain(SLACK_TOKEN);
    expect(out).toContain('[redacted]');
  });

  it('masks a vendor-prefixed key embedded MID-STRING inside a URL query param (substring pass, not per-token)', () => {
    const text =
      'Fetching https://api.example.com/oauth/callback?api_key=' +
      ANTHROPIC_KEY +
      '&state=xyz123 for auth.';
    const out = redactRunText(text);
    expect(out).not.toContain(ANTHROPIC_KEY);
    expect(out).toContain('[redacted]');
    // Surrounding URL scaffolding survives — only the secret span is masked.
    expect(out).toContain('https://api.example.com/oauth/callback?api_key=');
    expect(out).toContain('&state=xyz123');
    expect(out).toContain('Fetching');
    expect(out).toContain('for auth.');
  });

  it('leaves ordinary prose untouched', () => {
    const text = 'The result was successful and the flow completed.';
    expect(redactRunText(text)).toBe(text);
  });

  it('leaves a canonical UUID in text untouched', () => {
    const text = 'Vertex 018f4e2a-1b2c-7d3e-8f90-1a2b3c4d5e6f finished.';
    expect(redactRunText(text)).toBe(text);
  });

  it.each([
    ['dashless UUID (32-hex)', HEX_32],
    ['git SHA-1 (40-hex)', HEX_40],
    ['SHA-256 / docker digest (64-hex)', HEX_64],
  ])('leaves a bare %s token in text untouched (local hex-digest exemption)', (_label, value) => {
    const text = `Resolved commit ${value} successfully.`;
    expect(redactRunText(text)).toBe(text);
  });
});
