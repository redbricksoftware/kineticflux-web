import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle } from 'lucide-react';
import { useAuthStore } from '@/auth/authStore';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import {
  useErrorConsoleStore,
  hydrateMutedFromSession,
} from '@/stores/errorConsoleStore';
import { useErrorConsoleDockStore } from './errorConsoleDockStore';
import { SecondaryButton } from '@/components/ui';

function formatAge(
  now: number,
  at: number,
  t: (k: string, v?: Record<string, unknown>) => string,
): string {
  const ms = Math.max(0, now - at);
  if (ms < 5_000) return t('console.ageJustNow');
  if (ms < 60_000) return t('console.ageSeconds', { n: Math.floor(ms / 1000) });
  return t('console.ageMinutes', { n: Math.floor(ms / 60_000) });
}

export function ErrorConsoleDock() {
  const { t } = useTranslation('errors');
  const isPlatformAdmin = useAuthStore((s) =>
    s.hasPermission(null, PermissionENUM.PLATFORM_ADMIN),
  );
  const entries = useErrorConsoleStore((s) => s.entries);
  const muted = useErrorConsoleStore((s) => s.muted);
  const mute = useErrorConsoleStore((s) => s.mute);
  const unmute = useErrorConsoleStore((s) => s.unmute);
  const clearAll = useErrorConsoleStore((s) => s.clear);
  const open = useErrorConsoleDockStore((s) => s.open);
  const toggle = useErrorConsoleDockStore((s) => s.toggle);
  const selectedId = useErrorConsoleDockStore((s) => s.selectedEntryId);
  const setSelected = useErrorConsoleDockStore((s) => s.setSelected);
  const [copied, setCopied] = useState(false);
  // Ref holds the id of the "reset copied flag" timer so we can clear it on
  // unmount and avoid a setState-after-unmount warning (item 6a).
  const copiedTimerRef = useRef<number | undefined>(undefined);
  // `now` drives the relative-age labels; read it in render instead of calling
  // the impure Date.now() during render (react-hooks/purity). Date.now() is
  // confined to the lazy initializer + the interval callback below.
  const [now, setNow] = useState(() => Date.now());

  // Hydrate session-muted ids on first admin render.
  useEffect(() => {
    if (isPlatformAdmin) hydrateMutedFromSession();
  }, [isPlatformAdmin]);

  // Refresh "now" every 15s so "age" labels stay current while the panel is open.
  useEffect(() => {
    if (!open) return;
    const interval = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(interval);
  }, [open]);

  // Clear the "copied" revert timer on unmount to prevent setState-after-unmount.
  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== undefined) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  const selected = useMemo(
    () => entries.find((e) => e.id === selectedId) ?? entries[0] ?? null,
    [entries, selectedId],
  );

  if (!isPlatformAdmin) return null;

  return (
    <>
      <button
        type="button"
        aria-label={t('console.badgeAriaLabel', { count: entries.length })}
        className="fixed bottom-4 right-4 z-50 flex items-center gap-1.5 rounded-full border border-red-300 bg-red-600 px-3 py-1.5 text-xs font-semibold text-white shadow-lg hover:bg-red-700"
        onClick={() => {
          toggle();
          if (!selectedId && entries[0]) setSelected(entries[0].id);
        }}
      >
        <AlertTriangle className="h-3.5 w-3.5" />
        {entries.length}
      </button>
      {open && (
        <div className="fixed bottom-16 right-4 z-50 flex h-[70vh] w-[640px] max-w-[95vw] flex-col rounded-lg border border-zinc-950/10 bg-white shadow-2xl dark:border-white/10 dark:bg-zinc-900">
          <div className="flex items-center justify-between border-b border-zinc-950/10 px-3 py-2 dark:border-white/10">
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">{t('console.title')}</h2>
            <SecondaryButton
              type="button"
              onClick={clearAll}
            >
              {t('console.clearAll')}
            </SecondaryButton>
          </div>
          {entries.length === 0 ? (
            <div className="flex flex-1 items-center justify-center p-4 text-xs text-zinc-500">
              {t('console.empty')}
            </div>
          ) : (
            <div className="flex min-h-0 flex-1">
              <ul className="w-1/2 overflow-y-auto border-r border-zinc-950/10 dark:border-white/10">
                {entries.map((entry) => {
                  const isSelected = selected?.id === entry.id;
                  const isMuted = muted.has(entry.id);
                  return (
                    <li key={`${entry.id}-${entry.at}`}>
                      <button
                        type="button"
                        className={`flex w-full flex-col items-start gap-0.5 px-3 py-2 text-left text-xs hover:bg-zinc-50 dark:hover:bg-zinc-800 ${
                          isSelected ? 'bg-zinc-50 dark:bg-zinc-800' : ''
                        } ${isMuted ? 'line-through opacity-50' : ''}`}
                        onClick={() => setSelected(entry.id)}
                      >
                        <span className="font-mono">{entry.id}</span>
                        <span className="opacity-70">
                          [{entry.boundary}] {'·'} {formatAge(now, entry.at, t)}
                          {entry.count > 1 ? t('console.repeatCount', { count: entry.count }) : ''}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <div className="flex w-1/2 flex-col overflow-y-auto">
                {selected ? (
                  <div className="flex flex-col gap-2 p-3 text-xs">
                    <div className="font-mono opacity-70">
                      {selected.id} · {selected.boundary}
                    </div>
                    <div className="font-semibold text-red-700">{selected.summary}</div>
                    <pre className="overflow-auto rounded bg-zinc-50 p-2 dark:bg-zinc-800">
                      {selected.error instanceof Error
                        ? selected.error.message
                        : JSON.stringify(selected.error, null, 2)}
                    </pre>
                    {selected.raw !== undefined && (
                      <pre className="overflow-auto rounded bg-zinc-50 p-2 dark:bg-zinc-800">
                        {JSON.stringify(selected.raw, null, 2)}
                      </pre>
                    )}
                    <div className="mt-2 flex items-center gap-2">
                      <SecondaryButton
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(
                              JSON.stringify(selected, null, 2),
                            );
                            setCopied(true);
                            const timer = window.setTimeout(() => setCopied(false), 1500);
                            // Store timer id in the effect-cleanup mechanism by closing over it.
                            // React does not need to track this directly — the 1.5s window is
                            // short-lived and the user must keep the panel open to see the label
                            // revert, so we store it in module scope for cleanup if the component
                            // unmounts before the timer fires.
                            copiedTimerRef.current = timer;
                          } catch {
                            // Clipboard unavailable; ignore.
                          }
                        }}
                      >
                        {copied ? t('console.copied') : t('console.copy')}
                      </SecondaryButton>
                      {muted.has(selected.id) ? (
                        <SecondaryButton
                          type="button"
                          onClick={() => unmute(selected.id)}
                        >
                          {t('console.unmute')}
                        </SecondaryButton>
                      ) : (
                        <SecondaryButton
                          type="button"
                          onClick={() => mute(selected.id)}
                        >
                          {t('console.mute')}
                        </SecondaryButton>
                      )}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
