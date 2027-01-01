import { createContext, forwardRef, useContext } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

/**
 * Presentational atoms for the adaptive floating pill toolbar.
 * Spec: meta/docs/superpowers/specs/2026-07-10-canvas-toolbar-adaptive-pill-design.md
 * The pill skin (frost, quiet/CTA/notice/chip treatments) is defined ONCE here.
 *
 * `PillContainer` shares `compact` through context so nested toolbar controls
 * (`LockToggle`, `SettingsDrawerTrigger`, `FlowTodosButton`, `RunButton`, etc.)
 * tighten together based on the canvas width instead of the viewport width.
 */

const PillCompactContext = createContext(false);

export const PillContainer = forwardRef<
  HTMLDivElement,
  { compact?: boolean; children: ReactNode }
>(function PillContainer({ compact = false, children }, ref) {
  return (
    <PillCompactContext.Provider value={compact}>
      <div
        ref={ref}
        data-testid="pill-container"
        className={`pointer-events-auto flex max-w-full min-w-0 flex-wrap items-center justify-center rounded-3xl border border-black/10 bg-white/55 shadow-lg backdrop-blur-[14px] dark:border-white/10 dark:bg-[#151E2D]/60 ${
          compact ? 'gap-0 p-1' : 'gap-0.5 p-1.5'
        }`}
      >
        {children}
      </div>
    </PillCompactContext.Provider>
  );
});

export function PillDivider({ compact }: { compact?: boolean }) {
  const ctxCompact = useContext(PillCompactContext);
  const isCompact = compact ?? ctxCompact;
  return (
    <span
      data-testid="pill-divider"
      aria-hidden="true"
      className={`w-px shrink-0 self-center bg-black/10 dark:bg-white/15 ${
        isCompact ? 'mx-px h-5' : 'mx-1 h-6'
      }`}
    />
  );
}

type QuietProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  iconOnly?: boolean;
  active?: boolean;
  compact?: boolean;
};

export const PillQuietButton = forwardRef<HTMLButtonElement, QuietProps>(
  function PillQuietButton(
    { iconOnly, active, compact, className = '', type = 'button', ...props },
    ref,
  ) {
    const ctxCompact = useContext(PillCompactContext);
    const isCompact = compact ?? ctxCompact;
    return (
      // eslint-disable-next-line no-restricted-syntax -- pill-skin ghost button; no Catalyst intent variant matches
      <button
        ref={ref}
        type={type}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full font-medium whitespace-nowrap text-foreground/80 hover:bg-black/5 disabled:opacity-50 dark:hover:bg-white/10 ${
          isCompact ? 'text-xs' : 'text-sm'
        } ${
          iconOnly
            ? isCompact
              ? 'p-1.5'
              : 'px-2.5 py-2'
            : isCompact
              ? 'px-2 py-1.5'
              : 'px-3 py-2'
        } ${active ? 'bg-black/10 dark:bg-white/15' : ''} ${className}`}
        {...props}
      />
    );
  },
);

type CtaProps = ButtonHTMLAttributes<HTMLButtonElement> & { danger?: boolean; compact?: boolean };

export const PillCtaButton = forwardRef<HTMLButtonElement, CtaProps>(
  function PillCtaButton({ danger, compact, className = '', type = 'button', ...props }, ref) {
    const ctxCompact = useContext(PillCompactContext);
    const isCompact = compact ?? ctxCompact;
    return (
      // eslint-disable-next-line no-restricted-syntax -- pill-skin accent CTA (green light / gold dark); no Catalyst intent variant matches
      <button
        ref={ref}
        type={type}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full font-semibold whitespace-nowrap disabled:opacity-50 ${
          isCompact ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-sm'
        } ${
          danger
            ? 'bg-red-600 text-white hover:bg-red-700'
            : 'bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-[#e9c46a] dark:text-[#0b2a1b] dark:hover:bg-[#efcf82]'
        } ${className}`}
        {...props}
      />
    );
  },
);

export const PillNoticeButton = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { compact?: boolean }
>(function PillNoticeButton({ compact, className = '', type = 'button', ...props }, ref) {
  const ctxCompact = useContext(PillCompactContext);
  const isCompact = compact ?? ctxCompact;
  return (
    // eslint-disable-next-line no-restricted-syntax -- pill-skin amber notice button; visually distinct from quiet and CTA by design
    <button
      ref={ref}
      type={type}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full font-semibold whitespace-nowrap bg-amber-600/15 text-amber-800 hover:bg-amber-600/25 disabled:opacity-50 dark:bg-[#e9c46a]/15 dark:text-[#e9c46a] dark:hover:bg-[#e9c46a]/25 ${
        isCompact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-sm'
      } ${className}`}
      {...props}
    />
  );
});

const CHIP_DOT_TONE: Record<'amber' | 'blue' | 'green' | 'muted', string> = {
  amber: 'bg-amber-600',
  blue: 'bg-blue-500',
  green: 'bg-emerald-600',
  muted: 'bg-muted-foreground',
};

export function PillStatusChip({
  tone,
  pulse,
  children,
  className = '',
  title,
  compact,
  'data-testid': dataTestId = 'pill-status-chip',
}: {
  tone: 'amber' | 'blue' | 'green' | 'muted';
  pulse?: boolean;
  children: ReactNode;
  className?: string;
  title?: string;
  compact?: boolean;
  /** Override when a caller may render more than one chip at once (e.g. the
   *  lifecycle chip + a separate stream-status chip) and needs to address
   *  them independently in tests. */
  'data-testid'?: string;
}) {
  const ctxCompact = useContext(PillCompactContext);
  const isCompact = compact ?? ctxCompact;
  return (
    <span
      data-testid={dataTestId}
      title={title}
      className={`inline-flex shrink-0 min-w-0 overflow-hidden items-center rounded-full bg-black/5 text-xs font-medium whitespace-nowrap text-muted-foreground dark:bg-white/10 ${
        isCompact ? 'gap-1 px-1.5 py-1.5' : 'gap-1.5 px-2.5 py-1.5'
      } ${className}`}
    >
      <span
        data-testid="pill-chip-dot"
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${CHIP_DOT_TONE[tone]} ${pulse ? 'motion-safe:animate-pulse' : ''}`}
      />
      {children}
    </span>
  );
}
