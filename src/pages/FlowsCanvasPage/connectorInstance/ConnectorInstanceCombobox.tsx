import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, Pencil, Plus, X } from 'lucide-react';
import { CredentialTestStatusENUM } from '@kineticflux/shared-dto/enums/index';
import type { ConnectorInstanceRowDTO } from '@/api/connectors';
import { signInStateOf } from '@/lib/signInState';

interface ConnectorInstanceComboboxProps {
  instances: ReadonlyArray<ConnectorInstanceRowDTO>;
  value: string;
  disabled?: boolean;
  ariaLabel: string;
  onChange: (connectorInstanceId: string) => void;
  /**
   * When provided, renders a divider + "Create new connection" item at the END of
   * the dropdown. Clicking it closes the menu and invokes onCreate without
   * committing a selection.
   */
  onCreate?: () => void;
  /**
   * When provided, renders a small pencil icon next to each row's name. Clicking
   * it invokes onEdit(instance.connectorInstanceId) and does NOT commit the row
   * as the selection.
   */
  onEdit?: (instanceId: string) => void;
  /**
   * Optional first option representing no selected connection (e.g. optional
   * public-endpoint HTTP requests). Shown as the displayed value when empty
   * and closed, instead of leaving the field blank.
   */
  emptyOptionLabel?: string;
  /** Incrementing token to focus this combobox from outside (e.g. clicking a node card badge). */
  focusToken?: number;
  /** True while the organization's connections list is still loading. */
  isLoading?: boolean;
  /** Display name when the selected id matches a switched-off connection filtered out of `instances`. */
  disabledMatchName?: string;
}

/**
 * Searchable picker for ConnectorInstanceRowDTO. Replaces the native <select>
 * in ConnectorInstanceSelectionSection so flows whose org has dozens of
 * instances per vendor can be scrolled by typing instead of a long dropdown.
 *
 * Keyboard model:
 *  - ArrowDown / ArrowUp: move highlight; opens menu if closed
 *  - Enter: commit highlighted option, if the menu is open
 *  - Escape: close menu (does not clear value)
 *  - Typing into the input filters the option list by case-insensitive substring
 *
 * Click-outside closes the menu. The component is fully controlled — `value`
 * is the connectorInstanceId, never the displayed name string.
 */
export function ConnectorInstanceCombobox({ instances, value, disabled = false, ariaLabel, onChange, onCreate, onEdit, emptyOptionLabel, focusToken, isLoading = false, disabledMatchName }: ConnectorInstanceComboboxProps) {
  const { t, i18n } = useTranslation(['canvas']);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);
  // Track prev {query, open} to reset the highlight when either changes (adjust-during-render).
  const [prevHighlightKey, setPrevHighlightKey] = useState<{ query: string; open: boolean }>({ query, open });
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listboxRef = useRef<HTMLUListElement | null>(null);
  const listboxId = useId();
  // Fixed-positioned coordinates for the portaled listbox. We portal to
  // document.body so the dropdown isn't clipped by ancestors with
  // overflow:hidden / overflow-y:auto (the auth panel uses overflow-y:auto).
  const [listboxRect, setListboxRect] = useState<{ top: number; left: number; width: number } | null>(null);

  const enabledInstances = useMemo(() => instances.filter((i) => i.enabled !== false), [instances]);
  const selected = value !== ''
    ? enabledInstances.find((i) => i.connectorInstanceId === value) ?? null
    : null;
  const disabledInList = value !== '' && !selected
    ? instances.find((i) => i.connectorInstanceId === value && i.enabled === false) ?? null
    : null;
  const resolvedDisabledName = disabledMatchName ?? disabledInList?.name;
  const isUnresolved = value !== '' && !selected && !isLoading;
  const unresolvedLabel = !isUnresolved
    ? undefined
    : resolvedDisabledName
      ? t('canvas:auth.instances.connectionDisabled', { name: resolvedDisabledName })
      : t('canvas:auth.instances.connectionNotFound');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length === 0) return enabledInstances;
    return enabledInstances.filter((i) => i.name.toLowerCase().includes(q));
  }, [enabledInstances, query]);

  const showEmptyOption = Boolean(emptyOptionLabel) && (
    query.trim().length === 0 || emptyOptionLabel!.toLowerCase().includes(query.trim().toLowerCase())
  );
  const emptyOffset = showEmptyOption ? 1 : 0;

  // Reset highlight when query or open changes (adjust-during-render): to the first match of what
  // was typed, else to the current connection, so that Enter alone does not replace it.
  if (query !== prevHighlightKey.query || open !== prevHighlightKey.open) {
    setPrevHighlightKey({ query, open });
    if (value !== '' && query.trim() === '') {
      const idx = filtered.findIndex((i) => i.connectorInstanceId === value);
      setHighlight(idx >= 0 ? idx + emptyOffset : -1);
    } else {
      setHighlight(0);
    }
  }

  useEffect(() => {
    if (focusToken === undefined) return;
    const input = inputRef.current;
    if (!input || disabled) return;
    input.focus();
    input.scrollIntoView?.({ block: 'nearest' });
  }, [focusToken, disabled]);

  // Close on click outside. The listbox lives in a portal so we must also
  // ignore mousedowns that originate inside it (target not contained by the
  // input container).
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (containerRef.current?.contains(t)) return;
      if (listboxRef.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  // Position the portaled listbox under the input. Recomputes on open and on
  // ancestor scroll/resize so it stays anchored as the auth panel scrolls.
  // When closed, we skip the measurement; the portal is already gated on
  // `open && listboxRect` so stale rect state is never rendered.
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (rect) {
        setListboxRect({ top: rect.bottom + 4, left: rect.left, width: rect.width });
      }
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [open]);

  const commit = (instance: ConnectorInstanceRowDTO | null) => {
    onChange(instance?.connectorInstanceId ?? '');
    setQuery('');
    setOpen(false);
    inputRef.current?.blur();
  };

  // Total navigable rows in the listbox: optional empty option + filtered options + optional create item.
  const createItemIndex = onCreate ? emptyOffset + filtered.length : -1;
  const totalItems = emptyOffset + filtered.length + (onCreate ? 1 : 0);

  const fireCreate = () => {
    if (!onCreate) return;
    setQuery('');
    setOpen(false);
    inputRef.current?.blur();
    onCreate();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setHighlight((h) => Math.min(h + 1, Math.max(totalItems - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!open) return;
      if (showEmptyOption && highlight === 0) {
        commit(null);
        return;
      }
      if (createItemIndex !== -1 && highlight === createItemIndex) {
        fireCreate();
        return;
      }
      const pick = filtered[highlight - emptyOffset];
      if (pick) commit(pick);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      setQuery('');
    }
  };

  // The displayed text:
  // - When the menu is open and the user is typing → show their query.
  // - Empty value → show emptyOptionLabel when optional, else empty.
  // - Non-empty value while loading → show neither "No connection" nor an error.
  // - Non-empty value without an enabled match → show warning label (disabled or not found).
  // - Matched enabled connection → show its name.
  let displayValue: string;
  let placeholder: string;
  if (open) {
    displayValue = query;
  } else if (value === '') {
    displayValue = emptyOptionLabel ?? '';
  } else if (selected) {
    displayValue = selected.name;
  } else if (isLoading) {
    displayValue = '';
  } else {
    displayValue = unresolvedLabel ?? '';
  }

  if (value === '') {
    placeholder = emptyOptionLabel ?? t('canvas:auth.instances.pickPrompt');
  } else if (selected) {
    placeholder = selected.name;
  } else if (isLoading) {
    placeholder = t('canvas:auth.instances.loading');
  } else {
    placeholder = unresolvedLabel ?? t('canvas:auth.instances.pickPrompt');
  }

  const inputToneClass = isUnresolved
    ? 'border-amber-400 bg-amber-50/70 text-amber-900 placeholder:text-amber-800/80 dark:border-amber-600/70 dark:bg-amber-950/30 dark:text-amber-200 dark:placeholder:text-amber-300/80'
    : 'border-input bg-background';
  const statusAttr = value === ''
    ? 'empty'
    : selected
      ? 'connected'
      : isLoading
        ? 'loading'
        : resolvedDisabledName
          ? 'disabled'
          : 'missing';

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-center gap-1">
        {/* eslint-disable-next-line no-restricted-syntax -- combobox input with role="combobox" and custom ARIA wiring; must remain native <input> for pointer/keyboard model */}
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-label={ariaLabel}
          placeholder={placeholder || t('canvas:auth.instances.searchPlaceholder')}
          value={displayValue}
          disabled={disabled}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          className={`w-full rounded border px-2 py-1 pr-12 text-xs ${inputToneClass}`}
          data-testid="connector-instance-combobox-input"
          data-status={statusAttr}
        />
        <div className="pointer-events-none absolute right-1 top-1/2 flex -translate-y-1/2 items-center gap-1">
          {(selected || isUnresolved) && !disabled && (
            // eslint-disable-next-line no-restricted-syntax -- combobox auxiliary button with mouseDown semantics; inside role="combobox" ARIA region (rule d)
            <button
              type="button"
              onMouseDown={(e) => {
                // mouseDown (not click) so we beat the click-outside close handler.
                e.preventDefault();
                commit(null);
              }}
              className="pointer-events-auto rounded p-0.5 text-muted-fg hover:bg-muted hover:text-fg"
              aria-label={t('canvas:auth.instances.clearSelection')}
              data-testid="connector-instance-combobox-clear"
            >
              <X size={12} />
            </button>
          )}
          {/* eslint-disable-next-line no-restricted-syntax -- combobox toggle button with mouseDown semantics; inside role="combobox" ARIA region (rule d) */}
          <button
            type="button"
            tabIndex={-1}
            onMouseDown={(e) => {
              e.preventDefault();
              if (disabled) return;
              setOpen((v) => !v);
              inputRef.current?.focus();
            }}
            className="pointer-events-auto rounded p-0.5 text-muted-fg hover:bg-muted hover:text-fg"
            aria-label={t('canvas:auth.instances.openMenu')}
            data-testid="connector-instance-combobox-toggle"
          >
            <ChevronDown size={12} />
          </button>
        </div>
      </div>

      {open && listboxRect && createPortal(
        <ul
          ref={listboxRef}
          id={listboxId}
          role="listbox"
          style={{
            position: 'fixed',
            top: listboxRect.top,
            left: listboxRect.left,
            width: listboxRect.width,
          }}
          className="z-50 max-h-56 overflow-y-auto rounded border border-border bg-background py-1 text-xs shadow-lg"
          data-testid="connector-instance-combobox-listbox"
        >
          {showEmptyOption && (
            <li
              role="option"
              aria-selected={value === ''}
              onMouseEnter={() => setHighlight(0)}
              onMouseDown={(e) => {
                e.preventDefault();
                commit(null);
              }}
              className={`flex cursor-pointer items-center gap-2 px-2 py-1 ${highlight === 0 ? 'bg-muted' : ''}`}
              data-testid="connector-instance-combobox-empty-option"
            >
              <Check size={10} className={value === '' ? 'opacity-100' : 'opacity-0'} />
              <span className="flex-1 truncate">{emptyOptionLabel}</span>
            </li>
          )}
          {filtered.length === 0 && !showEmptyOption && (
            <li className="px-2 py-1 text-muted-fg" data-testid="connector-instance-combobox-empty">
              {t('canvas:auth.instances.noMatches')}
            </li>
          )}
          {filtered.map((inst, idx) => {
            const optionIndex = idx + emptyOffset;
            const isSelected = inst.connectorInstanceId === value;
            const isHighlight = optionIndex === highlight;
            return (
              <li
                key={inst.connectorInstanceId}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setHighlight(optionIndex)}
                onMouseDown={(e) => {
                  // mouseDown so the click happens before blur closes the menu.
                  e.preventDefault();
                  commit(inst);
                }}
                className={`flex cursor-pointer items-center gap-2 px-2 py-1 ${isHighlight ? 'bg-muted' : ''}`}
                data-testid={`connector-instance-combobox-option-${inst.connectorInstanceId}`}
              >
                <Check size={10} className={isSelected ? 'opacity-100' : 'opacity-0'} />
                <span className="flex-1 truncate">{inst.name}</span>
                {(() => {
                  let pillLabel: string;
                  let pillColors: string;
                  const signIn = signInStateOf(inst.metadata);
                  if (signIn?.kind === 'over') {
                    pillLabel = t('canvas:auth.instances.pill.signInAgain');
                    pillColors = 'bg-red-100 text-red-800';
                  } else if (signIn && inst.lastTestStatus !== CredentialTestStatusENUM.FAILED) {
                    pillLabel = t('canvas:auth.instances.pill.signInEnds', { date: signIn.at.toLocaleDateString(i18n.language) });
                    pillColors = 'bg-amber-100 text-amber-800';
                  } else if (inst.lastTestStatus === CredentialTestStatusENUM.VERIFIED) {
                    pillLabel = t('canvas:auth.instances.pill.verified');
                    pillColors = 'bg-green-100 text-green-800';
                  } else if (inst.lastTestStatus === CredentialTestStatusENUM.FAILED) {
                    pillLabel = t('canvas:auth.instances.pill.failed');
                    pillColors = 'bg-red-100 text-red-800';
                  } else {
                    pillLabel = t('canvas:auth.instances.pill.notTested');
                    pillColors = 'bg-amber-100 text-amber-800';
                  }
                  return (
                    <span
                      className={`ml-auto inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-medium ${pillColors}`}
                    >
                      {pillLabel}
                    </span>
                  );
                })()}
                {onEdit && (
                  // eslint-disable-next-line no-restricted-syntax -- role="option" inside listbox; edit affordance inside dropdown item (rule d)
                  <button
                    type="button"
                    tabIndex={-1}
                    onMouseDown={(e) => {
                      // Beat the parent row's mouseDown commit handler.
                      e.preventDefault();
                      e.stopPropagation();
                      onEdit(inst.connectorInstanceId);
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                    }}
                    className="pointer-events-auto rounded p-0.5 text-muted-fg hover:bg-muted-foreground/10 hover:text-fg"
                    aria-label={t('canvas:auth.instances.editAria', { name: inst.name })}
                    data-testid={`connector-instance-combobox-edit-${inst.connectorInstanceId}`}
                  >
                    <Pencil size={12} />
                  </button>
                )}
              </li>
            );
          })}
          {onCreate && (
            <>
              {(filtered.length > 0 || showEmptyOption) && (
                <li role="separator" className="my-1 border-t border-border" data-testid="connector-instance-combobox-create-separator" />
              )}
              <li
                role="option"
                aria-selected={false}
                aria-label={t('canvas:auth.instances.createNewInline')}
                onMouseEnter={() => setHighlight(createItemIndex)}
                onMouseDown={(e) => {
                  // mouseDown so the click happens before blur closes the menu.
                  e.preventDefault();
                  fireCreate();
                }}
                className={`flex cursor-pointer items-center gap-2 px-2 py-1 text-muted-fg ${highlight === createItemIndex ? 'bg-muted' : ''}`}
                data-testid="connector-instance-combobox-create"
              >
                <Plus size={12} />
                <span className="truncate">{t('canvas:auth.instances.createNewInline')}</span>
              </li>
            </>
          )}
        </ul>,
        document.body,
      )}
    </div>
  );
}
