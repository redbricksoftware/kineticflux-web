import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useGlobalSearch } from '@/api/platform/useGlobalSearch';
import { reportError } from '@/lib/reportError';
import type { PlatformSearchType } from '@kineticflux/shared-dto/platform/platformSearch.dto';
import { Dialog, DialogTitle, DialogBody } from '@/components/ui';
import { Input } from '@/components/ui';

interface GlobalSearchDialogProps {
  open: boolean;
  onClose: () => void;
}

function ResultTypeChip({ type }: { type: PlatformSearchType }) {
  const { t } = useTranslation('platform');
  return (
    <span className="text-xs px-2 py-0.5 mr-2 rounded bg-zinc-200 uppercase dark:bg-zinc-700">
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

  return (
    <Dialog open={open} onClose={onClose} size="2xl">
      <DialogTitle>{t('search.openDialog')}</DialogTitle>
      <DialogBody>
        <Input
          ref={inputRef}
          placeholder={t('search.placeholder')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label={t('search.placeholder')}
          autoComplete="off"
          spellCheck={false}
        />
        <div className="mt-2 max-h-96 overflow-y-auto" role="listbox" aria-label={t('search.openDialog')}>
          {isFetching && (
            <div className="px-4 py-3 text-zinc-500" aria-live="polite">
              &hellip;
            </div>
          )}
          {!isFetching && data && data.items.length === 0 && (
            <div className="px-4 py-3 text-zinc-500" aria-live="polite">
              {t('search.noResults')}
            </div>
          )}
          {data?.items.map((result) => (
            // Raw <button> kept: role="option" inside a listbox with custom
            // ResultTypeChip layout — no intent button maps to this pattern.
            // eslint-disable-next-line no-restricted-syntax
            <button
              key={`${result.type}:${result.id}`}
              className="w-full text-left px-4 py-2 hover:bg-zinc-100 border-b last:border-0 dark:hover:bg-zinc-800 dark:border-white/5"
              role="option"
              aria-selected={false}
              onClick={() => {
                // Open-redirect guard: search results must navigate within the
                // app. Refuse absolute/external URLs and known bypass forms:
                //   //host/path  — protocol-relative (parsed as //host by browsers)
                //   /\host/path — backslash bypass (treated as //host by some browsers)
                const { url } = result;
                const isUnsafe =
                  !url.startsWith('/') ||
                  url.startsWith('//') ||
                  url.startsWith('/\\');
                if (isUnsafe) {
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
          <div className="px-4 py-2 text-xs text-zinc-500 border-t border-zinc-100 dark:border-white/5">
            {t(`search.interpretedAs.${data.interpretedAs}`)}
          </div>
        )}
      </DialogBody>
    </Dialog>
  );
}
