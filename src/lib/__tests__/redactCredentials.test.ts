import { describe, it, expect } from 'vitest';
import { redactCredentials } from '../redactCredentials';

describe('redactCredentials', () => {
  it('replaces values under sensitive keys with [redacted]', () => {
    const input = { apiKey: 'sk_live_123', name: 'Alice' };
    const out = redactCredentials(input) as Record<string, unknown>;
    expect(out['apiKey']).toBe('[redacted]');
    expect(out['name']).toBe('Alice');
  });

  it('is case-insensitive on key names', () => {
    const input = { Token: 'tok_live', SECRET: 'shhh', Authorization: 'Bearer x' };
    const out = redactCredentials(input) as Record<string, unknown>;
    expect(out['Token']).toBe('[redacted]');
    expect(out['SECRET']).toBe('[redacted]');
    expect(out['Authorization']).toBe('[redacted]');
  });

  it('recurses into nested plain objects', () => {
    const input = { data: { accessToken: 'eyJhbGci', publicField: 42 } };
    const out = redactCredentials(input) as { data: Record<string, unknown> };
    expect(out.data['accessToken']).toBe('[redacted]');
    expect(out.data['publicField']).toBe(42);
  });

  it('recurses into arrays', () => {
    const input = [{ password: 'hunter2', id: 1 }, { id: 2, url: 'https://x' }];
    const out = redactCredentials(input) as Array<Record<string, unknown>>;
    expect(out[0]!['password']).toBe('[redacted]');
    expect(out[0]!['id']).toBe(1);
    expect(out[1]!['url']).toBe('https://x');
  });

  it('does NOT traverse class instances (Error, AxiosError, etc)', () => {
    const err = new Error('boom');
    const result = redactCredentials(err);
    // Class instances pass through untouched; they are not plain objects.
    expect(result).toBe(err);
  });

  it('does NOT scrub the message string of an Error', () => {
    const err = new Error('token=sk_live_secret_here');
    const result = redactCredentials(err) as Error;
    // message-string scrubbing is out of scope per contract
    expect(result.message).toBe('token=sk_live_secret_here');
  });

  it('handles null and primitives gracefully', () => {
    expect(redactCredentials(null)).toBeNull();
    expect(redactCredentials(42)).toBe(42);
    expect(redactCredentials('hello')).toBe('hello');
    expect(redactCredentials(undefined)).toBeUndefined();
  });

  // W4.4 review #32 — `SENSITIVE_KEY_PATTERN` matches SUBSTRINGS, so every LLM
  // usage counter (`inputTokens`, `outputTokens`) and the `maxTokens` config
  // input matched `/token/i` and rendered as "[redacted]" in the run inspector.
  describe('benign LLM token-count keys are NOT redacted', () => {
    it.each([
      ['inputTokens', 512],
      ['outputTokens', 1024],
      ['maxTokens', 4096],
      ['totalTokens', 1536],
      ['promptTokens', 100],
      ['completionTokens', 200],
      ['maxOutputTokens', 8192],
      ['tokenCount', 42],
      ['tokensUsed', 42],
      ['tokenLimit', 200000],
      ['input_tokens', 512],
      ['cache_read_input_tokens', 64],
      ['cache_creation_input_tokens', 128],
      ['MAX_TOKENS', 4096],
      ['reasoningTokens', 300],
    ])('keeps %s visible', (key, value) => {
      const out = redactCredentials({ [key]: value }) as Record<string, unknown>;
      expect(out[key]).toBe(value);
    });

    it('keeps a whole LLM usage block visible', () => {
      const usage = { inputTokens: 12, outputTokens: 34, maxTokens: 4096 };
      expect(redactCredentials({ usage })).toEqual({ usage });
    });
  });

  describe('genuine credential keys are still redacted (no weakening)', () => {
    it.each([
      'token',
      'tokens',
      'accessToken',
      'refreshToken',
      'apiToken',
      'bearerToken',
      'idToken',
      'tokenSecret',
      'maxTokensSecret',
      'readToken',
      'writeToken',
      'tokenUrl',
      'access_token',
      'apiKey',
      'api_key',
      'authorization',
      'password',
      'credentials',
      'clientSecret',
    ])('redacts %s', (key) => {
      const out = redactCredentials({ [key]: 'sk-ant-real-secret-value' }) as Record<
        string,
        unknown
      >;
      expect(out[key]).toBe('[redacted]');
    });
  });

  it('handles an axios-style error body with a token field', () => {
    const payload = {
      apiKey: 'sk_live_ABC',
      response: {
        status: 401,
        data: {
          message: 'Unauthorized',
          accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.SECRET.sig',
        },
      },
    };
    const out = redactCredentials(payload) as {
      apiKey: unknown;
      response: { status: number; data: Record<string, unknown> };
    };
    expect(out.apiKey).toBe('[redacted]');
    expect(out.response.status).toBe(401);
    expect(out.response.data['accessToken']).toBe('[redacted]');
    // Non-sensitive fields untouched
    expect(out.response.data['message']).toBe('Unauthorized');
  });
});
