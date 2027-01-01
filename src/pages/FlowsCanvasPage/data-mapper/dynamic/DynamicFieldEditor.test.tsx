import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import type { DynamicFieldDTO } from '@kineticflux/shared-dto/components/data-mapper/dynamic-field.dto';
import { DynamicFieldEditor } from './DynamicFieldEditor';

const makeField = (source: string): DynamicFieldDTO => ({
  id: 'dyn-1',
  name: 'greeting',
  scope: '$',
  outputType: 'string',
  kind: 'js',
  js: { source },
});

describe('DynamicFieldEditor', () => {
  it('shows a syntax warning for invalid JavaScript', () => {
    render(
      <DynamicFieldEditor
        field={makeField('return {{{')}
        sourceSchema={{ kind: 'object', optional: false, fields: {} }}
        jsScope={{ value: null }}
        otherNames={[]}
        onChange={vi.fn()}
        onRemove={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const warning = screen.getByTestId('dynamic-js-syntax-warning');
    expect(warning).toHaveAttribute('role', 'status');
    expect(warning).toHaveTextContent(/syntax error near line 1/i);
  });

  it('shows no syntax warning for valid JavaScript', () => {
    render(
      <DynamicFieldEditor
        field={makeField('return $source.name;')}
        sourceSchema={{ kind: 'object', optional: false, fields: {} }}
        jsScope={{ value: null }}
        otherNames={[]}
        onChange={vi.fn()}
        onRemove={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.queryByTestId('dynamic-js-syntax-warning')).not.toBeInTheDocument();
  });
});
