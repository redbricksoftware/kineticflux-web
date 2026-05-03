import type { ReactNode } from 'react';

interface Props {
  label: string;
  required?: boolean;
  info?: string;
  error?: string;
  children: ReactNode;
}

export function InputRow({ label, required, info, error, children }: Props) {
  return (
    <label className="flex flex-col gap-1 text-[11px]">
      <span className="font-medium text-zinc-900">
        {label}
        {required && <span aria-label="required" className="ml-0.5 text-red-500">*</span>}
      </span>
      {children}
      {info && <span className="text-[10px] text-zinc-500">{info}</span>}
      {error && <span role="alert" className="text-[10px] text-red-600">{error}</span>}
    </label>
  );
}
