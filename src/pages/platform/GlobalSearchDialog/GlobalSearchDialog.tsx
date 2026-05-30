import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useGlobalSearch } from '@/api/platform/useGlobalSearch';
import { reportError } from '@/lib/reportError';
import type { PlatformSearchType } from '@kineticflux/shared-dto/platform/platformSearch.dto';

interface GlobalSearchDialogProps {
  open: boolean;
  onClose: () => void;
}

function ResultTypeChip({ type }: { type: PlatformSearchType }) {
  const { t } = useTranslation('platform');
  return (
    <span className="text-xs px-2 py-0.5 mr-2 rounded bg-gray-200 uppercase">
      {t(`search.resultType.${type}`, { defaultValue: type })}
    </span>
  );
}

export function GlobalSearchDialog({ open, onClose }: GlobalSearchDialogProps) {
  const { t } = useTranslation('platform');
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // Clear the query when the dialog closes (adjust during render, not an effect).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (!open) {
      setQ('');
      setDebounced('');
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(q), 250);
    return () => clearTimeout(timer);
  }, [q]);

  const { data, isFetching } = useGlobalSearch(debounced);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!open) return;
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 bg-black/40 flex items-start justify-center pt-24 z-50"
      role="dialog"
      aria-modal="true"
      aria-label={t('search.openDialog')}
      onClick={onClose}
    >
      <div
        className="bg-white rounded-lg w-full max-w-2xl shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={inputRef}
          className="w-full px-4 py-3 text-lg outline-none border-b"
          placeholder={t('search.placeholder')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label={t('search.placeholder')}
          autoComplete="off"
          spellCheck={false}
        />
        <div className="max-h-96 overflow-y-auto" role="listbox" aria-label={t('search.openDialog')}>
          {isFetching && (
            <div className="px-4 py-3 text-gray-500" aria-live="polite">
              &hellip;
            </div>
          )}
          {!isFetching && data && data.results.length === 0 && (
            <div className="px-4 py-3 text-gray-500" aria-live="polite">
              {t('search.noResults')}
            </div>
          )}
          {data?.results.map((result) => (
            <button
              key={`${result.type}:${result.id}`}
              className="w-full text-left px-4 py-2 hover:bg-gray-100 border-b last:border-0"
              role="option"
              aria-selected={false}
              onClick={() => {
                // Open-redirect guard: search results must navigate within the
                // app. Refuse absolute/external URLs (a poisoned result must not
                // become a one-click redirect to an attacker origin).
                if (!result.url.startsWith('/') || result.url.startsWith('//')) {
                  reportError({
                    id: `global-search-bad-url:${result.id}`,
                    boundary: 'render',
                    error: new Error(`Refusing non-relative GlobalSearch navigation: ${result.url}`),
                    toast: false,
                  });
                  return;
                }
                navigate(result.url);
                onClose();
              }}
            >
              <ResultTypeChip type={result.type} />
              {result.label}
            </button>
          ))}
        </div>
        {data && (
          <div className="px-4 py-2 text-xs text-gray-500 border-t">
            {t(`search.interpretedAs.${data.interpretedAs}`)}
          </div>
        )}
      </div>
    </div>
  );
}
