import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { LookupCombobox, type LookupComboboxItem } from './LookupCombobox';

interface FixtureItem extends LookupComboboxItem {
  raw: { extra: string };
}

const FIXTURES: FixtureItem[] = [
  { id: 'u1', primary: 'Alice', secondary: 'alice@example.test', raw: { extra: 'a' } },
  { id: 'u2', primary: 'Bob', secondary: 'bob@example.test', raw: { extra: 'b' } },
];

function makeUseQuery(items: FixtureItem[], isFetching = false) {
  return (q: string) => ({
    data: q.trim().length >= 2 ? { items } : undefined,
    isFetching,
  });
}

function Harness({ useQuery }: { useQuery: (q: string) => { data?: { items: FixtureItem[] }; isFetching: boolean } }) {
  const [value, setValue] = useState<FixtureItem | null>(null);
  return (
    <LookupCombobox<FixtureItem>
      label="Target user"
      value={value}
      onSelect={setValue}
      useQuery={useQuery}
      debounceMs={0}
    />
  );
}

describe('LookupCombobox', () => {
  it('opens the dropdown when typed input crosses the min length and shows result items', async () => {
    render(<Harness useQuery={makeUseQuery(FIXTURES)} />);
    const input = screen.getByLabelText('Target user');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'al' } });
    await waitFor(() => expect(screen.getByRole('option', { name: /Alice/ })).toBeInTheDocument());
    expect(screen.getByRole('option', { name: /Bob/ })).toBeInTheDocument();
  });

  it('shows the configured "no results" message when the query returns an empty list', async () => {
    render(<Harness useQuery={makeUseQuery([])} />);
    const input = screen.getByLabelText('Target user');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'zz' } });
    await waitFor(() => expect(screen.getByText(/no matches/i)).toBeInTheDocument());
  });

  it('commits the second option on ArrowDown+Enter and swaps the input for the chip', async () => {
    render(<Harness useQuery={makeUseQuery(FIXTURES)} />);
    const input = screen.getByLabelText('Target user');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'al' } });
    await waitFor(() => screen.getByRole('option', { name: /Alice/ }));
    // Initial highlight is index 0; ArrowDown advances to index 1 (Bob).
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByText('Bob')).toBeInTheDocument();
    expect(screen.queryByLabelText('Target user')).toBeNull();
  });

  it('exposes a Change action that lets the operator pick a different item', async () => {
    render(<Harness useQuery={makeUseQuery(FIXTURES)} />);
    const input = screen.getByLabelText('Target user');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'al' } });
    await waitFor(() => screen.getByRole('option', { name: /Alice/ }));
    fireEvent.click(screen.getByRole('option', { name: /Alice/ }));
    fireEvent.click(screen.getByRole('button', { name: /clear target user/i }));
    expect(screen.getByLabelText('Target user')).toBeInTheDocument();
  });

  it('does not pass a meaningful term to useQuery when an item is already selected', async () => {
    const useQuery = vi.fn((_q: string) => ({ data: { items: FIXTURES }, isFetching: false }));
    function SelectedHarness() {
      const [value, setValue] = useState<FixtureItem | null>(FIXTURES[0] ?? null);
      return (
        <LookupCombobox<FixtureItem>
          label="Target user"
          value={value}
          onSelect={setValue}
          useQuery={useQuery}
          debounceMs={0}
        />
      );
    }
    render(<SelectedHarness />);
    // When item is selected, the query term passed should be '' (below minQueryLength).
    const calls = useQuery.mock.calls.map((c) => c[0]);
    expect(calls.every((q) => q === '')).toBe(true);
  });

  it('debounces the query before calling useQuery a second time', async () => {
    vi.useFakeTimers();
    const useQuery = vi.fn((_q: string) => ({ data: { items: [] as FixtureItem[] }, isFetching: false }));
    function DebouncedHarness() {
      const [value, setValue] = useState<FixtureItem | null>(null);
      return (
        <LookupCombobox<FixtureItem>
          label="Target user"
          value={value}
          onSelect={setValue}
          useQuery={useQuery}
          debounceMs={250}
        />
      );
    }
    render(<DebouncedHarness />);
    const input = screen.getByLabelText('Target user');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'a' } });
    fireEvent.change(input, { target: { value: 'al' } });
    fireEvent.change(input, { target: { value: 'ali' } });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    const calls = useQuery.mock.calls.map((c) => c[0]);
    expect(calls).toContain('ali');
    expect(calls.filter((c) => c === 'a').length).toBe(0);
    vi.useRealTimers();
  });
});
