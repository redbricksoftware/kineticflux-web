import { scanFields } from '../scanFields';

describe('scanFields', () => {
  it('emits a row for every field with a value, secrets locked + others optional', () => {
    const graph = {
      nodes: [
        {
          id: 'n1',
          data: {
            node: {
              display_name: 'OpenAI',
              template: {
                apiKey: { _input_type: 'SecretStrInput', value: 'sk-real', display_name: 'API Key' },
                prompt: { value: 'You are helpful', display_name: 'Prompt' },
                emptyField: { value: '' },
                tempRefBackdoor: { value: '__secretref_xyz' },
                passwordField: { password: true, value: 'hunter2' },
              },
            },
          },
        },
      ],
    };

    const rows = scanFields(graph as Parameters<typeof scanFields>[0]);
    const byField = (f: string) => rows.find((r) => r.fieldName === f)!;

    expect(rows.find((r) => r.fieldName === 'emptyField')).toBeUndefined();
    expect(byField('apiKey').kind).toBe('SECRET_LOCKED');
    expect(byField('prompt').kind).toBe('OPTIONAL');
    expect(byField('tempRefBackdoor').kind).toBe('SECRET_LOCKED');
    expect(byField('passwordField').kind).toBe('SECRET_LOCKED');

    expect(byField('apiKey').currentValue).toBe('••••••••');
    expect(byField('prompt').currentValue).toBe('You are helpful');
  });

  it('flags secret-shaped values in plain fields as SECRET_SUSPECTED and masks them (WEB-SEC-005)', () => {
    const rows = scanFields({
      nodes: [
        {
          id: 'n1',
          data: {
            node: {
              display_name: 'HTTP',
              template: {
                // Slack token pasted into a plain-text header field (not secret-typed)
                header: { value: 'xoxb-1234567890abcdefghij', display_name: 'Header' },
                // high-entropy, prefix-less secret
                blob: { value: 'Zm9vYmFy0123456789ABCDEFabcdef+/xyz=', display_name: 'Blob' },
                // canonical UUID — an org identifier, NOT a credential
                connId: { value: '018f4e2a-1b2c-7d3e-8f90-1a2b3c4d5e6f', display_name: 'Conn' },
                // ordinary prose
                note: { value: 'runs every morning', display_name: 'Note' },
              },
            },
          },
        },
      ],
    } as Parameters<typeof scanFields>[0]);
    const byField = (f: string) => rows.find((r) => r.fieldName === f)!;

    expect(byField('header').kind).toBe('SECRET_SUSPECTED');
    expect(byField('header').currentValue).toBe('••••••••'); // masked, not echoed
    expect(byField('blob').kind).toBe('SECRET_SUSPECTED');
    expect(byField('connId').kind).toBe('OPTIONAL'); // UUID exempt
    expect(byField('note').kind).toBe('OPTIONAL');
  });

  it('truncates long non-secret values to 80 chars + ellipsis', () => {
    const long = 'x'.repeat(200);
    const rows = scanFields({
      nodes: [{ id: 'n1', data: { node: { display_name: 'C', template: { f: { value: long } } } } }],
    } as Parameters<typeof scanFields>[0]);
    expect(rows[0]!.currentValue).toBe('x'.repeat(80) + '…');
  });
});
