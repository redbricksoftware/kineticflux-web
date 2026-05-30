import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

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

  const { data, isFetching } = useQuery(debounced);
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
      <label className="block text-sm font-medium mb-1">{label}</label>

      {value ? (
        <div className="flex items-center justify-between border rounded px-2 py-1 text-sm bg-gray-50">
          <div className="min-w-0">
            <div className="truncate font-medium">{value.primary}</div>
            {value.secondary && <div className="truncate text-xs text-gray-500">{value.secondary}</div>}
          </div>
          <button
            type="button"
            className="ml-2 text-xs text-blue-600 hover:underline"
            onClick={clear}
            disabled={disabled}
            aria-label={t('lookupCombobox.clearAriaLabel', { label })}
          >
            {t('lookupCombobox.changeAction')}
          </button>
        </div>
      ) : (
        <input
          className={`w-full border rounded px-2 py-1 text-sm ${errorMessage ? 'border-red-500' : ''}`}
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

      {showPanel && !value && (
        <div className="absolute left-0 right-0 z-10 mt-1 max-h-60 overflow-y-auto rounded border bg-white shadow" role="listbox">
          {isFetching && (
            <div className="px-3 py-2 text-xs text-gray-500" aria-live="polite">
              {t('lookupCombobox.loading')}
            </div>
          )}
          {!isFetching && items.length === 0 && debounced.trim().length >= minQueryLength && (
            <div className="px-3 py-2 text-xs text-gray-500" aria-live="polite">
              {t('lookupCombobox.noResults')}
            </div>
          )}
          {items.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={idx === highlight}
              className={`block w-full text-left px-3 py-2 text-sm ${idx === highlight ? 'bg-amber-50' : 'hover:bg-gray-50'} border-b last:border-0`}
              onMouseEnter={() => setHighlight(idx)}
              onClick={() => commit(item)}
            >
              <div className="font-medium">{item.primary}</div>
              {item.secondary && <div className="text-xs text-gray-500">{item.secondary}</div>}
            </button>
          ))}
        </div>
      )}

      {errorMessage && <div className="mt-1 text-xs text-red-600">{errorMessage}</div>}
    </div>
  );
}
