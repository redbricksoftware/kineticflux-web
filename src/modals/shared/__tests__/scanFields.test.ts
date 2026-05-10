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

  it('truncates long non-secret values to 80 chars + ellipsis', () => {
    const long = 'x'.repeat(200);
    const rows = scanFields({
      nodes: [{ id: 'n1', data: { node: { display_name: 'C', template: { f: { value: long } } } } }],
    } as Parameters<typeof scanFields>[0]);
    expect(rows[0]!.currentValue).toBe('x'.repeat(80) + '…');
  });
});
