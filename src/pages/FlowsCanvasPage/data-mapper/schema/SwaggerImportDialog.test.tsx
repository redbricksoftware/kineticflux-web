/**
 * SwaggerImportDialog tests (web-22-F5)
 *
 * Covers:
 *  - invalid spec → localized error shown
 *  - valid spec → endpoints list populated; selecting endpoint resets status
 *  - accept emits a SwaggerSchemaConfigDTO with matching path/method/status/inferred
 *  - accept disabled until endpoint + status both selected
 *  - spec edited after parsing → accept emits the parsedFromText snapshot, not
 *    the edited textarea value (web-22-F2 stale-parse fix)
 *  - no-schema status → error branch
 *
 * i18n is initialized globally by src/test/setup.ts so the full EN bundle is
 * available without a per-file setupI18nForTests() call.
 */
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { SwaggerImportDialog } from './SwaggerImportDialog';
import type { SchemaConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-config.dto';

const VALID_SPEC = JSON.stringify({
  openapi: '3.0.0',
  info: { title: 'Test', version: '1' },
  paths: {
    '/users': {
      get: {
        responses: {
          '200': {
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: { id: { type: 'string' }, name: { type: 'string' } },
                },
              },
            },
          },
        },
      },
    },
  },
});

describe('SwaggerImportDialog', () => {
  it('shows a localized parse error on invalid spec (web-22-F4)', () => {
    render(<SwaggerImportDialog open onOpenChange={() => {}} onAccept={vi.fn()} />);
    fireEvent.change(screen.getByTestId('swagger-spec'), { target: { value: 'not valid json or yaml {{}' } });
    fireEvent.click(screen.getByText('Parse'));
    // Error should be shown (localized key resolved to EN in test env)
    expect(screen.getByText(/could not parse spec/i)).toBeInTheDocument();
  });

  it('populates endpoint select after a successful parse', () => {
    render(<SwaggerImportDialog open onOpenChange={() => {}} onAccept={vi.fn()} />);
    fireEvent.change(screen.getByTestId('swagger-spec'), { target: { value: VALID_SPEC } });
    fireEvent.click(screen.getByText('Parse'));
    const endpointSel = screen.getByTestId('endpoint-select') as HTMLSelectElement;
    // Should have the placeholder option + one real endpoint
    expect(endpointSel.options.length).toBeGreaterThan(1);
    expect(within(endpointSel).getByText('GET /users')).toBeInTheDocument();
  });

  it('Accept button is disabled until both endpoint and status are selected', () => {
    render(<SwaggerImportDialog open onOpenChange={() => {}} onAccept={vi.fn()} />);
    fireEvent.change(screen.getByTestId('swagger-spec'), { target: { value: VALID_SPEC } });
    fireEvent.click(screen.getByText('Parse'));
    expect(screen.getByTestId('swagger-accept')).toBeDisabled();

    // Select endpoint only — still disabled
    fireEvent.change(screen.getByTestId('endpoint-select'), { target: { value: '/users|GET' } });
    expect(screen.getByTestId('swagger-accept')).toBeDisabled();

    // Select status — now enabled
    fireEvent.change(screen.getByTestId('status-select'), { target: { value: '200' } });
    expect(screen.getByTestId('swagger-accept')).not.toBeDisabled();
  });

  it('emits a swagger SchemaConfigDTO with the correct path/method/status/inferred on accept', () => {
    const onAccept = vi.fn<(config: SchemaConfigDTO) => void>();
    render(<SwaggerImportDialog open onOpenChange={() => {}} onAccept={onAccept} />);
    fireEvent.change(screen.getByTestId('swagger-spec'), { target: { value: VALID_SPEC } });
    fireEvent.click(screen.getByText('Parse'));
    fireEvent.change(screen.getByTestId('endpoint-select'), { target: { value: '/users|GET' } });
    fireEvent.change(screen.getByTestId('status-select'), { target: { value: '200' } });
    fireEvent.click(screen.getByTestId('swagger-accept'));
    expect(onAccept).toHaveBeenCalledOnce();
    const arg = onAccept.mock.calls[0]![0] as SchemaConfigDTO;
    expect(arg.kind).toBe('swagger');
    // Narrow to the swagger variant for property access
    const swaggerArg = arg as Extract<SchemaConfigDTO, { kind: 'swagger' }>;
    expect(swaggerArg.path).toBe('/users');
    expect(swaggerArg.method).toBe('GET');
    expect(swaggerArg.status).toBe('200');
    expect(swaggerArg.inferred.kind).toBe('object');
  });

  it('selecting a new endpoint resets the status select (web-22-F2)', () => {
    render(<SwaggerImportDialog open onOpenChange={() => {}} onAccept={vi.fn()} />);
    fireEvent.change(screen.getByTestId('swagger-spec'), { target: { value: VALID_SPEC } });
    fireEvent.click(screen.getByText('Parse'));
    fireEvent.change(screen.getByTestId('endpoint-select'), { target: { value: '/users|GET' } });
    fireEvent.change(screen.getByTestId('status-select'), { target: { value: '200' } });
    // Now re-parse (simulates user editing then re-parsing) — endpoint+status reset
    fireEvent.click(screen.getByText('Parse'));
    expect((screen.getByTestId('endpoint-select') as HTMLSelectElement).value).toBe('');
    expect((screen.getByTestId('status-select') as HTMLSelectElement).value).toBe('');
  });

  it('says that there is nothing to pick, and what of a schema is missing (web-040-06)', () => {
    render(<SwaggerImportDialog open onOpenChange={() => {}} onAccept={vi.fn()} />);
    fireEvent.change(screen.getByTestId('swagger-spec'), { target: { value: '{"openapi":"3.0.0","paths":{}}' } });
    fireEvent.click(screen.getByText('Parse'));
    expect(screen.getByText(/No endpoint in this spec has a response/)).toBeInTheDocument();
    expect(screen.queryByTestId('endpoint-select')).not.toBeInTheDocument();

    fireEvent.change(screen.getByTestId('swagger-spec'), { target: { value: VALID_SPEC.replace('"name":{"type":"string"}', '"name":{"$ref":"#/nowhere"}') } });
    fireEvent.click(screen.getByText('Parse'));
    fireEvent.change(screen.getByTestId('endpoint-select'), { target: { value: '/users|GET' } });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    fireEvent.change(screen.getByTestId('status-select'), { target: { value: '200' } });
    expect(screen.getByRole('status')).toHaveTextContent('#/nowhere');
  });

  it('takes the fields of a list from its items (web-040-02)', () => {
    const spec = JSON.parse(VALID_SPEC) as { paths: { '/users': { get: { responses: { '200': { content: { 'application/json': { schema: object } } } } } } } };
    const content = spec.paths['/users'].get.responses['200'].content['application/json'];
    content.schema = { type: 'array', items: content.schema };
    const onAccept = vi.fn();
    render(<SwaggerImportDialog open onOpenChange={() => {}} onAccept={onAccept} />);
    fireEvent.change(screen.getByTestId('swagger-spec'), { target: { value: JSON.stringify(spec) } });
    fireEvent.click(screen.getByText('Parse'));
    fireEvent.change(screen.getByTestId('endpoint-select'), { target: { value: '/users|GET' } });
    fireEvent.change(screen.getByTestId('status-select'), { target: { value: '200' } });
    fireEvent.click(screen.getByTestId('swagger-accept'));
    expect(onAccept.mock.lastCall![0]).toMatchObject({ inferred: { kind: 'object', fields: { id: {}, name: {} } } });
  });

  it('accept stores the spec text at parse-time, not post-edit text (web-22-F2)', () => {
    const onAccept = vi.fn<(config: SchemaConfigDTO) => void>();
    render(<SwaggerImportDialog open onOpenChange={() => {}} onAccept={onAccept} />);
    // Parse the valid spec
    fireEvent.change(screen.getByTestId('swagger-spec'), { target: { value: VALID_SPEC } });
    fireEvent.click(screen.getByText('Parse'));
    // Select endpoint + status
    fireEvent.change(screen.getByTestId('endpoint-select'), { target: { value: '/users|GET' } });
    fireEvent.change(screen.getByTestId('status-select'), { target: { value: '200' } });
    // Edit the textarea AFTER parsing without re-clicking Parse
    const editedSpec = VALID_SPEC + '\n// edited after parse';
    fireEvent.change(screen.getByTestId('swagger-spec'), { target: { value: editedSpec } });
    // Accept — stored spec must be the ORIGINAL parsed text, not the edited one
    fireEvent.click(screen.getByTestId('swagger-accept'));
    const arg = onAccept.mock.calls[0]![0] as Extract<SchemaConfigDTO, { kind: 'swagger' }>;
    expect(arg.kind).toBe('swagger');
    expect(arg.spec).toBe(VALID_SPEC);
    expect(arg.spec).not.toBe(editedSpec);
  });
});
