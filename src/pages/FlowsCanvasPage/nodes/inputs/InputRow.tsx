import { useId } from 'react';
import type { ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import { useTranslation } from 'react-i18next';
import { InputLabelContext } from './inputLabelContext';
import { ConnectedInputBadge } from './ConnectedInputBadge';

interface Props {
  label: string;
  required?: boolean;
  info?: string;
  error?: string;
  /** Does not stop the flow from being saved. */
  warning?: string;
  /** The choices for which alone the input counts, when they come from another step: `Provider: openai`. */
  onlyFor?: string[];
  /** When supplied, the badge replaces the editor child (the input is wired). */
  connected?: { upstreamLabel: string; sourceHandle: string; onClick?: () => void };
  /** Rendered to the right of the label — used for the template picker `{ }` button. */
  templatePickerButton?: ReactNode;
  /** Rendered below children (and above info/error) — used for the decoded-preview row. */
  decodedPreview?: ReactNode;
  children: ReactNode;
}

/**
 * Generic labelled input row.
 *
 * Uses a `<div role="group" aria-labelledby>` rather than a bare `<label>` so
 * the row is safe to wrap both single-control children (StringInput, etc.) and
 * multi-control children (MultiselectInput renders its own `<label>`s per
 * option — nesting a `<label>` around them would be invalid HTML and cause
 * wrong-control activation on click).
 */
export function InputRow({ label, required, info, error, warning, onlyFor, connected, templatePickerButton, decodedPreview, children }: Props) {
  const labelId = useId();
  const nameId = useId();
  const { t } = useTranslation('canvas');
  return (
    <div role="group" aria-labelledby={labelId} className="flex flex-col gap-1 text-[11px]">
      <span id={labelId} className="flex items-center gap-1 font-medium text-fg">
        <span id={nameId}>{label}</span>
        {required && <span aria-label={t('input.requiredAria')} className="ml-0.5 text-red-500">*</span>}
        {templatePickerButton}
      </span>
      {connected ? (
        <ConnectedInputBadge
          upstreamLabel={connected.upstreamLabel}
          sourceHandle={connected.sourceHandle}
          onClick={connected.onClick}
        />
      ) : (
        <InputLabelContext value={nameId}>{children}</InputLabelContext>
      )}
      {decodedPreview}
      {info && (
        <span className="text-[10px] text-muted-fg">
          <ReactMarkdown
            components={{
              p: ({ children }) => <>{children}</>,
              code: ({ children }) => (
                <code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px] text-fg">
                  {children}
                </code>
              ),
              strong: ({ children }) => <strong className="font-semibold text-fg">{children}</strong>,
            }}
          >
            {info}
          </ReactMarkdown>
        </span>
      )}
      {onlyFor && onlyFor.length > 0 && <span className="text-[10px] text-muted-fg">{t('input.onlyFor', { choices: onlyFor.join(', ') })}</span>}
      {warning && <span role="status" className="text-[10px] text-amber-700 dark:text-amber-400">{warning}</span>}
      {error && <span role="alert" className="text-[10px] text-red-600 dark:text-red-400">{error}</span>}
    </div>
  );
}
