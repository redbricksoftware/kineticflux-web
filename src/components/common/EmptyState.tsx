import type { ReactNode } from 'react';

export interface EmptyStateProps {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ReactNode;
}

export function EmptyState({ title, description, action, icon }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border bg-bg p-10 text-center">
      {icon && <div className="text-muted-fg">{icon}</div>}
      <h3 className="text-sm font-medium text-fg">{title}</h3>
      {description && <p className="max-w-sm text-xs text-muted-fg">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
