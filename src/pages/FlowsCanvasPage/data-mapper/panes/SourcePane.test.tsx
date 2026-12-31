import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import type { SchemaConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-config.dto';
import { SourcePane } from './SourcePane';

const sampleSource: Extract<SchemaConfigDTO, { kind: 'sample' }> = {
  kind: 'sample',
  data: { firstName: 'John' },
  inferred: {
    kind: 'object',
    optional: false,
    fields: { firstName: { kind: 'scalar', scalarType: 'string', optional: false } },
  },
};

const upstreamSource: Extract<SchemaConfigDTO, { kind: 'upstream' }> = {
  kind: 'upstream',
  vertexId: 'agent-1',
  outputName: 'response',
  inferred: { kind: 'object', optional: false, fields: {} },
  data: null,
  capturedFromRunId: null,
  capturedAt: null,
};

describe('SourcePane reset-to-upstream button', () => {
  it('renders the button when onResetToUpstream is provided and source is not upstream', () => {
    render(
      <SourcePane
        source={sampleSource}
        recordIndex={0}
        onOpenPasteSample={vi.fn()}
        onOpenSwagger={vi.fn()}
        onResetToUpstream={vi.fn()}
      />,
    );
    expect(screen.getByTestId('source-reset-to-upstream')).toBeInTheDocument();
  });

  it('does not render the button when onResetToUpstream is missing (no edge wired)', () => {
    render(
      <SourcePane
        source={sampleSource}
        recordIndex={0}
        onOpenPasteSample={vi.fn()}
        onOpenSwagger={vi.fn()}
      />,
    );
    expect(screen.queryByTestId('source-reset-to-upstream')).not.toBeInTheDocument();
  });

  it('does not render the button when source is already upstream (banner handles that case)', () => {
    render(
      <SourcePane
        source={upstreamSource}
        recordIndex={0}
        onOpenPasteSample={vi.fn()}
        onOpenSwagger={vi.fn()}
        onResetToUpstream={vi.fn()}
      />,
    );
    expect(screen.queryByTestId('source-reset-to-upstream')).not.toBeInTheDocument();
  });

  it('invokes onResetToUpstream when clicked', () => {
    const onResetToUpstream = vi.fn();
    render(
      <SourcePane
        source={sampleSource}
        recordIndex={0}
        onOpenPasteSample={vi.fn()}
        onOpenSwagger={vi.fn()}
        onResetToUpstream={onResetToUpstream}
      />,
    );
    fireEvent.click(screen.getByTestId('source-reset-to-upstream'));
    expect(onResetToUpstream).toHaveBeenCalledTimes(1);
  });

  it('displays upstreamName instead of raw vertexId in the upstream banner', () => {
    render(
      <SourcePane
        source={{ ...upstreamSource, vertexId: 'c36d1afc-dab8-4d4e-8890-bef6d94e55aa' }}
        upstreamName="Webhook"
        recordIndex={0}
        onOpenPasteSample={vi.fn()}
        onOpenSwagger={vi.fn()}
      />,
    );
    expect(screen.getByText(/Webhook/)).toBeInTheDocument();
    expect(screen.queryByText(/c36d1afc-dab8-4d4e-8890-bef6d94e55aa/)).not.toBeInTheDocument();
  });
});
