import { describe, it, expect, vi } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { DropdownInput } from './DropdownInput';

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

// Legacy tests using the simple `options` array prop (no nodeData / orgId / componentId)
describe('DropdownInput — legacy static options', () => {
  it('renders options and current value', () => {
    render(
      <DropdownInput
        def={{ type: InputTypeENUM.DROPDOWN, name: 'd', displayName: 'D', options: ['GET', 'POST'] }}
        value="GET"
        onChange={vi.fn()}
        nodeData={{}}
        orgId="o"
        componentId="test"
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
        componentId="test"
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
          displayName: 'Model', value: 'claude-3',
          options: ['fallback'],
          dependsOn: ['provider'],
          optionsByDep: { anthropic: ['claude-3'], openai: ['gpt-4'] },
        }}
        value="claude-3"
        onChange={onChange}
        nodeData={{ provider: 'anthropic' }}
        orgId="o"
        componentId="llm"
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
          displayName: 'Model', value: 'claude-3',
          options: [],
          dependsOn: ['provider'],
          optionsByDep: { anthropic: ['claude-3'], openai: ['gpt-4'] },
        }}
        value="claude-3"
        onChange={onChange}
        nodeData={{ provider: 'anthropic' }}
        orgId="o"
        componentId="llm"
      />,
      { wrapper },
    );
    rerender(
      <DropdownInput
        def={{
          type: InputTypeENUM.DROPDOWN,
          name: 'model',
          displayName: 'Model', value: 'claude-3',
          options: [],
          dependsOn: ['provider'],
          optionsByDep: { anthropic: ['claude-3'], openai: ['gpt-4'] },
        }}
        value="claude-3"
        onChange={onChange}
        nodeData={{ provider: 'openai' }}
        orgId="o"
        componentId="llm"
      />,
    );
    expect(onChange).toHaveBeenCalledWith('gpt-4');
  });
});

// runner-083-01, 120-01, 123-01, 176-01: opening "Update issue" set its priority to "Highest".
describe('DropdownInput — an optional choice without a default', () => {
  const def = { type: InputTypeENUM.DROPDOWN as const, name: 'priority', displayName: 'Priority', options: ['Highest', 'Low'] };
  const show = (over: object, value = '') => {
    const written = vi.fn();
    const normalized = vi.fn();
    render(
      <DropdownInput def={{ ...def, ...over }} value={value} onChange={written} onNormalize={normalized} nodeData={{}} orgId="o" componentId="jira" />,
      { wrapper },
    );
    return { written, normalized, select: screen.getByRole('combobox') };
  };

  it('stays empty until somebody chooses, and says so', () => {
    const { written, normalized, select } = show({});
    expect(select).toHaveDisplayValue('Not set');
    expect(normalized).not.toHaveBeenCalled();
    expect(written).not.toHaveBeenCalled();
  });

  it('can be emptied again: the field is gone then, for the vendor would get an empty text', () => {
    const { written, select } = show({}, 'Low');
    fireEvent.change(select, { target: { value: '' } });
    expect(written).toHaveBeenCalledExactlyOnceWith(undefined);
  });

  it('shows a stored value that is not in the list and leaves it, rather than choose another', () => {
    const { normalized, select } = show({}, 'Blocker');
    expect(select).toHaveDisplayValue('Blocker');
    expect(normalized).not.toHaveBeenCalled();
  });

  it('one with a default cannot be empty', () => {
    const { normalized } = show({ value: 'Low' });
    expect(screen.queryByRole('option', { name: 'Not set' })).not.toBeInTheDocument();
    expect(normalized).toHaveBeenCalledWith('Low');
  });

  // D131: opening a step chose for the person, without a word.
  it('a required one asks for a choice, and cannot be emptied after it', () => {
    const { written, normalized, select } = show({ required: true });
    expect(select).toHaveDisplayValue('Choose…');
    expect(normalized).not.toHaveBeenCalled();
    fireEvent.change(select, { target: { value: 'Low' } });
    expect(written).toHaveBeenCalledExactlyOnceWith('Low');
    cleanup();
    show({ required: true }, 'Low');
    expect(screen.queryByRole('option', { name: 'Choose…' })).not.toBeInTheDocument();
  });

  it('a required one is empty again when the choice that its list depends on changes', () => {
    const onNormalize = vi.fn();
    const at = (project: string) => (
      <DropdownInput def={{ ...def, required: true, dependsOn: ['project'], optionsByDep: { a: ['x'], b: ['y'] } }} value="x" onChange={vi.fn()} onNormalize={onNormalize} nodeData={{ project }} orgId="o" componentId="jira" />
    );
    const { rerender } = render(at('a'), { wrapper });
    rerender(at('b'));
    expect(onNormalize).toHaveBeenCalledExactlyOnceWith('');
  });
});

describe('DropdownInput — a saved value that is no longer offered (web-933-02)', () => {
  const def = { type: InputTypeENUM.DROPDOWN as const, name: 'd', displayName: 'D', options: ['a', 'b'] };
  const field = (over: object, value: string, handlers: object, nodeData = {}) => (
    <DropdownInput def={{ ...def, ...over }} value={value} onChange={vi.fn()} nodeData={nodeData} orgId="o" componentId="c" {...handlers} />
  );

  it.each([['required', { required: true }], ['with a default', { value: 'a' }], ['optional', {}]])('stays when the step is opened, is marked, and goes with a choice: %s', (_what, over) => {
    const handlers = { onChange: vi.fn(), onNormalize: vi.fn() };
    render(field(over, 'gone', handlers), { wrapper });
    const select = screen.getByRole('combobox');
    expect(select).toHaveDisplayValue('gone');
    expect(select).toHaveAccessibleDescription('“gone” is no longer offered. Choose another value.');
    expect(select).toBeInvalid();
    expect(handlers.onNormalize).not.toHaveBeenCalled();
    fireEvent.change(select, { target: { value: 'b' } });
    expect(handlers.onChange).toHaveBeenCalledExactlyOnceWith('b');
  });

  it('is not marked when it is offered, or when nothing is chosen', () => {
    const { rerender } = render(field({}, 'a', {}), { wrapper });
    expect(screen.getByRole('combobox')).toBeValid();
    rerender(field({}, '', {}));
    expect(screen.getByRole('combobox')).toBeValid();
    expect(screen.queryByText(/no longer offered/)).not.toBeInTheDocument();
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
        componentId="llm"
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
        componentId="llm"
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
        componentId="example"
      />,
      { wrapper },
    );
    expect(screen.getByRole('button', { name: /refresh/i })).toBeInTheDocument();
  });
});

describe('DropdownInput — a saved value that only the server knows (web-043-02)', () => {
  const def = {
    type: InputTypeENUM.DROPDOWN as const, name: 'model', displayName: 'Model', required: true, options: ['a'],
    dependsOn: ['provider'], optionsByDep: { ollama: ['curated'] }, loadOptions: { source: 'svc' as const, allowedHosts: ['localhost'] },
  };
  function show(value: string, answer: () => Response | Promise<Response>) {
    server.use(http.post('*/organizations/o/components/llm/inputs/model/options', answer));
    const onChange = vi.fn();
    render(<DropdownInput def={def} value={value} onChange={onChange} nodeData={{ provider: 'ollama' }} orgId="o" componentId="llm" />, {
      wrapper: ({ children }) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>,
    });
    return onChange;
  }

  it('stays while the options load, and when they hold it', async () => {
    const onChange = show('mine', () => HttpResponse.json({ options: [{ value: 'other' }, { value: 'mine' }] }));
    expect(screen.getByRole('combobox')).toHaveValue('mine');
    expect(await screen.findByRole('option', { name: 'other' })).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveValue('mine');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('stays when they cannot be loaded', async () => {
    const onChange = show('mine', () => new HttpResponse(null, { status: 503 }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveValue('mine');
    expect(onChange).not.toHaveBeenCalled();
  });

  // svc answers with a list of its own when there is no connection or the vendor cannot be reached.
  it('stays when the server answers without it, so that opening a flow never replaces a model (web-927-01)', async () => {
    const onChange = show('my-own-model:7b', () => HttpResponse.json({ options: [{ value: 'other' }] }));
    expect(await screen.findByRole('option', { name: 'other' })).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveValue('my-own-model:7b');
    expect(screen.getByRole('combobox')).toBeValid(); // that list does not say that it is gone
    expect(screen.queryByText(/no longer offered/)).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('an empty one asks for a choice (D131)', async () => {
    const onChange = show('', () => HttpResponse.json({ options: [{ value: 'other' }] }));
    expect(await screen.findByRole('option', { name: 'other' })).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveDisplayValue('Choose…');
    expect(onChange).not.toHaveBeenCalled();
  });

  describe('when what the list depends on changes', () => {
    const at = (onChange: () => void, value: string, provider: string, other = 1) => (
      <DropdownInput def={{ ...def, value: 'other', loadOptions: { ...def.loadOptions, activeWhen: { provider: 'ollama' } }, optionsByDep: { ...def.optionsByDep, openai: ['gpt'] } }} value={value} onChange={onChange} nodeData={{ provider, other }} orgId="o" componentId="llm" />
    );
    const start = (value: string, provider: string) => {
      server.use(http.post('*/organizations/o/components/llm/inputs/model/options', () => HttpResponse.json({ options: [{ value: 'other' }] })));
      const onChange = vi.fn();
      return { onChange, ...render(at(onChange, value, provider), { wrapper }) };
    };

    it('the value of the provider before is replaced, in both directions', async () => {
      const there = start('gpt', 'openai');
      there.rerender(at(there.onChange, 'gpt', 'ollama'));
      await waitFor(() => expect(there.onChange).toHaveBeenCalledWith('other'));
      there.unmount();

      const back = start('mine', 'ollama');
      expect(await screen.findByRole('option', { name: 'other' })).toBeInTheDocument();
      back.rerender(at(back.onChange, 'mine', 'openai'));
      await waitFor(() => expect(back.onChange).toHaveBeenCalledWith('gpt'));
    });

    it('a value that came along with the change stays, as after an undo; and so does one when something else changes', async () => {
      const { onChange, rerender } = start('gpt', 'openai');
      rerender(at(onChange, 'mine', 'ollama'));
      expect(await screen.findByRole('option', { name: 'other' })).toBeInTheDocument();
      rerender(at(onChange, 'mine', 'ollama', 2));
      expect(screen.getByRole('combobox')).toHaveValue('mine');
      expect(onChange).not.toHaveBeenCalled();
    });
  });
});
