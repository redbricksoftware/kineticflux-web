import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Field, Label, ErrorMessage, Input, CancelButton } from '@/components/ui';

export interface LookupComboboxItem {
  /** Stable id used as React key and emitted via onSelect. */
  id: string;
  /** Primary text shown in the dropdown row. */
  primary: string;
  /** Optional second line shown in muted text under the primary text. */
  secondary?: string | null;
}

export interface LookupComboboxProps<T extends LookupComboboxItem> {
  /** Form-field label, rendered above the input. */
  label: string;
  /** Currently selected item (controlled). */
  value: T | null;
  /** Fires when the user picks an item from the dropdown. */
  onSelect: (item: T | null) => void;
  /** Fetcher driven by the typed query — caller wires this to a debounced query hook. */
  useQuery: (q: string) => { data?: { items: T[] }; isFetching: boolean };
  /** Placeholder for the empty input. */
  placeholder?: string;
  /** Disables the input entirely (e.g., while a parent mutation is in flight). */
  disabled?: boolean;
  /** Renders a red border + (optionally) the message below when truthy. */
  errorMessage?: string | null;
  /** ms before the typed query is forwarded to `useQuery`. Defaults to 250. */
  debounceMs?: number;
  /** Min chars before queries start firing — passed down via `useQuery` semantics. */
  minQueryLength?: number;
  /** Optional aria-label override; defaults to `label`. */
  ariaLabel?: string;
}

/**
 * Generic type-ahead combobox: input + scrollable dropdown of results.
 * Lookup-only — the parent owns the selection state. Keyboard: ArrowDown / ArrowUp / Enter / Escape.
 */
export function LookupCombobox<T extends LookupComboboxItem>(props: LookupComboboxProps<T>) {
  const { t } = useTranslation('platform');
  const {
    label,
    value,
    onSelect,
    useQuery,
    placeholder,
    disabled,
    errorMessage,
    debounceMs = 250,
    minQueryLength = 2,
    ariaLabel,
  } = props;

  const [query, setQuery] = useState<string>('');
  const [debounced, setDebounced] = useState<string>('');
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handle = setTimeout(() => setDebounced(query), debounceMs);
    return () => clearTimeout(handle);
  }, [query, debounceMs]);

  // Gate the query: suppress it when an item is already selected or the debounced
  // term hasn't reached the minimum length yet. Callers implement the actual
  // `enabled` guard inside their useQuery wrapper, but we also pass '' here so
  // callers that apply a length-based enabled gate get a consistent signal.
  const queryTerm = value !== null || debounced.trim().length < minQueryLength ? '' : debounced;
  const { data, isFetching } = useQuery(queryTerm);
  const items = data?.items ?? [];

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Clamp the highlighted index when the list shrinks. Adjust during render
  // (React's documented alternative to a layout effect) so we never paint a
  // stale out-of-range index; converges once highlight is 0.
  if (highlight >= items.length && highlight !== 0) {
    setHighlight(0);
  }

  function commit(item: T) {
    onSelect(item);
    setQuery('');
    setDebounced('');
    setOpen(false);
  }

  function clear() {
    onSelect(null);
    setQuery('');
    setDebounced('');
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setHighlight((h) => Math.min(h + 1, items.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === 'Enter' && open && items[highlight]) {
      e.preventDefault();
      commit(items[highlight]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  }

  const showPanel = open && (debounced.trim().length >= minQueryLength || isFetching);

  return (
    <div ref={containerRef} className="relative">
      <Field>
        <Label>{label}</Label>

        {value ? (
          <div className="flex items-center justify-between rounded-lg border border-zinc-950/10 bg-zinc-50 px-2 py-1 text-sm dark:border-white/10 dark:bg-zinc-900">
            <div className="min-w-0">
              <div className="truncate font-medium text-zinc-950 dark:text-white">{value.primary}</div>
              {value.secondary && <div className="truncate text-xs text-zinc-500 dark:text-zinc-400">{value.secondary}</div>}
            </div>
            <CancelButton
              type="button"
              onClick={clear}
              disabled={disabled}
              aria-label={t('lookupCombobox.clearAriaLabel', { label })}
            >
              {t('lookupCombobox.changeAction')}
            </CancelButton>
          </div>
        ) : (
          <Input
            invalid={!!errorMessage}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKeyDown}
            placeholder={placeholder}
            disabled={disabled}
            aria-label={ariaLabel ?? label}
            aria-expanded={open}
            aria-autocomplete="list"
            autoComplete="off"
            spellCheck={false}
          />
        )}

        {errorMessage && <ErrorMessage>{errorMessage}</ErrorMessage>}
      </Field>

      {showPanel && !value && (
        <div
          className="absolute left-0 right-0 z-10 mt-1 max-h-60 overflow-y-auto rounded-lg border border-zinc-950/10 bg-white shadow-lg dark:border-white/10 dark:bg-zinc-900"
          role="listbox"
        >
          {isFetching && (
            <div className="px-3 py-2 text-xs text-zinc-500" aria-live="polite">
              {t('lookupCombobox.loading')}
            </div>
          )}
          {!isFetching && items.length === 0 && debounced.trim().length >= minQueryLength && (
            <div className="px-3 py-2 text-xs text-zinc-500" aria-live="polite">
              {t('lookupCombobox.noResults')}
            </div>
          )}
          {items.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={idx === highlight}
              className={`block w-full border-b border-zinc-950/5 px-3 py-2 text-left text-sm last:border-0 dark:border-white/5 ${
                idx === highlight
                  ? 'bg-zinc-50 dark:bg-zinc-800'
                  : 'hover:bg-zinc-50 dark:hover:bg-zinc-800'
              }`}
              onMouseEnter={() => setHighlight(idx)}
              onClick={() => commit(item)}
            >
              <div className="font-medium text-zinc-950 dark:text-white">{item.primary}</div>
              {item.secondary && <div className="text-xs text-zinc-500 dark:text-zinc-400">{item.secondary}</div>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
