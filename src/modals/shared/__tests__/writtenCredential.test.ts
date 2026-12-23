import { expect, it } from 'vitest';
import { holdsWrittenCredential } from '../writtenCredential';

// The same names and values as in shared-dto (tests/templates/writtenCredential.test.ts), which has
// the rule for svc and web. The copy here goes when web gets that version.
const CREDENTIALS =
  'apiKey x-api-key accessKeyId secretAccessKey accountKey authToken access_token verifyToken token token2 password clientSecret Authorization apikey userApikey botToken idToken refreshToken APIKey privateKey oauth2Token bearer credentials signingKey';
const OTHERS =
  'key issueKey projectKey objectKey partitionKey sortKey keywords monkey pageToken nextToken next_page_token continuationToken syncToken tokenCount maxTokens tokenLimit idempotencyKey tokenType cursor text subject apikeyboard';

it('tells the names of credentials from others', () => {
  const holds = (name: string) => holdsWrittenCredential(name, 'hunter2');
  expect(CREDENTIALS.split(' ').filter((n) => !holds(n))).toEqual([]);
  expect(OTHERS.split(' ').filter(holds)).toEqual([]);
});

it('tells a written value from a variable or an expression', () => {
  const holds = (value: unknown) => holdsWrittenCredential('verifyToken', value);
  expect(['hunter2', 'Bearer abc', 12345, 'x{{node.a}}', 'KF_VAR_a and more'].filter((v) => !holds(v))).toEqual([]);
  expect(['', '  ', '{{node.a}}', 'Bearer {{node.a}}', 'Bearer', 'KF_VAR_pat_1a2b', null, undefined, true, { variableName: 'KF_VAR_a' }].filter(holds)).toEqual([]);
});
