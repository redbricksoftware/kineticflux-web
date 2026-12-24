import { describe, expect, it } from 'vitest';
import { HIDDEN, readableValue } from './readableValue';

const STRIPE = 'sk_' + 'live_4eC39HqLyjWDarjtT1zdp7dc';
const OPAQUE = 'a8F3kL9mQ2xZ7vB1nC4pR6tY0wE5sD8g';

describe('readableValue: the value as text, without what may be a credential', () => {
  it.each([
    ['a header', 'headers', { Authorization: 'Bearer abc', Accept: 'text/html' }, ['Accept', 'text/html', 'Authorization'], 'Bearer abc'],
    ['a row of a table', 'rows', [{ key: 'X-Api-Key', value: 'k-1' }, { key: 'Accept', value: 'text/html' }], ['X-Api-Key', 'text/html'], 'k-1'],
    ['a pair', 'headers', [['password', 'k-1'], ['Accept', 'text/html']], ['password', 'text/html'], 'k-1'],
    ['a list under a name', 'data', { tokens: ['zq-one', 'zq-two'], id: 7 }, ['tokens', '7'], 'zq-'],
    ['a number under a name', 'data', { password: 918273, port: 5432 }, ['5432'], '918273'],
    ['cookies', 'data', { cookies: { sid: 'zq1', jwt: 'aaaaaaaa.bbbbbbbb.cccccccc' }, a: 1 }, ['cookies'], 'zq1'],
    ['deep inside', 'data', { a: [{ b: { client_secret: 'zq1', c: 'seen' } }] }, ['client_secret', 'seen'], 'zq1'],
    ['JSON as text', 'body', '{"apiKey":"zq1","city":"Rome"}', ['apiKey', 'Rome'], 'zq1'],
    ['headers as text', 'headers', 'Accept: text/html\nX-Api-Key: zq1\nAuthorization: Digest username="u", response="zq1"', ['Accept: text/html', 'X-Api-Key: '], 'zq1'],
    ['a command', 'command', `curl -H "Authorization: Basic dXNlcjpwYXNz" -d a=1 https://api.test/v2/orders`, ['curl', 'a=1', 'https://api.test/v2/orders'], 'dXNlcjpwYXNz'],
    ['a connection string', 'connection', 'Server=db.test;User Id=me;Password=zq1;Encrypt=true', ['db.test', 'me', 'Encrypt=true'], 'zq1'],
    ['a key in a sentence', 'note', `Use ${STRIPE} for the shop`, ['Use ', ' for the shop'], STRIPE],
    ['a password in a URL', 'url', 'postgres://me:p/w@zq1@db.test:5432/shop', ['postgres://me:', '@db.test:5432/shop'], 'zq1'],
    ['a password that begins with digits', 'url', 'https://me:123zq@h.test/a', ['https://me:', '@h.test/a'], '123zq'],
    ['a token before the host', 'url', `https://${OPAQUE}@h.test/a`, ['@h.test/a'], OPAQUE],
    ['a token in a URL', 'url', 'https://h.test/a?page=2&access_token=zq1&size=5#x', ['https://h.test/a?page=2&access_token=', '&size=5#x'], 'zq1'],
    ['a signature in a URL', 'url', 'https://h.test/a?se=2027&sig=zq1zq1zq1&X-Amz-Signature=zq1zq1zq1', ['se=2027'], 'zq1'],
    ['a token in the path of a URL', 'url', `https://h.test/hooks/${OPAQUE}/run`, ['https://h.test/hooks/', '/run'], OPAQUE],
    ['the address of a Slack webhook', 'url', 'https://hooks.slack.com/services/T0AB/B0CD/zq1zq1', ['https://hooks.slack.com/'], 'zq1'],
  ])('hides only the secret part: %s', (_what, name, value, seen, secret) => {
    const text = readableValue(name, value);
    for (const part of [...seen, HIDDEN]) expect(text).toContain(part);
    expect(text).not.toContain(secret);
  });

  it.each([
    ['pwd', 'zq1'], ['dbPwd', 'zq1'], ['passphrase', 'zq1'], ['apiToken', 'kX9qLmZ2p'], ['pass', 'zq1'], ['password', { a: 1 }],
    ['auth', 'Bearer abcdefgh123'], ['anything', STRIPE], ['anything', OPAQUE],
  ])('hides the whole of %s', (name, value) => {
    expect(readableValue(name, value)).toBe(HIDDEN);
  });

  it.each([
    ['amount', 1999, '1999'],
    ['sendAll', false, 'false'],
    ['url', 'https://h.test:8080/v2/organizations/12345/orders?page=2&email=a@b.test', undefined],
    ['text', 'Dear {{step_4f2a9c1b7d.customer.first_name}}, your basic information: https://h.test', undefined],
    ['authHeader', 'Bearer {{secrets.api}}', undefined],
    ['maxTokens', 4096, '4096'],
    ['file', 'reports/2026/quarterly-revenue-by-region-and-product-final-v2.csv of 2026', undefined],
    ['id', '0b5f6f0e-6f0a-4a55-8f0e-2f7a5b1d9c3e', undefined],
    ['code', 'const total = items.reduce((sum, item) => sum + item.price, 0);\nreturn { total, page: 2 };', undefined],
    ['token', '{{secrets.api}}', undefined],
  ])('leaves %s as it is', (name, value, text) => {
    expect(readableValue(name, value)).toBe(text ?? value);
  });

  it('gives the whole of a long value', () => {
    const long = 'word '.repeat(5000);
    expect(readableValue('note', long)).toBe(long);
    expect(readableValue('data', { a: 1 })).toBe('{\n "a": 1\n}');
  });

  it('takes a large text and a deep object in a moment', () => {
    const start = performance.now();
    for (const text of ['a'.repeat(300_000), 'token'.repeat(60_000), '://a:'.repeat(60_000), '{{'.repeat(150_000), 'password: '.repeat(30_000), 'https://h/?'.repeat(27_000)]) readableValue('note', text);
    let deep: unknown = 'zq1';
    for (let i = 0; i < 3000; i++) deep = { a: deep };
    expect(readableValue('data', deep)).not.toContain('zq1');
    expect(performance.now() - start).toBeLessThan(3000);
  });
});
