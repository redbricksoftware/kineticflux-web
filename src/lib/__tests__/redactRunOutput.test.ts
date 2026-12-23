import { describe, it, expect } from 'vitest';
import { redactRunPayload, redactToolPayload, redactRunText } from '@/lib/redactRunOutput';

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

  // W4.4 review #33 — the prefix-less entropy fallback flagged ANY 32+ char
  // token in the allowed charset, so ordinary long identifiers, error codes and
  // paths in an agent's answer (the highest-value content on the Steps tab)
  // came out as "[redacted]".
  it.each(['?jwt=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U&x=1', 'Bearer abcdef12', `Bearer ${'abcdefghij'.repeat(2)}`])('redacts the token in %s', (text) => {
    expect(redactRunText(text)).toMatch(/^(\?jwt=\[redacted\]&x=1|\[redacted\])$/);
  });

  describe('ordinary long identifiers, error codes and paths survive (#33)', () => {
    it.each([
      ['camelCase identifier', 'ThisIsAVeryLongCamelCaseIdentifierName'],
      ['kebab package id', 'kineticflux-connector-salesforce-oauth2'],
      ['snake_case prose', 'The_quick_brown_fox_jumps_over_lazydog'],
      ['mixed id + hex fragments', 'organizations-3f2a-runs-9d1c-inspect-x'],
      ['SCREAMING_SNAKE error code', 'CONNECTOR_INSTANCE_CREDENTIALS_NOT_RESOLVED'],
      ['source path', 'src/pages/RunInspectPage/StepsTab/renderers/ErrorRenderer.tsx'],
      ['repo URL', 'https://github.com/redbricksoftware/kineticflux-svc'],
      ['hostname', 'salesforce.sandbox.my.example-company.internal'],
      ['host of three long parts (web-054-02)', 'analytics.production.example-corp.com'],
      ['path of fields (web-054-02)', 'response.customer.shippingAddress'],
      ['word after Bearer (web-054-02)', 'Bearer authentication'],
    ])('leaves a %s untouched', (_label, value) => {
      const text = `Resolved ${value} while running.`;
      expect(redactRunText(text)).toBe(text);
    });

    it('leaves an API route containing two canonical UUIDs untouched', () => {
      const text =
        'Called /organizations/9f3b2c1a-4d5e-6f7a-8b9c-0d1e2f3a4b5c' +
        '/runs/018f4e2a-1b2c-7d3e-8f90-1a2b3c4d5e6f/inspect for the trace.';
      expect(redactRunText(text)).toBe(text);
    });
  });

  describe('realistic prefix-less secrets are STILL redacted (#33 must not weaken)', () => {
    it.each([
      ['base64 of random bytes', 'XKLfPofxbT+DmVZsdlI7cu0JHcEhDly3UpzwocFdsj8='],
      ['base64url of random bytes', 'quYlxcICD8g2qhatwCMFX_Zy8S1kaCI-zk_z-_u29kw'],
      ['base64 of ASCII text', 'dGhpcyBpcyBhIHZlcnkgc2VjcmV0IHRva2VuIHZhbHVlIGhlcmUgb2s='],
      ['dense mixed-case alnum', 'xK7pQ2mZ9vR4tY6uI8oP1aS3dF5gH0jK2lZ4xC6v'],
      ['upper+digit alnum', 'A1B2C3D4E5F6G7H8I9J0KLMNOPQRSTUVWXYZABCD'],
      ['50-char hex (non-digest length)', 'be4f7b84a0f46f3c964647435af1c850b1dbdccfb283a866Zz'],
    ])('masks a %s', (_label, value) => {
      const out = redactRunText(`Using ${value} now.`);
      expect(out).not.toContain(value);
      expect(out).toContain('[redacted]');
    });

    it('does not let the prose exemption override a vendor-prefixed shape', () => {
      // `Bearer sometokenvalue…` decomposes into real words, so the prose
      // heuristic alone would exempt it — the vendor pass must still win.
      const out = redactRunText('Header was Bearer sometokenvaluethatlookswordy12345 here.');
      expect(out).not.toContain('sometokenvaluethatlookswordy12345');
      expect(out).toContain('[redacted]');
    });
  });

  it('preserves punctuation adjacent to a redacted token (#33 secondary)', () => {
    const secret = 'xK7pQ2mZ9vR4tY6uI8oP1aS3dF5gH0jK2lZ4xC6v';
    expect(redactRunText(`(${secret}),`)).toBe('([redacted]),');
  });

  const UNKNOWN_40 = 'aB3dE5fG7hJ9kL1mN3pQ5rS7tU9vW1xY3zA5bC7d';
  it.each([
    ['in quotes after a colon', (key: string) => `{"error":"bad key","value":"${key}"}`],
    ['directly after a quote', (key: string) => `refused:'${key}'`],
    ['in escaped quotes', (key: string) => `{\\"value\\":\\"${key}\\"}`],
    ['in guillemets', (key: string) => `clé«${key}»`],
    ['in the query of a URL', (key: string) => `GET https://api.example.com/v1?x=1&k:${key}&y=2`],
  ])('masks an unknown key %s (web-920-03)', (_where, text) => {
    expect(redactRunText(text(UNKNOWN_40))).toBe(text('[redacted]'));
  });

  it.each(['sk-proj-', 'sk-svcacct-', 'sk-admin-'])('masks a %s key wherever it stands (web-920-03)', (prefix) => {
    const key = `${prefix}Ab1_Cd2-Ef3_Gh4-Ij5_Kl6-Mn7`;
    expect(redactRunText(`no access:"${key}".`)).toBe('no access:"[redacted]".');
    expect(redactRunText(`https://x.io/?k=${key}&y=1`)).toBe('https://x.io/?k=[redacted]&y=1');
  });

  it('leaves an all-punctuation token untouched', () => {
    expect(redactRunText('-- ... !')).toBe('-- ... !');
  });
});

// web-903-03: what says itself that a secret follows, whatever the secret looks like.
describe('secrets marked by what stands around them', () => {
  it.each([
    // user information of URLs and connection strings
    ['GET https://admin:hunter2@db.internal/x failed', 'GET https://admin:[redacted]@db.internal/x failed'],
    ['postgres://app:p@ss:w0rd@db:5432/app?sslmode=require', 'postgres://app:[redacted]@db:5432/app?sslmode=require'],
    ['redis://:hunter2@cache:6379/0', 'redis://:[redacted]@cache:6379/0'],
    ['mongodb+srv://u:pw@a.example.net,b.example.net/x', 'mongodb+srv://u:[redacted]@a.example.net,b.example.net/x'],
    ['"amqps://svc:hunter2@mq/vhost"', '"amqps://svc:[redacted]@mq/vhost"'],
    ['Server=db;Database=app;User Id=sa;Password=my secret 1;Encrypt=true', 'Server=db;Database=app;User Id=sa;Password=[redacted];Encrypt=true'],
    ['host=db user=app password=hunter2 dbname=app', 'host=db user=app password=[redacted] dbname=app'],
    ['AccountName=files;AccountKey=abc/+1==;EndpointSuffix=core.windows.net', 'AccountName=files;AccountKey=[redacted];EndpointSuffix=core.windows.net'],
    ['Endpoint=sb://x/;SharedAccessKeyName=Root;SharedAccessKey=abc1=', 'Endpoint=sb://x/;SharedAccessKeyName=Root;SharedAccessKey=[redacted]'],
    // headers
    ['Authorization: Basic dXNlcjpwYXNz', 'Authorization: [redacted]'],
    ['{"Authorization":"Basic dXNlcjpwYXNz","Accept":"*/*"}', '{"Authorization":"[redacted]","Accept":"*/*"}'],
    ['authorization=ApiKey abc123 host=x', 'authorization=[redacted] host=x'],
    ['Authorization: token abc123def456, retry', 'Authorization: [redacted], retry'],
    ['Authorization: Digest username="bob", response="6629fae49393a05397450978507c4ef1"', 'Authorization: [redacted]'],
    ['Authorization: AWS4-HMAC-SHA256 Credential=AK/x, SignedHeaders=host, Signature=abc\nHost: x', 'Authorization: [redacted]\nHost: x'],
    ['sent Basic dXNlcjpwYXNz to it', 'sent [redacted] to it'],
    ['X-Api-Key: abc123def', 'X-Api-Key: [redacted]'],
    ['Set-Cookie: sid=abc; Path=/; HttpOnly\nServer: x', 'Set-Cookie: [redacted]\nServer: x'],
    // key=value and JSON
    ['https://x.io/cb?access_token=abc&state=1', 'https://x.io/cb?access_token=[redacted]&state=1'],
    ['https://f.blob.core.windows.net/a?sv=2024&sig=a%2Fb%3D&se=1', 'https://f.blob.core.windows.net/a?sv=2024&sig=[redacted]&se=1'],
    ['https://s3.aws/x?X-Amz-Expires=60&X-Amz-Signature=abcdef', 'https://s3.aws/x?X-Amz-Expires=60&X-Amz-Signature=[redacted]'],
    ['client_id=me,client_secret=s3cr3t,scope=all', 'client_id=me,client_secret=[redacted],scope=all'],
    ["failed with password='two words' set", "failed with password='[redacted]' set"],
    ['AWS_SECRET_ACCESS_KEY=abc/def', 'AWS_SECRET_ACCESS_KEY=[redacted]'],
    ['{"user":"bob","password":"hunter2"}', '{"user":"bob","password":"[redacted]"}'],
    ['{\\"clientSecret\\": \\"abc\\", \\"a\\": 1}', '{\\"clientSecret\\": \\"[redacted]\\", \\"a\\": 1}'],
    ['password: hunter2, user: bob', 'password: [redacted], user: bob'],
    ["config { password: 'letmein', token: 'abc' }", "config { password: '[redacted]', token: '[redacted]' }"],
    ["login with token: 'abc123' refused", "login with token: '[redacted]' refused"],
    // URLs that are a secret themselves
    ['POST https://hooks.slack.com/services/T01/B02/abcDEF123, 404', 'POST https://hooks.slack.com/services/[redacted], 404'],
    ['{"url":"https:\\/\\/hooks.slack.com\\/services\\/T01\\/B02\\/abc","a":1}', '{"url":"https:\\/\\/hooks.slack.com\\/services\\/[redacted]","a":1}'],
    [String.raw`"see https://hooks.slack.com/services/T01/B02/abc\nNext line"`, String.raw`"see https://hooks.slack.com/services/[redacted]\nNext line"`],
    ['https://hooks.slack.com/triggers/E01/12/abc failed', 'https://hooks.slack.com/triggers/[redacted] failed'],
    ['https://api.telegram.org/bot123456:AAEhBP0av-28_x/sendMessage?chat_id=1', 'https://api.telegram.org/bot123456:[redacted]/sendMessage?chat_id=1'],
    ['https://api.telegram.org/file/bot123456:AAEhBP0av/a.png', 'https://api.telegram.org/file/bot123456:[redacted]/a.png'],
    ['https://discord.com/api/v10/webhooks/1234/abc-DEF_1?wait=true', 'https://discord.com/api/v10/webhooks/1234/[redacted]?wait=true'],
    ['https://acme.webhook.office.com/webhookb2/a1@b2/IncomingWebhook/c3/d4 gone', 'https://acme.webhook.office.com/webhookb2/[redacted] gone'],
    ['-----BEGIN RSA PRIVATE KEY-----\nMIIE\n-----END RSA PRIVATE KEY----- end', '[redacted] end'],
    ['-----BEGIN PRIVATE KEY-----\nMIIE cut off', '[redacted]'],
  ])('%s', (text, expected) => {
    expect(redactRunText(text)).toBe(expected);
    expect(redactRunText(expected)).toBe(expected); // a second pass changes nothing
  });

  it.each([
    'Invalid password: must be at least 12 characters',
    'The token: expired. Sign in again.',
    'Unexpected token: } at line 4',
    'token = null and password=undefined',
    "syntax error: unexpected token: 'FROM' at line 3",
    'Parse error, unexpected token: "}" and unexpected token: \'end\'',
    `{"password":["can't be blank","is too short"],"token":["invalid"]}`,
    '{\\"password\\": [\\"is too short\\"], \\"secret\\": {}}',
    '{"nextPageToken":"CAUQAA","NextToken":"abc1","a":1}',
    'GET /v1/items?pageToken=CAUQAA&page_token=b2&continuation-token=c3&limit=5',
    'https://api.slack.com/messaging/webhooks and https://hooks.slack.com/services/ and https://core.telegram.org/bots/api',
    'if (token === stored) return',
    'secret={{ secrets.db }} password=*** password=<your password>',
    'max_tokens=4096 total_tokens: 812 promptTokens=5',
    'token_type=bearer, passwordLength=12, bypass=1, SharedAccessKeyName=Root',
    'Basic authentication failed; Authorization: Basic authentication is required',
    'Authorization: required',
    'The secret of a good flow: small steps',
    'https://api.example.com:8080/a?email=bob@example.com&page=2',
    'ssh://git@github.com/acme/x.git, mailto:bob@example.com',
    'Connect to host:5432 as app@db at 12:30:15',
    'cookie: missing',
    'primary key=id, foreign key: user_id, key=value',
  ])('leaves alone: %s', (text) => {
    expect(redactRunText(text)).toBe(text);
  });

  it('works inside the strings of a tool payload too', () => {
    expect(redactToolPayload({ stderr: 'psql postgres://app:hunter2@db/x: refused', tries: 2 })).toEqual({
      stderr: 'psql postgres://app:[redacted]@db/x: refused',
      tries: 2,
    });
  });

  it('shows in a tool payload where the next page starts, which is no credential', () => {
    const payload = { nextPageToken: 'CAUQAA', 'continuation-token': 'c3', items: [] };
    expect(redactToolPayload(payload)).toEqual(payload);
    expect(redactToolPayload({ pageAccessToken: 'x', nextSecret: 'y' })).toEqual({ pageAccessToken: '[redacted]', nextSecret: '[redacted]' });
  });

  it('stays fast on long text that almost matches', () => {
    const start = process.cpuUsage();
    for (const piece of ['a://b:', 'password', 'Cookie: a', '-----BEGIN PRIVATE KEY-----', 'x-y_z.', 'Authorization: ', '"token":"\\', '\\', '/bot1', 'hooks.slack.com/services/']) redactRunText(piece.repeat(20_000));
    // Computing time, not elapsed time: a busy machine must not decide (web-910-11).
    const { user, system } = process.cpuUsage(start);
    expect((user + system) / 1_000).toBeLessThan(3_000);
  }, 60_000);
});
