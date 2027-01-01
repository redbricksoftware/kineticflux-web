import { forwardRef } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

/**
 * Presentational atoms for the adaptive floating pill toolbar.
 * Spec: meta/docs/superpowers/specs/2026-07-10-canvas-toolbar-adaptive-pill-design.md
 * The pill skin (frost, quiet/CTA/notice/chip treatments) is defined ONCE here.
 */

export function PillContainer({ children }: { children: ReactNode }) {
  return (
    <div
      data-testid="pill-container"
      className="pointer-events-auto flex max-w-full flex-wrap lg:flex-nowrap items-center justify-center gap-0 rounded-3xl border border-black/10 bg-white/55 p-1 shadow-lg backdrop-blur-[14px] dark:border-white/10 dark:bg-[#151E2D]/60 xl:gap-0.5 xl:p-1.5"
    >
      {children}
    </div>
  );
}

export function PillDivider() {
  return (
    <span
      data-testid="pill-divider"
      aria-hidden="true"
      className="mx-px h-5 w-px shrink-0 self-center bg-black/10 dark:bg-white/15 xl:mx-1 xl:h-6"
    />
  );
}

type QuietProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  iconOnly?: boolean;
  active?: boolean;
};

export const PillQuietButton = forwardRef<HTMLButtonElement, QuietProps>(
  function PillQuietButton({ iconOnly, active, className = '', type = 'button', ...props }, ref) {
    return (
      // eslint-disable-next-line no-restricted-syntax -- pill-skin ghost button; no Catalyst intent variant matches
      <button
        ref={ref}
        type={type}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full text-xs font-medium whitespace-nowrap text-foreground/80 hover:bg-black/5 disabled:opacity-50 dark:hover:bg-white/10 xl:text-sm ${
          iconOnly ? 'p-1.5 xl:px-2.5 xl:py-2' : 'px-2 py-1.5 xl:px-3 xl:py-2'
        } ${active ? 'bg-black/10 dark:bg-white/15' : ''} ${className}`}
        {...props}
      />
    );
  },
);

type CtaProps = ButtonHTMLAttributes<HTMLButtonElement> & { danger?: boolean };

export const PillCtaButton = forwardRef<HTMLButtonElement, CtaProps>(
  function PillCtaButton({ danger, className = '', type = 'button', ...props }, ref) {
    return (
      // eslint-disable-next-line no-restricted-syntax -- pill-skin accent CTA (green light / gold dark); no Catalyst intent variant matches
      <button
        ref={ref}
        type={type}
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap disabled:opacity-50 xl:px-3.5 xl:py-2 xl:text-sm ${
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
  ButtonHTMLAttributes<HTMLButtonElement>
>(function PillNoticeButton({ className = '', type = 'button', ...props }, ref) {
  return (
    // eslint-disable-next-line no-restricted-syntax -- pill-skin amber notice button; visually distinct from quiet and CTA by design
    <button
      ref={ref}
      type={type}
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap bg-amber-600/15 text-amber-800 hover:bg-amber-600/25 disabled:opacity-50 dark:bg-[#e9c46a]/15 dark:text-[#e9c46a] dark:hover:bg-[#e9c46a]/25 xl:px-3 xl:py-2 xl:text-sm ${className}`}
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
  'data-testid': dataTestId = 'pill-status-chip',
}: {
  tone: 'amber' | 'blue' | 'green' | 'muted';
  pulse?: boolean;
  children: ReactNode;
  className?: string;
  title?: string;
  /** Override when a caller may render more than one chip at once (e.g. the
   *  lifecycle chip + a separate stream-status chip) and needs to address
   *  them independently in tests. */
  'data-testid'?: string;
}) {
  return (
    <span
      data-testid={dataTestId}
      title={title}
      className={`inline-flex min-w-0 items-center gap-1 rounded-full bg-black/5 px-1.5 py-1.5 text-xs font-medium whitespace-nowrap text-muted-foreground dark:bg-white/10 xl:gap-1.5 xl:px-2.5 ${className}`}
    >
      <span
        data-testid="pill-chip-dot"
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${CHIP_DOT_TONE[tone]} ${pulse ? 'motion-safe:animate-pulse' : ''}`}
      />
      {children}
    </span>
  );
}
