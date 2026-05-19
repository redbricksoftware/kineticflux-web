import type { ReactNode } from 'react';
import { ConnectedInputBadge } from './ConnectedInputBadge';

interface Props {
  label: string;
  required?: boolean;
  info?: string;
  error?: string;
  /** When supplied, the badge replaces the editor child (the input is wired). */
  connected?: { upstreamLabel: string; sourceHandle: string; onClick?: () => void };
  children: ReactNode;
}

export function InputRow({ label, required, info, error, connected, children }: Props) {
  return (
    <label className="flex flex-col gap-1 text-[11px]">
      <span className="font-medium text-fg">
        {label}
        {required && <span aria-label="required" className="ml-0.5 text-red-500">*</span>}
      </span>
      {connected ? (
        <ConnectedInputBadge
          upstreamLabel={connected.upstreamLabel}
          sourceHandle={connected.sourceHandle}
          onClick={connected.onClick}
        />
      ) : (
        children
      )}
      {info && <span className="text-[10px] text-muted-fg">{info}</span>}
      {error && <span role="alert" className="text-[10px] text-red-600 dark:text-red-400">{error}</span>}
    </label>
  );
}
