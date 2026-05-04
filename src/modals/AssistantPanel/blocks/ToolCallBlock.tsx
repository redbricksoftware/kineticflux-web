import { Wrench } from 'lucide-react';

export function ToolCallBlock({ toolName, args }: { toolName: string; args: unknown }) {
  return (
    <details className="text-xs text-gray-500 border-l-2 pl-2 my-1">
      <summary className="flex items-center gap-1">
        <Wrench size={12} aria-hidden="true" />
        {toolName}
      </summary>
      <pre className="text-[10px] max-h-48 overflow-auto">{JSON.stringify(args, null, 2)}</pre>
    </details>
  );
}
