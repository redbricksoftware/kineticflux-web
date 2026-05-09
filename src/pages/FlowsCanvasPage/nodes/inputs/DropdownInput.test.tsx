import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { InputTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { DropdownInput } from './DropdownInput';

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

// Legacy tests using the simple `options` array prop (no nodeData / orgId / componentName)
describe('DropdownInput — legacy static options', () => {
  it('renders options and current value', () => {
    render(
      <DropdownInput
        def={{ type: InputTypeENUM.DROPDOWN, name: 'd', displayName: 'D', options: ['GET', 'POST'] }}
        value="GET"
        onChange={vi.fn()}
        nodeData={{}}
        orgId="o"
        componentName="test"
      />,
      { wrapper },
    );
    expect(screen.getByRole('combobox')).toHaveValue('GET');
    expect(screen.getByRole('option', { name: 'POST' })).toBeInTheDocument();
  });

  it('emits selected value', () => {
    const onChange = vi.fn();
    render(
      <DropdownInput
        def={{ type: InputTypeENUM.DROPDOWN, name: 'd', displayName: 'D', options: ['GET', 'POST'] }}
        value="GET"
        onChange={onChange}
        nodeData={{}}
        orgId="o"
        componentName="test"
      />,
      { wrapper },
    );
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'POST' } });
    expect(onChange).toHaveBeenCalledWith('POST');
  });
});

describe('DropdownInput — optionsByDep', () => {
  it('shows only the options keyed by the current dependsOn value', () => {
    const onChange = vi.fn();
    render(
      <DropdownInput
        def={{
          type: InputTypeENUM.DROPDOWN,
          name: 'model',
          displayName: 'Model',
          options: ['fallback'],
          dependsOn: ['provider'],
          optionsByDep: { anthropic: ['claude-3'], openai: ['gpt-4'] },
        }}
        value="claude-3"
        onChange={onChange}
        nodeData={{ provider: 'anthropic' }}
        orgId="o"
        componentName="llm"
      />,
      { wrapper },
    );
    const opts = screen.getAllByRole('option');
    expect(opts.map((o) => o.textContent)).toEqual(['claude-3']);
  });

  it('resets value when dependsOn changes and current value is not in the new list', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <DropdownInput
        def={{
          type: InputTypeENUM.DROPDOWN,
          name: 'model',
          displayName: 'Model',
          options: [],
          dependsOn: ['provider'],
          optionsByDep: { anthropic: ['claude-3'], openai: ['gpt-4'] },
        }}
        value="claude-3"
        onChange={onChange}
        nodeData={{ provider: 'anthropic' }}
        orgId="o"
        componentName="llm"
      />,
      { wrapper },
    );
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <DropdownInput
          def={{
            type: InputTypeENUM.DROPDOWN,
            name: 'model',
            displayName: 'Model',
            options: [],
            dependsOn: ['provider'],
            optionsByDep: { anthropic: ['claude-3'], openai: ['gpt-4'] },
          }}
          value="claude-3"
          onChange={onChange}
          nodeData={{ provider: 'openai' }}
          orgId="o"
          componentName="llm"
        />
      </QueryClientProvider>,
    );
    expect(onChange).toHaveBeenCalledWith('gpt-4');
  });
});

describe('DropdownInput — loadOptions refresh button', () => {
  it('shows a refresh button when loadOptions activeWhen matches', () => {
    render(
      <DropdownInput
        def={{
          type: InputTypeENUM.DROPDOWN,
          name: 'model',
          displayName: 'Model',
          options: [],
          loadOptions: { source: 'svc', allowedHosts: ['localhost'], activeWhen: { provider: 'ollama' } },
        }}
        value=""
        onChange={vi.fn()}
        nodeData={{ provider: 'ollama' }}
        orgId="o"
        componentName="llm"
      />,
      { wrapper },
    );
    expect(screen.getByRole('button', { name: /refresh/i })).toBeInTheDocument();
  });

  it('does not show the refresh button when activeWhen does not match', () => {
    render(
      <DropdownInput
        def={{
          type: InputTypeENUM.DROPDOWN,
          name: 'model',
          displayName: 'Model',
          options: [],
          loadOptions: { source: 'svc', allowedHosts: ['localhost'], activeWhen: { provider: 'ollama' } },
        }}
        value=""
        onChange={vi.fn()}
        nodeData={{ provider: 'anthropic' }}
        orgId="o"
        componentName="llm"
      />,
      { wrapper },
    );
    expect(screen.queryByRole('button', { name: /refresh/i })).toBeNull();
  });

  it('shows the refresh button when loadOptions has no activeWhen (always active)', () => {
    render(
      <DropdownInput
        def={{
          type: InputTypeENUM.DROPDOWN,
          name: 'workspace',
          displayName: 'Workspace',
          options: [],
          loadOptions: { source: 'svc', allowedHosts: ['api.example.com'] },
        }}
        value=""
        onChange={vi.fn()}
        nodeData={{}}
        orgId="o"
        componentName="example"
      />,
      { wrapper },
    );
    expect(screen.getByRole('button', { name: /refresh/i })).toBeInTheDocument();
  });
});
