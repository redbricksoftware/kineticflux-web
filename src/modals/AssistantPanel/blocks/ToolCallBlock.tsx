import { Wrench } from 'lucide-react';

export function ToolCallBlock({ toolName, args }: { toolName: string; args: unknown }) {
  return (
    <details className="my-1.5 rounded-md border border-border bg-muted/40 px-2 py-1 text-xs text-muted-fg">
      <summary className="flex cursor-pointer items-center gap-1.5 font-medium">
        <Wrench size={12} aria-hidden="true" />
        <span>{toolName}</span>
      </summary>
      <pre className="mt-1 max-h-48 overflow-auto rounded bg-bg p-2 text-[10px] text-fg">
        {JSON.stringify(args, null, 2)}
      </pre>
    </details>
  );
}
