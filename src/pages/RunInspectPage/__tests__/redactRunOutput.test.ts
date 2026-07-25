import { describe, it, expect } from 'vitest';
import { redactRunPayload, redactRunText } from '../redactRunOutput';

const ANTHROPIC_KEY = 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789';
const SLACK_TOKEN = 'xoxb-1234567890abcdefghij';

describe('redactRunPayload', () => {
  it('redacts a value stored under a sensitive key (key-based, delegates to redactCredentials)', () => {
    const out = redactRunPayload({ apiKey: 'sk_live_123', name: 'ok' }) as Record<string, unknown>;
    expect(out.apiKey).toBe('[redacted]');
    expect(out.name).toBe('ok');
  });

  it('redacts a secret-shaped VALUE even under an innocuous key (value-based)', () => {
    const out = redactRunPayload({ config: ANTHROPIC_KEY, note: 'runs every morning' }) as Record<
      string,
      unknown
    >;
    expect(out.config).toBe('[redacted]');
    expect(out.note).toBe('runs every morning');
  });

  it('recurses into nested objects and arrays for both signals', () => {
    const out = redactRunPayload({
      result: { token: 'abc', items: [{ value: SLACK_TOKEN }, { value: 'plain' }] },
    }) as { result: { token: unknown; items: Array<{ value: unknown }> } };
    expect(out.result.token).toBe('[redacted]');
    expect(out.result.items[0]!.value).toBe('[redacted]');
    expect(out.result.items[1]!.value).toBe('plain');
  });

  it('does not flag a canonical UUID as a secret', () => {
    const uuid = '018f4e2a-1b2c-7d3e-8f90-1a2b3c4d5e6f';
    const out = redactRunPayload({ connectionId: uuid }) as Record<string, unknown>;
    expect(out.connectionId).toBe(uuid);
  });

  it('passes through non-object primitives unchanged', () => {
    expect(redactRunPayload(200)).toBe(200);
    expect(redactRunPayload(null)).toBeNull();
    expect(redactRunPayload(undefined)).toBeUndefined();
    expect(redactRunPayload('ok')).toBe('ok');
  });

  it('redacts a top-level secret-shaped string payload', () => {
    expect(redactRunPayload(ANTHROPIC_KEY)).toBe('[redacted]');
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

  it('leaves ordinary prose untouched', () => {
    const text = 'The result was successful and the flow completed.';
    expect(redactRunText(text)).toBe(text);
  });

  it('leaves a canonical UUID in text untouched', () => {
    const text = 'Vertex 018f4e2a-1b2c-7d3e-8f90-1a2b3c4d5e6f finished.';
    expect(redactRunText(text)).toBe(text);
  });
});
