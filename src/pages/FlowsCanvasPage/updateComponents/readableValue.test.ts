import { describe, expect, it, vi } from 'vitest';
import { mayHoldSecret, textOf } from './readableValue';

const STRIPE = 'sk_' + 'live_4eC39HqLyjWDarjtT1zdp7dc';
const OPAQUE = 'a8F3kL9mQ2xZ7vB1nC4pR6tY0wE5sD8g';

describe('mayHoldSecret', () => {
  it.each<[string, unknown]>([
    ['password', 'zq1'], ['pwd', 'zq1'], ['pass', 'zq1'], ['dbPw', 'zq1'], ['passcode', 1234], ['PGPASSWORD', 'zq1'], ['apiToken', 'kX9qLmZ2p'], ['secret', { a: 1 }],
    ['headers', { Authorization: 'zq1' }], ['headers', { 'X-Api-Key': 'zq1' }], ['rows', [{ key: 'X-Api-Key', value: 'k' }]], ['rows', [['password', 'k']]],
    ['env', { PGPASSWORD: 'zq1' }], ['data', { secret: { value: 'zq1' } }], ['data', { user: 'me', pass: 'zq1' }], ['data', { user: 'me', pw: 'zq1' }], ['data', { passcode: 1234 }],
    ['data', { cookies: { sid: 'zq1' } }], ['data', { a: [{ b: { client_secret: 'zq1' } }] }],
    ['text', 'Authorization: Digest username="u"'], ['text', '{"apiKey":"zq1"}'], ['text', 'curl -u me:zq1 -H "X-Api-Key: zq1"'], ['auth', 'Basic dXNlcjpwYXNz'], ['auth', 'Bearer zq1'],
    ['vendorCredential', 'zq1'], ['cookieJar', 'zq1'], ['sessionName', 'zq1'], ['requestSignature', 'zq1'], ['text', 'credentials: zq1'], ['text', 'the cookie zq1'],
    ['text', 'Server=db.test;User Id=me;Pwd=zq1'], ['url', 'postgres://me:p/w@zq1@db.test/shop'], ['url', 'https://zq1@h.test/a'],
    ['url', 'https://h.test/a?access_token=zq1'], ['url', 'https://h.test/a?se=2027&sig=zq1'], ['url', 'https://h.test/a?key=zq1'], ['url', 'https://hooks.slack.com/services/T0AB/B0CD/zq1'],
    ['text', `Use ${STRIPE} for the shop`], ['url', `https://h.test/a/${OPAQUE}/run`], ['anything', OPAQUE], ['pem', '-----BEGIN RSA PRIVATE KEY-----\nzq1'],
  ])('%s: %j', (name, value) => {
    expect(mayHoldSecret(name, value)).toBe(true);
  });

  it.each<[string, unknown]>([
    ['amount', 1999], ['sendAll', false], ['subject', 'Your order is on its way'], ['maxTokens', 4096], ['query', 'SELECT * FROM a JOIN b ON c.customer_key = o.customer_key'],
    ['url', 'https://h.test:8080/v2/orders?page=2&email=a@b.test'], ['to', 'me@h.test'], ['issueKey', 'PROJ-12'], ['data', { city: 'Rome', tags: ['a'] }],
    ['id', '0b5f6f0e-6f0a-4a55-8f0e-2f7a5b1d9c3e'],
    // svc has taken the secret out already.
    ['headers', { Authorization: '[REDACTED]' }], ['password', '[REDACTED]'],
  ])('not %s: %j', (name, value) => {
    expect(mayHoldSecret(name, value)).toBe(false);
  });

  it('takes a large text and a deep object in a moment', () => {
    const start = performance.now();
    for (const text of ['a'.repeat(300_000), '://a:'.repeat(60_000), '?a'.repeat(150_000), ' '.repeat(300_000), 'a.'.repeat(150_000)]) mayHoldSecret('note', text);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});

describe('textOf', () => {
  it('gives the whole value', () => {
    expect(textOf('word '.repeat(5000))).toHaveLength(25_000);
    expect(textOf({ a: 1 })).toBe('{\n "a": 1\n}');
    expect(textOf(0)).toBe('0');
  });

  const nested = (levels: number) => {
    let deep: unknown = 'end';
    for (let i = 0; i < levels; i++) deep = [deep];
    return deep;
  };

  it('writes an object of 4,000 levels, without a line for each', () => {
    const levels = 4_000;
    const deep = nested(levels);
    expect(textOf(deep)).toBe(`${'['.repeat(levels)}"end"${']'.repeat(levels)}`);
    expect(mayHoldSecret('data', deep)).toBe(true); // nobody looks that deep
  });

  it('does not end the window for one that the browser cannot write', () => {
    // How deep that is depends on the browser.
    const spy = vi.spyOn(JSON, 'stringify').mockImplementation(() => {
      throw new RangeError('Maximum call stack size exceeded');
    });
    expect(textOf([[]])).toBe('[…]');
    spy.mockRestore();
  });
});
