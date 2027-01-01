import { describe, it, expect } from 'vitest';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO, InputDefinitionDTO } from '@kineticflux/shared-dto/components/component.dto';
import { collectFlowPreflightWarnings, invalidUrlOf, isUrlInput, jsSyntaxErrorOf } from './preRunValidation';

const strInput = (name: string, extra: Partial<InputDefinitionDTO> = {}): InputDefinitionDTO =>
  ({ type: InputTypeENUM.STRING, name, displayName: name, required: false, ...extra } as InputDefinitionDTO);

describe('isUrlInput', () => {
  it('matches editable url and *Url string fields', () => {
    expect(isUrlInput(strInput('url'))).toBe(true);
    expect(isUrlInput(strInput('longUrl'))).toBe(true);
    expect(isUrlInput(strInput('avatarUrl'))).toBe(true);
    expect(isUrlInput(strInput('documentUrl'))).toBe(true);
  });

  it('excludes read-only, non-string, nextRecordsUrl, and unrelated fields', () => {
    expect(isUrlInput(strInput('endpoint', { readOnly: true } as Partial<InputDefinitionDTO>))).toBe(false);
    expect(isUrlInput(strInput('url', { readOnly: true } as Partial<InputDefinitionDTO>))).toBe(false);
    expect(isUrlInput(strInput('nextRecordsUrl'))).toBe(false);
    expect(isUrlInput(strInput('name'))).toBe(false);
    expect(isUrlInput({ type: InputTypeENUM.DATA, name: 'url', displayName: 'URL' } as InputDefinitionDTO)).toBe(false);
  });
});

describe('invalidUrlOf', () => {
  const urlInput = strInput('url');

  it('accepts valid http and https URLs', () => {
    expect(invalidUrlOf(urlInput, 'https://postman-echo.com/post')).toBeUndefined();
    expect(invalidUrlOf(urlInput, 'http://example.com:8080/a?b=1')).toBeUndefined();
  });

  it('flags malformed or non-http(s) URLs', () => {
    expect(invalidUrlOf(urlInput, 'not-a-valid-url')).toBe('not-a-valid-url');
    expect(invalidUrlOf(urlInput, 'ftp://example.com/file')).toBe('ftp://example.com/file');
    expect(invalidUrlOf(urlInput, 'javascript:alert(1)')).toBe('javascript:alert(1)');
    expect(invalidUrlOf(urlInput, 'http://')).toBe('http://');
  });

  it('skips empty values, template expressions, non-URL inputs, and hidden sentinels', () => {
    expect(invalidUrlOf(urlInput, '')).toBeUndefined();
    expect(invalidUrlOf(urlInput, '   ')).toBeUndefined();
    expect(invalidUrlOf(urlInput, 'https://example.com/{{id}}')).toBeUndefined();
    expect(invalidUrlOf(urlInput, '{{trigger.url}}')).toBeUndefined();
    expect(invalidUrlOf(strInput('title'), 'not-a-valid-url')).toBeUndefined();
    expect(invalidUrlOf(urlInput, '[REDACTED]')).toBeUndefined();
  });
});

describe('jsSyntaxErrorOf', () => {
  it('accepts valid JS transform bodies and empty input', () => {
    expect(jsSyntaxErrorOf('')).toBeUndefined();
    expect(jsSyntaxErrorOf('   ')).toBeUndefined();
    expect(jsSyntaxErrorOf('return value.toUpperCase();')).toBeUndefined();
    expect(jsSyntaxErrorOf('return $source.a?.b ?? 0;')).toBeUndefined();
    expect(jsSyntaxErrorOf('const msg = "escaped \\"quote\\"";\nreturn msg;')).toBeUndefined();
  });

  it('reports line number for syntax errors and unterminated strings', () => {
    expect(jsSyntaxErrorOf('return {{{')).toEqual({ line: 1 });
    expect(jsSyntaxErrorOf('if (value { return 1; }')).toEqual({ line: 1 });
    expect(jsSyntaxErrorOf('const x = "unterminated')).toEqual({ line: 1 });
    expect(jsSyntaxErrorOf("const x = 'unterminated")).toEqual({ line: 1 });
    expect(jsSyntaxErrorOf('const ok = 1;\nconst bad = "oops')).toEqual({ line: 2 });
    expect(jsSyntaxErrorOf('const a = 1;\nconst b = 2;\nreturn {{{')).toEqual({ line: 3 });
  });

  it('never executes the provided code', () => {
    const key = '__preRunValidationDidExecute';
    const g = globalThis as Record<string, unknown>;
    delete g[key];
    expect(jsSyntaxErrorOf(`globalThis.${key} = true; return value;`)).toBeUndefined();
    expect(g[key]).toBeUndefined();
  });
});

describe('collectFlowPreflightWarnings', () => {
  const httpManifest: ComponentManifestDTO = {
    componentId: 'core.http-request',
    vendor: 'core',
    name: 'http-request',
    displayName: 'HTTP Request',
    description: '',
    icon: '',
    category: ComponentCategoryENUM.CONNECTOR,
    kind: ComponentKindENUM.ACTION,
    version: 1,
    changelog: [],
    inputs: [
      { type: InputTypeENUM.STRING, name: 'url', displayName: 'URL', required: true },
    ],
    outputs: [],
  };

  const mapperManifest: ComponentManifestDTO = {
    componentId: 'core.data-mapper',
    vendor: 'core',
    name: 'data-mapper',
    displayName: 'Data Mapper',
    description: '',
    icon: '',
    category: ComponentCategoryENUM.LOGIC,
    kind: ComponentKindENUM.ACTION,
    version: 1,
    changelog: [],
    inputs: [
      { type: InputTypeENUM.DATA_MAPPER_CONFIG, name: 'config', displayName: 'Config', required: true },
    ],
    outputs: [],
  };

  it('returns warnings for malformed URLs, bad JS transforms, and bad dynamic JS fields', () => {
    const warnings = collectFlowPreflightWarnings(
      [
        { id: 'http-1', data: { componentId: 'core.http-request', url: 'not-a-url' } },
        {
          id: 'dm-1',
          data: {
            componentId: 'core.data-mapper',
            config: {
              mappings: [
                {
                  id: 'm-1',
                  scope: '$',
                  sourcePath: '$.a',
                  targetPath: '$.greeting',
                  transforms: [{ kind: 'js', source: 'return {{{' }],
                },
              ],
              dynamicFields: [
                {
                  id: 'd-1',
                  name: 'computed',
                  scope: '$',
                  outputType: 'string',
                  kind: 'js',
                  js: { source: 'const x = "unclosed' },
                },
              ],
            },
          },
        },
      ],
      [],
      [httpManifest, mapperManifest],
    );

    expect(warnings).toEqual([
      { nodeId: 'http-1', stepName: 'HTTP Request', invalidUrls: ['URL'], invalidJsTargets: [] },
      { nodeId: 'dm-1', stepName: 'Data Mapper', invalidUrls: [], invalidJsTargets: ['$.greeting', 'computed'] },
    ]);
  });

  it('ignores wired URL inputs and returns empty for valid flows', () => {
    const warnings = collectFlowPreflightWarnings(
      [
        { id: 'http-1', data: { componentId: 'core.http-request', url: 'not-a-url' } },
        { id: 'http-2', data: { componentId: 'core.http-request', url: 'https://example.com/{{id}}' } },
        {
          id: 'dm-1',
          data: {
            componentId: 'core.data-mapper',
            config: {
              mappings: [
                {
                  id: 'm-1',
                  scope: '$',
                  sourcePath: '$.a',
                  targetPath: '$.b',
                  transforms: [{ kind: 'js', source: 'return value;' }],
                },
              ],
              dynamicFields: [],
            },
          },
        },
      ],
      [{ source: 'src-1', target: 'http-1', targetHandle: 'url' }],
      [httpManifest, mapperManifest],
    );

    expect(warnings).toEqual([]);
  });
});
