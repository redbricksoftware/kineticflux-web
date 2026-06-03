import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { AppLink, IconButton, SecondaryButton } from '@/components/ui';
import type { WorkerRowDTO } from '@/api/platform/platformQueueHealth.types';

interface Props {
  open: boolean;
  wedged: WorkerRowDTO[];
  onClose: () => void;
  /** Ref to the element that triggered the drawer open — focus is restored on close. */
  triggerRef?: React.RefObject<HTMLElement | null>;
}

export function WedgedWorkerDrawer({ open, wedged, onClose, triggerRef }: Props) {
  const { t } = useTranslation('platform-queue-health');
  const drawerRef = useRef<HTMLElement>(null);

  // Move focus into the drawer when it opens; restore to trigger on close.
  useEffect(() => {
    if (!open) return;
    const el = drawerRef.current;
    if (el) {
      // Focus the drawer container so keyboard nav starts inside it.
      el.focus();
    }
    // Capture the trigger element at effect-run time so the cleanup
    // reliably restores focus even if the ref changes later.
    const trigger = triggerRef?.current ?? null;
    return () => {
      if (trigger) {
        trigger.focus();
      }
    };
  }, [open, triggerRef]);

  // Trap Tab / Shift+Tab inside the drawer while open.
  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key !== 'Tab') return;
      const el = drawerRef.current;
      if (!el) return;
      const focusable = Array.from(
        el.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusable.length === 0) return;
      // focusable.length > 0 guarantees these indices exist.
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      if (e.shiftKey) {
        if (document.activeElement === first) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <aside
      ref={drawerRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="wedged-drawer-title"
      tabIndex={-1}
      className="fixed inset-y-0 right-0 z-40 w-96 overflow-y-auto border-l border-zinc-200 bg-white p-4 shadow-xl dark:border-white/10 dark:bg-zinc-900 outline-none"
    >
      <div className="mb-3 flex items-center justify-between">
        <h2 id="wedged-drawer-title" className="text-base font-semibold">{t('wedged.drawerTitle')}</h2>
        <IconButton type="button" aria-label={t('wedged.closeAriaLabel')} onClick={onClose}>
          ×
        </IconButton>
      </div>
      <p className="mb-4 text-xs text-zinc-500">{t('wedged.explanation')}</p>
      <ul className="space-y-3 text-sm">
        {wedged.map((w) => (
          <li key={w.workerId} className="rounded border border-zinc-200 p-2 dark:border-white/10">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs">{w.workerId}</span>
              <SecondaryButton
                type="button"
                onClick={() => void navigator.clipboard.writeText(w.workerId)}
              >
                {t('wedged.copy')}
              </SecondaryButton>
            </div>
            <div className="text-xs text-zinc-500">{w.queue ?? '—'}</div>
            {w.currentJob && (
              <AppLink href={`/platform/runs/${w.currentJob.flowRunId}`}>
                {w.currentJob.flowName}
              </AppLink>
            )}
          </li>
        ))}
      </ul>
    </aside>
  );
}
